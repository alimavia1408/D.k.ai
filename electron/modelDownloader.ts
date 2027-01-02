import fs from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import path from 'node:path';
import {
  computeFileSha256,
  getDiskSpaceInfo,
  validateGgufFile,
  type ModelPreset,
} from './localAiConfig';

export type ModelDownloadState =
  | 'idle'
  | 'checking'
  | 'downloading'
  | 'verifying'
  | 'completed'
  | 'cancelled'
  | 'error';

export interface ModelDownloadProgress {
  state: ModelDownloadState;
  presetId: string;
  fileName: string;
  targetPath: string;
  downloadedBytes: number;
  totalBytes: number;
  percent: number;
  speedBytesPerSec: number;
  etaSeconds: number | null;
  canResume: boolean;
  error: string;
  errorCode: string;
  startedAtIso: string;
  updatedAtIso: string;
  verifiedSha256: string;
}

const ALLOWED_MODEL_DOWNLOAD_HOSTS = [
  'huggingface.co',
  'cdn-lfs.huggingface.co',
  'cdn-lfs-us-1.huggingface.co',
  'cdn-lfs-eu-1.huggingface.co',
  'cas-bridge.xethub.hf.co',
];

const MAX_REDIRECTS = 6;
const MIN_FREE_DISK_BUFFER_BYTES = 250 * 1024 * 1024; // 250 MB safety buffer

export function isAllowedDownloadUrl(rawUrl: string, allowLoopbackForTest = false): boolean {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return false;
  }
  if (parsed.username || parsed.password) return false;
  const host = parsed.hostname.toLowerCase();
  if (allowLoopbackForTest && parsed.protocol === 'http:' && (host === '127.0.0.1' || host === 'localhost')) {
    return true;
  }
  if (parsed.protocol !== 'https:') return false;
  return ALLOWED_MODEL_DOWNLOAD_HOSTS.some(
    (allowed) => host === allowed || host.endsWith('.hf.co') || host.endsWith('.huggingface.co')
  );
}

function emptyProgress(): ModelDownloadProgress {
  return {
    state: 'idle',
    presetId: '',
    fileName: '',
    targetPath: '',
    downloadedBytes: 0,
    totalBytes: 0,
    percent: 0,
    speedBytesPerSec: 0,
    etaSeconds: null,
    canResume: false,
    error: '',
    errorCode: '',
    startedAtIso: '',
    updatedAtIso: '',
    verifiedSha256: '',
  };
}

/**
 * Safe, resumable, consent-gated GGUF model downloader.
 * - Downloads strictly into the persistent app user-data `models/` folder as `<name>.part`.
 * - Enforces disk space check before writing bytes.
 * - Verifies HTTPS host allowlist across redirects (rejects arbitrary hosts & SSRF).
 * - Supports HTTP Range resume after interrupted downloads or Pause/Cancel.
 * - Verifies GGUF header signature + exact SHA-256 checksum BEFORE activating the model.
 * - Deletes corrupted files immediately on mismatch.
 */
export class ModelDownloader {
  private modelsDir: string;
  private allowLoopbackForTest: boolean;
  private progress: ModelDownloadProgress = emptyProgress();
  private activeReq: http.ClientRequest | null = null;
  private activeFileStream: fs.WriteStream | null = null;
  private cancelledByUser = false;
  private onLog?: (level: 'info' | 'warn' | 'error', msg: string) => void;
  private onComplete?: (result: { preset: ModelPreset; filePath: string; sha256: string }) => void;

  constructor(options: {
    modelsDir: string;
    allowLoopbackForTest?: boolean;
    onLog?: (level: 'info' | 'warn' | 'error', msg: string) => void;
    onComplete?: (result: { preset: ModelPreset; filePath: string; sha256: string }) => void;
  }) {
    this.modelsDir = path.resolve(options.modelsDir);
    this.allowLoopbackForTest = Boolean(options.allowLoopbackForTest);
    this.onLog = options.onLog;
    this.onComplete = options.onComplete;
    fs.mkdirSync(this.modelsDir, { recursive: true });
  }

  getModelsDir(): string {
    return this.modelsDir;
  }

  getProgress(): ModelDownloadProgress {
    return { ...this.progress };
  }

  isActive(): boolean {
    return (
      this.progress.state === 'checking' ||
      this.progress.state === 'downloading' ||
      this.progress.state === 'verifying'
    );
  }

  getPartialFileBytes(preset: ModelPreset): number {
    const partPath = this.getPartPath(preset.filename);
    try {
      const stat = fs.statSync(partPath);
      return stat.isFile() ? stat.size : 0;
    } catch {
      return 0;
    }
  }

  private getFinalPath(filename: string): string {
    const safeName = path.basename(filename);
    const resolved = path.resolve(this.modelsDir, safeName);
    if (!resolved.startsWith(this.modelsDir + path.sep)) {
      throw new Error('Invalid model destination path.');
    }
    return resolved;
  }

  private getPartPath(filename: string): string {
    return `${this.getFinalPath(filename)}.part`;
  }

  private emitLog(level: 'info' | 'warn' | 'error', msg: string): void {
    this.onLog?.(level, msg);
  }

  private setProgress(patch: Partial<ModelDownloadProgress>): void {
    this.progress = {
      ...this.progress,
      ...patch,
      updatedAtIso: new Date().toISOString(),
    };
  }

  cancel(deletePartial = false): ModelDownloadProgress {
    this.cancelledByUser = true;
    const presetFile = this.progress.fileName;
    if (this.activeReq) {
      try {
        this.activeReq.destroy();
      } catch {
        // ignore
      }
      this.activeReq = null;
    }
    if (this.activeFileStream) {
      try {
        this.activeFileStream.end();
      } catch {
        // ignore
      }
      this.activeFileStream = null;
    }
    let hasPart = false;
    if (presetFile) {
      const partPath = this.getPartPath(presetFile);
      if (deletePartial && fs.existsSync(partPath)) {
        try {
          fs.unlinkSync(partPath);
        } catch {
          // ignore
        }
      } else {
        hasPart = fs.existsSync(partPath) && fs.statSync(partPath).size > 0;
      }
    }
    this.setProgress({
      state: 'cancelled',
      speedBytesPerSec: 0,
      etaSeconds: null,
      canResume: hasPart,
      error: deletePartial
        ? 'Download cancelled and temporary partial file deleted.'
        : 'Download paused. Click Resume to continue from where it stopped.',
      errorCode: 'CANCELLED',
    });
    this.emitLog('warn', this.progress.error);
    return this.getProgress();
  }

  /**
   * Starts or resumes downloading the specified verified model preset.
   * Returns immediately once download starts (poll `getProgress()` for live updates),
   * or throws synchronously / on rejected start promise for pre-flight validation errors.
   */
  async startDownload(preset: ModelPreset): Promise<ModelDownloadProgress> {
    if (this.isActive()) {
      throw new Error('A model download is already in progress. Pause or wait for it to finish.');
    }
    fs.mkdirSync(this.modelsDir, { recursive: true });
    const finalPath = this.getFinalPath(preset.filename);
    const partPath = this.getPartPath(preset.filename);

    if (!isAllowedDownloadUrl(preset.downloadUrl, this.allowLoopbackForTest)) {
      const msg = 'Download source URL is not on the verified allowlist.';
      this.setProgress({
        ...emptyProgress(),
        state: 'error',
        presetId: preset.id,
        fileName: preset.filename,
        error: msg,
        errorCode: 'UNTRUSTED_SOURCE',
      });
      throw new Error(msg);
    }

    // Check existing partial file size for HTTP Range resume
    let resumeOffset = 0;
    try {
      if (fs.existsSync(partPath)) {
        const st = fs.statSync(partPath);
        if (st.isFile() && st.size > 0) {
          resumeOffset = st.size;
        }
      }
    } catch {
      resumeOffset = 0;
    }

    // Pre-flight disk space check (requiring remaining bytes + 250 MB buffer)
    const disk = getDiskSpaceInfo(this.modelsDir);
    const expectedTotal = Math.max(0, preset.expectedSizeBytes);
    const remainingBytes = Math.max(0, expectedTotal - resumeOffset);
    const neededMb = Math.ceil((remainingBytes + MIN_FREE_DISK_BUFFER_BYTES) / (1024 * 1024));
    if (disk.available && expectedTotal > 0 && disk.freeMb < neededMb) {
      const msg = `Insufficient disk space in ${this.modelsDir}. Free: ${disk.freeMb} MB, required: ~${neededMb} MB (includes safety buffer).`;
      this.setProgress({
        ...emptyProgress(),
        state: 'error',
        presetId: preset.id,
        fileName: preset.filename,
        targetPath: finalPath,
        downloadedBytes: resumeOffset,
        totalBytes: expectedTotal,
        canResume: resumeOffset > 0,
        error: msg,
        errorCode: 'INSUFFICIENT_DISK',
      });
      this.emitLog('error', msg);
      throw new Error(msg);
    }

    this.cancelledByUser = false;
    this.setProgress({
      state: 'checking',
      presetId: preset.id,
      fileName: preset.filename,
      targetPath: finalPath,
      downloadedBytes: resumeOffset,
      totalBytes: expectedTotal,
      percent: expectedTotal > 0 ? Math.min(99, Math.round((resumeOffset / expectedTotal) * 100)) : 0,
      speedBytesPerSec: 0,
      etaSeconds: null,
      canResume: resumeOffset > 0,
      error: '',
      errorCode: '',
      startedAtIso: new Date().toISOString(),
      verifiedSha256: '',
    });
    this.emitLog(
      'info',
      resumeOffset > 0
        ? `Resuming download of ${preset.name} from ${(resumeOffset / (1024 * 1024)).toFixed(1)} MB.`
        : `Starting verified download of ${preset.name}.`
    );

    // Run download asynchronously so HTTP caller returns immediately and UI stays responsive
    void this.runDownloadLoop(preset, preset.downloadUrl, finalPath, partPath, resumeOffset, 0);
    return this.getProgress();
  }

  private async runDownloadLoop(
    preset: ModelPreset,
    currentUrl: string,
    finalPath: string,
    partPath: string,
    initialOffset: number,
    redirects: number
  ): Promise<void> {
    if (this.cancelledByUser) return;
    if (redirects > MAX_REDIRECTS) {
      this.fail('Too many HTTP redirects while downloading model.', 'TOO_MANY_REDIRECTS', partPath);
      return;
    }
    if (!isAllowedDownloadUrl(currentUrl, this.allowLoopbackForTest)) {
      this.fail(
        'Redirected download host is not on the verified source allowlist.',
        'UNTRUSTED_REDIRECT',
        partPath
      );
      return;
    }

    const parsed = new URL(currentUrl);
    const client = parsed.protocol === 'https:' ? https : http;
    const headers: Record<string, string> = {
      'User-Agent': 'DukaanAI-Desktop/1.0',
    };
    if (initialOffset > 0) {
      headers.Range = `bytes=${initialOffset}-`;
    }

    const req = client.request(
      {
        protocol: parsed.protocol,
        hostname: parsed.hostname,
        port: parsed.port || undefined,
        path: `${parsed.pathname}${parsed.search}`,
        method: 'GET',
        headers,
        timeout: 30_000,
      },
      (res) => {
        if (this.cancelledByUser) {
          res.resume();
          return;
        }
        const status = res.statusCode ?? 0;

        // Follow allowlisted redirects cleanly
        if (status === 301 || status === 302 || status === 303 || status === 307 || status === 308) {
          const location = res.headers.location;
          res.resume();
          if (!location) {
            this.fail('Download server sent a redirect without a destination URL.', 'BAD_REDIRECT', partPath);
            return;
          }
          const nextUrl = new URL(location, currentUrl).toString();
          void this.runDownloadLoop(preset, nextUrl, finalPath, partPath, initialOffset, redirects + 1);
          return;
        }

        // If server ignored Range (200 OK instead of 206 Partial), restart cleanly from byte 0
        let startOffset = initialOffset;
        if (status === 200) {
          startOffset = 0;
        } else if (status === 416) {
          // Range not satisfiable — verify existing partial file in case it is already complete
          res.resume();
          void this.verifyAndFinalize(preset, finalPath, partPath);
          return;
        } else if (status !== 206) {
          res.resume();
          this.fail(`Download server returned HTTP ${status}.`, `HTTP_${status}`, partPath);
          return;
        }

        const contentLengthHeader = Number(res.headers['content-length'] || 0);
        const totalBytes =
          status === 206 && contentLengthHeader > 0
            ? startOffset + contentLengthHeader
            : contentLengthHeader > 0
              ? contentLengthHeader
              : preset.expectedSizeBytes;

        const fileStream = fs.createWriteStream(partPath, {
          flags: startOffset > 0 ? 'a' : 'w',
          mode: 0o600,
        });
        this.activeFileStream = fileStream;

        let downloaded = startOffset;
        let windowBytes = 0;
        let windowStartMs = Date.now();
        let lastUiUpdateMs = 0;

        this.setProgress({
          state: 'downloading',
          downloadedBytes: downloaded,
          totalBytes,
          percent: totalBytes > 0 ? Math.min(99, Math.round((downloaded / totalBytes) * 100)) : 0,
          canResume: true,
        });

        res.on('data', (chunk: Buffer) => {
          if (this.cancelledByUser) return;
          downloaded += chunk.length;
          windowBytes += chunk.length;
          const now = Date.now();
          if (now - lastUiUpdateMs >= 250) {
            const elapsedSec = Math.max(0.25, (now - windowStartMs) / 1000);
            const speed = Math.round(windowBytes / elapsedSec);
            const remaining = Math.max(0, totalBytes - downloaded);
            const eta = speed > 0 && totalBytes > 0 ? Math.ceil(remaining / speed) : null;
            this.setProgress({
              state: 'downloading',
              downloadedBytes: downloaded,
              totalBytes,
              percent: totalBytes > 0 ? Math.min(99, Math.round((downloaded / totalBytes) * 100)) : 0,
              speedBytesPerSec: speed,
              etaSeconds: eta,
            });
            lastUiUpdateMs = now;
            if (now - windowStartMs >= 3000) {
              windowBytes = 0;
              windowStartMs = now;
            }
          }
        });

        res.pipe(fileStream);

        fileStream.on('error', (err) => {
          if (this.cancelledByUser) return;
          this.activeFileStream = null;
          req.destroy();
          this.fail(`Disk write error: ${err.message}`, 'DISK_WRITE_ERROR', partPath);
        });

        res.on('error', (err) => {
          if (this.cancelledByUser) return;
          fileStream.end();
          this.activeFileStream = null;
          this.fail(
            `Download interrupted (${err.message}). Click Resume to continue.`,
            'NETWORK_INTERRUPTED',
            partPath
          );
        });

        res.on('aborted', () => {
          if (this.cancelledByUser) return;
          fileStream.end();
          this.activeFileStream = null;
          this.fail(
            'Download connection closed unexpectedly. Click Resume to continue.',
            'DOWNLOAD_INTERRUPTED',
            partPath
          );
        });

        fileStream.on('finish', () => {
          this.activeFileStream = null;
          this.activeReq = null;
          if (this.cancelledByUser) return;
          // Ensure full byte count received before verification
          const actualSize = fs.existsSync(partPath) ? fs.statSync(partPath).size : 0;
          if (totalBytes > 0 && actualSize < totalBytes) {
            this.fail(
              `Download incomplete (${Math.round(actualSize / (1024 * 1024))} MB of ${Math.round(totalBytes / (1024 * 1024))} MB). Click Resume to continue.`,
              'INCOMPLETE_DOWNLOAD',
              partPath
            );
            return;
          }
          void this.verifyAndFinalize(preset, finalPath, partPath);
        });
      }
    );

    this.activeReq = req;
    req.on('timeout', () => {
      req.destroy(new Error('Connection timed out'));
    });
    req.on('error', (err) => {
      this.activeReq = null;
      if (this.cancelledByUser) return;
      this.fail(
        `Could not connect to download source (${err.message}). Check internet and click Resume/Retry.`,
        'NETWORK_ERROR',
        partPath
      );
    });
    req.end();
  }

  private async verifyAndFinalize(
    preset: ModelPreset,
    finalPath: string,
    partPath: string
  ): Promise<void> {
    if (this.cancelledByUser) return;
    if (!fs.existsSync(partPath)) {
      this.fail('Downloaded temporary file is missing.', 'FILE_MISSING', partPath);
      return;
    }

    const totalBytes = fs.statSync(partPath).size;
    this.setProgress({
      state: 'verifying',
      downloadedBytes: totalBytes,
      totalBytes,
      percent: 99,
      speedBytesPerSec: 0,
      etaSeconds: null,
      error: '',
      errorCode: '',
    });
    this.emitLog('info', `Verifying GGUF header and SHA-256 checksum for ${preset.filename}...`);

    try {
      // 1. Validate GGUF header signature (v2/v3) & size using a temp rename check on .gguf suffix
      const tempGgufPath = `${finalPath}.verify.gguf`;
      if (fs.existsSync(tempGgufPath)) fs.unlinkSync(tempGgufPath);
      fs.renameSync(partPath, tempGgufPath);

      const headerCheck = validateGgufFile(tempGgufPath);
      if (!headerCheck.valid) {
        try {
          fs.unlinkSync(tempGgufPath);
        } catch {
          // ignore
        }
        this.fail(
          `Downloaded model is corrupted or invalid (${headerCheck.error || 'bad GGUF header'}). The file was deleted safely.`,
          'CORRUPTED_GGUF',
          partPath
        );
        return;
      }

      // 2. Verify streaming SHA-256 checksum against verified preset hash
      const actualSha = await computeFileSha256(tempGgufPath);
      if (preset.expectedSha256 && actualSha !== preset.expectedSha256.toLowerCase()) {
        try {
          fs.unlinkSync(tempGgufPath);
        } catch {
          // ignore
        }
        this.fail(
          'SHA-256 verification failed! The downloaded file did not match the official Qwen checksum and was deleted for safety.',
          'CHECKSUM_MISMATCH',
          partPath
        );
        return;
      }

      // 3. Atomically activate into persistent models folder
      if (fs.existsSync(finalPath)) {
        fs.unlinkSync(finalPath);
      }
      fs.renameSync(tempGgufPath, finalPath);

      this.setProgress({
        state: 'completed',
        downloadedBytes: totalBytes,
        totalBytes,
        percent: 100,
        speedBytesPerSec: 0,
        etaSeconds: 0,
        canResume: false,
        verifiedSha256: actualSha,
        error: '',
        errorCode: '',
      });
      this.emitLog(
        'info',
        `Verified and installed ${preset.filename} (SHA-256 ${actualSha.slice(0, 12)}...).`
      );
      this.onComplete?.({ preset, filePath: finalPath, sha256: actualSha });
    } catch (err) {
      this.fail(
        err instanceof Error ? err.message : 'Failed to verify downloaded model.',
        'VERIFY_FAILED',
        partPath
      );
    }
  }

  private fail(message: string, code: string, partPath: string): void {
    const canResume = fs.existsSync(partPath) && fs.statSync(partPath).size > 0;
    this.activeReq = null;
    this.activeFileStream = null;
    this.setProgress({
      state: 'error',
      speedBytesPerSec: 0,
      etaSeconds: null,
      canResume,
      error: message,
      errorCode: code,
    });
    this.emitLog('error', message);
  }
}

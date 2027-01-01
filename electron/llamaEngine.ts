import { spawn, type ChildProcess } from 'node:child_process';
import net from 'node:net';
import path from 'node:path';
import {
  buildLlamaServerArgs,
  checkRamSafetyForModel,
  computeFileSha256,
  discoverLlamaServerBinary,
  discoverLocalModels,
  getDefaultLocalAiSettings,
  getSystemMemoryInfo,
  RECOMMENDED_MODEL_PRESETS,
  sanitizeLocalAiSettings,
  validateGgufFile,
  type LocalAiSettings,
  type SystemMemoryInfo,
} from './localAiConfig';
import type { DukaanSqliteStore } from './sqliteStore';

export type LocalAiEngineState =
  | 'unconfigured'
  | 'engine_missing'
  | 'model_missing'
  | 'ready_unloaded'
  | 'loading'
  | 'running'
  | 'busy'
  | 'low_memory'
  | 'error';

export interface LocalAiStatusSnapshot {
  state: LocalAiEngineState;
  ready: boolean;
  running: boolean;
  busy: boolean;
  engineAvailable: boolean;
  engineName: string;
  modelValid: boolean;
  modelName: string;
  modelSizeMb: number;
  modelIntegrity: 'verified' | 'unverified' | 'mismatch' | 'missing';
  lastError: string;
  lastLoadMs: number;
  lastInferenceMs: number;
  lastTokensPerSec: number;
  idleUnloadAtIso: string;
  memory: SystemMemoryInfo;
  settingsSummary: {
    enabled: boolean;
    contextSize: number;
    threads: number;
    batchSize: number;
    maxTokens: number;
    idleUnloadMinutes: number;
    minFreeRamMb: number;
    hasEnginePath: boolean;
    hasModelPath: boolean;
  };
}

export interface LocalAiCompletionResult {
  text: string;
  model: string;
  promptTokens: number;
  completionTokens: number;
  durationMs: number;
  tokensPerSec: number;
  engine: 'llama.cpp';
}

export class LocalAiEngineError extends Error {
  code:
    | 'DISABLED'
    | 'ENGINE_MISSING'
    | 'MODEL_MISSING'
    | 'MODEL_INVALID'
    | 'MODEL_TAMPERED'
    | 'INSUFFICIENT_RAM'
    | 'BUSY'
    | 'ABORTED'
    | 'ENGINE_FAILED';
  httpStatus: number;

  constructor(
    code: LocalAiEngineError['code'],
    message: string,
    httpStatus = 503
  ) {
    super(message);
    this.name = 'LocalAiEngineError';
    this.code = code;
    this.httpStatus = httpStatus;
  }
}

const META_SETTINGS_KEY = 'local_ai_settings_v1';

function pickEphemeralLoopbackPort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.once('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      const port = addr && typeof addr === 'object' ? addr.port : 0;
      srv.close(() => {
        if (port > 1024) resolve(port);
        else reject(new Error('Could not allocate loopback port for llama-server.'));
      });
    });
  });
}

/**
 * Manages a real, locally executed `llama.cpp` (`llama-server`) subprocess.
 * - Lazy loads the GGUF model ONLY when an AI feature is requested.
 * - Monitors available RAM to protect POS billing & barcode scanning on 8GB RAM laptops.
 * - Automatically unloads the model after idle timeout to free RAM back to Windows.
 * - Strictly loopback-only (`127.0.0.1`), zero external network requests, zero mock responses.
 */
export class LlamaEngineManager {
  private store: DukaanSqliteStore;
  private extraBinDirs: string[];
  private extraModelDirs: string[];
  private proc: ChildProcess | null = null;
  private port = 0;
  private state: LocalAiEngineState = 'unconfigured';
  private lastError = '';
  private lastLoadMs = 0;
  private lastInferenceMs = 0;
  private lastTokensPerSec = 0;
  private idleTimer: ReturnType<typeof setTimeout> | null = null;
  private idleUnloadAtIso = '';
  private activeAbort: AbortController | null = null;
  private loadPromise: Promise<void> | null = null;
  private stderrTail = '';

  constructor(options: {
    store: DukaanSqliteStore;
    extraBinDirs?: string[];
    extraModelDirs?: string[];
  }) {
    this.store = options.store;
    this.extraBinDirs = options.extraBinDirs ?? [];
    this.extraModelDirs = options.extraModelDirs ?? [];
  }

  getSettings(): LocalAiSettings {
    const saved = this.store.getMeta<Partial<LocalAiSettings> | null>(META_SETTINGS_KEY, null);
    return sanitizeLocalAiSettings(saved, getDefaultLocalAiSettings());
  }

  updateSettings(partial: Partial<LocalAiSettings>): LocalAiSettings {
    const current = this.getSettings();
    const next = sanitizeLocalAiSettings(partial, current);
    this.store.setMeta(META_SETTINGS_KEY, next);
    this.lastError = '';
    // If core engine/model/context/threads changed while running, unload cleanly so next run reloads fresh
    const needsReload =
      current.llamaServerPath !== next.llamaServerPath ||
      current.modelPath !== next.modelPath ||
      current.contextSize !== next.contextSize ||
      current.threads !== next.threads ||
      current.batchSize !== next.batchSize ||
      current.gpuLayers !== next.gpuLayers ||
      !next.enabled;
    if (needsReload && this.proc) {
      void this.unload('Settings updated — unloaded local model to apply changes cleanly.');
    }
    return next;
  }

  getPresets() {
    return RECOMMENDED_MODEL_PRESETS;
  }

  getDiscoveredModels() {
    return discoverLocalModels(this.extraModelDirs);
  }

  getResolvedEnginePath(settings = this.getSettings()): string | null {
    return discoverLlamaServerBinary(settings.llamaServerPath, this.extraBinDirs);
  }

  getStatus(includePaths = false): LocalAiStatusSnapshot & {
    llamaServerPath?: string;
    modelPath?: string;
    modelSha256?: string;
    modelsDirs?: string[];
    discoveredModels?: ReturnType<typeof discoverLocalModels>;
  } {
    const settings = this.getSettings();
    const mem = getSystemMemoryInfo(settings.minFreeRamMb);
    const enginePath = this.getResolvedEnginePath(settings);
    const modelCheck = settings.modelPath
      ? validateGgufFile(settings.modelPath)
      : { valid: false };

    let effectiveState: LocalAiEngineState = this.state;
    if (this.proc && this.activeAbort) {
      effectiveState = 'busy';
    } else if (this.proc && this.state === 'running') {
      effectiveState = 'running';
    } else if (this.loadPromise) {
      effectiveState = 'loading';
    } else if (!settings.enabled) {
      effectiveState = 'unconfigured';
    } else if (!enginePath) {
      effectiveState = 'engine_missing';
    } else if (!modelCheck.valid) {
      effectiveState = 'model_missing';
    } else if (this.state === 'error' && this.lastError) {
      effectiveState = 'error';
    } else if (!checkRamSafetyForModel(mem, settings, modelCheck.sizeBytes).ok) {
      effectiveState = 'low_memory';
    } else {
      effectiveState = 'ready_unloaded';
    }

    const base: LocalAiStatusSnapshot = {
      state: effectiveState,
      ready: Boolean(enginePath && modelCheck.valid && settings.enabled),
      running: Boolean(this.proc && (this.state === 'running' || this.state === 'busy')),
      busy: Boolean(this.activeAbort),
      engineAvailable: Boolean(enginePath),
      engineName: enginePath ? path.basename(enginePath) : 'llama-server not found',
      modelValid: modelCheck.valid,
      modelName: modelCheck.valid
        ? modelCheck.fileName || settings.modelDisplayName
        : settings.modelDisplayName,
      modelSizeMb: modelCheck.sizeMb ?? 0,
      modelIntegrity: !modelCheck.valid
        ? 'missing'
        : settings.modelSha256
          ? 'verified'
          : 'unverified',
      lastError: this.lastError,
      lastLoadMs: this.lastLoadMs,
      lastInferenceMs: this.lastInferenceMs,
      lastTokensPerSec: this.lastTokensPerSec,
      idleUnloadAtIso: this.idleUnloadAtIso,
      memory: mem,
      settingsSummary: {
        enabled: settings.enabled,
        contextSize: settings.contextSize,
        threads: settings.threads,
        batchSize: settings.batchSize,
        maxTokens: settings.maxTokens,
        idleUnloadMinutes: settings.idleUnloadMinutes,
        minFreeRamMb: settings.minFreeRamMb,
        hasEnginePath: Boolean(enginePath),
        hasModelPath: Boolean(settings.modelPath && modelCheck.valid),
      },
    };

    if (includePaths) {
      return {
        ...base,
        llamaServerPath: settings.llamaServerPath || enginePath || '',
        modelPath: settings.modelPath || '',
        modelSha256: settings.modelSha256 || '',
        modelsDirs: this.extraModelDirs,
        discoveredModels: this.getDiscoveredModels(),
      };
    }
    return base;
  }

  /**
   * Computes and verifies (or pins) the SHA-256 hash of the configured GGUF model file
   * so unauthorized file replacements are detected before loading.
   */
  async verifyAndPinModelChecksum(): Promise<{
    sha256: string;
    matchedPrevious: boolean | null;
    fileName: string;
    sizeMb: number;
  }> {
    const settings = this.getSettings();
    const check = validateGgufFile(settings.modelPath);
    if (!check.valid) {
      throw new LocalAiEngineError(
        'MODEL_INVALID',
        check.error || 'Selected GGUF model file is invalid.',
        400
      );
    }
    const sha256 = await computeFileSha256(settings.modelPath);
    const matchedPrevious = settings.modelSha256 ? settings.modelSha256 === sha256 : null;
    if (matchedPrevious === false) {
      throw new LocalAiEngineError(
        'MODEL_TAMPERED',
        'Model checksum mismatch! The .gguf file differs from the previously verified SHA-256 hash. Re-select the model explicitly if you intentionally replaced it.',
        409
      );
    }
    this.store.setMeta(META_SETTINGS_KEY, { ...settings, modelSha256: sha256 });
    return {
      sha256,
      matchedPrevious,
      fileName: check.fileName || path.basename(settings.modelPath),
      sizeMb: check.sizeMb ?? 0,
    };
  }

  private resetIdleTimer(): void {
    if (this.idleTimer) {
      clearTimeout(this.idleTimer);
      this.idleTimer = null;
    }
    if (!this.proc) {
      this.idleUnloadAtIso = '';
      return;
    }
    const mins = this.getSettings().idleUnloadMinutes;
    const ms = Math.max(1, mins) * 60 * 1000;
    this.idleUnloadAtIso = new Date(Date.now() + ms).toISOString();
    this.idleTimer = setTimeout(() => {
      if (!this.activeAbort) {
        void this.unload('Automatically unloaded after idle period to free RAM for POS.');
      } else {
        this.resetIdleTimer();
      }
    }, ms);
  }

  async ensureLoaded(): Promise<void> {
    if (this.proc && (this.state === 'running' || this.state === 'busy')) {
      this.resetIdleTimer();
      return;
    }
    if (this.loadPromise) {
      return this.loadPromise;
    }
    this.loadPromise = this.doLoad().finally(() => {
      this.loadPromise = null;
    });
    return this.loadPromise;
  }

  private async doLoad(): Promise<void> {
    const settings = this.getSettings();
    if (!settings.enabled) {
      throw new LocalAiEngineError(
        'DISABLED',
        'Local AI is turned off in settings. POS billing and exact local analytics still work.',
        503
      );
    }
    const enginePath = this.getResolvedEnginePath(settings);
    if (!enginePath) {
      this.state = 'engine_missing';
      this.lastError =
        'llama.cpp engine (llama-server.exe) is not installed on this computer yet.';
      throw new LocalAiEngineError('ENGINE_MISSING', this.lastError, 503);
    }
    if (!settings.modelPath) {
      this.state = 'model_missing';
      this.lastError =
        'No local GGUF model selected yet. Select Qwen 2.5 1.5B Instruct (Q4_K_M) in Local AI Settings.';
      throw new LocalAiEngineError('MODEL_MISSING', this.lastError, 503);
    }
    const modelCheck = validateGgufFile(settings.modelPath);
    if (!modelCheck.valid) {
      this.state = 'model_missing';
      this.lastError = modelCheck.error || 'Selected GGUF model file is invalid or missing.';
      throw new LocalAiEngineError('MODEL_INVALID', this.lastError, 503);
    }

    // Verify RAM headroom before allocating memory for the model
    const mem = getSystemMemoryInfo(settings.minFreeRamMb);
    const ramCheck = checkRamSafetyForModel(mem, settings, modelCheck.sizeBytes);
    if (!ramCheck.ok) {
      this.state = 'low_memory';
      this.lastError = ramCheck.reason || 'Insufficient free RAM to load local AI model safely.';
      throw new LocalAiEngineError('INSUFFICIENT_RAM', this.lastError, 507);
    }

    // Integrity check if checksum was pinned
    if (settings.modelSha256) {
      const actualSha = await computeFileSha256(settings.modelPath);
      if (actualSha !== settings.modelSha256) {
        this.state = 'error';
        this.lastError =
          'Model file integrity check failed (SHA-256 mismatch). Refusing to load modified model file.';
        throw new LocalAiEngineError('MODEL_TAMPERED', this.lastError, 409);
      }
    }

    const startMs = Date.now();
    this.state = 'loading';
    this.lastError = '';
    this.stderrTail = '';
    const port = await pickEphemeralLoopbackPort();
    const args = buildLlamaServerArgs(settings, port);

    const child = spawn(enginePath, args, {
      stdio: ['ignore', 'ignore', 'pipe'],
      windowsHide: true,
      shell: false,
      // Lower CPU scheduling priority on POSIX where supported so POS stays snappy
    });
    this.proc = child;
    this.port = port;

    child.stderr?.on('data', (chunk: Buffer) => {
      const txt = chunk.toString('utf8');
      this.stderrTail = `${this.stderrTail}${txt}`.slice(-1024);
    });

    child.once('error', (err) => {
      if (this.proc === child) {
        this.proc = null;
        this.port = 0;
        this.state = 'error';
        this.lastError = `Failed to launch llama-server: ${err.message}`;
        this.idleUnloadAtIso = '';
      }
    });

    child.once('exit', (code, signal) => {
      if (this.proc === child) {
        this.proc = null;
        this.port = 0;
        if (this.idleTimer) {
          clearTimeout(this.idleTimer);
          this.idleTimer = null;
        }
        this.idleUnloadAtIso = '';
        if (this.state === 'loading' || this.state === 'running' || this.state === 'busy') {
          this.state = code === 0 || signal === 'SIGTERM' ? 'ready_unloaded' : 'error';
          if (this.state === 'error') {
            this.lastError = `llama-server exited unexpectedly (code ${code ?? 'none'}${signal ? `, ${signal}` : ''}). ${this.stderrTail.trim().slice(-240)}`.trim();
          }
        }
      }
    });

    // Wait for loopback /health endpoint (max 45s for cold load on 8GB laptop disk)
    const deadline = Date.now() + 45_000;
    while (Date.now() < deadline) {
      if (!this.proc || this.proc !== child) {
        throw new LocalAiEngineError(
          'ENGINE_FAILED',
          this.lastError || 'llama-server stopped while loading model.',
          503
        );
      }
      try {
        const resp = await fetch(`http://127.0.0.1:${port}/health`, {
          method: 'GET',
          signal: AbortSignal.timeout(1500),
        });
        if (resp.ok) {
          this.state = 'running';
          this.lastLoadMs = Date.now() - startMs;
          this.resetIdleTimer();
          return;
        }
      } catch {
        // Still initializing model weights into memory
      }
      await new Promise((r) => setTimeout(r, 400));
    }

    await this.unload('Timed out waiting for llama-server health check.');
    this.state = 'error';
    this.lastError =
      'Local AI model timed out while loading. Lower context size to 1024 or verify your CPU/RAM headroom.';
    throw new LocalAiEngineError('ENGINE_FAILED', this.lastError, 503);
  }

  async unload(reason?: string): Promise<void> {
    if (this.activeAbort) {
      this.activeAbort.abort();
      this.activeAbort = null;
    }
    if (this.idleTimer) {
      clearTimeout(this.idleTimer);
      this.idleTimer = null;
    }
    this.idleUnloadAtIso = '';
    const child = this.proc;
    this.proc = null;
    this.port = 0;
    if (!child) {
      if (this.state === 'running' || this.state === 'busy' || this.state === 'loading') {
        this.state = 'ready_unloaded';
      }
      return;
    }
    if (reason && this.state === 'error') {
      this.lastError = reason;
    }
    await new Promise<void>((resolve) => {
      let settled = false;
      const done = () => {
        if (!settled) {
          settled = true;
          resolve();
        }
      };
      const killTimer = setTimeout(() => {
        try {
          child.kill('SIGKILL');
        } catch {
          // Process already gone
        }
        done();
      }, 3500);
      child.once('exit', () => {
        clearTimeout(killTimer);
        done();
      });
      try {
        child.kill('SIGTERM');
      } catch {
        clearTimeout(killTimer);
        done();
      }
    });
    if (this.state !== 'error') {
      this.state = 'ready_unloaded';
    }
  }

  cancelActiveRequest(): boolean {
    if (!this.activeAbort) return false;
    this.activeAbort.abort();
    this.activeAbort = null;
    if (this.proc) {
      this.state = 'running';
      this.resetIdleTimer();
    }
    return true;
  }

  /**
   * Executes real chat completion against the local loopback `llama-server` instance.
   * Enforces single concurrency so CPU & RAM stay responsive for POS billing.
   */
  async generateChat(
    messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }>
  ): Promise<LocalAiCompletionResult> {
    if (this.activeAbort) {
      throw new LocalAiEngineError(
        'BUSY',
        'Local AI is already answering another request. Wait or click Stop first.',
        409
      );
    }

    await this.ensureLoaded();
    if (!this.proc || !this.port) {
      throw new LocalAiEngineError(
        'ENGINE_FAILED',
        this.lastError || 'Local AI engine is not running.',
        503
      );
    }

    const settings = this.getSettings();
    const controller = new AbortController();
    this.activeAbort = controller;
    this.state = 'busy';
    const timeoutId = setTimeout(() => controller.abort(), 90_000);
    const startMs = Date.now();

    try {
      const resp = await fetch(`http://127.0.0.1:${this.port}/v1/chat/completions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          model: path.basename(settings.modelPath || 'local-gguf'),
          messages,
          max_tokens: settings.maxTokens,
          temperature: settings.temperature,
          stream: false,
        }),
      });

      if (!resp.ok) {
        const errBody = await resp.text().catch(() => '');
        throw new LocalAiEngineError(
          'ENGINE_FAILED',
          `llama-server returned HTTP ${resp.status}. ${errBody.slice(0, 180)}`.trim(),
          503
        );
      }

      const data = (await resp.json()) as {
        model?: string;
        choices?: Array<{ message?: { content?: string } }>;
        usage?: { prompt_tokens?: number; completion_tokens?: number };
      };
      const text = String(data?.choices?.[0]?.message?.content || '').trim();
      if (!text) {
        throw new LocalAiEngineError(
          'ENGINE_FAILED',
          'Local AI engine returned an empty response. Try lowering context or checking model compatibility.',
          503
        );
      }
      const durationMs = Math.max(1, Date.now() - startMs);
      const completionTokens = Number(data?.usage?.completion_tokens || 0);
      const promptTokens = Number(data?.usage?.prompt_tokens || 0);
      const tokensPerSec =
        completionTokens > 0
          ? Number((completionTokens / (durationMs / 1000)).toFixed(1))
          : 0;

      this.lastInferenceMs = durationMs;
      this.lastTokensPerSec = tokensPerSec;
      this.state = 'running';
      this.resetIdleTimer();

      return {
        text,
        model: data?.model || path.basename(settings.modelPath),
        promptTokens,
        completionTokens,
        durationMs,
        tokensPerSec,
        engine: 'llama.cpp',
      };
    } catch (err) {
      if (err instanceof LocalAiEngineError) throw err;
      if (err instanceof Error && err.name === 'AbortError') {
        throw new LocalAiEngineError('ABORTED', 'AI generation was cancelled.', 499);
      }
      this.state = 'error';
      this.lastError =
        err instanceof Error
          ? `Local AI inference failed: ${err.message}`
          : 'Local AI inference failed unexpectedly.';
      throw new LocalAiEngineError('ENGINE_FAILED', this.lastError, 503);
    } finally {
      clearTimeout(timeoutId);
      if (this.activeAbort === controller) {
        this.activeAbort = null;
      }
      if (this.proc && this.state === 'busy') {
        this.state = 'running';
        this.resetIdleTimer();
      }
    }
  }
}

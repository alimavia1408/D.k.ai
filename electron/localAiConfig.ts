import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export interface ModelPreset {
  id: string;
  name: string;
  filename: string;
  quantization: string;
  approxSizeMb: number;
  expectedSizeBytes: number;
  expectedSha256: string;
  downloadUrl: string;
  recommendedRamGb: number;
  minFreeRamMb: number;
  defaultContextSize: 1024 | 2048 | 4096;
  recommended: boolean;
  languages: string;
  description: string;
  manualDownloadPage: string;
  sourceLabel: string;
}

/**
 * Verified official Qwen 2.5 Instruct GGUF models hosted on Hugging Face (`Qwen/*`).
 * Models are NEVER bundled into the installer and NEVER downloaded without explicit user consent.
 */
export const RECOMMENDED_MODEL_PRESETS: ModelPreset[] = [
  {
    id: 'qwen2.5-1.5b-instruct-q4_k_m',
    name: 'Qwen 2.5 1.5B Instruct (Q4_K_M)',
    filename: 'qwen2.5-1.5b-instruct-q4_k_m.gguf',
    quantization: 'Q4_K_M (4-bit)',
    approxSizeMb: 1065,
    expectedSizeBytes: 1_117_320_736,
    expectedSha256: '6a1a2eb6d15622bf3c96857206351ba97e1af16c30d7a74ee38970e434e9407e',
    downloadUrl:
      'https://huggingface.co/Qwen/Qwen2.5-1.5B-Instruct-GGUF/resolve/main/qwen2.5-1.5b-instruct-q4_k_m.gguf',
    recommendedRamGb: 8,
    minFreeRamMb: 1650,
    defaultContextSize: 2048,
    recommended: true,
    languages: 'English + Urdu (good multilingual instruction following)',
    description:
      'Best balance of speed, Urdu/English quality, and low memory usage for 8GB RAM Windows laptops.',
    manualDownloadPage: 'https://huggingface.co/Qwen/Qwen2.5-1.5B-Instruct-GGUF',
    sourceLabel: 'Official Qwen Repository (Hugging Face)',
  },
  {
    id: 'qwen2.5-0.5b-instruct-q4_k_m',
    name: 'Qwen 2.5 0.5B Instruct (Q4_K_M)',
    filename: 'qwen2.5-0.5b-instruct-q4_k_m.gguf',
    quantization: 'Q4_K_M (4-bit)',
    approxSizeMb: 469,
    expectedSizeBytes: 491_400_032,
    expectedSha256: '74a4da8c9fdbcd15bd1f6d01d621410d31c6fc00986f5eb687824e7b93d7a9db',
    downloadUrl:
      'https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct-GGUF/resolve/main/qwen2.5-0.5b-instruct-q4_k_m.gguf',
    recommendedRamGb: 4,
    minFreeRamMb: 900,
    defaultContextSize: 2048,
    recommended: false,
    languages: 'English + basic Urdu',
    description: 'Ultra-lightweight fallback for older computers with tight free RAM.',
    manualDownloadPage: 'https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct-GGUF',
    sourceLabel: 'Official Qwen Repository (Hugging Face)',
  },
  {
    id: 'qwen2.5-3b-instruct-q4_k_m',
    name: 'Qwen 2.5 3B Instruct (Q4_K_M)',
    filename: 'qwen2.5-3b-instruct-q4_k_m.gguf',
    quantization: 'Q4_K_M (4-bit)',
    approxSizeMb: 1840,
    expectedSizeBytes: 1_929_903_264,
    expectedSha256: '626b4a6678b86442240e33df819e00132d3ba7dddfe1cdc4fbb18e0a9615c62d',
    downloadUrl:
      'https://huggingface.co/Qwen/Qwen2.5-3B-Instruct-GGUF/resolve/main/qwen2.5-3b-instruct-q4_k_m.gguf',
    recommendedRamGb: 16,
    minFreeRamMb: 2900,
    defaultContextSize: 2048,
    recommended: false,
    languages: 'English + strong Urdu',
    description: 'Higher reasoning quality for desktops/laptops with 12GB–16GB RAM.',
    manualDownloadPage: 'https://huggingface.co/Qwen/Qwen2.5-3B-Instruct-GGUF',
    sourceLabel: 'Official Qwen Repository (Hugging Face)',
  },
];

export function findModelPresetById(id: string): ModelPreset | undefined {
  return RECOMMENDED_MODEL_PRESETS.find((p) => p.id === id);
}

/**
 * Engine selection modes:
 * - 'auto': Prefer built-in llama.cpp or running local Qwen API (127.0.0.1:2414),
 *           and fall back to a server-configured Online AI provider only when explicitly allowed.
 * - 'local': Built-in managed llama.cpp engine only (100% offline).
 * - 'external_api': Existing loopback OpenAI-compatible local Qwen API only (127.0.0.1:2414, 100% offline).
 * - 'online': Server-configured Online AI provider only (requires explicit owner consent toggle).
 * - 'llama_cpp': Backward-compatible alias for 'local'.
 */
export type LocalAiEngineMode = 'auto' | 'local' | 'external_api' | 'online' | 'llama_cpp';

export const DEFAULT_LOCAL_API_URL = 'http://127.0.0.1:2414/v1/chat/completions';
export const DEFAULT_LOCAL_API_MODEL =
  'bartowski/Qwen2.5.1-Coder-1.5B-Instruct-GGUF:Q4_K_M';

const ALLOWED_LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '::1', '[::1]']);

export interface LocalAiSettings {
  enabled: boolean;
  engineMode: LocalAiEngineMode;
  autoStartOnLaunch: boolean;
  allowOnlineAi: boolean;
  setupDismissed: boolean;
  localApiUrl: string;
  localApiModel: string;
  llamaServerPath: string;
  modelPath: string;
  modelSha256: string;
  modelDisplayName: string;
  contextSize: 1024 | 2048 | 4096;
  threads: number;
  batchSize: 128 | 256 | 512;
  maxTokens: number;
  temperature: number;
  idleUnloadMinutes: number;
  minFreeRamMb: number;
  gpuLayers: number;
}

export interface OnlineProviderConfig {
  configured: boolean;
  url: string;
  model: string;
  apiKey: string;
  providerLabel: string;
}

/**
 * Reads optional Online AI provider configuration strictly from server-side environment
 * variables. API keys are NEVER exposed to the renderer UI or persisted in SQLite.
 */
export function getOnlineProviderConfigFromEnv(): OnlineProviderConfig {
  const rawUrl = (process.env.DUKAANAI_ONLINE_AI_URL || '').trim();
  const model = (process.env.DUKAANAI_ONLINE_AI_MODEL || '').trim();
  const apiKey = (process.env.DUKAANAI_ONLINE_AI_API_KEY || '').trim();
  if (!rawUrl || !model || !apiKey) {
    return {
      configured: false,
      url: '',
      model: '',
      apiKey: '',
      providerLabel: 'Not configured',
    };
  }
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:' || parsed.username || parsed.password) {
      return {
        configured: false,
        url: '',
        model: '',
        apiKey: '',
        providerLabel: 'Invalid URL (HTTPS required)',
      };
    }
    let pathname = parsed.pathname.replace(/\/+$/, '');
    if (!pathname || pathname === '/') {
      pathname = '/v1/chat/completions';
    } else if (pathname === '/v1') {
      pathname = '/v1/chat/completions';
    }
    return {
      configured: true,
      url: `${parsed.protocol}//${parsed.host}${pathname}`,
      model,
      apiKey,
      providerLabel: parsed.host,
    };
  } catch {
    return {
      configured: false,
      url: '',
      model: '',
      apiKey: '',
      providerLabel: 'Invalid URL',
    };
  }
}

/**
 * Validates and normalizes a loopback-only OpenAI-compatible chat completions URL.
 * Rejects non-HTTP schemes, embedded credentials, and non-loopback hosts so shop data
 * never leaves the local computer.
 */
export function normalizeLocalApiUrl(rawUrl: string): {
  valid: boolean;
  url: string;
  modelsUrl: string;
  origin: string;
  error?: string;
} {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) {
    return { valid: false, url: '', modelsUrl: '', origin: '', error: 'Local API URL is empty.' };
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return {
      valid: false,
      url: '',
      modelsUrl: '',
      origin: '',
      error: 'Local API URL is not a valid URL.',
    };
  }
  if (parsed.protocol !== 'http:') {
    return {
      valid: false,
      url: '',
      modelsUrl: '',
      origin: '',
      error: 'Local API URL must use http:// on loopback (127.0.0.1 or localhost).',
    };
  }
  if (parsed.username || parsed.password) {
    return {
      valid: false,
      url: '',
      modelsUrl: '',
      origin: '',
      error: 'Credentials are not allowed in the local API URL.',
    };
  }
  const hostname = parsed.hostname.toLowerCase();
  if (!ALLOWED_LOOPBACK_HOSTS.has(hostname)) {
    return {
      valid: false,
      url: '',
      modelsUrl: '',
      origin: '',
      error: 'Only local loopback hosts (127.0.0.1 or localhost) are allowed for offline AI.',
    };
  }
  const cleanPort = parsed.port ? Number(parsed.port) : 80;
  if (!Number.isInteger(cleanPort) || cleanPort < 1 || cleanPort > 65535) {
    return {
      valid: false,
      url: '',
      modelsUrl: '',
      origin: '',
      error: 'Local API port is invalid.',
    };
  }

  let pathname = parsed.pathname.replace(/\/+$/, '');
  if (!pathname || pathname === '/') {
    pathname = '/v1/chat/completions';
  } else if (pathname === '/v1') {
    pathname = '/v1/chat/completions';
  }
  const normalizedUrl = `${parsed.protocol}//${parsed.host}${pathname}`;
  const modelsPath = pathname.endsWith('/chat/completions')
    ? `${pathname.slice(0, -'/chat/completions'.length)}/models`
    : '/v1/models';
  const modelsUrl = `${parsed.protocol}//${parsed.host}${modelsPath}`;

  return {
    valid: true,
    url: normalizedUrl,
    modelsUrl,
    origin: parsed.origin,
  };
}

export interface SystemMemoryInfo {
  totalMb: number;
  freeMb: number;
  usedMb: number;
  usedPercent: number;
  cpuCount: number;
  recommendedThreads: number;
  recommendedContext: 1024 | 2048 | 4096;
  isLowMemory: boolean;
  is8GbClass: boolean;
}

export interface DiskSpaceInfo {
  path: string;
  available: boolean;
  totalMb: number;
  freeMb: number;
}

export interface HardwareCompatibilityInfo extends SystemMemoryInfo {
  platform: string;
  arch: string;
  cpuModel: string;
  recommendedPresetId: string;
  gpuBackendDetected: 'none' | 'cuda' | 'vulkan' | 'metal';
  gpuAccelerationSupported: boolean;
  gpuNote: string;
  disk: DiskSpaceInfo;
}

export interface GgufValidationResult {
  valid: boolean;
  error?: string;
  version?: number;
  sizeBytes?: number;
  sizeMb?: number;
  fileName?: string;
  isSymlink?: boolean;
}

const GGUF_MAGIC = Buffer.from('GGUF', 'ascii');
const MIN_GGUF_BYTES = 1024 * 1024; // Reject empty or stub files < 1 MB
const MAX_GGUF_BYTES = 16 * 1024 * 1024 * 1024; // 16 GB safety cap

export function getSystemMemoryInfo(minFreeRamMb = 1650): SystemMemoryInfo {
  const totalMb = Math.round(os.totalmem() / (1024 * 1024));
  const freeMb = Math.round(os.freemem() / (1024 * 1024));
  const usedMb = Math.max(0, totalMb - freeMb);
  const usedPercent = totalMb > 0 ? Math.round((usedMb / totalMb) * 100) : 0;
  const cpuCount = Math.max(1, os.cpus()?.length || 2);
  // Leave at least half the CPU cores free so POS billing & barcode scanning never stutter
  const recommendedThreads = Math.max(1, Math.min(4, Math.floor(cpuCount / 2) || 1));
  const is8GbClass = totalMb <= 9216;
  const recommendedContext: 1024 | 2048 | 4096 =
    totalMb <= 5120 ? 1024 : 2048;

  return {
    totalMb,
    freeMb,
    usedMb,
    usedPercent,
    cpuCount,
    recommendedThreads,
    recommendedContext,
    isLowMemory: freeMb < minFreeRamMb,
    is8GbClass,
  };
}

/**
 * Queries real available disk space for the target directory via Node 22 `fs.statfsSync`.
 */
export function getDiskSpaceInfo(targetDir: string): DiskSpaceInfo {
  const resolved = targetDir ? path.resolve(targetDir) : os.tmpdir();
  let probePath = resolved;
  while (!fs.existsSync(probePath)) {
    const parent = path.dirname(probePath);
    if (parent === probePath) break;
    probePath = parent;
  }
  try {
    const stat = fs.statfsSync(probePath);
    const totalBytes = Number(stat.blocks) * Number(stat.bsize);
    const freeBytes = Number(stat.bavail) * Number(stat.bsize);
    return {
      path: resolved,
      available: Number.isFinite(freeBytes) && freeBytes >= 0,
      totalMb: Math.max(0, Math.round(totalBytes / (1024 * 1024))),
      freeMb: Math.max(0, Math.round(freeBytes / (1024 * 1024))),
    };
  } catch {
    return {
      path: resolved,
      available: false,
      totalMb: 0,
      freeMb: 0,
    };
  }
}

/**
 * Detects whether the installed llama.cpp runtime includes optional GPU acceleration libraries.
 * Conservatively defaults to CPU mode (`none`) when unsure so older Windows PCs never crash.
 */
export function detectHardwareCompatibility(options: {
  modelsDir: string;
  enginePath: string | null;
  minFreeRamMb?: number;
}): HardwareCompatibilityInfo {
  const mem = getSystemMemoryInfo(options.minFreeRamMb);
  const disk = getDiskSpaceInfo(options.modelsDir);
  const cpus = os.cpus() || [];
  const cpuModel = cpus[0]?.model?.trim() || 'Unknown CPU';

  let gpuBackendDetected: HardwareCompatibilityInfo['gpuBackendDetected'] = 'none';
  let gpuNote = 'CPU mode active (safest default for all Windows 10/11 PCs).';

  if (process.platform === 'darwin' && process.arch === 'arm64' && options.enginePath) {
    gpuBackendDetected = 'metal';
    gpuNote = 'Apple Silicon Metal acceleration available.';
  } else if (options.enginePath) {
    const binDir = path.dirname(options.enginePath);
    try {
      const files = fs.readdirSync(binDir).map((f) => f.toLowerCase());
      const hasCuda = files.some((f) => f.includes('ggml-cuda') || f.includes('cublas'));
      const hasVulkan = files.some((f) => f.includes('ggml-vulkan') || f.includes('vulkan-1'));
      if (hasCuda) {
        gpuBackendDetected = 'cuda';
        gpuNote = 'NVIDIA CUDA libraries detected alongside llama-server. Offload is optional.';
      } else if (hasVulkan) {
        gpuBackendDetected = 'vulkan';
        gpuNote = 'Vulkan GPU libraries detected alongside llama-server. Offload is optional.';
      }
    } catch {
      // Keep conservative CPU default
    }
  }

  const recommendedPresetId =
    mem.totalMb <= 5120
      ? 'qwen2.5-0.5b-instruct-q4_k_m'
      : mem.totalMb >= 14000
        ? 'qwen2.5-3b-instruct-q4_k_m'
        : 'qwen2.5-1.5b-instruct-q4_k_m';

  return {
    ...mem,
    platform: process.platform,
    arch: process.arch,
    cpuModel,
    recommendedPresetId,
    gpuBackendDetected,
    gpuAccelerationSupported: gpuBackendDetected !== 'none',
    gpuNote,
    disk,
  };
}

export function getDefaultLocalAiSettings(): LocalAiSettings {
  const mem = getSystemMemoryInfo();
  return {
    enabled: true,
    engineMode: 'auto',
    autoStartOnLaunch: true,
    allowOnlineAi: false,
    setupDismissed: false,
    localApiUrl: DEFAULT_LOCAL_API_URL,
    localApiModel: DEFAULT_LOCAL_API_MODEL,
    llamaServerPath: '',
    modelPath: '',
    modelSha256: '',
    modelDisplayName: DEFAULT_LOCAL_API_MODEL,
    contextSize: mem.recommendedContext,
    threads: mem.recommendedThreads,
    batchSize: 256,
    maxTokens: 512,
    temperature: 0.35,
    idleUnloadMinutes: 5,
    minFreeRamMb: 1650,
    gpuLayers: 0,
  };
}

export function normalizeEngineMode(mode: LocalAiEngineMode): 'auto' | 'local' | 'external_api' | 'online' {
  if (mode === 'llama_cpp' || mode === 'local') return 'local';
  if (mode === 'external_api') return 'external_api';
  if (mode === 'online') return 'online';
  return 'auto';
}

export function sanitizeLocalAiSettings(
  input: Partial<LocalAiSettings> | null | undefined,
  base?: LocalAiSettings
): LocalAiSettings {
  const fallback = base ?? getDefaultLocalAiSettings();
  const allowedCtx = new Set([1024, 2048, 4096]);
  const allowedBatch = new Set([128, 256, 512]);

  const rawCtx = Number(input?.contextSize ?? fallback.contextSize);
  const contextSize = (allowedCtx.has(rawCtx) ? rawCtx : fallback.contextSize) as
    | 1024
    | 2048
    | 4096;

  const rawBatch = Number(input?.batchSize ?? fallback.batchSize);
  const batchSize = (allowedBatch.has(rawBatch) ? rawBatch : fallback.batchSize) as
    | 128
    | 256
    | 512;

  const maxCpu = Math.max(1, os.cpus()?.length || 4);
  const threads = Math.max(1, Math.min(Math.min(12, maxCpu), Math.round(Number(input?.threads ?? fallback.threads) || 1)));
  const maxTokens = Math.max(128, Math.min(1024, Math.round(Number(input?.maxTokens ?? fallback.maxTokens) || 512)));
  const temperature = Math.max(0, Math.min(1.2, Number(input?.temperature ?? fallback.temperature)));
  const rawIdle = Number(input?.idleUnloadMinutes ?? fallback.idleUnloadMinutes);
  const idleUnloadMinutes = Math.max(
    1,
    Math.min(60, Math.round(Number.isFinite(rawIdle) ? rawIdle : fallback.idleUnloadMinutes))
  );
  const minFreeRamMb = Math.max(
    512,
    Math.min(16384, Math.round(Number(input?.minFreeRamMb ?? fallback.minFreeRamMb) || 1650))
  );
  const gpuLayers = Math.max(0, Math.min(99, Math.round(Number(input?.gpuLayers ?? fallback.gpuLayers) || 0)));

  const cleanPath = (val: unknown, fb: string): string => {
    if (typeof val !== 'string') return fb;
    const trimmed = val.trim();
    if (!trimmed) return '';
    if (trimmed.length > 512 || trimmed.includes('\0')) return fb;
    return trimmed;
  };

  const cleanSha = (val: unknown, fb: string): string => {
    if (typeof val !== 'string') return fb;
    const trimmed = val.trim().toLowerCase();
    if (!trimmed) return '';
    return /^[a-f0-9]{64}$/.test(trimmed) ? trimmed : fb;
  };

  const allowedModes = new Set<LocalAiEngineMode>([
    'auto',
    'local',
    'external_api',
    'online',
    'llama_cpp',
  ]);
  const engineMode: LocalAiEngineMode =
    typeof input?.engineMode === 'string' && allowedModes.has(input.engineMode as LocalAiEngineMode)
      ? (input.engineMode as LocalAiEngineMode)
      : fallback.engineMode;

  let localApiUrl = fallback.localApiUrl;
  if (typeof input?.localApiUrl === 'string') {
    const trimmed = input.localApiUrl.trim();
    if (trimmed) {
      const check = normalizeLocalApiUrl(trimmed);
      if (check.valid) {
        localApiUrl = check.url;
      }
    }
  }

  const localApiModel =
    typeof input?.localApiModel === 'string' && input.localApiModel.trim()
      ? input.localApiModel.trim().replace(/[\r\n\0]/g, '').slice(0, 180)
      : fallback.localApiModel;

  return {
    enabled: typeof input?.enabled === 'boolean' ? input.enabled : fallback.enabled,
    engineMode,
    autoStartOnLaunch:
      typeof input?.autoStartOnLaunch === 'boolean'
        ? input.autoStartOnLaunch
        : fallback.autoStartOnLaunch,
    allowOnlineAi:
      typeof input?.allowOnlineAi === 'boolean' ? input.allowOnlineAi : fallback.allowOnlineAi,
    setupDismissed:
      typeof input?.setupDismissed === 'boolean' ? input.setupDismissed : fallback.setupDismissed,
    localApiUrl,
    localApiModel,
    llamaServerPath: cleanPath(input?.llamaServerPath, fallback.llamaServerPath),
    modelPath: cleanPath(input?.modelPath, fallback.modelPath),
    modelSha256: cleanSha(input?.modelSha256, fallback.modelSha256),
    modelDisplayName:
      typeof input?.modelDisplayName === 'string' && input.modelDisplayName.trim()
        ? input.modelDisplayName.trim().slice(0, 120)
        : fallback.modelDisplayName,
    contextSize,
    threads,
    batchSize,
    maxTokens,
    temperature: Number.isFinite(temperature) ? Number(temperature.toFixed(2)) : 0.35,
    idleUnloadMinutes,
    minFreeRamMb,
    gpuLayers,
  };
}

/**
 * Validates that a candidate local model path points to a real, readable GGUF v2/v3 file
 * (never a directory, symlink escape, or empty/corrupt file).
 */
export function validateGgufFile(filePath: string): GgufValidationResult {
  if (!filePath || typeof filePath !== 'string') {
    return { valid: false, error: 'No model file path configured.' };
  }
  const resolved = path.resolve(filePath);
  if (path.extname(resolved).toLowerCase() !== '.gguf') {
    return { valid: false, error: 'Model file must have a .gguf extension.' };
  }
  let lstat: fs.Stats;
  try {
    lstat = fs.lstatSync(resolved);
  } catch {
    return { valid: false, error: 'Model file does not exist or cannot be read.' };
  }
  if (lstat.isSymbolicLink()) {
    return { valid: false, isSymlink: true, error: 'Symbolic links are rejected for model security.' };
  }
  if (!lstat.isFile()) {
    return { valid: false, error: 'Selected model path is not a regular file.' };
  }
  if (lstat.size < MIN_GGUF_BYTES) {
    return {
      valid: false,
      sizeBytes: lstat.size,
      error: 'Model file is too small to be a valid quantized GGUF model.',
    };
  }
  if (lstat.size > MAX_GGUF_BYTES) {
    return {
      valid: false,
      sizeBytes: lstat.size,
      error: 'Model file exceeds the 16 GB desktop safety limit.',
    };
  }

  let fd: number | null = null;
  try {
    fd = fs.openSync(resolved, 'r');
    const header = Buffer.alloc(8);
    const bytesRead = fs.readSync(fd, header, 0, 8, 0);
    if (bytesRead < 8 || !header.subarray(0, 4).equals(GGUF_MAGIC)) {
      return { valid: false, error: 'File does not start with a valid GGUF header signature.' };
    }
    const version = header.readUInt32LE(4);
    if (version < 2 || version > 3) {
      return {
        valid: false,
        version,
        error: `Unsupported GGUF format version (${version}). Use GGUF v2 or v3.`,
      };
    }
    return {
      valid: true,
      version,
      sizeBytes: lstat.size,
      sizeMb: Math.round(lstat.size / (1024 * 1024)),
      fileName: path.basename(resolved),
    };
  } catch (err) {
    return {
      valid: false,
      error: err instanceof Error ? err.message : 'Unable to inspect GGUF file header.',
    };
  } finally {
    if (fd !== null) {
      try {
        fs.closeSync(fd);
      } catch {
        // Ignore close errors
      }
    }
  }
}

/**
 * Estimates whether current free system RAM can safely run the model without starving Windows or POS.
 */
export function checkRamSafetyForModel(
  mem: SystemMemoryInfo,
  settings: LocalAiSettings,
  modelSizeBytes?: number
): { ok: boolean; requiredMb: number; availableMb: number; reason?: string } {
  const modelMb = modelSizeBytes ? Math.round(modelSizeBytes / (1024 * 1024)) : 1065;
  // KV cache + llama.cpp compute buffers estimate for Q4 0.5B–3B class models
  const kvOverheadMb = Math.round((settings.contextSize / 1024) * 140 + 280);
  const posHeadroomMb = 450; // Keep POS, SQLite, and Electron UI responsive
  const estimatedNeeded = Math.max(settings.minFreeRamMb, Math.round(modelMb * 1.15 + kvOverheadMb + posHeadroomMb));

  if (mem.freeMb < estimatedNeeded) {
    return {
      ok: false,
      requiredMb: estimatedNeeded,
      availableMb: mem.freeMb,
      reason: `Insufficient free RAM for safe AI inference (${mem.freeMb} MB free, ~${estimatedNeeded} MB recommended to keep POS responsive). Close unused apps, lower context size to 1024, or use Qwen 2.5 0.5B Q4.`,
    };
  }
  return {
    ok: true,
    requiredMb: estimatedNeeded,
    availableMb: mem.freeMb,
  };
}

/**
 * Computes SHA-256 of a GGUF file via streaming so RAM usage stays near zero.
 */
export function computeFileSha256(filePath: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha256');
    const stream = fs.createReadStream(path.resolve(filePath));
    stream.on('data', (chunk) => hash.update(chunk));
    stream.on('error', reject);
    stream.on('end', () => resolve(hash.digest('hex')));
  });
}

/**
 * Builds strict spawn argument array for llama.cpp `llama-server` (zero shell interpolation).
 * Bound strictly to loopback 127.0.0.1 with 1 slot, mmap enabled, no mlock, and no built-in web UI.
 */
export function buildLlamaServerArgs(settings: LocalAiSettings, port: number): string[] {
  if (!Number.isInteger(port) || port < 1024 || port > 65535) {
    throw new Error('Invalid local AI loopback port.');
  }
  const args = [
    '-m',
    path.resolve(settings.modelPath),
    '--host',
    '127.0.0.1',
    '--port',
    String(port),
    '-c',
    String(settings.contextSize),
    '-t',
    String(settings.threads),
    '-b',
    String(settings.batchSize),
    '-np',
    '1',
    '-ngl',
    String(settings.gpuLayers),
    '--no-webui',
    '--log-disable',
  ];
  return args;
}

/**
 * Validates that a candidate llama-server executable exists, is a regular file, and matches expected names.
 */
export function isValidLlamaServerExecutable(binaryPath: string): boolean {
  if (!binaryPath || typeof binaryPath !== 'string') return false;
  const resolved = path.resolve(binaryPath);
  const base = path.basename(resolved).toLowerCase();
  if (!base.startsWith('llama-server') && !base.startsWith('llama_server')) {
    return false;
  }
  try {
    const stat = fs.lstatSync(resolved);
    if (stat.isSymbolicLink() || !stat.isFile()) return false;
    return true;
  } catch {
    return false;
  }
}

/**
 * Searches common local installation folders and PATH for `llama-server` / `llama-server.exe`.
 */
export function discoverLlamaServerBinary(
  configuredPath: string,
  extraSearchDirs: string[] = []
): string | null {
  if (configuredPath && isValidLlamaServerExecutable(configuredPath)) {
    return path.resolve(configuredPath);
  }
  const binaryNames =
    process.platform === 'win32' ? ['llama-server.exe', 'llama-server'] : ['llama-server'];
  const pathDirs = (process.env.PATH || '').split(path.delimiter).filter(Boolean);
  const searchDirs = [...extraSearchDirs, ...pathDirs];

  for (const dir of searchDirs) {
    for (const name of binaryNames) {
      const candidate = path.join(dir, name);
      if (isValidLlamaServerExecutable(candidate)) {
        return path.resolve(candidate);
      }
    }
  }
  return null;
}

/**
 * Scans configured models directories for compatible `.gguf` files (read-only discovery).
 */
export function discoverLocalModels(searchDirs: string[]): Array<{
  path: string;
  fileName: string;
  sizeMb: number;
  valid: boolean;
}> {
  const found: Array<{ path: string; fileName: string; sizeMb: number; valid: boolean }> = [];
  const seen = new Set<string>();
  for (const dir of searchDirs) {
    try {
      if (!dir || !fs.existsSync(dir)) continue;
      const entries = fs.readdirSync(dir, { withFileTypes: true });
      for (const entry of entries) {
        if (!entry.isFile() || !entry.name.toLowerCase().endsWith('.gguf')) continue;
        const full = path.resolve(dir, entry.name);
        if (seen.has(full)) continue;
        seen.add(full);
        const check = validateGgufFile(full);
        found.push({
          path: full,
          fileName: entry.name,
          sizeMb: check.sizeMb ?? 0,
          valid: check.valid,
        });
      }
    } catch {
      // Skip unreadable directories
    }
  }
  return found.sort((a, b) => a.fileName.localeCompare(b.fileName));
}

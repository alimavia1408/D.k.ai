import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import {
  buildLlamaServerArgs,
  checkRamSafetyForModel,
  computeFileSha256,
  detectHardwareCompatibility,
  discoverLlamaServerBinary,
  discoverLocalModels,
  findModelPresetById,
  getDefaultLocalAiSettings,
  getOnlineProviderConfigFromEnv,
  getSystemMemoryInfo,
  normalizeEngineMode,
  normalizeLocalApiUrl,
  RECOMMENDED_MODEL_PRESETS,
  sanitizeLocalAiSettings,
  validateGgufFile,
  type HardwareCompatibilityInfo,
  type LocalAiEngineMode,
  type LocalAiSettings,
  type ModelPreset,
  type SystemMemoryInfo,
} from './localAiConfig';
import { ModelDownloader, type ModelDownloadProgress } from './modelDownloader';
import type { DukaanSqliteStore } from './sqliteStore';

export type LocalAiEngineState =
  | 'unconfigured'
  | 'engine_missing'
  | 'model_missing'
  | 'ready_unloaded'
  | 'loading'
  | 'running'
  | 'connected_api'
  | 'connected_online'
  | 'busy'
  | 'low_memory'
  | 'error';

export type LocalAiActiveBackend = 'llama.cpp' | 'external_api' | 'online_api' | 'none';

export interface EngineLogEntry {
  id: number;
  timestampIso: string;
  level: 'info' | 'warn' | 'error' | 'lifecycle';
  message: string;
}

export interface LocalAiStatusSnapshot {
  state: LocalAiEngineState;
  activeBackend: LocalAiActiveBackend;
  ready: boolean;
  running: boolean;
  busy: boolean;
  engineAvailable: boolean;
  engineName: string;
  modelValid: boolean;
  modelName: string;
  modelSizeMb: number;
  modelIntegrity: 'verified' | 'unverified' | 'mismatch' | 'missing';
  needsModelSetup: boolean;
  modelsDir: string;
  externalApiConnected: boolean;
  externalApiUrl: string;
  externalApiModel: string;
  externalApiModels: string[];
  externalApiLastCheckedIso: string;
  externalApiError: string;
  onlineProvider: {
    configured: boolean;
    allowed: boolean;
    providerLabel: string;
    model: string;
  };
  download: ModelDownloadProgress;
  hardware: HardwareCompatibilityInfo;
  restartCount: number;
  lastError: string;
  lastLoadMs: number;
  lastInferenceMs: number;
  lastTokensPerSec: number;
  idleUnloadAtIso: string;
  memory: SystemMemoryInfo;
  settingsSummary: {
    enabled: boolean;
    engineMode: LocalAiEngineMode;
    autoStartOnLaunch: boolean;
    allowOnlineAi: boolean;
    setupDismissed: boolean;
    localApiUrl: string;
    localApiModel: string;
    contextSize: number;
    threads: number;
    batchSize: number;
    maxTokens: number;
    idleUnloadMinutes: number;
    minFreeRamMb: number;
    gpuLayers: number;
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
  engine: 'llama.cpp' | 'local_openai_api' | 'online_api';
}

export class LocalAiEngineError extends Error {
  code:
    | 'DISABLED'
    | 'ENGINE_MISSING'
    | 'MODEL_MISSING'
    | 'MODEL_INVALID'
    | 'MODEL_TAMPERED'
    | 'INSUFFICIENT_RAM'
    | 'ONLINE_NOT_CONFIGURED'
    | 'ONLINE_CONSENT_REQUIRED'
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
const MAX_LOGS = 140;
const MAX_AUTO_RESTARTS = 3;
const RESTART_BACKOFF_MS = [2000, 5000, 10000];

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
 * Manages the integrated `llama.cpp` (`llama-server`) child process, verified GGUF model
 * downloader, existing loopback Local Qwen API (`127.0.0.1:2414`), and optional
 * server-side configured Online AI provider (strictly opt-in with owner consent).
 *
 * - Runs inference in a separate isolated subprocess so Electron UI & POS never block.
 * - Monitors available RAM & disk space to protect 8GB RAM Windows laptops.
 * - Auto-starts on app launch when configured & safe; auto-restarts up to 3x on unexpected crash.
 * - Auto-unloads after idle timeout to reclaim RAM (or keeps ready if owner chooses long timeout).
 * - Zero fake/stub replies; zero API keys in renderer or SQLite.
 */
export class LlamaEngineManager {
  private store: DukaanSqliteStore;
  private extraBinDirs: string[];
  private extraModelDirs: string[];
  private modelsDir: string;
  private downloader: ModelDownloader;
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
  private activeBackend: LocalAiActiveBackend = 'none';
  private externalApiConnected = false;
  private externalApiModels: string[] = [];
  private externalApiLastCheckedMs = 0;
  private externalApiLastCheckedIso = '';
  private externalApiError = '';
  private intentionalStop = false;
  private shuttingDown = false;
  private restartCount = 0;
  private restartTimer: ReturnType<typeof setTimeout> | null = null;
  private healthyResetTimer: ReturnType<typeof setTimeout> | null = null;
  private logs: EngineLogEntry[] = [];
  private nextLogId = 1;

  constructor(options: {
    store: DukaanSqliteStore;
    extraBinDirs?: string[];
    extraModelDirs?: string[];
    allowLoopbackDownloadForTest?: boolean;
  }) {
    this.store = options.store;
    this.extraBinDirs = options.extraBinDirs ?? [];
    this.extraModelDirs = options.extraModelDirs ?? [];
    this.modelsDir = path.resolve(
      this.extraModelDirs[0] || path.join(process.cwd(), '.dukaanai-data', 'ai', 'models')
    );
    fs.mkdirSync(this.modelsDir, { recursive: true });
    this.downloader = new ModelDownloader({
      modelsDir: this.modelsDir,
      allowLoopbackForTest: options.allowLoopbackDownloadForTest,
      onLog: (level, msg) => this.addLog(level, msg),
      onComplete: ({ preset, filePath, sha256 }) => {
        const current = this.getSettings();
        const hw = detectHardwareCompatibility({
          modelsDir: this.modelsDir,
          enginePath: this.getResolvedEnginePath(current),
          minFreeRamMb: current.minFreeRamMb,
        });
        const nextSettings: LocalAiSettings = {
          ...current,
          modelPath: filePath,
          modelSha256: sha256,
          modelDisplayName: preset.name,
          contextSize: hw.recommendedContext,
          threads: hw.recommendedThreads,
          minFreeRamMb: preset.minFreeRamMb,
          setupDismissed: true,
        };
        this.store.setMeta(META_SETTINGS_KEY, nextSettings);
        this.lastError = '';
        this.addLog(
          'lifecycle',
          `Model activated: ${preset.name} (ctx=${nextSettings.contextSize}, threads=${nextSettings.threads}).`
        );
        if (
          nextSettings.enabled &&
          nextSettings.autoStartOnLaunch &&
          normalizeEngineMode(nextSettings.engineMode) !== 'external_api' &&
          normalizeEngineMode(nextSettings.engineMode) !== 'online' &&
          this.getResolvedEnginePath(nextSettings)
        ) {
          void this.ensureLoaded().catch((err) => {
            this.addLog(
              'warn',
              `Model installed, but auto-start skipped: ${err instanceof Error ? err.message : 'unknown error'}`
            );
          });
        }
      },
    });
    this.addLog('lifecycle', 'DukaanAI Engine Manager initialized.');
  }

  addLog(level: EngineLogEntry['level'], message: string): void {
    const clean = String(message || '').trim().slice(0, 600);
    if (!clean) return;
    this.logs.push({
      id: this.nextLogId++,
      timestampIso: new Date().toISOString(),
      level,
      message: clean,
    });
    if (this.logs.length > MAX_LOGS) {
      this.logs.splice(0, this.logs.length - MAX_LOGS);
    }
  }

  getLogs(): EngineLogEntry[] {
    return [...this.logs];
  }

  clearLogs(): void {
    this.logs = [];
    this.addLog('info', 'Engine logs cleared by owner.');
  }

  getModelsDir(): string {
    return this.modelsDir;
  }

  getDownloadProgress(): ModelDownloadProgress {
    return this.downloader.getProgress();
  }

  async startModelDownload(presetId: string): Promise<ModelDownloadProgress> {
    const preset = findModelPresetById(presetId);
    if (!preset) {
      throw new LocalAiEngineError('MODEL_INVALID', `Unknown model preset "${presetId}".`, 400);
    }
    return this.downloader.startDownload(preset);
  }

  cancelModelDownload(deletePartial = false): ModelDownloadProgress {
    return this.downloader.cancel(deletePartial);
  }

  async deleteInstalledModel(targetPath?: string): Promise<{ deleted: boolean; filePath: string }> {
    const settings = this.getSettings();
    const resolvedTarget = path.resolve(targetPath || settings.modelPath || '');
    if (!resolvedTarget || !resolvedTarget.endsWith('.gguf')) {
      throw new LocalAiEngineError('MODEL_INVALID', 'No valid model file specified to remove.', 400);
    }
    // Only allow deleting files strictly inside the persistent models directory for safety
    const inModelsDir = resolvedTarget.startsWith(this.modelsDir + path.sep);
    if (!inModelsDir) {
      throw new LocalAiEngineError(
        'MODEL_INVALID',
        'For safety, only models inside the DukaanAI app models folder can be deleted from here.',
        400
      );
    }
    if (this.proc && path.resolve(settings.modelPath || '') === resolvedTarget) {
      await this.unload('Stopped engine before removing model file.');
    }
    if (fs.existsSync(resolvedTarget)) {
      fs.unlinkSync(resolvedTarget);
      this.addLog('warn', `Deleted local model file: ${path.basename(resolvedTarget)}.`);
    }
    if (path.resolve(settings.modelPath || '') === resolvedTarget) {
      this.store.setMeta(META_SETTINGS_KEY, {
        ...settings,
        modelPath: '',
        modelSha256: '',
      });
    }
    return { deleted: true, filePath: resolvedTarget };
  }

  getSettings(): LocalAiSettings {
    const saved = this.store.getMeta<Partial<LocalAiSettings> | null>(META_SETTINGS_KEY, null);
    return sanitizeLocalAiSettings(saved, getDefaultLocalAiSettings());
  }

  updateSettings(partial: Partial<LocalAiSettings>): LocalAiSettings {
    const current = this.getSettings();
    if (typeof partial.localApiUrl === 'string' && partial.localApiUrl.trim()) {
      const check = normalizeLocalApiUrl(partial.localApiUrl);
      if (!check.valid) {
        throw new LocalAiEngineError(
          'ENGINE_FAILED',
          check.error || 'Invalid local API endpoint URL.',
          400
        );
      }
    }
    const next = sanitizeLocalAiSettings(partial, current);
    this.store.setMeta(META_SETTINGS_KEY, next);
    this.lastError = '';
    if (
      current.localApiUrl !== next.localApiUrl ||
      current.localApiModel !== next.localApiModel ||
      current.engineMode !== next.engineMode
    ) {
      this.externalApiLastCheckedMs = 0;
      this.externalApiError = '';
      if (current.localApiUrl !== next.localApiUrl) {
        this.externalApiConnected = false;
        this.externalApiModels = [];
      }
    }
    const nextNormMode = normalizeEngineMode(next.engineMode);
    const needsReload =
      current.llamaServerPath !== next.llamaServerPath ||
      current.modelPath !== next.modelPath ||
      current.contextSize !== next.contextSize ||
      current.threads !== next.threads ||
      current.batchSize !== next.batchSize ||
      current.gpuLayers !== next.gpuLayers ||
      nextNormMode === 'external_api' ||
      nextNormMode === 'online' ||
      !next.enabled;
    if (needsReload && this.proc) {
      void this.unload('Settings updated — unloaded local model to apply changes cleanly.');
    }
    this.addLog(
      'info',
      `Updated AI settings (mode=${next.engineMode}, ctx=${next.contextSize}, threads=${next.threads}, autoStart=${next.autoStartOnLaunch}, allowOnline=${next.allowOnlineAi}).`
    );
    return next;
  }

  getPresets(): ModelPreset[] {
    return RECOMMENDED_MODEL_PRESETS;
  }

  getDiscoveredModels() {
    return discoverLocalModels(this.extraModelDirs);
  }

  getResolvedEnginePath(settings = this.getSettings()): string | null {
    return discoverLlamaServerBinary(settings.llamaServerPath, this.extraBinDirs);
  }

  getHardwareInfo(settings = this.getSettings()): HardwareCompatibilityInfo {
    return detectHardwareCompatibility({
      modelsDir: this.modelsDir,
      enginePath: this.getResolvedEnginePath(settings),
      minFreeRamMb: settings.minFreeRamMb,
    });
  }

  /**
   * Automatic startup routine invoked after Electron main window loads (non-blocking).
   * - Probes local Qwen API (`127.0.0.1:2414`).
   * - Auto-selects a valid `.gguf` file found in persistent models directory if none configured.
   * - Auto-starts built-in `llama-server` when safe and enabled.
   */
  async initializeOnLaunch(): Promise<void> {
    this.shuttingDown = false;
    const settings = this.getSettings();
    if (!settings.enabled) {
      this.addLog('lifecycle', 'AI engine disabled in settings — skipping auto-start.');
      return;
    }

    // 1. Auto-discover an already installed valid GGUF model if none pinned yet
    if (!settings.modelPath || !validateGgufFile(settings.modelPath).valid) {
      const validFound = this.getDiscoveredModels().find((m) => m.valid);
      if (validFound) {
        const next: LocalAiSettings = {
          ...settings,
          modelPath: validFound.path,
          modelDisplayName: validFound.fileName,
          modelSha256: settings.modelPath === validFound.path ? settings.modelSha256 : '',
        };
        this.store.setMeta(META_SETTINGS_KEY, next);
        this.addLog('lifecycle', `Auto-detected installed model: ${validFound.fileName} (${validFound.sizeMb} MB).`);
      }
    }

    const updated = this.getSettings();
    const normMode = normalizeEngineMode(updated.engineMode);

    // 2. Non-blocking probe for existing loopback Qwen API (127.0.0.1:2414)
    if (normMode === 'auto' || normMode === 'external_api') {
      const probe = await this.probeExternalApi(true);
      if (probe.connected) {
        this.activeBackend = 'external_api';
        this.state = 'connected_api';
        this.addLog('lifecycle', `Auto-connected to Local Qwen API at ${updated.localApiUrl}.`);
        return;
      }
    }

    // 3. Auto-start built-in llama.cpp engine if configured & RAM is safe
    if (!updated.autoStartOnLaunch || normMode === 'external_api' || normMode === 'online') {
      return;
    }
    const enginePath = this.getResolvedEnginePath(updated);
    const modelCheck = updated.modelPath ? validateGgufFile(updated.modelPath) : { valid: false };
    if (!enginePath) {
      this.addLog('info', 'No bundled llama-server binary found yet (auto-start deferred).');
      return;
    }
    if (!modelCheck.valid) {
      this.addLog('info', 'No Qwen GGUF model installed yet — awaiting owner setup consent.');
      return;
    }
    const hw = this.getHardwareInfo(updated);
    if (!checkRamSafetyForModel(hw, updated, modelCheck.sizeBytes).ok) {
      this.addLog(
        'warn',
        `Skipped auto-start because free RAM (${hw.freeMb} MB) is low. POS billing stays protected.`
      );
      return;
    }

    // Auto-tune CPU threads conservatively on first launch if untouched
    this.addLog('lifecycle', `Auto-starting built-in llama.cpp engine with ${path.basename(updated.modelPath)}...`);
    try {
      await this.startLocalEngine();
    } catch (err) {
      this.addLog(
        'warn',
        `Auto-start did not complete: ${err instanceof Error ? err.message : 'unknown error'}`
      );
    }
  }

  /**
   * Non-blocking loopback probe for the existing OpenAI-compatible local Qwen API.
   * Uses a short timeout and brief cache so POS billing is never slowed down.
   */
  async probeExternalApi(force = false): Promise<{
    connected: boolean;
    models: string[];
    error: string;
  }> {
    const settings = this.getSettings();
    const normMode = normalizeEngineMode(settings.engineMode);
    if (!settings.enabled || normMode === 'local' || normMode === 'online') {
      return {
        connected: false,
        models: [],
        error: '',
      };
    }

    const now = Date.now();
    if (!force && this.externalApiLastCheckedMs > 0 && now - this.externalApiLastCheckedMs < 5000) {
      return {
        connected: this.externalApiConnected,
        models: this.externalApiModels,
        error: this.externalApiError,
      };
    }

    const parsed = normalizeLocalApiUrl(settings.localApiUrl);
    if (!parsed.valid) {
      this.externalApiConnected = false;
      this.externalApiModels = [];
      this.externalApiError = parsed.error || 'Invalid local API URL.';
      this.externalApiLastCheckedMs = now;
      this.externalApiLastCheckedIso = new Date(now).toISOString();
      return { connected: false, models: [], error: this.externalApiError };
    }

    try {
      const resp = await fetch(parsed.modelsUrl, {
        method: 'GET',
        signal: AbortSignal.timeout(1200),
      });
      if (resp.ok) {
        const body = (await resp.json().catch(() => ({}))) as {
          data?: Array<{ id?: string }>;
          models?: Array<{ id?: string; name?: string }>;
        };
        const ids: string[] = [];
        if (Array.isArray(body.data)) {
          for (const item of body.data) {
            if (typeof item?.id === 'string' && item.id.trim()) ids.push(item.id.trim());
          }
        } else if (Array.isArray(body.models)) {
          for (const item of body.models) {
            const label = typeof item?.id === 'string' ? item.id : item?.name;
            if (typeof label === 'string' && label.trim()) ids.push(label.trim());
          }
        }
        this.externalApiConnected = true;
        this.externalApiModels = ids;
        this.externalApiError = '';
        this.externalApiLastCheckedMs = now;
        this.externalApiLastCheckedIso = new Date(now).toISOString();
        return { connected: true, models: ids, error: '' };
      }

      if (resp.status === 404 || resp.status === 405 || resp.status === 501) {
        const healthResp = await fetch(`${parsed.origin}/health`, {
          method: 'GET',
          signal: AbortSignal.timeout(1000),
        });
        if (healthResp.ok) {
          this.externalApiConnected = true;
          this.externalApiModels = [];
          this.externalApiError = '';
          this.externalApiLastCheckedMs = now;
          this.externalApiLastCheckedIso = new Date(now).toISOString();
          return { connected: true, models: [], error: '' };
        }
      }

      this.externalApiConnected = false;
      this.externalApiModels = [];
      this.externalApiError = `Local Qwen API responded with HTTP ${resp.status}.`;
    } catch (err) {
      this.externalApiConnected = false;
      this.externalApiModels = [];
      const raw = err instanceof Error ? err.message : '';
      this.externalApiError =
        raw && !/fetch failed/i.test(raw)
          ? `Local Qwen API unreachable at ${parsed.origin} (${raw}).`
          : `Local Qwen API is not running at ${parsed.origin}.`;
    }
    this.externalApiLastCheckedMs = now;
    this.externalApiLastCheckedIso = new Date(now).toISOString();
    return {
      connected: this.externalApiConnected,
      models: this.externalApiModels,
      error: this.externalApiError,
    };
  }

  async getStatusAsync(includePaths = false, forceProbe = false) {
    await this.probeExternalApi(forceProbe);
    return this.getStatus(includePaths);
  }

  getStatus(includePaths = false): LocalAiStatusSnapshot & {
    llamaServerPath?: string;
    modelPath?: string;
    modelSha256?: string;
    modelsDirs?: string[];
    discoveredModels?: ReturnType<typeof discoverLocalModels>;
  } {
    const settings = this.getSettings();
    const normMode = normalizeEngineMode(settings.engineMode);
    const enginePath = this.getResolvedEnginePath(settings);
    const hardware = detectHardwareCompatibility({
      modelsDir: this.modelsDir,
      enginePath,
      minFreeRamMb: settings.minFreeRamMb,
    });
    const mem: SystemMemoryInfo = {
      totalMb: hardware.totalMb,
      freeMb: hardware.freeMb,
      usedMb: hardware.usedMb,
      usedPercent: hardware.usedPercent,
      cpuCount: hardware.cpuCount,
      recommendedThreads: hardware.recommendedThreads,
      recommendedContext: hardware.recommendedContext,
      isLowMemory: hardware.isLowMemory,
      is8GbClass: hardware.is8GbClass,
    };
    const modelCheck = settings.modelPath
      ? validateGgufFile(settings.modelPath)
      : { valid: false };
    const localLlamaReady = Boolean(enginePath && modelCheck.valid && settings.enabled);
    const onlineEnv = getOnlineProviderConfigFromEnv();
    const onlineUsable = Boolean(onlineEnv.configured && settings.allowOnlineAi && settings.enabled);
    const useExternalApi =
      settings.enabled &&
      (normMode === 'auto' || normMode === 'external_api') &&
      this.externalApiConnected;

    let effectiveState: LocalAiEngineState = this.state;
    let activeBackend: LocalAiActiveBackend = 'none';

    if (this.activeAbort) {
      effectiveState = 'busy';
      activeBackend =
        this.activeBackend !== 'none'
          ? this.activeBackend
          : useExternalApi
            ? 'external_api'
            : localLlamaReady
              ? 'llama.cpp'
              : onlineUsable
                ? 'online_api'
                : 'none';
    } else if (!settings.enabled) {
      effectiveState = 'unconfigured';
    } else if (normMode === 'online') {
      if (onlineUsable) {
        effectiveState = 'connected_online';
        activeBackend = 'online_api';
      } else {
        effectiveState = 'unconfigured';
        activeBackend = 'none';
      }
    } else if (normMode === 'external_api') {
      if (useExternalApi) {
        effectiveState = 'connected_api';
        activeBackend = 'external_api';
      } else {
        effectiveState = 'engine_missing';
        activeBackend = 'none';
      }
    } else if (normMode === 'local') {
      if (this.proc && this.state === 'running') {
        effectiveState = 'running';
        activeBackend = 'llama.cpp';
      } else if (this.loadPromise) {
        effectiveState = 'loading';
        activeBackend = 'llama.cpp';
      } else if (!enginePath) {
        effectiveState = 'engine_missing';
      } else if (!modelCheck.valid) {
        effectiveState = 'model_missing';
      } else if (this.state === 'error' && this.lastError) {
        effectiveState = 'error';
        activeBackend = 'llama.cpp';
      } else if (!checkRamSafetyForModel(mem, settings, modelCheck.sizeBytes).ok) {
        effectiveState = 'low_memory';
        activeBackend = 'llama.cpp';
      } else {
        effectiveState = 'ready_unloaded';
        activeBackend = 'llama.cpp';
      }
    } else {
      // 'auto' mode: prefer running built-in llama.cpp or local Qwen API, then local unloaded, then opt-in online
      if (this.proc && this.state === 'running') {
        effectiveState = 'running';
        activeBackend = 'llama.cpp';
      } else if (useExternalApi) {
        effectiveState = 'connected_api';
        activeBackend = 'external_api';
      } else if (this.loadPromise) {
        effectiveState = 'loading';
        activeBackend = 'llama.cpp';
      } else if (localLlamaReady) {
        if (this.state === 'error' && this.lastError) {
          effectiveState = 'error';
          activeBackend = 'llama.cpp';
        } else if (!checkRamSafetyForModel(mem, settings, modelCheck.sizeBytes).ok) {
          effectiveState = 'low_memory';
          activeBackend = 'llama.cpp';
        } else {
          effectiveState = 'ready_unloaded';
          activeBackend = 'llama.cpp';
        }
      } else if (onlineUsable) {
        effectiveState = 'connected_online';
        activeBackend = 'online_api';
      } else if (!enginePath) {
        effectiveState = 'engine_missing';
      } else {
        effectiveState = 'model_missing';
      }
    }

    const ready =
      activeBackend === 'external_api' ||
      activeBackend === 'online_api' ||
      (activeBackend === 'llama.cpp' && localLlamaReady);

    const needsModelSetup =
      settings.enabled &&
      !modelCheck.valid &&
      !useExternalApi &&
      normMode !== 'external_api' &&
      normMode !== 'online';

    const base: LocalAiStatusSnapshot = {
      state: effectiveState,
      activeBackend,
      ready,
      running: Boolean(
        activeBackend === 'external_api' ||
          activeBackend === 'online_api' ||
          (activeBackend === 'llama.cpp' &&
            this.proc &&
            (this.state === 'running' || this.state === 'busy'))
      ),
      busy: Boolean(this.activeAbort),
      engineAvailable: Boolean(
        activeBackend === 'external_api' ||
          activeBackend === 'online_api' ||
          (normMode !== 'external_api' && normMode !== 'online' && enginePath)
      ),
      engineName:
        activeBackend === 'external_api'
          ? 'Local Qwen API (OpenAI-compatible)'
          : activeBackend === 'online_api'
            ? `Online AI (${onlineEnv.providerLabel})`
            : normMode === 'online'
              ? onlineEnv.configured
                ? 'Online AI (Consent Required)'
                : 'Online AI Not Configured'
              : normMode === 'external_api'
                ? 'Local Qwen API offline'
                : enginePath
                  ? `Built-in llama.cpp (${path.basename(enginePath)})`
                  : 'No local AI server detected',
      modelValid: Boolean(
        activeBackend === 'external_api' || activeBackend === 'online_api' || modelCheck.valid
      ),
      modelName:
        activeBackend === 'external_api'
          ? settings.localApiModel
          : activeBackend === 'online_api'
            ? onlineEnv.model
            : modelCheck.valid
              ? modelCheck.fileName || settings.modelDisplayName
              : settings.modelDisplayName,
      modelSizeMb:
        activeBackend === 'external_api' || activeBackend === 'online_api'
          ? 0
          : modelCheck.sizeMb ?? 0,
      modelIntegrity:
        activeBackend === 'external_api' || activeBackend === 'online_api'
          ? 'unverified'
          : !modelCheck.valid
            ? 'missing'
            : settings.modelSha256
              ? 'verified'
              : 'unverified',
      needsModelSetup,
      modelsDir: this.modelsDir,
      externalApiConnected: this.externalApiConnected,
      externalApiUrl: settings.localApiUrl,
      externalApiModel: settings.localApiModel,
      externalApiModels: this.externalApiModels,
      externalApiLastCheckedIso: this.externalApiLastCheckedIso,
      externalApiError: this.externalApiError,
      onlineProvider: {
        configured: onlineEnv.configured,
        allowed: settings.allowOnlineAi,
        providerLabel: onlineEnv.providerLabel,
        model: onlineEnv.model,
      },
      download: this.downloader.getProgress(),
      hardware,
      restartCount: this.restartCount,
      lastError:
        activeBackend === 'external_api' || activeBackend === 'online_api'
          ? ''
          : this.lastError || this.externalApiError,
      lastLoadMs: this.lastLoadMs,
      lastInferenceMs: this.lastInferenceMs,
      lastTokensPerSec: this.lastTokensPerSec,
      idleUnloadAtIso: this.idleUnloadAtIso,
      memory: mem,
      settingsSummary: {
        enabled: settings.enabled,
        engineMode: settings.engineMode,
        autoStartOnLaunch: settings.autoStartOnLaunch,
        allowOnlineAi: settings.allowOnlineAi,
        setupDismissed: settings.setupDismissed,
        localApiUrl: settings.localApiUrl,
        localApiModel: settings.localApiModel,
        contextSize: settings.contextSize,
        threads: settings.threads,
        batchSize: settings.batchSize,
        maxTokens: settings.maxTokens,
        idleUnloadMinutes: settings.idleUnloadMinutes,
        minFreeRamMb: settings.minFreeRamMb,
        gpuLayers: settings.gpuLayers,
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
   * so unauthorized file replacements or corruption are detected before loading.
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
      this.addLog(
        'error',
        `SHA-256 mismatch for ${check.fileName || path.basename(settings.modelPath)}.`
      );
      throw new LocalAiEngineError(
        'MODEL_TAMPERED',
        'Model checksum mismatch! The .gguf file differs from the previously verified SHA-256 hash. Re-select the model explicitly if you intentionally replaced it.',
        409
      );
    }
    this.store.setMeta(META_SETTINGS_KEY, { ...settings, modelSha256: sha256 });
    this.addLog('info', `Verified & pinned SHA-256 for ${check.fileName || path.basename(settings.modelPath)}.`);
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
        this.addLog('lifecycle', `Idle timeout reached (${mins}m) — unloading model to free RAM.`);
        void this.unload('Automatically unloaded after idle period to free RAM for POS.');
      } else {
        this.resetIdleTimer();
      }
    }, ms);
  }

  private clearRestartTimer(): void {
    if (this.restartTimer) {
      clearTimeout(this.restartTimer);
      this.restartTimer = null;
    }
  }

  private scheduleAutoRestart(): void {
    if (this.intentionalStop || this.shuttingDown) return;
    const settings = this.getSettings();
    const normMode = normalizeEngineMode(settings.engineMode);
    if (!settings.enabled || !settings.autoStartOnLaunch || normMode === 'external_api' || normMode === 'online') {
      return;
    }
    if (this.restartCount >= MAX_AUTO_RESTARTS) {
      this.addLog(
        'error',
        `Auto-restart stopped after ${MAX_AUTO_RESTARTS} consecutive failures. Check Engine Logs and click Restart Engine.`
      );
      return;
    }
    const delayMs = RESTART_BACKOFF_MS[Math.min(this.restartCount, RESTART_BACKOFF_MS.length - 1)];
    this.restartCount += 1;
    this.addLog(
      'warn',
      `llama-server stopped unexpectedly. Scheduling auto-restart #${this.restartCount}/${MAX_AUTO_RESTARTS} in ${Math.round(delayMs / 1000)}s...`
    );
    this.clearRestartTimer();
    this.restartTimer = setTimeout(() => {
      this.restartTimer = null;
      if (this.intentionalStop || this.shuttingDown || this.proc) return;
      void this.startLocalEngine().catch((err) => {
        this.addLog(
          'error',
          `Auto-restart #${this.restartCount} failed: ${err instanceof Error ? err.message : 'unknown error'}`
        );
      });
    }, delayMs);
  }

  /**
   * Explicitly starts the built-in `llama.cpp` subprocess regardless of external API status.
   */
  async startLocalEngine(): Promise<void> {
    this.intentionalStop = false;
    this.clearRestartTimer();
    if (this.proc && (this.state === 'running' || this.state === 'busy')) {
      this.resetIdleTimer();
      return;
    }
    if (this.loadPromise) {
      return this.loadPromise;
    }
    this.activeBackend = 'llama.cpp';
    this.loadPromise = this.doLoad().finally(() => {
      this.loadPromise = null;
    });
    return this.loadPromise;
  }

  async restartEngine(): Promise<void> {
    this.addLog('lifecycle', 'Restarting built-in llama.cpp engine...');
    this.restartCount = 0;
    await this.unload('Restarting engine.');
    await this.startLocalEngine();
  }

  async ensureLoaded(): Promise<void> {
    const settings = this.getSettings();
    const normMode = normalizeEngineMode(settings.engineMode);
    if (!settings.enabled) {
      throw new LocalAiEngineError(
        'DISABLED',
        'Local AI is turned off in settings. POS billing and exact local analytics still work.',
        503
      );
    }
    if (normMode === 'online') {
      const env = getOnlineProviderConfigFromEnv();
      if (!env.configured) {
        throw new LocalAiEngineError(
          'ONLINE_NOT_CONFIGURED',
          'Online AI provider is not configured on this installation. Use local Qwen AI offline.',
          503
        );
      }
      if (!settings.allowOnlineAi) {
        throw new LocalAiEngineError(
          'ONLINE_CONSENT_REQUIRED',
          'Owner consent is required before sending queries to the configured Online AI provider.',
          403
        );
      }
      this.activeBackend = 'online_api';
      this.state = 'connected_online';
      return;
    }
    if (normMode === 'external_api') {
      const probe = await this.probeExternalApi(true);
      if (probe.connected) {
        this.activeBackend = 'external_api';
        this.state = 'connected_api';
        this.lastError = '';
        return;
      }
      this.state = 'engine_missing';
      this.lastError =
        probe.error ||
        `Local Qwen API is not running at ${settings.localApiUrl}. Start it or switch Engine Mode to Auto / Local.`;
      throw new LocalAiEngineError('ENGINE_MISSING', this.lastError, 503);
    }
    if (normMode === 'auto') {
      if (this.proc && (this.state === 'running' || this.state === 'busy')) {
        this.activeBackend = 'llama.cpp';
        this.resetIdleTimer();
        return;
      }
      const probe = await this.probeExternalApi(true);
      if (probe.connected) {
        this.activeBackend = 'external_api';
        this.state = 'connected_api';
        this.lastError = '';
        return;
      }
    }
    await this.startLocalEngine();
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
      this.addLog('warn', this.lastError);
      throw new LocalAiEngineError('ENGINE_MISSING', this.lastError, 503);
    }
    if (!settings.modelPath) {
      this.state = 'model_missing';
      this.lastError =
        'No local GGUF model installed yet. Open Model Setup to download Qwen 2.5 1.5B Instruct (Q4_K_M).';
      this.addLog('warn', this.lastError);
      throw new LocalAiEngineError('MODEL_MISSING', this.lastError, 503);
    }
    const modelCheck = validateGgufFile(settings.modelPath);
    if (!modelCheck.valid) {
      this.state = 'model_missing';
      this.lastError = modelCheck.error || 'Selected GGUF model file is invalid or missing.';
      this.addLog('error', this.lastError);
      throw new LocalAiEngineError('MODEL_INVALID', this.lastError, 503);
    }

    const mem = getSystemMemoryInfo(settings.minFreeRamMb);
    const ramCheck = checkRamSafetyForModel(mem, settings, modelCheck.sizeBytes);
    if (!ramCheck.ok) {
      this.state = 'low_memory';
      this.lastError = ramCheck.reason || 'Insufficient free RAM to load local AI model safely.';
      this.addLog('warn', this.lastError);
      throw new LocalAiEngineError('INSUFFICIENT_RAM', this.lastError, 507);
    }

    if (settings.modelSha256) {
      const actualSha = await computeFileSha256(settings.modelPath);
      if (actualSha !== settings.modelSha256) {
        this.state = 'error';
        this.lastError =
          'Model file integrity check failed (SHA-256 mismatch). Refusing to load modified model file.';
        this.addLog('error', this.lastError);
        throw new LocalAiEngineError('MODEL_TAMPERED', this.lastError, 409);
      }
    }

    const startMs = Date.now();
    this.state = 'loading';
    this.lastError = '';
    this.stderrTail = '';
    const port = await pickEphemeralLoopbackPort();
    const args = buildLlamaServerArgs(settings, port);
    this.addLog(
      'lifecycle',
      `Spawning ${path.basename(enginePath)} on 127.0.0.1:${port} (ctx=${settings.contextSize}, threads=${settings.threads}, ngl=${settings.gpuLayers}).`
    );

    const child = spawn(enginePath, args, {
      stdio: ['ignore', 'ignore', 'pipe'],
      windowsHide: true,
      shell: false,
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
        this.addLog('error', this.lastError);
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
        if (this.healthyResetTimer) {
          clearTimeout(this.healthyResetTimer);
          this.healthyResetTimer = null;
        }
        this.idleUnloadAtIso = '';
        const wasExpected = this.intentionalStop || code === 0 || signal === 'SIGTERM';
        if (this.state === 'loading' || this.state === 'running' || this.state === 'busy') {
          this.state = wasExpected ? 'ready_unloaded' : 'error';
          if (!wasExpected) {
            this.lastError = `llama-server exited unexpectedly (code ${code ?? 'none'}${signal ? `, ${signal}` : ''}). ${this.stderrTail.trim().slice(-240)}`.trim();
            this.addLog('error', this.lastError);
            this.scheduleAutoRestart();
          } else {
            this.addLog('lifecycle', 'llama-server stopped cleanly.');
          }
        }
      }
    });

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
          this.activeBackend = 'llama.cpp';
          this.lastLoadMs = Date.now() - startMs;
          this.resetIdleTimer();
          this.addLog(
            'lifecycle',
            `Built-in llama.cpp ready in ${this.lastLoadMs}ms (${path.basename(settings.modelPath)}).`
          );
          // Reset crash counter after 60s of stable running
          if (this.healthyResetTimer) clearTimeout(this.healthyResetTimer);
          this.healthyResetTimer = setTimeout(() => {
            this.restartCount = 0;
          }, 60_000);
          return;
        }
      } catch {
        // Still initializing weights into RAM
      }
      await new Promise((r) => setTimeout(r, 400));
    }

    await this.unload('Timed out waiting for llama-server health check.');
    this.state = 'error';
    this.lastError =
      'Local AI model timed out while loading. Lower context size to 1024 or verify your CPU/RAM headroom.';
    this.addLog('error', this.lastError);
    throw new LocalAiEngineError('ENGINE_FAILED', this.lastError, 503);
  }

  async unload(reason?: string, isShutdown = false): Promise<void> {
    this.intentionalStop = true;
    if (isShutdown) {
      this.shuttingDown = true;
      if (this.downloader.isActive()) {
        this.downloader.cancel(false);
      }
    }
    this.clearRestartTimer();
    if (this.healthyResetTimer) {
      clearTimeout(this.healthyResetTimer);
      this.healthyResetTimer = null;
    }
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
    if (reason) {
      this.addLog('lifecycle', reason);
      if (this.state === 'error') this.lastError = reason;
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
    if (this.activeBackend === 'external_api') {
      this.state = this.externalApiConnected ? 'connected_api' : 'engine_missing';
    } else if (this.activeBackend === 'online_api') {
      this.state = 'connected_online';
    } else if (this.proc) {
      this.state = 'running';
      this.resetIdleTimer();
    } else {
      this.state = 'ready_unloaded';
    }
    this.addLog('warn', 'Active AI generation cancelled by user.');
    return true;
  }

  private async generateViaOpenAiEndpoint(options: {
    url: string;
    model: string;
    apiKey?: string;
    backend: 'external_api' | 'online_api';
    engineLabel: 'local_openai_api' | 'online_api';
    friendlyName: string;
    settings: LocalAiSettings;
    messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }>;
  }): Promise<LocalAiCompletionResult> {
    const controller = new AbortController();
    this.activeAbort = controller;
    this.activeBackend = options.backend;
    this.state = 'busy';
    const timeoutId = setTimeout(() => controller.abort(), 90_000);
    const startMs = Date.now();

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (options.apiKey) {
      headers.Authorization = `Bearer ${options.apiKey}`;
    }

    try {
      const resp = await fetch(options.url, {
        method: 'POST',
        headers,
        signal: controller.signal,
        body: JSON.stringify({
          model: options.model,
          messages: options.messages,
          max_tokens: options.settings.maxTokens,
          temperature: options.settings.temperature,
          stream: false,
        }),
      });

      if (!resp.ok) {
        const errBody = await resp.text().catch(() => '');
        throw new LocalAiEngineError(
          'ENGINE_FAILED',
          `${options.friendlyName} returned HTTP ${resp.status}. ${errBody.slice(0, 180)}`.trim(),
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
          `${options.friendlyName} returned an empty response. Check the loaded model alias and server logs.`,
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

      if (options.backend === 'external_api') {
        this.externalApiConnected = true;
        this.externalApiError = '';
        this.externalApiLastCheckedMs = Date.now();
        this.externalApiLastCheckedIso = new Date().toISOString();
        this.state = 'connected_api';
      } else {
        this.state = 'connected_online';
      }
      this.lastInferenceMs = durationMs;
      this.lastTokensPerSec = tokensPerSec;
      this.lastError = '';

      return {
        text,
        model: data?.model || options.model,
        promptTokens,
        completionTokens,
        durationMs,
        tokensPerSec,
        engine: options.engineLabel,
      };
    } catch (err) {
      if (err instanceof LocalAiEngineError) {
        this.addLog('error', err.message);
        throw err;
      }
      if (err instanceof Error && err.name === 'AbortError') {
        throw new LocalAiEngineError('ABORTED', 'AI generation was cancelled.', 499);
      }
      const msg =
        err instanceof Error
          ? `${options.friendlyName} request failed: ${err.message}`
          : `${options.friendlyName} request failed unexpectedly.`;
      if (options.backend === 'external_api') {
        this.externalApiConnected = false;
        this.externalApiLastCheckedMs = Date.now();
        this.externalApiLastCheckedIso = new Date().toISOString();
        this.externalApiError = msg;
      }
      this.lastError = msg;
      this.state = 'error';
      this.addLog('error', msg);
      throw new LocalAiEngineError('ENGINE_FAILED', msg, 503);
    } finally {
      clearTimeout(timeoutId);
      if (this.activeAbort === controller) {
        this.activeAbort = null;
      }
      if (this.state === 'busy') {
        this.state =
          options.backend === 'online_api'
            ? 'connected_online'
            : this.externalApiConnected
              ? 'connected_api'
              : 'engine_missing';
      }
    }
  }

  /**
   * Executes a real chat completion against the active engine:
   * - `local` / `llama_cpp`: Built-in `llama.cpp` subprocess only.
   * - `external_api`: Loopback OpenAI-compatible Local Qwen API (`127.0.0.1:2414`) only.
   * - `online`: Server-configured Online AI provider only (requires explicit Owner consent).
   * - `auto`: Prefers running built-in `llama.cpp` or Local Qwen API, then local unloaded,
   *           then opt-in Online AI (never sends silently without `allowOnlineAi === true`).
   */
  async generateChat(
    messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }>
  ): Promise<LocalAiCompletionResult> {
    if (this.activeAbort) {
      throw new LocalAiEngineError(
        'BUSY',
        'AI engine is already answering another request. Wait or click Stop first.',
        409
      );
    }

    const settings = this.getSettings();
    const normMode = normalizeEngineMode(settings.engineMode);
    if (!settings.enabled) {
      throw new LocalAiEngineError(
        'DISABLED',
        'Local AI is turned off in settings. POS billing and exact local analytics still work.',
        503
      );
    }

    // 1. Explicit Online Mode
    if (normMode === 'online') {
      const online = getOnlineProviderConfigFromEnv();
      if (!online.configured) {
        throw new LocalAiEngineError(
          'ONLINE_NOT_CONFIGURED',
          'Online AI provider is not configured via server environment variables.',
          503
        );
      }
      if (!settings.allowOnlineAi) {
        throw new LocalAiEngineError(
          'ONLINE_CONSENT_REQUIRED',
          'Enable "Allow Online AI queries" in Owner Engine Manager before sending data online.',
          403
        );
      }
      return this.generateViaOpenAiEndpoint({
        url: online.url,
        model: online.model,
        apiKey: online.apiKey,
        backend: 'online_api',
        engineLabel: 'online_api',
        friendlyName: `Online AI (${online.providerLabel})`,
        settings,
        messages,
      });
    }

    // 2. Explicit Local Qwen API Mode
    if (normMode === 'external_api') {
      const parsed = normalizeLocalApiUrl(settings.localApiUrl);
      if (!parsed.valid) {
        throw new LocalAiEngineError(
          'ENGINE_FAILED',
          parsed.error || 'Invalid local Qwen API URL.',
          400
        );
      }
      const probe = await this.probeExternalApi(true);
      if (!probe.connected) {
        this.state = 'engine_missing';
        this.lastError =
          probe.error ||
          `Local Qwen API is not running at ${settings.localApiUrl}. Start the local server and try again.`;
        throw new LocalAiEngineError('ENGINE_MISSING', this.lastError, 503);
      }
      return this.generateViaOpenAiEndpoint({
        url: parsed.url,
        model: settings.localApiModel,
        backend: 'external_api',
        engineLabel: 'local_openai_api',
        friendlyName: 'Local Qwen API',
        settings,
        messages,
      });
    }

    // 3. Auto mode: prefer running built-in llama.cpp first, else Local Qwen API, else start llama.cpp, else opt-in Online AI
    if (normMode === 'auto') {
      if (!(this.proc && this.state === 'running')) {
        const probe = await this.probeExternalApi(true);
        if (probe.connected) {
          const parsed = normalizeLocalApiUrl(settings.localApiUrl);
          if (parsed.valid) {
            return this.generateViaOpenAiEndpoint({
              url: parsed.url,
              model: settings.localApiModel,
              backend: 'external_api',
              engineLabel: 'local_openai_api',
              friendlyName: 'Local Qwen API',
              settings,
              messages,
            });
          }
        }
        const enginePath = this.getResolvedEnginePath(settings);
        const modelCheck = settings.modelPath ? validateGgufFile(settings.modelPath) : { valid: false };
        if (!enginePath || !modelCheck.valid) {
          const online = getOnlineProviderConfigFromEnv();
          if (online.configured && settings.allowOnlineAi) {
            this.addLog('info', `Local engines unavailable; using opted-in Online AI (${online.providerLabel}).`);
            return this.generateViaOpenAiEndpoint({
              url: online.url,
              model: online.model,
              apiKey: online.apiKey,
              backend: 'online_api',
              engineLabel: 'online_api',
              friendlyName: `Online AI (${online.providerLabel})`,
              settings,
              messages,
            });
          }
          this.state = enginePath ? 'model_missing' : 'engine_missing';
          this.lastError = !enginePath
            ? `No local AI engine available. Start your local Qwen API at ${settings.localApiUrl} (${settings.localApiModel}) or install llama-server.exe with a Qwen GGUF model.`
            : 'No Qwen GGUF model installed yet. Open Model Setup to download a verified model.';
          throw new LocalAiEngineError(
            enginePath ? 'MODEL_MISSING' : 'ENGINE_MISSING',
            this.lastError,
            503
          );
        }
      }
    }

    // 4. Built-in managed llama.cpp subprocess
    this.activeBackend = 'llama.cpp';
    await this.startLocalEngine();
    if (!this.proc || !this.port) {
      throw new LocalAiEngineError(
        'ENGINE_FAILED',
        this.lastError || 'Local AI engine is not running.',
        503
      );
    }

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
      this.addLog('error', this.lastError);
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

  /**
   * Sends a tiny real inference prompt to verify end-to-end health of whichever engine is active.
   */
  async testActiveEngine(): Promise<{
    ok: boolean;
    engine: string;
    model: string;
    durationMs: number;
    sampleReply: string;
  }> {
    const start = Date.now();
    const res = await this.generateChat([
      { role: 'system', content: 'Reply with a single short sentence confirming you are ready.' },
      { role: 'user', content: 'Ping: respond briefly that DukaanAI assistant is online.' },
    ]);
    return {
      ok: true,
      engine: res.engine,
      model: res.model,
      durationMs: res.durationMs || Date.now() - start,
      sampleReply: res.text.slice(0, 220),
    };
  }
}

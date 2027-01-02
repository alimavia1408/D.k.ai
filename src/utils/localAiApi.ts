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

export type LocalAiEngineMode = 'auto' | 'local' | 'external_api' | 'online' | 'llama_cpp';
export type LocalAiActiveBackend = 'llama.cpp' | 'external_api' | 'online_api' | 'none';

export type LocalAiTaskType =
  | 'assistant_qa'
  | 'sales_analysis'
  | 'inventory_analysis'
  | 'demand_forecast'
  | 'product_description'
  | 'marketing_message'
  | 'customer_reply'
  | 'urdu_translator'
  | 'nl_query';

export interface LocalAiMemoryInfo {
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

export interface LocalAiDiskInfo {
  path: string;
  available: boolean;
  totalMb: number;
  freeMb: number;
}

export interface LocalAiHardwareInfo extends LocalAiMemoryInfo {
  platform: string;
  arch: string;
  cpuModel: string;
  recommendedPresetId: string;
  gpuBackendDetected: 'none' | 'cuda' | 'vulkan' | 'metal';
  gpuAccelerationSupported: boolean;
  gpuNote: string;
  disk: LocalAiDiskInfo;
}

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

export interface EngineLogEntry {
  id: number;
  timestampIso: string;
  level: 'info' | 'warn' | 'error' | 'lifecycle';
  message: string;
}

export interface LocalAiStatus {
  state: LocalAiEngineState;
  activeBackend?: LocalAiActiveBackend;
  ready: boolean;
  running: boolean;
  busy: boolean;
  engineAvailable: boolean;
  engineName: string;
  modelValid: boolean;
  modelName: string;
  modelSizeMb: number;
  modelIntegrity: 'verified' | 'unverified' | 'mismatch' | 'missing';
  needsModelSetup?: boolean;
  modelsDir?: string;
  externalApiConnected?: boolean;
  externalApiUrl?: string;
  externalApiModel?: string;
  externalApiModels?: string[];
  externalApiLastCheckedIso?: string;
  externalApiError?: string;
  onlineProvider?: {
    configured: boolean;
    allowed: boolean;
    providerLabel: string;
    model: string;
  };
  download?: ModelDownloadProgress;
  hardware?: LocalAiHardwareInfo;
  restartCount?: number;
  lastError: string;
  lastLoadMs: number;
  lastInferenceMs: number;
  lastTokensPerSec: number;
  idleUnloadAtIso: string;
  memory: LocalAiMemoryInfo;
  settingsSummary: {
    enabled: boolean;
    engineMode?: LocalAiEngineMode;
    autoStartOnLaunch?: boolean;
    allowOnlineAi?: boolean;
    setupDismissed?: boolean;
    localApiUrl?: string;
    localApiModel?: string;
    contextSize: number;
    threads: number;
    batchSize: number;
    maxTokens: number;
    idleUnloadMinutes: number;
    minFreeRamMb: number;
    gpuLayers?: number;
    hasEnginePath: boolean;
    hasModelPath: boolean;
  };
  llamaServerPath?: string;
  modelPath?: string;
  modelSha256?: string;
  modelsDirs?: string[];
  discoveredModels?: Array<{
    path: string;
    fileName: string;
    sizeMb: number;
    valid: boolean;
  }>;
}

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

export interface LocalAiPreset {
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

export interface ProposedAiAction {
  id: string;
  type: 'restock_product' | 'update_price';
  productId: string;
  productName: string;
  currentValue: number;
  proposedValue: number;
  summary: string;
  reason: string;
}

export interface SalesPeriodStats {
  period: 'daily' | 'weekly' | 'monthly';
  days: number;
  revenuePkr: number;
  expensesPkr: number;
  refundsPkr: number;
  netProfitPkr: number;
  saleCount: number;
  avgOrderValuePkr: number;
  paymentBreakdown: Record<string, number>;
  topProducts: Array<{ name: string; qty: number; revenuePkr: number }>;
}

export interface DemandEstimateItem {
  productId: string;
  name: string;
  sku: string;
  currentStock: number;
  lowStockThreshold: number;
  soldLast7Days: number;
  soldLast30Days: number;
  avgDailyUnits: number;
  daysOfStockLeft: number | null;
  recommendedReorderQty: number;
  estimatedReorderCostPkr: number;
  urgency: 'critical' | 'warning' | 'healthy';
}

export interface ReadOnlyShopAnalytics {
  generatedAtIso: string;
  shopName: string;
  businessType: string;
  daily: SalesPeriodStats;
  weekly: SalesPeriodStats;
  monthly: SalesPeriodStats;
  inventory: {
    totalProducts: number;
    totalUnits: number;
    costValuePkr: number;
    retailValuePkr: number;
    outOfStockCount: number;
    lowStockCount: number;
    lowStockItems: Array<{
      id: string;
      name: string;
      sku: string;
      quantity: number;
      threshold: number;
      purchasePricePkr: number;
      sellingPricePkr: number;
    }>;
  };
  demandEstimates: DemandEstimateItem[];
  suggestedActions: ProposedAiAction[];
}

export interface LocalAiGenerateResult {
  text: string;
  model: string;
  promptTokens: number;
  completionTokens: number;
  durationMs: number;
  tokensPerSec: number;
  engine: 'llama.cpp' | 'local_openai_api' | 'online_api';
  readOnly: boolean;
  suggestedActions: ProposedAiAction[];
  status: LocalAiStatus;
}

function authHeaders(token: string): HeadersInit {
  return {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`,
  };
}

async function parseJsonOrThrow<T>(res: Response): Promise<T> {
  const data = (await res.json().catch(() => ({}))) as T & {
    error?: string;
    code?: string;
    status?: LocalAiStatus;
  };
  if (!res.ok) {
    const err = new Error(data.error || `Request failed (${res.status})`) as Error & {
      code?: string;
      status?: LocalAiStatus;
      httpStatus?: number;
    };
    err.code = data.code;
    err.status = data.status;
    err.httpStatus = res.status;
    throw err;
  }
  return data;
}

export async function fetchLocalAiStatus(
  token: string,
  forceRefresh = false
): Promise<LocalAiStatus> {
  const url = forceRefresh ? '/api/ai/status?refresh=1' : '/api/ai/status';
  const res = await fetch(url, { headers: authHeaders(token) });
  const data = await parseJsonOrThrow<{ status: LocalAiStatus }>(res);
  return data.status;
}

export async function testLocalAiConnection(token: string): Promise<{
  ok: boolean;
  probe: { connected: boolean; models: string[]; error: string };
  status: LocalAiStatus;
}> {
  const res = await fetch('/api/ai/test-connection', {
    method: 'POST',
    headers: authHeaders(token),
    body: JSON.stringify({}),
  });
  return parseJsonOrThrow(res);
}

export async function testActiveAiEngine(token: string): Promise<{
  ok: boolean;
  engine: string;
  model: string;
  durationMs: number;
  sampleReply: string;
  status: LocalAiStatus;
}> {
  const res = await fetch('/api/ai/test-engine', {
    method: 'POST',
    headers: authHeaders(token),
    body: JSON.stringify({}),
  });
  return parseJsonOrThrow(res);
}

export async function fetchLocalAiConfig(token: string): Promise<{
  settings: LocalAiSettings;
  status: LocalAiStatus;
  presets: LocalAiPreset[];
  discoveredModels: Array<{ path: string; fileName: string; sizeMb: number; valid: boolean }>;
}> {
  const res = await fetch('/api/ai/config', { headers: authHeaders(token) });
  return parseJsonOrThrow(res);
}

export async function saveLocalAiConfig(
  token: string,
  partial: Partial<LocalAiSettings>
): Promise<{ settings: LocalAiSettings; status: LocalAiStatus }> {
  const res = await fetch('/api/ai/config', {
    method: 'POST',
    headers: authHeaders(token),
    body: JSON.stringify(partial),
  });
  return parseJsonOrThrow(res);
}

export async function dismissModelSetup(token: string): Promise<void> {
  await fetch('/api/ai/dismiss-setup', {
    method: 'POST',
    headers: authHeaders(token),
    body: JSON.stringify({}),
  }).catch(() => {});
}

export async function fetchModelDownloadStatus(token: string): Promise<{
  download: ModelDownloadProgress;
  status: LocalAiStatus;
}> {
  const res = await fetch('/api/ai/download/status', { headers: authHeaders(token) });
  return parseJsonOrThrow(res);
}

export async function startVerifiedModelDownload(
  token: string,
  presetId: string,
  userConsent: boolean
): Promise<{ ok: boolean; download: ModelDownloadProgress; status: LocalAiStatus }> {
  const res = await fetch('/api/ai/download/start', {
    method: 'POST',
    headers: authHeaders(token),
    body: JSON.stringify({ presetId, userConsent }),
  });
  return parseJsonOrThrow(res);
}

export async function cancelModelDownload(
  token: string,
  deletePartial = false
): Promise<{ ok: boolean; download: ModelDownloadProgress; status: LocalAiStatus }> {
  const res = await fetch('/api/ai/download/cancel', {
    method: 'POST',
    headers: authHeaders(token),
    body: JSON.stringify({ deletePartial }),
  });
  return parseJsonOrThrow(res);
}

export async function deleteInstalledAiModel(
  token: string,
  filePath?: string
): Promise<{ deleted: boolean; filePath: string; status: LocalAiStatus }> {
  const res = await fetch('/api/ai/model/delete', {
    method: 'POST',
    headers: authHeaders(token),
    body: JSON.stringify({ filePath }),
  });
  return parseJsonOrThrow(res);
}

export async function fetchAiEngineLogs(token: string): Promise<EngineLogEntry[]> {
  const res = await fetch('/api/ai/logs', { headers: authHeaders(token) });
  const data = await parseJsonOrThrow<{ logs: EngineLogEntry[] }>(res);
  return data.logs;
}

export async function clearAiEngineLogs(token: string): Promise<EngineLogEntry[]> {
  const res = await fetch('/api/ai/logs/clear', {
    method: 'POST',
    headers: authHeaders(token),
    body: JSON.stringify({}),
  });
  const data = await parseJsonOrThrow<{ logs: EngineLogEntry[] }>(res);
  return data.logs;
}

export async function verifyLocalAiModelChecksum(token: string): Promise<{
  sha256: string;
  matchedPrevious: boolean | null;
  fileName: string;
  sizeMb: number;
  status: LocalAiStatus;
}> {
  const res = await fetch('/api/ai/verify-model', {
    method: 'POST',
    headers: authHeaders(token),
    body: JSON.stringify({}),
  });
  return parseJsonOrThrow(res);
}

export async function startLocalAiEngine(
  token: string,
  forceLocal = false
): Promise<LocalAiStatus> {
  const res = await fetch('/api/ai/start', {
    method: 'POST',
    headers: authHeaders(token),
    body: JSON.stringify({ forceLocal }),
  });
  const data = await parseJsonOrThrow<{ status: LocalAiStatus }>(res);
  return data.status;
}

export async function loadLocalAiModel(token: string): Promise<LocalAiStatus> {
  const res = await fetch('/api/ai/load', {
    method: 'POST',
    headers: authHeaders(token),
    body: JSON.stringify({}),
  });
  const data = await parseJsonOrThrow<{ status: LocalAiStatus }>(res);
  return data.status;
}

export async function restartLocalAiEngine(token: string): Promise<LocalAiStatus> {
  const res = await fetch('/api/ai/restart', {
    method: 'POST',
    headers: authHeaders(token),
    body: JSON.stringify({}),
  });
  const data = await parseJsonOrThrow<{ status: LocalAiStatus }>(res);
  return data.status;
}

export async function unloadLocalAiModel(token: string): Promise<LocalAiStatus> {
  const res = await fetch('/api/ai/unload', {
    method: 'POST',
    headers: authHeaders(token),
    body: JSON.stringify({}),
  });
  const data = await parseJsonOrThrow<{ status: LocalAiStatus }>(res);
  return data.status;
}

export async function cancelLocalAiGeneration(token: string): Promise<void> {
  await fetch('/api/ai/cancel', {
    method: 'POST',
    headers: authHeaders(token),
    body: JSON.stringify({}),
  }).catch(() => {});
}

export async function fetchReadOnlyAiAnalytics(token: string): Promise<ReadOnlyShopAnalytics> {
  const res = await fetch('/api/ai/analyze-data', {
    method: 'POST',
    headers: authHeaders(token),
    body: JSON.stringify({}),
  });
  const data = await parseJsonOrThrow<{ analytics: ReadOnlyShopAnalytics }>(res);
  return data.analytics;
}

export async function runLocalAiGenerate(
  token: string,
  payload: {
    task: LocalAiTaskType;
    language: 'en' | 'ur' | 'roman_ur';
    prompt: string;
    productName?: string;
    pricePkr?: number;
    platform?: string;
    tone?: string;
    details?: string;
    scenario?: string;
  }
): Promise<LocalAiGenerateResult> {
  const res = await fetch('/api/ai/generate', {
    method: 'POST',
    headers: authHeaders(token),
    body: JSON.stringify(payload),
  });
  return parseJsonOrThrow<LocalAiGenerateResult>(res);
}

export async function applyConfirmedAiAction(
  token: string,
  action: ProposedAiAction
): Promise<{ ok: boolean; summary: string; product: Record<string, unknown> }> {
  const res = await fetch('/api/ai/apply-action', {
    method: 'POST',
    headers: authHeaders(token),
    body: JSON.stringify({
      type: action.type,
      productId: action.productId,
      proposedValue: action.proposedValue,
      ownerConfirmed: true,
    }),
  });
  return parseJsonOrThrow(res);
}

export function formatBytesCompact(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export function formatEtaCompact(seconds: number | null): string {
  if (seconds === null || !Number.isFinite(seconds) || seconds < 0) return 'Calculating...';
  if (seconds < 60) return `${Math.ceil(seconds)}s left`;
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}m ${secs}s left`;
}

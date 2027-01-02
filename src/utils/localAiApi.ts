export type LocalAiEngineState =
  | 'unconfigured'
  | 'engine_missing'
  | 'model_missing'
  | 'ready_unloaded'
  | 'loading'
  | 'running'
  | 'connected_api'
  | 'busy'
  | 'low_memory'
  | 'error';

export type LocalAiEngineMode = 'auto' | 'external_api' | 'llama_cpp';
export type LocalAiActiveBackend = 'external_api' | 'llama.cpp' | 'none';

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
  externalApiConnected?: boolean;
  externalApiUrl?: string;
  externalApiModel?: string;
  externalApiModels?: string[];
  externalApiLastCheckedIso?: string;
  externalApiError?: string;
  lastError: string;
  lastLoadMs: number;
  lastInferenceMs: number;
  lastTokensPerSec: number;
  idleUnloadAtIso: string;
  memory: LocalAiMemoryInfo;
  settingsSummary: {
    enabled: boolean;
    engineMode?: LocalAiEngineMode;
    localApiUrl?: string;
    localApiModel?: string;
    contextSize: number;
    threads: number;
    batchSize: number;
    maxTokens: number;
    idleUnloadMinutes: number;
    minFreeRamMb: number;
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
  recommendedRamGb: number;
  minFreeRamMb: number;
  defaultContextSize: 1024 | 2048 | 4096;
  recommended: boolean;
  languages: string;
  description: string;
  manualDownloadPage: string;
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
  engine: 'llama.cpp' | 'local_openai_api';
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

export async function loadLocalAiModel(token: string): Promise<LocalAiStatus> {
  const res = await fetch('/api/ai/load', {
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

import crypto from 'crypto';
import dotenv from 'dotenv';
import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const getCliArg = (flag: string): string | undefined => {
  const idx = process.argv.indexOf(flag);
  if (idx !== -1 && idx + 1 < process.argv.length) return process.argv[idx + 1];
  const eq = process.argv.find((a) => a.startsWith(`${flag}=`));
  return eq ? eq.slice(flag.length + 1) : undefined;
};

const PORT = Number(getCliArg('--port') || process.env.PORT) || 3000;
const HOST = getCliArg('--host') || '0.0.0.0';
const MODEL = 'gemini-helium';

let aiClient: GoogleGenAI | null = null;
function getAiClient(): GoogleGenAI {
  if (!aiClient) {
    aiClient = new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' }, timeout: 30000 },
    });
  }
  return aiClient;
}

function cleanText(val: unknown, maxLen: number): string {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

function cleanNumber(val: unknown): number | undefined {
  if (typeof val === 'number' && Number.isFinite(val) && val >= 0 && val <= 1_000_000_000) {
    return val;
  }
  if (typeof val === 'string' && val.trim() !== '') {
    const parsed = Number(val.replace(/,/g, ''));
    if (Number.isFinite(parsed) && parsed >= 0 && parsed <= 1_000_000_000) return parsed;
  }
  return undefined;
}

function languageInstruction(lang: string): string {
  switch (lang) {
    case 'ur':
      return 'Write strictly in natural, fluent Pakistani Urdu script (Nastaliq-friendly phrasing, polite business tone). Keep PKR numbers legible (e.g. Rs. 2,500 or 2,500 روپے). Do not mix long English paragraphs.';
    case 'roman_ur':
      return 'Write strictly in clear, natural Roman Urdu commonly used by Pakistani shopkeepers on WhatsApp and Instagram. Keep English product names and PKR prices clear.';
    default:
      return 'Write in clear, crisp, practical English tailored for Pakistani retailers (PKR / Rs. currency formatting, COD / WhatsApp conventions where natural).';
  }
}

function formatGeminiError(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err);
  if (!process.env.GEMINI_API_KEY) {
    return {
      status: 503,
      message: 'Gemini API key is not configured. Please add GEMINI_API_KEY in Settings > Secrets.',
    };
  }
  if (raw.includes('API_KEY_INVALID') || raw.includes('PERMISSION_DENIED') || raw.includes('403')) {
    return {
      status: 403,
      message: 'Gemini API key was rejected. Please verify your key in Settings > Secrets.',
    };
  }
  if (raw.includes('RESOURCE_EXHAUSTED') || raw.includes('429')) {
    return {
      status: 429,
      message: 'AI rate limit or free-tier quota reached. Please wait a moment and try again.',
    };
  }
  if (raw.includes('NOT_FOUND') || raw.includes('404')) {
    return {
      status: 502,
      message: 'The configured AI model is currently unavailable. Please try again later.',
    };
  }
  if (raw.includes('INVALID_ARGUMENT') || raw.includes('400')) {
    return {
      status: 400,
      message: 'The request could not be processed. Please shorten your input and try again.',
    };
  }
  if (raw.includes('UNAVAILABLE') || raw.includes('503') || raw.toLowerCase().includes('high demand')) {
    return {
      status: 503,
      message: 'The AI service is temporarily experiencing high demand. Please try again in a moment.',
    };
  }
  if (raw.toLowerCase().includes('timeout') || raw.toLowerCase().includes('abort')) {
    return {
      status: 504,
      message: 'The AI service took too long to respond. Please try again.',
    };
  }
  return {
    status: 500,
    message: 'Could not generate content right now. Please try again in a moment.',
  };
}

async function generateText(
  systemInstruction: string,
  prompt: string,
  thinkingLevel: 'minimal' | 'low' | 'medium' = 'low'
): Promise<string> {
  if (!process.env.GEMINI_API_KEY) {
    throw new Error('MISSING_GEMINI_API_KEY');
  }
  const interaction = await getAiClient().interactions.create({
    model: MODEL,
    input: prompt,
    system_instruction: systemInstruction,
    generation_config: { thinking_level: thinkingLevel },
    store: false,
  });
  const text = interaction.output_text?.trim();
  if (!text) {
    throw new Error('EMPTY_MODEL_OUTPUT');
  }
  return text;
}

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);

app.use((_req: Request, res: Response, next: NextFunction) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

app.use(express.json({ limit: '1mb' }));

// Return clean JSON errors on malformed request payloads instead of Express HTML
app.use((err: unknown, _req: Request, res: Response, next: NextFunction) => {
  if (err && typeof err === 'object' && 'status' in err && (err as { status?: number }).status === 400) {
    res.status(400).json({ error: 'Invalid JSON request payload.' });
    return;
  }
  if (err && typeof err === 'object' && 'type' in err && (err as { type?: string }).type === 'entity.too.large') {
    res.status(413).json({ error: 'Request payload is too large.' });
    return;
  }
  next(err);
});

// Lightweight per-IP sliding-window rate limiter for AI endpoints
const aiRateBuckets = new Map<string, number[]>();
const AI_RATE_LIMIT = 30;
const AI_RATE_WINDOW_MS = 60_000;

function aiRateLimit(req: Request, res: Response, next: NextFunction) {
  const key = req.ip || 'unknown';
  const now = Date.now();
  const recent = (aiRateBuckets.get(key) ?? []).filter((ts) => now - ts < AI_RATE_WINDOW_MS);
  if (recent.length >= AI_RATE_LIMIT) {
    res.status(429).json({ error: 'Too many AI requests. Please wait a minute and try again.' });
    return;
  }
  recent.push(now);
  aiRateBuckets.set(key, recent);
  if (aiRateBuckets.size > 500) {
    for (const [k, list] of aiRateBuckets.entries()) {
      if (list.every((ts) => now - ts >= AI_RATE_WINDOW_MS)) aiRateBuckets.delete(k);
    }
  }
  next();
}

app.use('/api/ai', aiRateLimit);

app.get('/api/health', (_req: Request, res: Response) => {
  res.json({ ok: true, aiConfigured: Boolean(process.env.GEMINI_API_KEY) });
});

app.post('/api/ai/ad-writer', async (req: Request, res: Response) => {
  try {
    const productName = cleanText(req.body?.productName, 140);
    const pricePkr = cleanNumber(req.body?.pricePkr);
    const platform = cleanText(req.body?.platform, 40) || 'Instagram & Facebook';
    const language = cleanText(req.body?.language, 20) || 'en';
    const tone = cleanText(req.body?.tone, 40) || 'Friendly & Persuasive';
    const audience = cleanText(req.body?.audience, 120) || 'Pakistani online shoppers';
    const details = cleanText(req.body?.details, 500);
    const shopName = cleanText(req.body?.shopName, 120);
    const city = cleanText(req.body?.city, 80);
    const phone = cleanText(req.body?.phone, 30);

    if (!productName) {
      res.status(400).json({ error: 'Please enter a product name.' });
      return;
    }

    const systemInstruction = `You are DukaanAI, an expert social media copywriter for Pakistani small businesses.
${languageInstruction(language)}
Rules:
- Produce ready-to-post copy with NO meta preamble ("Here is your ad:") and NO markdown code fences.
- Structure: Catchy Hook line, 2-3 punchy benefit lines, Price & Delivery line (use exact PKR price if provided), Clear Call-to-Action, and 5-7 relevant Pakistani hashtags.`;

    const prompt = [
      `Write a ${platform} advertisement.`,
      `Product: ${productName}`,
      pricePkr !== undefined ? `Price: Rs. ${pricePkr.toLocaleString('en-PK')}` : '',
      `Tone: ${tone}`,
      `Target buyers: ${audience}`,
      shopName ? `Shop name: ${shopName}` : '',
      city ? `City: ${city}` : '',
      phone ? `Order WhatsApp/Phone: ${phone}` : '',
      details ? `Extra details/offer: ${details}` : '',
    ]
      .filter(Boolean)
      .join('\n');

    const output = await generateText(systemInstruction, prompt);
    res.json({ output });
  } catch (err) {
    console.error('ad-writer error:', err);
    const formatted = formatGeminiError(err);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

app.post('/api/ai/product-description', async (req: Request, res: Response) => {
  try {
    const productName = cleanText(req.body?.productName, 140);
    const pricePkr = cleanNumber(req.body?.pricePkr);
    const category = cleanText(req.body?.category, 80) || 'General Retail';
    const language = cleanText(req.body?.language, 20) || 'en';
    const features = cleanText(req.body?.features, 600);
    const shopName = cleanText(req.body?.shopName, 120);

    if (!productName) {
      res.status(400).json({ error: 'Please enter a product name.' });
      return;
    }

    const systemInstruction = `You are DukaanAI, a retail product catalog writer for Pakistani shops and online sellers.
${languageInstruction(language)}
Rules:
- Return clean, ready-to-paste product copy with NO meta preamble.
- Include: Short Headline, 2-sentence overview focused on quality and value, 4 bullet points using "- ", Price & Availability line, and a 1-line Short Caption.`;

    const prompt = [
      `Product: ${productName}`,
      `Category: ${category}`,
      pricePkr !== undefined ? `Price: Rs. ${pricePkr.toLocaleString('en-PK')}` : '',
      shopName ? `Shop: ${shopName}` : '',
      features ? `Specs / materials / details: ${features}` : '',
    ]
      .filter(Boolean)
      .join('\n');

    const output = await generateText(systemInstruction, prompt);
    res.json({ output });
  } catch (err) {
    console.error('product-description error:', err);
    const formatted = formatGeminiError(err);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

app.post('/api/ai/customer-reply', async (req: Request, res: Response) => {
  try {
    const customerMessage = cleanText(req.body?.customerMessage, 800);
    const scenario = cleanText(req.body?.scenario, 80) || 'Price Inquiry';
    const tone = cleanText(req.body?.tone, 40) || 'Polite & Warm';
    const language = cleanText(req.body?.language, 20) || 'en';
    const productContext = cleanText(req.body?.productContext, 300);
    const pricePkr = cleanNumber(req.body?.pricePkr);
    const shopName = cleanText(req.body?.shopName, 120);
    const deliveryNote = cleanText(req.body?.deliveryNote, 300);

    if (!customerMessage) {
      res.status(400).json({ error: 'Please enter the customer message.' });
      return;
    }

    const systemInstruction = `You are DukaanAI, helping Pakistani small business owners reply politely on WhatsApp, Instagram DMs, and Messenger.
${languageInstruction(language)}
Rules:
- Reply directly as the shopkeeper so the user can copy and send immediately (no meta explanation).
- Keep the reply concise (3-6 short lines), respectful, and helpful.`;

    const prompt = [
      `Scenario: ${scenario}`,
      `Tone: ${tone}`,
      `Customer message: "${customerMessage}"`,
      productContext ? `Product / stock context: ${productContext}` : '',
      pricePkr !== undefined ? `Price: Rs. ${pricePkr.toLocaleString('en-PK')}` : '',
      shopName ? `Shop name: ${shopName}` : '',
      deliveryNote ? `Delivery policy: ${deliveryNote}` : '',
    ]
      .filter(Boolean)
      .join('\n');

    const output = await generateText(systemInstruction, prompt);
    res.json({ output });
  } catch (err) {
    console.error('customer-reply error:', err);
    const formatted = formatGeminiError(err);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

app.post('/api/ai/translate', async (req: Request, res: Response) => {
  try {
    const sourceText = cleanText(req.body?.sourceText, 2500);
    const targetLanguage = cleanText(req.body?.targetLanguage, 20) || 'ur';
    const tone = cleanText(req.body?.tone, 40) || 'Natural Business';

    if (!sourceText) {
      res.status(400).json({ error: 'Please enter text to translate.' });
      return;
    }

    const targetLabel =
      targetLanguage === 'ur'
        ? 'Urdu script (Nastaliq-friendly Pakistani Urdu)'
        : targetLanguage === 'roman_ur'
          ? 'Roman Urdu (natural Pakistani WhatsApp style)'
          : 'English (clear Pakistani business English)';

    const systemInstruction = `You are DukaanAI, translating business text between English, Urdu script, and Roman Urdu.
Rules:
- Translate accurately into ${targetLabel} with a ${tone} tone.
- Preserve all PKR prices, phone numbers, dates, order numbers, and product names.
- Output ONLY the translated text with no quotes or preamble.`;

    const output = await generateText(systemInstruction, `Translate:\n\n${sourceText}`, 'minimal');
    res.json({ output });
  } catch (err) {
    console.error('translate error:', err);
    const formatted = formatGeminiError(err);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

// Grounded AI retail insights using strictly the anonymized/aggregate metrics the user explicitly opts to send
app.post('/api/ai/insights', async (req: Request, res: Response) => {
  try {
    const mode = cleanText(req.body?.mode, 40);
    const language = cleanText(req.body?.language, 20) || 'en';
    const question = cleanText(req.body?.question, 500);
    const metricsSummary = cleanText(req.body?.metricsSummary, 2500);

    if (!['sales_summary', 'low_stock_advice', 'business_insight'].includes(mode)) {
      res.status(400).json({ error: 'Invalid insight mode.' });
      return;
    }
    if (!metricsSummary) {
      res.status(400).json({ error: 'No business metrics were provided for analysis.' });
      return;
    }

    const systemInstruction = `You are DukaanAI, a practical retail advisor for Pakistani small shopkeepers.
${languageInstruction(language)}
CRITICAL ACCURACY RULES:
- Base EVERY number, product name, and claim STRICTLY on the provided shop data snapshot below.
- Do NOT invent, estimate, or fabricate any sales figures, percentages, dates, or products that are not in the snapshot.
- If a metric is 0 or missing, clearly state that no data is recorded for it yet and recommend what the shopkeeper should log next.
- Keep advice concise, actionable, and easy to scan using plain headings and "- " bullet points (no markdown tables or code blocks).`;

    const modeTask =
      mode === 'sales_summary'
        ? 'Write a clear, concise summary of today and overall sales, expenses, profit, and top-level trends based ONLY on the recorded data.'
        : mode === 'low_stock_advice'
          ? 'Review the low-stock and out-of-stock products listed below and give prioritized restocking advice and quick actions.'
          : 'Provide 3-5 practical retail insights for improving margin, stock turnover, and customer follow-up based ONLY on the snapshot.';

    const prompt = [
      modeTask,
      question ? `Shopkeeper question: ${question}` : '',
      '',
      'Recorded shop data snapshot (real user values only):',
      metricsSummary,
    ]
      .filter((line) => line !== undefined)
      .join('\n');

    const output = await generateText(systemInstruction, prompt);
    res.json({ output });
  } catch (err) {
    console.error('insights error:', err);
    const formatted = formatGeminiError(err);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

app.post('/api/ai/customer-promo', async (req: Request, res: Response) => {
  try {
    const customerName = cleanText(req.body?.customerName, 100);
    const segment = cleanText(req.body?.segment, 30) || 'returning';
    const favoriteProducts = cleanText(req.body?.favoriteProducts, 300);
    const loyaltyPoints = cleanNumber(req.body?.loyaltyPoints);
    const offerDetails = cleanText(req.body?.offerDetails, 300);
    const language = cleanText(req.body?.language, 20) || 'roman_ur';
    const shopName = cleanText(req.body?.shopName, 120);
    const shopPhone = cleanText(req.body?.shopPhone, 30);

    if (!customerName) {
      res.status(400).json({ error: 'Customer name is required.' });
      return;
    }

    const systemInstruction = `You are DukaanAI, writing warm, respectful WhatsApp promotional message drafts for Pakistani small shopkeepers to manually review and copy.
${languageInstruction(language)}
Rules:
- Output ONLY the message draft ready to copy for WhatsApp (no meta explanation or quotes).
- Keep it concise (3-5 short lines), polite, and personalized strictly using the details provided.
- Do NOT invent discounts, prices, or product names that were not provided.`;

    const prompt = [
      `Write a personal WhatsApp message draft for customer: ${customerName}`,
      `Customer group: ${segment}`,
      favoriteProducts ? `Products they previously bought: ${favoriteProducts}` : '',
      loyaltyPoints !== undefined && loyaltyPoints > 0
        ? `Available loyalty points: ${Math.floor(loyaltyPoints)} pts`
        : '',
      offerDetails ? `Offer / reminder from shopkeeper: ${offerDetails}` : '',
      shopName ? `Shop name: ${shopName}` : '',
      shopPhone ? `Shop WhatsApp/phone: ${shopPhone}` : '',
    ]
      .filter(Boolean)
      .join('\n');

    const output = await generateText(systemInstruction, prompt, 'low');
    res.json({ output });
  } catch (err) {
    console.error('customer-promo error:', err);
    const formatted = formatGeminiError(err);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

// --- Secure Owner & Staff Authentication Routes (scrypt + HMAC Bearer + Firebase ID token check) ---
const STAFF_SESSION_SECRET =
  process.env.STAFF_SESSION_SECRET || crypto.randomBytes(32).toString('hex');
const STAFF_SESSION_TTL_MS = 12 * 60 * 60 * 1000; // 12-hour shift session

let firebaseWebApiKey = process.env.FIREBASE_WEB_API_KEY || '';
if (!firebaseWebApiKey) {
  try {
    const cfgRaw = fs.readFileSync(path.resolve(__dirname, 'firebase-applet-config.json'), 'utf8');
    const cfg = JSON.parse(cfgRaw) as { apiKey?: string };
    firebaseWebApiKey = typeof cfg.apiKey === 'string' ? cfg.apiKey : '';
  } catch {
    firebaseWebApiKey = '';
  }
}

const VALID_STAFF_ROLES = new Set(['cashier', 'manager', 'inventory_clerk']);
const STAFF_PERMISSION_KEYS = [
  'pos',
  'products',
  'inventory',
  'customers',
  'suppliers',
  'refunds',
  'expenses',
  'reports',
  'ai_assistant',
  'viewAllShifts',
] as const;

type StaffPermMap = Record<(typeof STAFF_PERMISSION_KEYS)[number], boolean>;

function sanitizePermissions(input: unknown): StaffPermMap {
  const src = input && typeof input === 'object' ? (input as Record<string, unknown>) : {};
  return {
    pos: Boolean(src.pos),
    products: Boolean(src.products),
    inventory: Boolean(src.inventory),
    customers: Boolean(src.customers),
    suppliers: Boolean(src.suppliers),
    refunds: Boolean(src.refunds),
    expenses: Boolean(src.expenses),
    reports: Boolean(src.reports),
    ai_assistant: Boolean(src.ai_assistant),
    viewAllShifts: Boolean(src.viewAllShifts),
  };
}

function hashStaffPassword(plainPassword: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(plainPassword, salt, 64).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

function verifyStaffPassword(plainPassword: string, storedHash: string): boolean {
  if (typeof storedHash !== 'string' || !storedHash.startsWith('scrypt$')) return false;
  const parts = storedHash.split('$');
  if (parts.length !== 3) return false;
  const [, salt, hexDigest] = parts;
  if (!salt || !hexDigest || salt.length < 16 || hexDigest.length !== 128) return false;
  try {
    const derived = crypto.scryptSync(plainPassword, salt, 64);
    const expected = Buffer.from(hexDigest, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

interface StaffTokenPayload {
  sub: string;
  ownerId: string;
  employeeCode: string;
  name: string;
  username: string;
  contactPhone?: string;
  assignedBranch?: string;
  shiftTiming?: string;
  profileCompleted: boolean;
  role: string;
  permissions: StaffPermMap;
  passwordVersion: number;
  iat: number;
  exp: number;
}

function signStaffToken(payload: StaffTokenPayload): string {
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', STAFF_SESSION_SECRET)
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

function verifyStaffToken(token: string): StaffTokenPayload | null {
  if (typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;
  try {
    const expectedSig = crypto
      .createHmac('sha256', STAFF_SESSION_SECRET)
      .update(encoded)
      .digest();
    const actualSig = Buffer.from(sig, 'base64url');
    if (expectedSig.length !== actualSig.length) return null;
    if (!crypto.timingSafeEqual(expectedSig, actualSig)) return null;
    const payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as StaffTokenPayload;
    if (!payload || typeof payload.exp !== 'number' || Date.now() > payload.exp) return null;
    if (typeof payload.sub !== 'string' || typeof payload.ownerId !== 'string') return null;
    return payload;
  } catch {
    return null;
  }
}

async function verifyOwnerFirebaseIdToken(
  req: Request
): Promise<{ uid: string; emailVerified: boolean; isGoogleProvider: boolean; email: string } | null> {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return null;
  const idToken = header.slice(7).trim();
  if (!idToken || !firebaseWebApiKey) return null;
  try {
    const resp = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(firebaseWebApiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
      }
    );
    if (!resp.ok) return null;
    const data = (await resp.json()) as {
      users?: {
        localId?: string;
        email?: string;
        emailVerified?: boolean;
        disabled?: boolean;
        providerUserInfo?: { providerId?: string }[];
      }[];
    };
    const user = data.users?.[0];
    if (!user?.localId || user.disabled === true) return null;
    const isGoogleProvider = Boolean(
      user.providerUserInfo?.some((p) => p.providerId === 'google.com')
    );
    return {
      uid: user.localId,
      emailVerified: Boolean(user.emailVerified),
      isGoogleProvider,
      email: typeof user.email === 'string' ? user.email : '',
    };
  } catch {
    return null;
  }
}

// Per-IP sliding-window rate limiter for staff auth routes
const staffRateBuckets = new Map<string, number[]>();
const STAFF_RATE_LIMIT = 40;
const STAFF_RATE_WINDOW_MS = 5 * 60_000;

function staffRateLimit(req: Request, res: Response, next: NextFunction) {
  const key = req.ip || 'unknown';
  const now = Date.now();
  const recent = (staffRateBuckets.get(key) ?? []).filter((ts) => now - ts < STAFF_RATE_WINDOW_MS);
  if (recent.length >= STAFF_RATE_LIMIT) {
    res.status(429).json({ error: 'Too many authentication attempts. Please wait a few minutes.' });
    return;
  }
  recent.push(now);
  staffRateBuckets.set(key, recent);
  if (staffRateBuckets.size > 500) {
    for (const [k, list] of staffRateBuckets.entries()) {
      if (list.every((ts) => now - ts >= STAFF_RATE_WINDOW_MS)) staffRateBuckets.delete(k);
    }
  }
  next();
}

app.use('/api/staff', staffRateLimit);

// Owner-only password hashing endpoint (never stores or returns plain-text passwords)
app.post('/api/staff/hash-password', async (req: Request, res: Response) => {
  const isDemo = req.body?.demoMode === true;
  if (!isDemo) {
    const owner = await verifyOwnerFirebaseIdToken(req);
    if (!owner || (!owner.emailVerified && !owner.isGoogleProvider)) {
      res.status(401).json({ error: 'Verified owner sign-in is required to set staff passwords.' });
      return;
    }
  }
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  if (password.length < 6 || password.length > 128) {
    res.status(400).json({ error: 'Staff password must be between 6 and 128 characters.' });
    return;
  }
  const passwordHash = hashStaffPassword(password);
  res.json({ passwordHash });
});

// Staff login verification against server-side salted scrypt hash
app.post('/api/staff/verify-login', async (req: Request, res: Response) => {
  const isDemo = req.body?.demoMode === true;
  const ownerId = cleanText(req.body?.ownerId, 128);
  const username = cleanText(req.body?.username, 40).toLowerCase();
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  const staffId = cleanText(req.body?.staffId, 128);
  const employeeCode = cleanText(req.body?.employeeCode, 24)
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '')
    .slice(0, 24);
  const name = cleanText(req.body?.name, 100);
  const contactPhone = cleanText(req.body?.contactPhone, 30);
  const assignedBranch = cleanText(req.body?.assignedBranch, 100);
  const shiftTiming = cleanText(req.body?.shiftTiming, 60);
  const profileCompleted = req.body?.profileCompleted === true;
  const role = cleanText(req.body?.role, 30);
  const active = req.body?.active === true;
  const passwordHash = typeof req.body?.passwordHash === 'string' ? req.body.passwordHash : '';
  const passwordVersion = Number.isInteger(req.body?.passwordVersion)
    ? Number(req.body.passwordVersion)
    : 1;
  const permissions = sanitizePermissions(req.body?.permissions);

  if (!isDemo) {
    const verifiedOwner = await verifyOwnerFirebaseIdToken(req);
    if (
      !verifiedOwner ||
      (!verifiedOwner.emailVerified && !verifiedOwner.isGoogleProvider) ||
      verifiedOwner.uid !== ownerId
    ) {
      res.status(401).json({ error: 'Shop terminal must be unlocked by the verified shop owner.' });
      return;
    }
  }

  if (!username || !password || !staffId || !ownerId) {
    res.status(400).json({ error: 'Please enter both username and password.' });
    return;
  }
  if (!active) {
    res.status(403).json({ error: 'This staff account is deactivated. Contact the shop owner.' });
    return;
  }
  if (!VALID_STAFF_ROLES.has(role)) {
    res.status(400).json({ error: 'Invalid staff role.' });
    return;
  }

  const ok = verifyStaffPassword(password, passwordHash);
  if (!ok) {
    res.status(401).json({ error: 'Invalid username or password.' });
    return;
  }

  const now = Date.now();
  const resolvedCode = employeeCode || `EMP-${staffId.replace(/[^a-zA-Z0-9]/g, '').slice(-4).toUpperCase() || '0000'}`;
  const payload: StaffTokenPayload = {
    sub: staffId,
    ownerId,
    employeeCode: resolvedCode,
    name: name || username,
    username,
    contactPhone: contactPhone || undefined,
    assignedBranch: assignedBranch || undefined,
    shiftTiming: shiftTiming || undefined,
    profileCompleted,
    role,
    permissions,
    passwordVersion,
    iat: now,
    exp: now + STAFF_SESSION_TTL_MS,
  };
  const token = signStaffToken(payload);
  res.json({
    token,
    staff: {
      staffId: payload.sub,
      ownerId: payload.ownerId,
      employeeCode: payload.employeeCode,
      name: payload.name,
      username: payload.username,
      contactPhone: payload.contactPhone,
      assignedBranch: payload.assignedBranch,
      shiftTiming: payload.shiftTiming,
      profileCompleted: payload.profileCompleted,
      role: payload.role,
      permissions: payload.permissions,
      passwordVersion: payload.passwordVersion,
      loginTime: new Date(now).toISOString(),
    },
  });
});

app.get('/api/staff/verify-session', (req: Request, res: Response) => {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Missing staff session token.' });
    return;
  }
  const payload = verifyStaffToken(header.slice(7).trim());
  if (!payload) {
    res.status(401).json({ error: 'Staff session expired or invalid. Please sign in again.' });
    return;
  }
  res.json({ ok: true, staff: payload });
});

app.post('/api/staff/check-permission', (req: Request, res: Response) => {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Missing staff session token.' });
    return;
  }
  const payload = verifyStaffToken(header.slice(7).trim());
  if (!payload) {
    res.status(401).json({ error: 'Staff session expired or invalid.' });
    return;
  }
  const perm = cleanText(req.body?.permission, 40) as keyof StaffPermMap;
  if (!STAFF_PERMISSION_KEYS.includes(perm)) {
    res.status(400).json({ error: 'Unknown permission requested.' });
    return;
  }
  if (!payload.permissions[perm]) {
    res.status(403).json({ error: 'You do not have permission for this action.' });
    return;
  }
  res.json({ ok: true, allowed: true, staffId: payload.sub });
});

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const viteReady = (async () => {
      const { createServer: createViteServer } = await import('vite');
      return createViteServer({
        server: { middlewareMode: true },
        appType: 'spa',
      });
    })();

    app.use((req: Request, res: Response, next: NextFunction) => {
      if (req.path.startsWith('/api/')) {
        next();
        return;
      }
      viteReady
        .then((vite) => vite.middlewares(req, res, next))
        .catch((err) => {
          console.error('Vite middleware initialization failed:', err);
          res.status(503).send('Dev server is still initializing. Please refresh in a moment.');
        });
    });

    app.listen(PORT, HOST, () => {
      console.log(`DukaanAI server running on http://localhost:${PORT}`);
    });

    // Surface startup errors immediately instead of silently hanging
    await viteReady;
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get('*', (_req: Request, res: Response) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
    app.listen(PORT, HOST, () => {
      console.log(`DukaanAI server running on http://localhost:${PORT}`);
    });
  }
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});

import crypto from 'node:crypto';
import fs from 'node:fs';
import http, { type IncomingMessage, type ServerResponse } from 'node:http';
import path from 'node:path';

export interface EmbeddedServerHandle {
  url: string;
  port: number;
  close: () => Promise<void>;
}

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.wasm': 'application/wasm',
};

const MAX_BODY_BYTES = 256 * 1024;
const SESSION_SECRET = process.env.STAFF_SESSION_SECRET || crypto.randomBytes(32).toString('hex');
const SESSION_TTL_MS = 12 * 60 * 60 * 1000;
const VALID_STAFF_ROLES = new Set(['cashier', 'manager', 'inventory_clerk']);
const STAFF_PERM_KEYS = [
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

type StaffPermMap = Record<(typeof STAFF_PERM_KEYS)[number], boolean>;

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

function cleanText(val: unknown, maxLen: number): string {
  return typeof val === 'string' ? val.trim().slice(0, maxLen) : '';
}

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

function hashPassword(plain: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(plain, salt, 64).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

function verifyPassword(plain: string, storedHash: string): boolean {
  if (typeof storedHash !== 'string' || !storedHash.startsWith('scrypt$')) return false;
  const parts = storedHash.split('$');
  if (parts.length !== 3) return false;
  const [, salt, hexDigest] = parts;
  if (!salt || !hexDigest || salt.length < 16 || hexDigest.length !== 128) return false;
  try {
    const derived = crypto.scryptSync(plain, salt, 64);
    const expected = Buffer.from(hexDigest, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

function signStaffToken(payload: StaffTokenPayload): string {
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

function verifyStaffToken(token: string): StaffTokenPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;
  try {
    const expected = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest();
    const actual = Buffer.from(sig, 'base64url');
    if (expected.length !== actual.length) return null;
    if (!crypto.timingSafeEqual(expected, actual)) return null;
    const payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as StaffTokenPayload;
    if (!payload || typeof payload.exp !== 'number' || Date.now() > payload.exp) return null;
    if (typeof payload.sub !== 'string' || typeof payload.ownerId !== 'string') return null;
    return payload;
  } catch {
    return null;
  }
}

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  const json = JSON.stringify(body);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Cache-Control': 'no-store',
  });
  res.end(json);
}

async function readJsonBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let total = 0;
    req.on('data', (chunk: Buffer) => {
      total += chunk.length;
      if (total > MAX_BODY_BYTES) {
        reject(new Error('PAYLOAD_TOO_LARGE'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf8');
        if (!raw) return resolve({});
        const parsed = JSON.parse(raw);
        resolve(parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {});
      } catch {
        reject(new Error('INVALID_JSON'));
      }
    });
    req.on('error', reject);
  });
}

function loadPublicFirebaseWebApiKey(configPath: string): string {
  if (process.env.FIREBASE_WEB_API_KEY) return process.env.FIREBASE_WEB_API_KEY;
  try {
    const raw = fs.readFileSync(configPath, 'utf8');
    const parsed = JSON.parse(raw) as { apiKey?: string };
    return typeof parsed.apiKey === 'string' ? parsed.apiKey : '';
  } catch {
    return '';
  }
}

async function verifyOwnerToken(
  req: IncomingMessage,
  firebaseApiKey: string
): Promise<{ uid: string; emailVerified: boolean; isGoogleProvider: boolean } | null> {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return null;
  const idToken = header.slice(7).trim();
  if (!idToken || !firebaseApiKey) return null;
  try {
    const resp = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(firebaseApiKey)}`,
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
    };
  } catch {
    return null;
  }
}

/**
 * Serves the built DukaanAI renderer (`dist/`) strictly on loopback `127.0.0.1`
 * with ephemeral port 0 so users never need CMD or manual localhost setup.
 * Also handles local scrypt staff authentication routes with zero bundled secrets.
 */
export async function startEmbeddedServer(options: {
  distDir: string;
  firebaseConfigPath: string;
}): Promise<EmbeddedServerHandle> {
  const distRoot = path.resolve(options.distDir);
  const firebaseApiKey = loadPublicFirebaseWebApiKey(options.firebaseConfigPath);

  const server = http.createServer(async (req, res) => {
    const method = req.method || 'GET';
    const rawUrl = req.url || '/';
    const urlPath = rawUrl.split('?')[0] || '/';

    if (urlPath === '/api/health' && method === 'GET') {
      sendJson(res, 200, {
        ok: true,
        desktop: true,
        aiConfigured: false,
      });
      return;
    }

    if (urlPath.startsWith('/api/staff/')) {
      if (urlPath === '/api/staff/hash-password' && method === 'POST') {
        try {
          const body = await readJsonBody(req);
          const isDemo = body.demoMode === true;
          if (!isDemo) {
            const owner = await verifyOwnerToken(req, firebaseApiKey);
            if (!owner || (!owner.emailVerified && !owner.isGoogleProvider)) {
              sendJson(res, 401, {
                error: 'Verified owner sign-in is required to set staff passwords.',
              });
              return;
            }
          }
          const password = typeof body.password === 'string' ? body.password : '';
          if (password.length < 6 || password.length > 128) {
            sendJson(res, 400, { error: 'Staff password must be between 6 and 128 characters.' });
            return;
          }
          sendJson(res, 200, { passwordHash: hashPassword(password) });
        } catch {
          sendJson(res, 400, { error: 'Invalid request payload.' });
        }
        return;
      }

      if (urlPath === '/api/staff/verify-login' && method === 'POST') {
        try {
          const body = await readJsonBody(req);
          const isDemo = body.demoMode === true;
          const ownerId = cleanText(body.ownerId, 128);
          const username = cleanText(body.username, 40).toLowerCase();
          const password = typeof body.password === 'string' ? body.password : '';
          const staffId = cleanText(body.staffId, 128);
          const employeeCode = cleanText(body.employeeCode, 24)
            .toUpperCase()
            .replace(/[^A-Z0-9_-]/g, '');
          const name = cleanText(body.name, 100);
          const contactPhone = cleanText(body.contactPhone, 30);
          const assignedBranch = cleanText(body.assignedBranch, 100);
          const shiftTiming = cleanText(body.shiftTiming, 60);
          const profileCompleted = body.profileCompleted === true;
          const role = cleanText(body.role, 30);
          const active = body.active === true;
          const passwordHash = typeof body.passwordHash === 'string' ? body.passwordHash : '';
          const passwordVersion = Number.isInteger(body.passwordVersion)
            ? Number(body.passwordVersion)
            : 1;
          const permissions = sanitizePermissions(body.permissions);

          if (!isDemo) {
            const owner = await verifyOwnerToken(req, firebaseApiKey);
            if (!owner || (!owner.emailVerified && !owner.isGoogleProvider) || owner.uid !== ownerId) {
              sendJson(res, 401, {
                error: 'Shop terminal must be unlocked by the verified shop owner.',
              });
              return;
            }
          }
          if (!username || !password || !staffId || !ownerId) {
            sendJson(res, 400, { error: 'Please enter both username and password.' });
            return;
          }
          if (!active) {
            sendJson(res, 403, { error: 'This staff account is deactivated. Contact the shop owner.' });
            return;
          }
          if (!VALID_STAFF_ROLES.has(role)) {
            sendJson(res, 400, { error: 'Invalid staff role.' });
            return;
          }
          if (!verifyPassword(password, passwordHash)) {
            sendJson(res, 401, { error: 'Invalid username or password.' });
            return;
          }

          const now = Date.now();
          const resolvedCode =
            employeeCode ||
            `EMP-${staffId.replace(/[^a-zA-Z0-9]/g, '').slice(-4).toUpperCase() || '0000'}`;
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
            exp: now + SESSION_TTL_MS,
          };
          const token = signStaffToken(payload);
          sendJson(res, 200, {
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
        } catch {
          sendJson(res, 400, { error: 'Invalid request payload.' });
        }
        return;
      }

      if (urlPath === '/api/staff/verify-session' && method === 'GET') {
        const header = req.headers.authorization;
        if (!header || !header.startsWith('Bearer ')) {
          sendJson(res, 401, { error: 'Missing staff session token.' });
          return;
        }
        const payload = verifyStaffToken(header.slice(7).trim());
        if (!payload) {
          sendJson(res, 401, { error: 'Staff session expired or invalid.' });
          return;
        }
        sendJson(res, 200, { ok: true, staff: payload });
        return;
      }

      if (urlPath === '/api/staff/check-permission' && method === 'POST') {
        const header = req.headers.authorization;
        if (!header || !header.startsWith('Bearer ')) {
          sendJson(res, 401, { error: 'Missing staff session token.' });
          return;
        }
        const payload = verifyStaffToken(header.slice(7).trim());
        if (!payload) {
          sendJson(res, 401, { error: 'Staff session expired or invalid.' });
          return;
        }
        const body = await readJsonBody(req).catch((): Record<string, unknown> => ({}));
        const perm = cleanText(body.permission, 40) as keyof StaffPermMap;
        if (!STAFF_PERM_KEYS.includes(perm)) {
          sendJson(res, 400, { error: 'Unknown permission requested.' });
          return;
        }
        if (!payload.permissions[perm]) {
          sendJson(res, 403, { error: 'You do not have permission for this action.' });
          return;
        }
        sendJson(res, 200, { ok: true, allowed: true, staffId: payload.sub });
        return;
      }
    }

    if (urlPath.startsWith('/api/ai/')) {
      sendJson(res, 503, {
        error: 'Cloud AI Assistant requires a configured DukaanAI API server URL.',
      });
      return;
    }

    // Serve static files strictly confined within distRoot
    let decodedPath = '/';
    try {
      decodedPath = decodeURIComponent(urlPath);
    } catch {
      res.writeHead(400);
      res.end('Bad Request');
      return;
    }
    const relativeTarget = decodedPath === '/' ? 'index.html' : decodedPath.replace(/^\/+/, '');
    const candidate = path.resolve(distRoot, relativeTarget);
    if (!candidate.startsWith(distRoot + path.sep) && candidate !== distRoot) {
      res.writeHead(403);
      res.end('Forbidden');
      return;
    }

    let filePath = candidate;
    if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
      // SPA fallback for client routes
      filePath = path.join(distRoot, 'index.html');
    }
    if (!fs.existsSync(filePath)) {
      res.writeHead(404);
      res.end('DukaanAI renderer build not found. Run npm run desktop:build first.');
      return;
    }

    const ext = path.extname(filePath).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';
    res.writeHead(200, {
      'Content-Type': contentType,
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'strict-origin-when-cross-origin',
      'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=31536000, immutable',
    });
    fs.createReadStream(filePath).pipe(res);
  });

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => resolve());
  });

  const addr = server.address();
  const port = addr && typeof addr === 'object' ? addr.port : 0;
  return {
    url: `http://127.0.0.1:${port}`,
    port,
    close: () =>
      new Promise<void>((resolve) => {
        server.close(() => resolve());
      }),
  };
}

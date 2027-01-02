import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { handleLocalApiRequest } from './localApiRouter';
import type { LlamaEngineManager } from './llamaEngine';
import type { DukaanSqliteStore } from './sqliteStore';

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

// Strict offline-only Content Security Policy: zero external scripts, fonts, or API origins allowed
export const OFFLINE_CSP_HEADER = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "connect-src 'self'",
  "media-src 'self' blob:",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');

/**
 * Serves the built DukaanAI renderer (`dist/`) strictly on loopback `127.0.0.1`
 * with ephemeral port 0. Zero internet connection, cloud services, or external APIs required.
 */
export async function startEmbeddedServer(options: {
  distDir: string;
  store: DukaanSqliteStore;
  appVersion?: string;
  aiEngine?: LlamaEngineManager;
}): Promise<EmbeddedServerHandle> {
  const distRoot = path.resolve(options.distDir);

  const server = http.createServer(async (req, res) => {
    const rawUrl = req.url || '/';
    const urlPath = rawUrl.split('?')[0] || '/';

    // Local-only API routes backed by encrypted SQLite + Argon2id + audit logs + local llama.cpp
    if (urlPath.startsWith('/api/')) {
      try {
        const handled = await handleLocalApiRequest(req, res, urlPath, {
          store: options.store,
          isDesktop: true,
          appVersion: options.appVersion ?? '1.0.0',
          aiEngine: options.aiEngine,
        });
        if (handled) return;
      } catch {
        if (!res.headersSent) {
          res.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8' });
          res.end(JSON.stringify({ error: 'Local server error.' }));
        }
        return;
      }
    }

    // Serve bundled static assets strictly confined within distRoot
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
      filePath = path.join(distRoot, 'index.html');
    }
    if (!fs.existsSync(filePath)) {
      res.writeHead(404);
      res.end('DukaanAI renderer build not found. Run npm run desktop:build first.');
      return;
    }

    const ext = path.extname(filePath).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';
    const relativeNorm = path.relative(distRoot, filePath).replace(/\\/g, '/');
    const isHashedAsset = relativeNorm.startsWith('assets/');
    const isUnversionedShell =
      ext === '.html' || ext === '.webmanifest' || relativeNorm === 'sw.js' || relativeNorm === 'theme-init.js';
    const headers: Record<string, string> = {
      'Content-Type': contentType,
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'DENY',
      'Referrer-Policy': 'no-referrer',
      'Cache-Control':
        ext === '.html'
          ? 'no-store'
          : isHashedAsset
            ? 'public, max-age=31536000, immutable'
            : isUnversionedShell
              ? 'no-cache'
              : 'public, max-age=86400',
    };
    if (ext === '.html') {
      headers['Content-Security-Policy'] = OFFLINE_CSP_HEADER;
    }
    res.writeHead(200, headers);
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

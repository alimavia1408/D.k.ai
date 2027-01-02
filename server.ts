import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { OFFLINE_CSP_HEADER } from './electron/embeddedServer';
import { LlamaEngineManager } from './electron/llamaEngine';
import { handleLocalApiRequest } from './electron/localApiRouter';
import { DukaanSqliteStore } from './electron/sqliteStore';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DATA_DIR = path.resolve(__dirname, '.dukaanai-data');
const DB_PATH = path.join(DATA_DIR, 'dukaanai-local.sqlite');
const AI_BIN_DIR = path.join(DATA_DIR, 'ai', 'bin');
const AI_MODELS_DIR = path.join(DATA_DIR, 'ai', 'models');
fs.mkdirSync(AI_BIN_DIR, { recursive: true });
fs.mkdirSync(AI_MODELS_DIR, { recursive: true });

const serverStore = new DukaanSqliteStore(DB_PATH);
serverStore.migratePlaintextRecords();

const aiEngine = new LlamaEngineManager({
  store: serverStore,
  extraBinDirs: [AI_BIN_DIR],
  extraModelDirs: [AI_MODELS_DIR],
});

async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT) || 3000;

  // Baseline security headers on every response
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    next();
  });

  // Mount the exact same 100% offline local API router used by Electron Desktop
  app.use(async (req, res, next) => {
    const urlPath = (req.originalUrl || req.url || '/').split('?')[0] || '/';
    if (!urlPath.startsWith('/api/')) {
      return next();
    }
    try {
      const handled = await handleLocalApiRequest(req, res, urlPath, {
        store: serverStore,
        isDesktop: false,
        appVersion: '1.0.0',
        aiEngine,
      });
      if (!handled) return next();
    } catch {
      if (!res.headersSent) {
        res.status(500).json({ error: 'Local server error.' });
      }
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get(/.*/, (_req, res) => {
      res.setHeader('Content-Security-Policy', OFFLINE_CSP_HEADER);
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`DukaanAI offline server running on http://localhost:${PORT}`);
    void aiEngine.initializeOnLaunch().catch(() => {});
  });
}

async function shutdown() {
  await aiEngine.unload('Server shutting down.', true);
  serverStore.close();
  process.exit(0);
}

process.on('SIGINT', () => {
  void shutdown();
});
process.on('SIGTERM', () => {
  void shutdown();
});

void startServer();

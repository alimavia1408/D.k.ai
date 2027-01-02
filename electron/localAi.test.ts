import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, it } from 'node:test';
import {
  buildLlamaServerArgs,
  checkRamSafetyForModel,
  computeFileSha256,
  DEFAULT_LOCAL_API_MODEL,
  DEFAULT_LOCAL_API_URL,
  detectHardwareCompatibility,
  getDefaultLocalAiSettings,
  getDiskSpaceInfo,
  getOnlineProviderConfigFromEnv,
  isValidLlamaServerExecutable,
  normalizeEngineMode,
  normalizeLocalApiUrl,
  sanitizeLocalAiSettings,
  validateGgufFile,
  type ModelPreset,
  type SystemMemoryInfo,
} from './localAiConfig';
import {
  buildCompactPromptContext,
  buildLocalChatMessages,
  buildReadOnlyShopAnalytics,
} from './localAiAnalytics';
import { isAllowedDownloadUrl, ModelDownloader } from './modelDownloader';
import { LocalAiEngineError, LlamaEngineManager } from './llamaEngine';
import { DukaanSqliteStore } from './sqliteStore';

const tempDirs: string[] = [];

function makeTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dukaanai-ai-test-'));
  tempDirs.push(dir);
  return dir;
}

function makeFakeGgufFile(dir: string, name: string, version = 3, magic = 'GGUF', sizeBytes = 1024 * 1024 + 64): string {
  const filePath = path.join(dir, name);
  const buf = Buffer.alloc(sizeBytes);
  buf.write(magic, 0, 'ascii');
  buf.writeUInt32LE(version, 4);
  fs.writeFileSync(filePath, buf);
  return filePath;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('Local AI config & 8GB RAM optimization', () => {
  it('provides safe defaults for 8GB RAM computers', () => {
    const def = getDefaultLocalAiSettings();
    assert.ok(def.contextSize === 1024 || def.contextSize === 2048);
    assert.ok(def.threads >= 1 && def.threads <= 4);
    assert.equal(def.idleUnloadMinutes, 5);
    assert.equal(def.minFreeRamMb, 1650);
    assert.equal(def.gpuLayers, 0);
  });

  it('sanitizes invalid settings and rejects malformed SHA-256 / null bytes', () => {
    const base = getDefaultLocalAiSettings();
    const out = sanitizeLocalAiSettings(
      {
        contextSize: 99999 as 2048,
        batchSize: 9999 as 256,
        threads: 999,
        maxTokens: 99999,
        temperature: 99,
        idleUnloadMinutes: 0,
        minFreeRamMb: 100,
        llamaServerPath: 'bad\0path',
        modelSha256: 'not-a-sha',
      },
      base
    );
    assert.equal(out.contextSize, base.contextSize);
    assert.equal(out.batchSize, base.batchSize);
    assert.ok(out.threads <= Math.max(1, os.cpus().length));
    assert.equal(out.maxTokens, 1024);
    assert.equal(out.temperature, 1.2);
    assert.equal(out.idleUnloadMinutes, 1);
    assert.equal(out.minFreeRamMb, 512);
    assert.equal(out.llamaServerPath, base.llamaServerPath);
    assert.equal(out.modelSha256, base.modelSha256);
  });

  it('validates GGUF v2/v3 headers and rejects non-GGUF, tiny, wrong extension, or symlinks', () => {
    const dir = makeTempDir();
    const validPath = makeFakeGgufFile(dir, 'qwen2.5-1.5b-instruct-q4_k_m.gguf', 3);
    const ok = validateGgufFile(validPath);
    assert.equal(ok.valid, true);
    assert.equal(ok.version, 3);
    assert.equal(ok.fileName, 'qwen2.5-1.5b-instruct-q4_k_m.gguf');

    const badExt = makeFakeGgufFile(dir, 'model.bin', 3);
    assert.equal(validateGgufFile(badExt).valid, false);

    const tiny = makeFakeGgufFile(dir, 'tiny.gguf', 3, 'GGUF', 1024);
    assert.equal(validateGgufFile(tiny).valid, false);

    const badMagic = makeFakeGgufFile(dir, 'fake.gguf', 3, 'NOPE');
    assert.equal(validateGgufFile(badMagic).valid, false);

    const badVer = makeFakeGgufFile(dir, 'v9.gguf', 9, 'GGUF');
    assert.equal(validateGgufFile(badVer).valid, false);

    const symPath = path.join(dir, 'link.gguf');
    fs.symlinkSync(validPath, symPath);
    const symCheck = validateGgufFile(symPath);
    assert.equal(symCheck.valid, false);
    assert.equal(symCheck.isSymlink, true);
  });

  it('computes streaming SHA-256 consistently', async () => {
    const dir = makeTempDir();
    const f = makeFakeGgufFile(dir, 'test.gguf', 3);
    const h1 = await computeFileSha256(f);
    const h2 = await computeFileSha256(f);
    assert.match(h1, /^[a-f0-9]{64}$/);
    assert.equal(h1, h2);
  });

  it('enforces RAM headroom checks for 8GB RAM laptops', () => {
    const settings = { ...getDefaultLocalAiSettings(), contextSize: 2048 as const, minFreeRamMb: 1650 };
    const tightMem: SystemMemoryInfo = {
      totalMb: 8192,
      freeMb: 1100,
      usedMb: 7092,
      usedPercent: 87,
      cpuCount: 4,
      recommendedThreads: 2,
      recommendedContext: 2048,
      isLowMemory: true,
      is8GbClass: true,
    };
    const healthyMem: SystemMemoryInfo = { ...tightMem, freeMb: 3800, usedMb: 4392, usedPercent: 54, isLowMemory: false };
    const modelBytes = 1120 * 1024 * 1024;
    const tightRes = checkRamSafetyForModel(tightMem, settings, modelBytes);
    assert.equal(tightRes.ok, false);
    assert.ok(tightRes.reason && tightRes.reason.includes('Insufficient free RAM'));

    const okRes = checkRamSafetyForModel(healthyMem, settings, modelBytes);
    assert.equal(okRes.ok, true);
  });

  it('builds loopback-only llama-server args without --mlock or shell risks', () => {
    const settings = { ...getDefaultLocalAiSettings(), modelPath: '/tmp/model.gguf', contextSize: 2048 as const, threads: 2 };
    const args = buildLlamaServerArgs(settings, 49152);
    assert.ok(args.includes('--host') && args[args.indexOf('--host') + 1] === '127.0.0.1');
    assert.ok(args.includes('--port') && args[args.indexOf('--port') + 1] === '49152');
    assert.ok(args.includes('-np') && args[args.indexOf('-np') + 1] === '1');
    assert.ok(args.includes('--no-webui'));
    assert.ok(args.includes('--log-disable'));
    assert.ok(!args.includes('--mlock'));
    assert.throws(() => buildLlamaServerArgs(settings, 80), /Invalid local AI loopback port/);
  });

  it('rejects non-llama-server binary names', () => {
    const dir = makeTempDir();
    const evil = path.join(dir, 'sh.exe');
    fs.writeFileSync(evil, 'not-llama');
    assert.equal(isValidLlamaServerExecutable(evil), false);
    const ok = path.join(dir, 'llama-server.exe');
    fs.writeFileSync(ok, 'placeholder');
    assert.equal(isValidLlamaServerExecutable(ok), true);
  });
});

describe('Read-only local analytics & PII-free RAG context', () => {
  it('computes accurate daily/weekly/monthly stats without double-counting POS Sale transactions', () => {
    const snapshot = {
      profile: {
        shopName: 'Al-Madina Mart',
        businessType: 'grocery',
        email: 'owner@secret.example',
        phone: '03001234567',
      },
      products: [
        { id: 'p1', name: 'Basmati Rice 5kg', sku: 'RICE-5', quantity: 4, lowStockThreshold: 5, purchasePricePkr: 1400, sellingPricePkr: 1800 },
        { id: 'p2', name: 'Cooking Oil 1L', sku: 'OIL-1', quantity: 30, lowStockThreshold: 8, purchasePricePkr: 450, sellingPricePkr: 550 },
      ],
      posSales: [
        {
          date: '2027-01-01',
          totalPkr: 3600,
          paymentMethod: 'cash',
          items: [{ productId: 'p1', name: 'Basmati Rice 5kg', quantity: 2, totalPkr: 3600 }],
        },
        {
          date: '2026-12-28',
          totalPkr: 5400,
          paymentMethod: 'card',
          items: [{ productId: 'p1', name: 'Basmati Rice 5kg', quantity: 3, totalPkr: 5400 }],
        },
      ],
      transactions: [
        // Auto-generated POS mirror (must NOT double count)
        { date: '2027-01-01', type: 'sale', amountPkr: 3600, description: 'POS Sale INV-001' },
        // Standalone manual sale (SHOULD count)
        { date: '2027-01-01', type: 'sale', amountPkr: 500, description: 'Loose sugar cash sale' },
        { date: '2027-01-01', type: 'expense', amountPkr: 400, description: 'Electricity bill' },
      ],
      refunds: [{ date: '2027-01-01', totalRefundPkr: 200 }],
      users: [{ username: 'ali', passwordHash: '$argon2id$secretHashValue' }],
      customers: [{ name: 'Ayesha', phone: '03219998888', email: 'ayesha@example.com' }],
    };

    const analytics = buildReadOnlyShopAnalytics(snapshot, '2027-01-01');
    assert.equal(analytics.daily.revenuePkr, 4100);
    assert.equal(analytics.daily.expensesPkr, 400);
    assert.equal(analytics.daily.refundsPkr, 200);
    assert.equal(analytics.daily.netProfitPkr, 3500);
    assert.equal(analytics.weekly.revenuePkr, 9500);
    assert.equal(analytics.inventory.lowStockCount, 1);
    assert.equal(analytics.inventory.outOfStockCount, 0);

    const riceDemand = analytics.demandEstimates.find((d) => d.productId === 'p1');
    assert.ok(riceDemand);
    assert.equal(riceDemand.soldLast7Days, 5);
    assert.equal(riceDemand.soldLast30Days, 5);
    assert.ok(riceDemand.avgDailyUnits > 0);
    assert.ok(riceDemand.recommendedReorderQty > 0);
    assert.ok(analytics.suggestedActions.some((a) => a.productId === 'p1'));

    const ctx = buildCompactPromptContext(analytics, 'Tell me about rice stock', 1200);
    assert.ok(ctx.includes('Basmati Rice 5kg'));
    assert.ok(!ctx.includes('owner@secret.example'));
    assert.ok(!ctx.includes('03001234567'));
    assert.ok(!ctx.includes('$argon2id$'));
    assert.ok(!ctx.includes('03219998888'));
    assert.ok(ctx.length <= 1220);

    const messages = buildLocalChatMessages({
      task: 'assistant_qa',
      language: 'ur',
      shopContext: ctx,
      userInput: 'کون سی چیز کم ہے؟',
    });
    assert.equal(messages.length, 2);
    assert.ok(messages[0].content.includes('Urdu'));
    assert.ok(messages[0].content.includes('READ-ONLY'));
  });
});

describe('LlamaEngineManager honest errors (zero fake replies)', () => {
  it('returns ENGINE_MISSING when llama-server is not installed and never mocks a reply', async () => {
    const dir = makeTempDir();
    const store = new DukaanSqliteStore(path.join(dir, 'test.sqlite'));
    try {
      const mgr = new LlamaEngineManager({
        store,
        extraBinDirs: [path.join(dir, 'empty-bin')],
        extraModelDirs: [path.join(dir, 'empty-models')],
      });
      mgr.updateSettings({ llamaServerPath: path.join(dir, 'nonexistent', 'llama-server') });
      const status = mgr.getStatus(false);
      assert.equal(status.ready, false);
      assert.equal(status.running, false);

      await assert.rejects(
        () => mgr.generateChat([{ role: 'user', content: 'Hello' }]),
        (err: unknown) => {
          assert.ok(err instanceof LocalAiEngineError);
          return err.code === 'ENGINE_MISSING' || err.code === 'MODEL_MISSING';
        }
      );
      await mgr.unload();
    } finally {
      store.close();
    }
  });
});

describe('Local OpenAI-compatible Qwen API integration', () => {
  it('defaults to 127.0.0.1:2414 and Bartowski Qwen2.5.1-Coder-1.5B Q4_K_M alias', () => {
    const def = getDefaultLocalAiSettings();
    assert.equal(def.engineMode, 'auto');
    assert.equal(def.localApiUrl, 'http://127.0.0.1:2414/v1/chat/completions');
    assert.equal(def.localApiModel, 'bartowski/Qwen2.5.1-Coder-1.5B-Instruct-GGUF:Q4_K_M');
    assert.equal(DEFAULT_LOCAL_API_URL, def.localApiUrl);
    assert.equal(DEFAULT_LOCAL_API_MODEL, def.localApiModel);
  });

  it('enforces strict loopback-only URL validation and normalizes base URLs', () => {
    const normBase = normalizeLocalApiUrl('http://127.0.0.1:2414');
    assert.equal(normBase.valid, true);
    assert.equal(normBase.url, 'http://127.0.0.1:2414/v1/chat/completions');
    assert.equal(normBase.modelsUrl, 'http://127.0.0.1:2414/v1/models');

    const normV1 = normalizeLocalApiUrl('http://localhost:2414/v1/');
    assert.equal(normV1.valid, true);
    assert.equal(normV1.url, 'http://localhost:2414/v1/chat/completions');
    assert.equal(normV1.modelsUrl, 'http://localhost:2414/v1/models');

    assert.equal(normalizeLocalApiUrl('https://127.0.0.1:2414/v1/chat/completions').valid, false);
    assert.equal(normalizeLocalApiUrl('http://api.openai.com/v1/chat/completions').valid, false);
    assert.equal(normalizeLocalApiUrl('http://192.168.1.25:2414/v1/chat/completions').valid, false);
    assert.equal(normalizeLocalApiUrl('http://user:pass@127.0.0.1:2414/v1/chat/completions').valid, false);
  });

  it('auto-detects local Qwen API without llama-server.exe and sends real chat requests', async () => {
    const dir = makeTempDir();
    const store = new DukaanSqliteStore(path.join(dir, 'qwen-api.sqlite'));
    let receivedPayload: Record<string, unknown> | null = null;

    const mockServer = http.createServer(async (req, res) => {
      if (req.url === '/v1/models' && req.method === 'GET') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ data: [{ id: DEFAULT_LOCAL_API_MODEL }] }));
        return;
      }
      if (req.url === '/v1/chat/completions' && req.method === 'POST') {
        const chunks: Buffer[] = [];
        for await (const chunk of req) chunks.push(chunk as Buffer);
        receivedPayload = JSON.parse(Buffer.concat(chunks).toString('utf8')) as Record<string, unknown>;
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            model: DEFAULT_LOCAL_API_MODEL,
            choices: [{ message: { content: 'Reorder Basmati Rice 5kg soon.' } }],
            usage: { prompt_tokens: 42, completion_tokens: 8 },
          })
        );
        return;
      }
      res.writeHead(404);
      res.end();
    });

    await new Promise<void>((resolve) => mockServer.listen(0, '127.0.0.1', resolve));
    const addr = mockServer.address();
    const port = addr && typeof addr === 'object' ? addr.port : 0;

    try {
      const mgr = new LlamaEngineManager({
        store,
        extraBinDirs: [path.join(dir, 'no-llama-bin')],
        extraModelDirs: [path.join(dir, 'no-models')],
      });
      mgr.updateSettings({
        engineMode: 'auto',
        localApiUrl: `http://127.0.0.1:${port}/v1/chat/completions`,
        localApiModel: DEFAULT_LOCAL_API_MODEL,
        llamaServerPath: path.join(dir, 'missing', 'llama-server.exe'),
      });

      const status = await mgr.getStatusAsync(false, true);
      assert.equal(status.state, 'connected_api');
      assert.equal(status.activeBackend, 'external_api');
      assert.equal(status.ready, true);
      assert.equal(status.externalApiConnected, true);
      assert.deepEqual(status.externalApiModels, [DEFAULT_LOCAL_API_MODEL]);

      // Should NOT require llama-server.exe
      await mgr.ensureLoaded();

      const reply = await mgr.generateChat([{ role: 'user', content: 'Which item is low?' }]);
      assert.equal(reply.engine, 'local_openai_api');
      assert.equal(reply.model, DEFAULT_LOCAL_API_MODEL);
      assert.equal(reply.text, 'Reorder Basmati Rice 5kg soon.');
      assert.equal(reply.promptTokens, 42);
      assert.equal(reply.completionTokens, 8);
      assert.ok(receivedPayload);
      assert.equal((receivedPayload as Record<string, unknown>).model, DEFAULT_LOCAL_API_MODEL);
      assert.equal((receivedPayload as Record<string, unknown>).stream, false);

      // External host override must be rejected
      assert.throws(() => mgr.updateSettings({ localApiUrl: 'http://example.com/v1/chat/completions' }));

      await mgr.unload();
    } finally {
      await new Promise<void>((resolve) => mockServer.close(() => resolve()));
      store.close();
    }
  });
});

function buildFakeGgufBuffer(sizeBytes = 1024 * 1024 + 128, magic = 'GGUF', version = 3): Buffer {
  const buf = Buffer.alloc(sizeBytes);
  buf.write(magic, 0, 'ascii');
  buf.writeUInt32LE(version, 4);
  // Fill deterministic non-zero tail so Range resume tests detect mismatches
  for (let i = 16; i < sizeBytes; i += 4096) {
    buf[i] = (i >> 12) & 0xff;
  }
  return buf;
}

function sha256Hex(buf: Buffer): string {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

async function waitForDownloaderTerminal(downloader: ModelDownloader, timeoutMs = 4000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const p = downloader.getProgress();
    if (p.state === 'completed' || p.state === 'error' || p.state === 'cancelled') {
      return p;
    }
    await new Promise((r) => setTimeout(r, 25));
  }
  return downloader.getProgress();
}

describe('ModelDownloader allowlist, verification, resume & corruption protection', () => {
  it('enforces HTTPS-only verified Hugging Face allowlist and blocks untrusted URLs', () => {
    assert.equal(
      isAllowedDownloadUrl(
        'https://huggingface.co/Qwen/Qwen2.5-1.5B-Instruct-GGUF/resolve/main/qwen2.5-1.5b-instruct-q4_k_m.gguf'
      ),
      true
    );
    assert.equal(isAllowedDownloadUrl('https://cdn-lfs.huggingface.co/repos/foo.gguf'), true);
    assert.equal(isAllowedDownloadUrl('https://cas-bridge.xethub.hf.co/obj/bar'), true);
    assert.equal(isAllowedDownloadUrl('http://huggingface.co/Qwen/model.gguf'), false);
    assert.equal(isAllowedDownloadUrl('https://evil.example.com/model.gguf'), false);
    assert.equal(isAllowedDownloadUrl('https://user:pass@huggingface.co/model.gguf'), false);
    assert.equal(isAllowedDownloadUrl('http://127.0.0.1:9999/model.gguf', false), false);
    assert.equal(isAllowedDownloadUrl('http://127.0.0.1:9999/model.gguf', true), true);
  });

  it('downloads, verifies GGUF header + SHA-256, activates file, and notifies onComplete', async () => {
    const dir = makeTempDir();
    const payload = buildFakeGgufBuffer();
    const expectedHash = sha256Hex(payload);

    const server = http.createServer((req, res) => {
      if (req.url === '/model.gguf') {
        res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Length': String(payload.length) });
        res.end(payload);
        return;
      }
      res.writeHead(404);
      res.end();
    });
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    const port = (server.address() as { port: number }).port;

    let completedFile = '';
    try {
      const downloader = new ModelDownloader({
        modelsDir: dir,
        allowLoopbackForTest: true,
        onComplete: (res) => {
          completedFile = res.filePath;
        },
      });
      const preset: ModelPreset = {
        id: 'test-qwen',
        name: 'Test Qwen',
        filename: 'test-qwen.gguf',
        quantization: 'Q4_K_M',
        approxSizeMb: 1,
        expectedSizeBytes: payload.length,
        expectedSha256: expectedHash,
        downloadUrl: `http://127.0.0.1:${port}/model.gguf`,
        recommendedRamGb: 8,
        minFreeRamMb: 512,
        defaultContextSize: 2048,
        recommended: true,
        languages: 'English',
        description: 'Test preset',
        manualDownloadPage: 'https://huggingface.co/Qwen',
        sourceLabel: 'Test loopback',
      };
      await downloader.startDownload(preset);
      const finalProgress = await waitForDownloaderTerminal(downloader);
      assert.equal(finalProgress.state, 'completed');
      assert.equal(finalProgress.verifiedSha256, expectedHash);
      assert.equal(completedFile, path.join(dir, 'test-qwen.gguf'));
      assert.equal(fs.existsSync(completedFile), true);
      assert.equal(fs.existsSync(`${completedFile}.part`), false);
    } finally {
      await new Promise<void>((r) => server.close(() => r()));
    }
  });

  it('rejects and deletes corrupted GGUF or SHA-256 mismatch files', async () => {
    const dir = makeTempDir();
    const badMagic = buildFakeGgufBuffer(1024 * 1024 + 64, 'XXXX', 3);
    const badShaBuf = buildFakeGgufBuffer(1024 * 1024 + 64, 'GGUF', 3);

    const server = http.createServer((req, res) => {
      if (req.url === '/bad-magic.gguf') {
        res.writeHead(200, { 'Content-Length': String(badMagic.length) });
        res.end(badMagic);
        return;
      }
      if (req.url === '/bad-sha.gguf') {
        res.writeHead(200, { 'Content-Length': String(badShaBuf.length) });
        res.end(badShaBuf);
        return;
      }
      res.writeHead(404);
      res.end();
    });
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    const port = (server.address() as { port: number }).port;

    try {
      const downloader = new ModelDownloader({ modelsDir: dir, allowLoopbackForTest: true });
      const basePreset: ModelPreset = {
        id: 'bad-test',
        name: 'Bad Test',
        filename: 'bad-magic.gguf',
        quantization: 'Q4_K_M',
        approxSizeMb: 1,
        expectedSizeBytes: badMagic.length,
        expectedSha256: sha256Hex(badMagic),
        downloadUrl: `http://127.0.0.1:${port}/bad-magic.gguf`,
        recommendedRamGb: 8,
        minFreeRamMb: 512,
        defaultContextSize: 2048,
        recommended: false,
        languages: 'English',
        description: 'Corrupted test',
        manualDownloadPage: 'https://huggingface.co/Qwen',
        sourceLabel: 'Test loopback',
      };
      await downloader.startDownload(basePreset);
      const res1 = await waitForDownloaderTerminal(downloader);
      assert.equal(res1.state, 'error');
      assert.equal(fs.existsSync(path.join(dir, 'bad-magic.gguf')), false);
      assert.equal(fs.existsSync(path.join(dir, 'bad-magic.gguf.part')), false);

      await downloader.startDownload({
        ...basePreset,
        filename: 'bad-sha.gguf',
        expectedSizeBytes: badShaBuf.length,
        expectedSha256: '0'.repeat(64),
        downloadUrl: `http://127.0.0.1:${port}/bad-sha.gguf`,
      });
      const res2 = await waitForDownloaderTerminal(downloader);
      assert.equal(res2.state, 'error');
      assert.equal(fs.existsSync(path.join(dir, 'bad-sha.gguf')), false);
      assert.equal(fs.existsSync(path.join(dir, 'bad-sha.gguf.part')), false);
    } finally {
      await new Promise<void>((r) => server.close(() => r()));
    }
  });

  it('resumes interrupted download via HTTP Range 206 Partial Content', async () => {
    const dir = makeTempDir();
    const payload = buildFakeGgufBuffer(1024 * 1024 + 512);
    const expectedHash = sha256Hex(payload);
    const splitAt = 512 * 1024;
    fs.writeFileSync(path.join(dir, 'resume.gguf.part'), payload.subarray(0, splitAt));
    let seenRangeHeader = '';

    const server = http.createServer((req, res) => {
      if (req.url === '/resume.gguf') {
        seenRangeHeader = String(req.headers.range || '');
        const m = /^bytes=(\d+)-$/.exec(seenRangeHeader);
        if (m) {
          const start = Number(m[1]);
          const slice = payload.subarray(start);
          res.writeHead(206, {
            'Content-Type': 'application/octet-stream',
            'Content-Range': `bytes ${start}-${payload.length - 1}/${payload.length}`,
            'Content-Length': String(slice.length),
          });
          res.end(slice);
          return;
        }
        res.writeHead(200, { 'Content-Length': String(payload.length) });
        res.end(payload);
        return;
      }
      res.writeHead(404);
      res.end();
    });
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    const port = (server.address() as { port: number }).port;

    try {
      const downloader = new ModelDownloader({ modelsDir: dir, allowLoopbackForTest: true });
      await downloader.startDownload({
        id: 'resume-test',
        name: 'Resume Test',
        filename: 'resume.gguf',
        quantization: 'Q4_K_M',
        approxSizeMb: 1,
        expectedSizeBytes: payload.length,
        expectedSha256: expectedHash,
        downloadUrl: `http://127.0.0.1:${port}/resume.gguf`,
        recommendedRamGb: 8,
        minFreeRamMb: 512,
        defaultContextSize: 2048,
        recommended: true,
        languages: 'English',
        description: 'Resume test',
        manualDownloadPage: 'https://huggingface.co/Qwen',
        sourceLabel: 'Test loopback',
      });
      const done = await waitForDownloaderTerminal(downloader);
      assert.equal(seenRangeHeader, `bytes=${splitAt}-`);
      assert.equal(done.state, 'completed');
      assert.equal(done.verifiedSha256, expectedHash);
      assert.equal(fs.existsSync(path.join(dir, 'resume.gguf')), true);
    } finally {
      await new Promise<void>((r) => server.close(() => r()));
    }
  });

  it('rejects untrusted redirect targets during download', async () => {
    const dir = makeTempDir();
    const server = http.createServer((req, res) => {
      if (req.url === '/redirect') {
        res.writeHead(302, { Location: 'https://evil-untrusted.example.com/model.gguf' });
        res.end();
        return;
      }
      res.writeHead(404);
      res.end();
    });
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    const port = (server.address() as { port: number }).port;

    try {
      const downloader = new ModelDownloader({ modelsDir: dir, allowLoopbackForTest: true });
      await downloader.startDownload({
        id: 'redir-test',
        name: 'Redirect Test',
        filename: 'redir.gguf',
        quantization: 'Q4_K_M',
        approxSizeMb: 1,
        expectedSizeBytes: 1024 * 1024,
        expectedSha256: 'a'.repeat(64),
        downloadUrl: `http://127.0.0.1:${port}/redirect`,
        recommendedRamGb: 8,
        minFreeRamMb: 512,
        defaultContextSize: 2048,
        recommended: false,
        languages: 'English',
        description: 'Redirect test',
        manualDownloadPage: 'https://huggingface.co/Qwen',
        sourceLabel: 'Test loopback',
      });
      const res = await waitForDownloaderTerminal(downloader);
      assert.equal(res.state, 'error');
      assert.match(res.error, /untrusted|allowlist|redirect/i);
    } finally {
      await new Promise<void>((r) => server.close(() => r()));
    }
  });
});

describe('Hardware compatibility, Online AI env & engine lifecycle', () => {
  it('detects RAM, disk space, CPU and conservative GPU metadata', () => {
    const dir = makeTempDir();
    const disk = getDiskSpaceInfo(dir);
    assert.ok(disk.totalMb > 0 || disk.freeMb >= 0);

    const hw = detectHardwareCompatibility({ modelsDir: dir, enginePath: '' });
    assert.ok(hw.totalMb > 0);
    assert.ok(hw.cpuCount >= 1);
    assert.ok(hw.recommendedPresetId.length > 0);
    assert.ok(['none', 'cuda', 'vulkan', 'metal'].includes(hw.gpuBackendDetected));
    assert.equal(normalizeEngineMode('llama_cpp'), 'local');
  });

  it('requires HTTPS server env vars for Online AI and never exposes API key in status snapshot', async () => {
    const prevUrl = process.env.DUKAANAI_ONLINE_AI_URL;
    const prevModel = process.env.DUKAANAI_ONLINE_AI_MODEL;
    const prevKey = process.env.DUKAANAI_ONLINE_AI_API_KEY;
    const dir = makeTempDir();
    const store = new DukaanSqliteStore(path.join(dir, 'online-guard.sqlite'));

    try {
      process.env.DUKAANAI_ONLINE_AI_URL = 'http://insecure.example.com/v1/chat/completions';
      process.env.DUKAANAI_ONLINE_AI_MODEL = 'test-model';
      process.env.DUKAANAI_ONLINE_AI_API_KEY = 'super-secret-api-key';
      assert.equal(getOnlineProviderConfigFromEnv().configured, false);

      process.env.DUKAANAI_ONLINE_AI_URL = 'https://api.example.com/v1';
      const cfg = getOnlineProviderConfigFromEnv();
      assert.equal(cfg.configured, true);
      assert.equal(cfg.url, 'https://api.example.com/v1/chat/completions');

      const mgr = new LlamaEngineManager({
        store,
        extraBinDirs: [path.join(dir, 'no-bin')],
        extraModelDirs: [path.join(dir, 'no-models')],
      });
      mgr.updateSettings({ engineMode: 'online', allowOnlineAi: false });
      const status = mgr.getStatus(false);
      assert.equal(status.onlineProvider.configured, true);
      assert.equal(status.onlineProvider.allowed, false);
      assert.ok(!JSON.stringify(status).includes('super-secret-api-key'));

      await assert.rejects(
        () => mgr.generateChat([{ role: 'user', content: 'Hi' }]),
        (err: unknown) => err instanceof LocalAiEngineError && err.code === 'ONLINE_CONSENT_REQUIRED'
      );

      // Ring buffer logs and launch initialization work cleanly without throwing
      await mgr.initializeOnLaunch();
      assert.ok(mgr.getLogs().length > 0);
      mgr.clearLogs();
      assert.equal(mgr.getLogs().length, 1);
      assert.match(mgr.getLogs()[0].message, /cleared/i);
      await mgr.unload('Test teardown', true);
    } finally {
      if (prevUrl === undefined) delete process.env.DUKAANAI_ONLINE_AI_URL;
      else process.env.DUKAANAI_ONLINE_AI_URL = prevUrl;
      if (prevModel === undefined) delete process.env.DUKAANAI_ONLINE_AI_MODEL;
      else process.env.DUKAANAI_ONLINE_AI_MODEL = prevModel;
      if (prevKey === undefined) delete process.env.DUKAANAI_ONLINE_AI_API_KEY;
      else process.env.DUKAANAI_ONLINE_AI_API_KEY = prevKey;
      store.close();
    }
  });
});


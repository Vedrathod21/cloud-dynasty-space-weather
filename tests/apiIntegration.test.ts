import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import type http from 'node:http';
import * as esbuild from 'esbuild';
import JSZip from 'jszip';

process.env.NODE_ENV = 'test';
process.env.SQLITE_DB_PATH = ':memory:';

import express from 'express';
import { createApp, createRateLimiter } from '../server.js';
import { closeHistoryStore } from '../server/historyStore.js';

let server: http.Server;
let baseUrl = '';

before(async () => {
  const app = await createApp();
  await new Promise<void>((resolve) => {
    server = app.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      if (addr && typeof addr === 'object') {
        baseUrl = `http://127.0.0.1:${addr.port}`;
      }
      resolve();
    });
  });
});

after(async () => {
  if (server) {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
  closeHistoryStore();
});

test('GET /api/health returns nominal status, CSP, and hardened security headers', async () => {
  const res = await fetch(`${baseUrl}/api/health`);
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(res.headers.get('referrer-policy'), 'strict-origin-when-cross-origin');
  assert.equal(res.headers.get('x-powered-by'), null);
  assert.equal(res.headers.get('x-frame-options'), null);

  const csp = res.headers.get('content-security-policy') || '';
  assert.ok(csp.includes("default-src 'self'"), `Expected default-src 'self' in CSP, got: ${csp}`);
  assert.ok(csp.includes("object-src 'none'"), `Expected object-src 'none' in CSP, got: ${csp}`);

  const body = (await res.json()) as Record<string, unknown>;
  assert.equal(body.status, 'nominal');
  assert.ok(typeof body.timestampUtc === 'string');
});

test('GET /api/space-weather, /api/history, /api/explain, and /api/404 obey contracts', async () => {
  const swRes = await fetch(`${baseUrl}/api/space-weather`);
  assert.equal(swRes.status, 200);
  const sw = (await swRes.json()) as Record<string, any>;
  assert.ok(sw.datasets);
  assert.equal(Object.keys(sw.datasets).length, 6);
  for (const ds of Object.values(sw.datasets) as Array<Record<string, any>>) {
    assert.ok(typeof ds.sourceUrl === 'string' && ds.sourceUrl.startsWith('https://'));
  }
  assert.ok(sw.analytics.kp24hWindowStartUtc);

  const histRes = await fetch(`${baseUrl}/api/history?limit=10`);
  assert.equal(histRes.status, 200);
  const hist = (await histRes.json()) as Record<string, any>;
  assert.equal(hist.summary.storageEngine, 'sqlite-node-builtin');
  assert.ok(Array.isArray(hist.kpHistory));

  const expRes = await fetch(`${baseUrl}/api/explain`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ audienceLevel: 'intermediate', question: 'Explain geomagnetic coupling' }),
  });
  assert.equal(expRes.status, 200);
  const exp = (await expRes.json()) as Record<string, any>;
  assert.ok(['gemini', 'openai-free', 'verified-fallback'].includes(exp.mode));
  assert.ok(exp.technologyImpacts.hfRadio);

  const notFound = await fetch(`${baseUrl}/api/does-not-exist`);
  assert.equal(notFound.status, 404);

  const logicRes = await fetch(`${baseUrl}/api/logic/evaluate`);
  assert.equal(logicRes.status, 200);
  const logicBody = (await logicRes.json()) as { outputs: { rtlStateBits: string; nextFsmState: string } };
  assert.ok(['000', '001', '010', '011', '100'].includes(logicBody.outputs.rtlStateBits));
  assert.ok(logicBody.outputs.nextFsmState.startsWith('S'));

  const malformed = await fetch(`${baseUrl}/api/explain`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: '{bad_json',
  });
  assert.equal(malformed.status, 400);
  assert.ok(malformed.headers.get('content-type')?.includes('application/json'));
  const malformedBody = (await malformed.json()) as { error?: string };
  assert.equal(malformedBody.error, 'Malformed JSON request body.');

  // Additional routes: models, api-catalog, invalid aurora coords, unconfigured local LLM, invalid imagery channel
  const modelsRes = await fetch(`${baseUrl}/api/models`);
  assert.equal(modelsRes.status, 200);
  const modelsBody = (await modelsRes.json()) as { models: unknown[] };
  assert.ok(Array.isArray(modelsBody.models) && modelsBody.models.length > 0);

  const catalogRes = await fetch(`${baseUrl}/api/api-catalog`);
  assert.equal(catalogRes.status, 200);
  const catalogBody = (await catalogRes.json()) as { relevant: unknown[]; summary: { totalScanned?: number } };
  assert.ok(Array.isArray(catalogBody.relevant) && catalogBody.summary);

  const badAuroraRes = await fetch(`${baseUrl}/api/aurora?lat=120&lon=10`);
  assert.equal(badAuroraRes.status, 400);

  const invalidImgRes = await fetch(`${baseUrl}/api/noaa-imagery/invalid-channel`);
  assert.equal(invalidImgRes.status, 404);
});

test('Proxy trust isolates rate limit buckets per X-Forwarded-For client IP', async () => {
  const rlApp = express();
  rlApp.set('trust proxy', 1);
  rlApp.get('/rl-test', createRateLimiter(2, 60_000, 'test-scope'), (_req, res) => {
    res.json({ ok: true });
  });

  const rlServer = await new Promise<http.Server>((resolve) => {
    const s = rlApp.listen(0, '127.0.0.1', () => resolve(s));
  });
  try {
    const addr = rlServer.address() as { port: number };
    const url = `http://127.0.0.1:${addr.port}/rl-test`;

    const r1 = await fetch(url, { headers: { 'X-Forwarded-For': '203.0.113.10' } });
    const r2 = await fetch(url, { headers: { 'X-Forwarded-For': '203.0.113.10' } });
    const r3 = await fetch(url, { headers: { 'X-Forwarded-For': '203.0.113.10' } });
    const otherUser = await fetch(url, { headers: { 'X-Forwarded-For': '198.51.100.42' } });

    assert.equal(r1.status, 200);
    assert.equal(r2.status, 200);
    assert.equal(r3.status, 429);
    assert.ok(r3.headers.get('retry-after'));
    assert.equal(r3.headers.get('x-ratelimit-store'), 'memory');
    assert.equal(otherUser.status, 200, 'Different forwarded client IP must have an independent rate-limit bucket');
  } finally {
    await new Promise<void>((resolve) => rlServer.close(() => resolve()));
  }
});

test('GET /api/package/manifest and /api/package/download serve valid reproducible ZIP', async () => {
  const manifestRes = await fetch(`${baseUrl}/api/package/manifest`);
  assert.equal(manifestRes.status, 200);
  const manifest = (await manifestRes.json()) as { filename: string; totalFiles: number };
  assert.equal(manifest.filename, 'cloud-dynasty-space-weather-package.zip');
  assert.ok(manifest.totalFiles >= 30);

  const zipRes = await fetch(`${baseUrl}/api/package/download`);
  assert.equal(zipRes.status, 200);
  assert.equal(zipRes.headers.get('content-type'), 'application/zip');
  const buf = Buffer.from(await zipRes.arrayBuffer());
  const loaded = await JSZip.loadAsync(buf);
  assert.ok(loaded.file('package.json'));
  assert.ok(loaded.file('migrations/001_initial_schema.sql'));
});

test('Compiled production bundle starts cleanly, enforces CORS allowlist, and exits 0 on SIGTERM', async () => {
  const tmpDir = fs.mkdtempSync(path.join(process.cwd(), '.tmp-prod-test-'));
  const bundlePath = path.join(tmpDir, 'server.mjs');
  await esbuild.build({
    entryPoints: [path.resolve(process.cwd(), 'server.ts')],
    bundle: true,
    platform: 'node',
    format: 'esm',
    packages: 'external',
    outfile: bundlePath,
  });

  const dbPath = path.join(tmpDir, 'prod.sqlite');
  const port = 3400 + Math.floor(Math.random() * 400);
  const child = spawn(process.execPath, [bundlePath], {
    env: {
      ...process.env,
      NODE_ENV: 'production',
      PORT: String(port),
      SQLITE_DB_PATH: dbPath,
      ALLOWED_ORIGINS: 'https://observatory.clouddynasty.test',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  try {
    const prodBase = `http://127.0.0.1:${port}`;
    let healthy = false;
    for (let i = 0; i < 40; i++) {
      try {
        const res = await fetch(`${prodBase}/api/health`);
        if (res.status === 200) {
          healthy = true;
          break;
        }
      } catch {
        // wait until listening
      }
      await new Promise((r) => setTimeout(r, 100));
    }
    assert.equal(healthy, true, 'Compiled dist-server/server.mjs must serve /api/health');

    // Allowed CORS origin gets header echoed; disallowed origin receives no wildcard/echo
    const allowedRes = await fetch(`${prodBase}/api/health`, {
      headers: { Origin: 'https://observatory.clouddynasty.test' },
    });
    assert.equal(allowedRes.headers.get('access-control-allow-origin'), 'https://observatory.clouddynasty.test');

    const blockedRes = await fetch(`${prodBase}/api/health`, {
      headers: { Origin: 'https://untrusted.example.com' },
    });
    assert.equal(blockedRes.headers.get('access-control-allow-origin'), null);

    const allowedPreflight = await fetch(`${prodBase}/api/health`, {
      method: 'OPTIONS',
      headers: { Origin: 'https://observatory.clouddynasty.test' },
    });
    assert.equal(allowedPreflight.status, 204);
    assert.equal(allowedPreflight.headers.get('access-control-allow-origin'), 'https://observatory.clouddynasty.test');

    const blockedPreflight = await fetch(`${prodBase}/api/health`, {
      method: 'OPTIONS',
      headers: { Origin: 'https://untrusted.example.com' },
    });
    assert.equal(blockedPreflight.status, 403);
    assert.equal(blockedPreflight.headers.get('access-control-allow-origin'), null);

    // Verify graceful SIGTERM exit code 0
    const exitCode = await new Promise<number | null>((resolve) => {
      child.once('exit', (code) => resolve(code));
      child.kill('SIGTERM');
    });
    assert.equal(exitCode, 0, 'Production server must exit cleanly (code 0) on SIGTERM');
    assert.equal(fs.existsSync(dbPath), true, 'SQLite database must be initialized on disk');
  } finally {
    if (child.exitCode === null) {
      child.kill('SIGKILL');
    }
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

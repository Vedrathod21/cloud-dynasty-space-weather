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

import { createApp } from '../server.js';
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

test('GET /api/health returns nominal status and hardened headers', async () => {
  const res = await fetch(`${baseUrl}/api/health`);
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(res.headers.get('referrer-policy'), 'strict-origin-when-cross-origin');
  assert.equal(res.headers.get('x-powered-by'), null);
  assert.equal(res.headers.get('x-frame-options'), null);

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
  const bundlePath = path.resolve(process.cwd(), 'dist-server', 'server.mjs');
  fs.mkdirSync(path.dirname(bundlePath), { recursive: true });
  await esbuild.build({
    entryPoints: [path.resolve(process.cwd(), 'server.ts')],
    bundle: true,
    platform: 'node',
    format: 'esm',
    packages: 'external',
    outfile: bundlePath,
  });

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cd-prod-test-'));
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

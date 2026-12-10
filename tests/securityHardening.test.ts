import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import type http from 'node:http';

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

test('Hardened transport & privacy headers are present on API responses', async () => {
  const res = await fetch(`${baseUrl}/api/health`);
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(res.headers.get('referrer-policy'), 'strict-origin-when-cross-origin');
  assert.equal(res.headers.get('permissions-policy'), 'camera=(), microphone=(), geolocation=(self)');
  assert.ok((res.headers.get('content-security-policy') || '').includes("object-src 'none'"));
  assert.equal(res.headers.get('x-powered-by'), null);
  assert.equal(res.headers.get('x-frame-options'), null);
});

test('GET /api/history validates integer limit bounds [1, 200]', async () => {
  const ok = await fetch(`${baseUrl}/api/history?limit=10`);
  assert.equal(ok.status, 200);

  for (const bad of ['0', '-5', '250', 'abc', '1.5']) {
    const res = await fetch(`${baseUrl}/api/history?limit=${bad}`);
    assert.equal(res.status, 400, `Expected 400 for limit=${bad}`);
  }
});

test('GET /api/models rejects invalid task filters and non-positive memoryGb', async () => {
  const badTask = await fetch(`${baseUrl}/api/models?task=hacked`);
  assert.equal(badTask.status, 400);

  const badMem = await fetch(`${baseUrl}/api/models?memoryGb=-4`);
  assert.equal(badMem.status, 400);

  const valid = await fetch(`${baseUrl}/api/models?task=explain&memoryGb=16`);
  assert.equal(valid.status, 200);
});

test('GET /api/noaa-imagery rejects path-like or unknown channel identifiers', async () => {
  for (const ch of ['unknown-feed', '../etc/passwd', 'suvi_195']) {
    const res = await fetch(`${baseUrl}/api/noaa-imagery/${encodeURIComponent(ch)}`);
    assert.equal(res.status, 404, `Expected 404 for invalid channel ${ch}`);
  }
});

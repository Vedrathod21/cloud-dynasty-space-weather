import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import type http from 'node:http';

process.env.NODE_ENV = 'test';
process.env.SQLITE_DB_PATH = ':memory:';

import { createApp } from '../server.js';
import { closeHistoryStore } from '../server/historyStore.js';
import { generatePitchDeckPdfBuffer, verifyPitchDeckPin } from '../server/pitchDeckPdf.js';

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

test('verifyPitchDeckPin accepts only the authorized PIN and rejects empty/wrong candidates', () => {
  assert.equal(verifyPitchDeckPin('10112003'), true);
  assert.equal(verifyPitchDeckPin(' 10112003 '), true);
  assert.equal(verifyPitchDeckPin('00000000'), false);
  assert.equal(verifyPitchDeckPin('10112004'), false);
  assert.equal(verifyPitchDeckPin(''), false);
});

test('generatePitchDeckPdfBuffer builds a multi-page Cloud Dynasty PDF document', async () => {
  const buf = await generatePitchDeckPdfBuffer();
  assert.ok(Buffer.isBuffer(buf));
  assert.ok(buf.length > 15_000, `Expected substantial PDF (>15 KB), got ${buf.length} bytes`);
  assert.equal(buf.subarray(0, 5).toString('ascii'), '%PDF-');
  const ascii = buf.toString('latin1');
  assert.ok(ascii.includes('%%EOF'), 'Generated PDF must contain EOF marker');
});

test('POST /api/pitch-deck/pdf returns 401 on wrong PIN and valid PDF attachment on valid PIN', async () => {
  const denied = await fetch(`${baseUrl}/api/pitch-deck/pdf`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ pin: '99999999' }),
  });
  assert.equal(denied.status, 401);
  const deniedJson = (await denied.json()) as { error?: string };
  assert.ok(typeof deniedJson.error === 'string' && deniedJson.error.length > 0);

  const allowed = await fetch(`${baseUrl}/api/pitch-deck/pdf`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ pin: '10112003' }),
  });
  assert.equal(allowed.status, 200);
  assert.equal(allowed.headers.get('content-type'), 'application/pdf');
  assert.equal(allowed.headers.get('cache-control'), 'no-store');
  assert.ok((allowed.headers.get('content-disposition') || '').includes('cloud-dynasty-jury-pitch-deck.pdf'));

  const bytes = Buffer.from(await allowed.arrayBuffer());
  assert.equal(bytes.subarray(0, 5).toString('ascii'), '%PDF-');
  assert.ok(bytes.length > 15_000);
});

test('Frontend src/ files never embed the plaintext access PIN', () => {
  const srcRoot = path.resolve(process.cwd(), 'src');
  const walk = (dir: string): string[] =>
    fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
      const full = path.join(dir, entry.name);
      return entry.isDirectory() ? walk(full) : [full];
    });
  for (const file of walk(srcRoot)) {
    const content = fs.readFileSync(file, 'utf8');
    assert.equal(content.includes('10112003'), false, `PIN must never appear in frontend file ${file}`);
  }
});

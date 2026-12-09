import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { resolveLocalConfig, validateLocalEndpoint, extractJson, validateBriefing, kpClaimsAreGrounded, generateLocalExplanation } from '../server/localLlmClient.js';

const good = {
  eventTitle: 'Moderate geomagnetic storm', plainLanguageSummary: 'Kp 5 observed.', scientificMechanism: 'Southward Bz couples with the magnetosphere.',
  observedVsForecast: 'Observed Kp 5.', technologyImpacts: { hfRadio: 'a', gpsGnss: 'b', satelliteOps: 'c', powerGrid: 'd' },
  uncertaintyAndLimits: 'Short-term only.', sourcesCited: ['NOAA SWPC'],
};

function mockServer(handler: (body: any) => { status: number; json: unknown }) {
  return new Promise<{ url: string; close: () => Promise<void>; hits: () => number }>((resolve) => {
    let hits = 0;
    const s = http.createServer((req, res) => {
      let data = ''; req.on('data', (c) => (data += c));
      req.on('end', () => { hits += 1; const r = handler(JSON.parse(data || '{}')); res.writeHead(r.status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(r.json)); });
    });
    s.listen(0, '127.0.0.1', () => resolve({ url: `http://127.0.0.1:${(s.address() as AddressInfo).port}/v1`, hits: () => hits, close: () => new Promise((r) => s.close(() => r())) }));
  });
}

test('config: disabled without model; loopback only; allowlist works; creds rejected', () => {
  assert.equal(resolveLocalConfig({} as any), null);
  assert.ok(resolveLocalConfig({ LOCAL_LLM_MODEL: 'qwen3:8b' } as any));
  assert.throws(() => validateLocalEndpoint('http://169.254.169.254/v1'), /not loopback/);
  assert.throws(() => validateLocalEndpoint('http://evil.example/v1'), /not loopback/);
  assert.throws(() => validateLocalEndpoint('ftp://127.0.0.1/v1'), /http/);
  assert.throws(() => validateLocalEndpoint('http://u:p@127.0.0.1/v1'), /credentials/);
  assert.equal(validateLocalEndpoint('http://gpu-box.lan:11434/v1/', 'gpu-box.lan'), 'http://gpu-box.lan:11434/v1');
});

test('parsing: fenced JSON extracted; schema validator strict', () => {
  assert.deepEqual(extractJson('```json\n{"a":1}\n```'), { a: 1 });
  assert.throws(() => extractJson('no json here'));
  assert.ok(validateBriefing(good));
  assert.ok(!validateBriefing({ ...good, sourcesCited: [] }));
  assert.ok(!validateBriefing({ ...good, technologyImpacts: { hfRadio: 'a' } }));
});

test('grounding guard: invented Kp rejected, real Kp accepted', () => {
  assert.ok(kpClaimsAreGrounded(good as any, [5.33]));
  assert.ok(!kpClaimsAreGrounded({ ...good, plainLanguageSummary: 'Kp 9 extreme storm' } as any, [5.33]));
});

test('E2E over real HTTP: success path hits /chat/completions with the configured model', async () => {
  let seen: any;
  const srv = await mockServer((b) => { seen = b; return { status: 200, json: { choices: [{ message: { content: JSON.stringify(good) } }] } }; });
  try {
    const r = await generateLocalExplanation({ config: { baseUrl: srv.url, model: 'qwen3:8b', timeoutMs: 5000 }, telemetry: { kp: 5.33 }, allowedKp: [5.33] });
    assert.equal(r.mode, 'local-open-weight'); assert.equal(seen.model, 'qwen3:8b'); assert.equal(seen.stream, false); assert.ok(r.latencyMs >= 0);
  } finally { await srv.close(); }
});

test('E2E over real HTTP: HTTP 500, bad JSON, hallucinated Kp and timeout all reject', async () => {
  const cases: Array<[string, (b: any) => { status: number; json: unknown }, RegExp]> = [
    ['500', () => ({ status: 500, json: {} }), /HTTP 500/],
    ['badjson', () => ({ status: 200, json: { choices: [{ message: { content: 'sorry' } }] } }), /No JSON/],
    ['halluc', () => ({ status: 200, json: { choices: [{ message: { content: JSON.stringify({ ...good, plainLanguageSummary: 'Kp 9 storm' }) } }] } }), /Kp value/],
  ];
  for (const [, h, re] of cases) {
    const srv = await mockServer(h);
    try { await assert.rejects(generateLocalExplanation({ config: { baseUrl: srv.url, model: 'm', timeoutMs: 5000 }, telemetry: {}, allowedKp: [5.33] }), re); } finally { await srv.close(); }
  }
  const hang = http.createServer(() => {});
  await new Promise<void>((r) => hang.listen(0, '127.0.0.1', () => r()));
  try {
    await assert.rejects(generateLocalExplanation({ config: { baseUrl: `http://127.0.0.1:${(hang.address() as AddressInfo).port}/v1`, model: 'm', timeoutMs: 300 }, telemetry: {}, allowedKp: [] }));
  } finally { hang.closeAllConnections(); await new Promise<void>((r) => hang.close(() => r())); }
});

test('reasoning models: <think> blocks with stray braces are stripped before JSON extraction', () => {
  const out = extractJson('<think>Plan: {maybe} use "Kp 9"?</think>\n{"a":1}');
  assert.deepEqual(out, { a: 1 });
});

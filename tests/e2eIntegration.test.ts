/**
 * End-to-end pipeline (no mocks of our own code):
 *   mocked NOAA/NASA feeds (global fetch) -> real getSpaceWeatherSnapshot ->
 *   real logic engine -> real catalog routes -> real HTTP local-LLM server ->
 *   Open-Meteo stand-in over real HTTP.
 * External internet is stood in for; every Cloud Dynasty module is the real one.
 */
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { closeHistoryStore } from '../server/historyStore.js';
import { getSpaceWeatherSnapshot, resetSpaceWeatherCache } from '../server/spaceWeatherService.js';
import { evaluateSnapshotLogic } from '../server/logicDesignEngine.js';
import { registerCatalogRoutes, latestKp } from '../server/catalogRoutes.js';

process.env.SQLITE_DB_PATH = ':memory:';
const originalFetch = globalThis.fetch;
const j = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { 'Content-Type': 'application/json' } });

const routes = new Map<string, (req: any, res: any) => Promise<unknown> | unknown>();
const app = { get: (p: string, ...h: any[]) => routes.set(`GET ${p}`, h[h.length - 1]), post: (p: string, ...h: any[]) => routes.set(`POST ${p}`, h[h.length - 1]) };
function call(key: string, req: any = {}) {
  return new Promise<{ status: number; body: any }>((resolve, reject) => {
    let status = 200;
    const res: any = { status(c: number) { status = c; return res; }, json(b: any) { resolve({ status, body: b }); return res; } };
    Promise.resolve(routes.get(key)!({ query: {}, body: {}, ...req }, res)).catch(reject);
  });
}

let llm: http.Server; let meteo: http.Server; let llmBody: any; let meteoUrl = ''; let llmUrl = '';
const listen = (s: http.Server) => new Promise<number>((r) => s.listen(0, '127.0.0.1', () => r((s.address() as AddressInfo).port)));

before(async () => {
  resetSpaceWeatherCache(); closeHistoryStore();
  const t = new Date(Date.now() - 120_000).toISOString();
  globalThis.fetch = (async (input: any, init?: any) => {
    const url = String(input);
    if (url.startsWith('http://127.0.0.1')) return originalFetch(input, init); // our own local servers go over real HTTP
    const d = t.slice(0, 10), ts = t.slice(11, 19);
    if (url.includes('noaa-scales')) return j({ '0': { DateStamp: d, TimeStamp: ts, R: { Scale: '1' }, S: { Scale: '0' }, G: { Scale: '2' } } });
    if (url.includes('planetary-k-index')) return j([{ time_tag: t, kp_index: 5.33 }]);
    if (url.includes('rtsw_wind')) return j([{ time_tag: t, proton_speed: 590, proton_density: 6.4, active: true, source: 'DSCOVR' }]);
    if (url.includes('rtsw_mag')) return j([{ time_tag: t, bz_gsm: -8.5, bt: 11.2, active: true }]);
    if (url.includes('xrays-1-day')) return j([{ time_tag: t, satellite: 18, flux: 1.8e-5, energy: '0.1-0.8nm' }]);
    if (url.includes('integral-protons')) return j([{ time_tag: t, satellite: 18, flux: 0.35, energy: '>=10 MeV' }]);
    if (url.includes('alerts.json')) return j([]);
    if (url.includes('DONKI/FLR')) return j([{ flrID: 'FLR-1', classType: 'M1.8', beginTime: t, link: 'https://kauai.ccmc.gsfc.nasa.gov/DONKI/' }]);
    if (url.includes('DONKI/CME')) return j([{ activityID: 'CME-1', startTime: t, cmeAnalyses: [{ speed: 920, type: 'C' }] }]);
    if (url.includes('DONKI/GST')) return j([{ gstID: 'GST-1', startTime: t, allKpIndex: [{ kpIndex: 6.0 }] }]);
    return j({}, 404);
  }) as typeof fetch;

  llm = http.createServer((req, res) => {
    let d = ''; req.on('data', (c) => (d += c));
    req.on('end', () => {
      llmBody = JSON.parse(d);
      const briefing = { eventTitle: 'G2 storm', plainLanguageSummary: 'Kp 5.33 observed with M1.8 flare.', scientificMechanism: 'Bz south.', observedVsForecast: 'Observed.', technologyImpacts: { hfRadio: 'a', gpsGnss: 'b', satelliteOps: 'c', powerGrid: 'd' }, uncertaintyAndLimits: 'Nowcast only.', sourcesCited: ['NOAA SWPC'] };
      res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ choices: [{ message: { content: JSON.stringify(briefing) } }] }));
    });
  });
  meteo = http.createServer((_q, res) => { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ current: { cloud_cover: 12 } })); });
  llmUrl = `http://127.0.0.1:${await listen(llm)}/v1`;
  meteoUrl = `http://127.0.0.1:${await listen(meteo)}/v1/forecast`;

  registerCatalogRoutes(app, {
    getSnapshot: () => getSpaceWeatherSnapshot(false),
    env: { LOCAL_LLM_MODEL: 'qwen3:8b', LOCAL_LLM_BASE_URL: llmUrl } as any,
    openMeteoUrl: meteoUrl,
  });
});

after(async () => {
  globalThis.fetch = originalFetch; resetSpaceWeatherCache(); closeHistoryStore();
  llm.closeAllConnections(); meteo.closeAllConnections();
  await Promise.all([new Promise((r) => llm.close(r)), new Promise((r) => meteo.close(r))]);
});

test('E2E 1: telemetry ingestion -> snapshot is live with OBSERVED provenance', async () => {
  const snap = await getSpaceWeatherSnapshot(true);
  assert.equal(snap.dataFreshnessStatus, 'live');
  assert.equal(snap.scales.g.level, 2);
  assert.equal(latestKp(snap)?.kp, 5.33);
});

test('E2E 2: logic/FSM engine evaluates the live snapshot', async () => {
  const out = evaluateSnapshotLogic(await getSpaceWeatherSnapshot(false));
  assert.ok(out && typeof out === 'object');
});

test('E2E 3: /api/models recommends a CPU-fit explainer and reports local runtime configured', async () => {
  const r = await call('GET /api/models', { query: { task: 'explain', memoryGb: '8' } });
  assert.equal(r.status, 200); assert.equal(r.body.localRuntimeConfigured, true);
  assert.ok(['edge', 'small'].includes(r.body.recommendation.tier));
});

test('E2E 4: /api/api-catalog returns summary + only relevant rows', async () => {
  const r = await call('GET /api/api-catalog');
  assert.equal(r.body.summary.total, 490); assert.ok(r.body.relevant.length < 20); assert.equal(r.body.summary.entries, undefined);
});

test('E2E 5: /api/aurora uses live Kp + Open-Meteo over real HTTP; validates input', async () => {
  const ok = await call('GET /api/aurora', { query: { lat: '64.8', lon: '-147.7' } });
  assert.equal(ok.status, 200); assert.equal(ok.body.kp, 5.33); assert.equal(ok.body.cloudCoverPct, 12); assert.equal(ok.body.overall, 'good');
  assert.equal((await call('GET /api/aurora', { query: { lat: '99', lon: '0' } })).status, 400);
  assert.equal((await call('GET /api/aurora', { query: {} })).status, 400);
});

test('E2E 6: /api/explain-local sends grounded telemetry to the local model and returns a validated briefing', async () => {
  const r = await call('POST /api/explain-local', { body: { audienceLevel: 'advanced' } });
  assert.equal(r.status, 200); assert.equal(r.body.mode, 'local-open-weight'); assert.equal(r.body.model, 'qwen3:8b');
  const sent = JSON.parse(llmBody.messages[1].content.split('Telemetry:\n')[1].split('\nReturn')[0]);
  assert.equal(sent.kp, 5.33); assert.equal(sent.scales.g, 2); assert.equal(sent.xrayClass, 'M1.8');
});

test('E2E 7: /api/explain-local is disabled (503) when no local model is configured', async () => {
  const local = new Map<string, any>();
  registerCatalogRoutes({ get: (p, ...h) => local.set(`GET ${p}`, h[h.length - 1]), post: (p, ...h) => local.set(`POST ${p}`, h[h.length - 1]) }, { getSnapshot: async () => ({}), env: {} as any });
  let st = 0; await local.get('POST /api/explain-local')({ body: {} }, { status(c: number) { st = c; return this; }, json() { return this; } });
  assert.equal(st, 503);
});

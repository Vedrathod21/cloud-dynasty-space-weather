/**
 * Contract tests built from NOAA's REAL 2026 formats.
 * Sources: NWS Service Change Notice 26-21 (RTSW endpoints, source/active fields,
 * numeric values, Kp restructured to JSON objects) plus independent projects that
 * live-checked the feeds in Aug-Dec 2026 (Kp rows {time_tag,Kp,a_running,station_count};
 * -9999 sentinels; trailing NUL bytes; multiple spacecraft per minute).
 */
import test, { afterEach, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { closeHistoryStore } from '../server/historyStore.js';
import { getSpaceWeatherSnapshot, resetSpaceWeatherCache } from '../server/spaceWeatherService.js';

process.env.SQLITE_DB_PATH = ':memory:';
const originalFetch = globalThis.fetch;
beforeEach(() => { resetSpaceWeatherCache(); closeHistoryStore(); });
afterEach(() => { globalThis.fetch = originalFetch; resetSpaceWeatherCache(); closeHistoryStore(); });

const iso = (minAgo: number) => new Date(Date.now() - minAgo * 60_000).toISOString().replace(/\.\d{3}Z$/, '');
const noZone = (s: string) => s; // SWPC time_tag has NO zone suffix; parser must treat it as UTC
const res = (body: unknown, nul = false) => new Response(JSON.stringify(body) + (nul ? '\u0000\u0000\u0000' : ''), { status: 200, headers: { 'Content-Type': 'application/json' } });

function install(opts: { kp: unknown; wind: unknown; mag: unknown; nul?: boolean }) {
  const t = iso(3);
  globalThis.fetch = (async (input: any) => {
    const url = String(input);
    if (url.includes('noaa-scales')) return res({ '0': { DateStamp: t.slice(0, 10), TimeStamp: t.slice(11, 19), R: { Scale: '0' }, S: { Scale: '0' }, G: { Scale: '1' } } });
    if (url.includes('planetary-k-index')) return res(opts.kp, opts.nul);
    if (url.includes('rtsw_wind')) return res(opts.wind, opts.nul);
    if (url.includes('rtsw_mag')) return res(opts.mag, opts.nul);
    if (url.includes('xrays-1-day')) return res([
      { time_tag: t, satellite: 19, flux: 2.1e-7, energy: '0.05-0.4nm' },
      { time_tag: t, satellite: 19, flux: 4.0e-6, energy: '0.1-0.8nm' }]);
    if (url.includes('integral-protons')) return res([
      { time_tag: t, satellite: 19, flux: 9.9, energy: '>=1 MeV' },
      { time_tag: t, satellite: 19, flux: 0.2, energy: '>=10 MeV' }]);
    if (url.includes('alerts.json')) return res([]);
    return res([]);
  }) as typeof fetch;
}

test('Kp: NEW object format with numeric Kp and zone-less time_tag parses as UTC', async () => {
  install({ kp: [{ time_tag: noZone(iso(200)), Kp: 3.33, a_running: 18, station_count: 8 }, { time_tag: noZone(iso(20)), Kp: 5.67, a_running: 48, station_count: 8 }], wind: [], mag: [] });
  const s = await getSpaceWeatherSnapshot(true);
  assert.equal(s.kpSeries.length, 2);
  assert.equal(s.kpSeries[1].kpValue, 5.67);
  assert.ok(s.kpSeries[1].timestampUtc.endsWith('Z'));
  assert.ok(Math.abs(Date.parse(s.kpSeries[1].timestampUtc) - (Date.now() - 20 * 60_000)) < 90_000, 'zone-less time_tag must be read as UTC, not local');
});

test('Kp: LEGACY array-of-arrays with quoted strings still parses', async () => {
  install({ kp: [['time_tag', 'Kp', 'a_running', 'station_count'], [iso(200), '2.33', '9', '8'], [iso(20), '4.00', '27', '8']], wind: [], mag: [] });
  const s = await getSpaceWeatherSnapshot(true);
  assert.deepEqual(s.kpSeries.map((k) => k.kpValue), [2.33, 4]);
});

test('Kp: out-of-range and non-numeric rows are dropped, not coerced', async () => {
  install({ kp: [{ time_tag: iso(60), Kp: 11, a_running: 1, station_count: 8 }, { time_tag: iso(50), Kp: null }, { time_tag: iso(40), Kp: 2.0 }], wind: [], mag: [] });
  const s = await getSpaceWeatherSnapshot(true);
  assert.deepEqual(s.kpSeries.map((k) => k.kpValue), [2]);
});

test('RTSW: two spacecraft per minute, active=true wins, order-independent (oldest-first AND newest-first)', async () => {
  const rows = (order: 'asc' | 'desc') => {
    const base: any[] = [];
    for (let m = 40; m >= 1; m--) {
      base.push({ time_tag: iso(m), proton_speed: 400, proton_density: 5, active: false, source: 'ACE' });
      base.push({ time_tag: iso(m), proton_speed: 620, proton_density: 7, active: true, source: 'DSCOVR' });
    }
    return order === 'asc' ? base : base.slice().reverse();
  };
  const mag = (order: 'asc' | 'desc') => {
    const base: any[] = [];
    for (let m = 40; m >= 1; m--) {
      base.push({ time_tag: iso(m), bz_gsm: 1.5, bt: 4, active: false, source: 'ACE' });
      base.push({ time_tag: iso(m), bz_gsm: -7.25, bt: 9, active: true, source: 'DSCOVR' });
    }
    return order === 'asc' ? base : base.slice().reverse();
  };
  for (const order of ['asc', 'desc'] as const) {
    resetSpaceWeatherCache(); closeHistoryStore();
    install({ kp: [{ time_tag: iso(20), Kp: 2, a_running: 1, station_count: 8 }], wind: rows(order), mag: mag(order) });
    const s = await getSpaceWeatherSnapshot(true);
    assert.equal(s.latestSolarWind?.speedKms, 620, `${order}: active spacecraft speed`);
    assert.equal(s.latestSolarWind?.bzNt, -7.25, `${order}: active spacecraft Bz`);
    assert.ok(Date.now() - Date.parse(s.latestSolarWind!.timestampUtc) < 3 * 60_000, `${order}: latest sample is recent`);
  }
});

test('RTSW: -9999 sentinels and nulls are treated as missing; Bz falls back to bz_gse', async () => {
  install({
    kp: [{ time_tag: iso(20), Kp: 2, a_running: 1, station_count: 8 }],
    wind: [{ time_tag: iso(2), proton_speed: 500, proton_density: 4, active: true, source: 'DSCOVR' }, { time_tag: iso(1), proton_speed: -9999, proton_density: -9999, active: true, source: 'DSCOVR' }],
    mag: [{ time_tag: iso(2), bz_gsm: -9999, bz_gse: -3.5, bt: 6, active: true }, { time_tag: iso(1), bz_gsm: null, bz_gse: null, bt: null, active: true }],
  });
  const s = await getSpaceWeatherSnapshot(true);
  assert.equal(s.latestSolarWind?.speedKms, 500, 'sentinel speed row skipped');
  assert.equal(s.latestSolarWind?.bzNt, -3.5, 'bz_gse fallback used; null row did not fabricate 0');
});

test('Transport: trailing NUL bytes from NOAA file servers do not break JSON parsing', async () => {
  install({ kp: [{ time_tag: iso(20), Kp: 4.33, a_running: 1, station_count: 8 }], wind: [], mag: [], nul: true });
  const s = await getSpaceWeatherSnapshot(true);
  assert.equal(s.kpSeries[0]?.kpValue, 4.33);
});

test('GOES: only the 0.1-0.8nm and >=10 MeV channels are used when other channels are present', async () => {
  install({ kp: [{ time_tag: iso(20), Kp: 2, a_running: 1, station_count: 8 }], wind: [], mag: [] });
  const s = await getSpaceWeatherSnapshot(true);
  assert.equal(s.latestGoesXray?.flareClass, 'C4.0');
  assert.equal(s.latestGoesProton?.fluxPfu, 0.2);
});

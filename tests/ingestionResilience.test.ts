import test, { afterEach, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { closeHistoryStore } from '../server/historyStore.js';
import { getSpaceWeatherSnapshot, resetSpaceWeatherCache } from '../server/spaceWeatherService.js';

process.env.SQLITE_DB_PATH = ':memory:';

const originalFetch = globalThis.fetch;

beforeEach(() => {
  resetSpaceWeatherCache();
  closeHistoryStore();
});

afterEach(() => {
  globalThis.fetch = originalFetch;
  resetSpaceWeatherCache();
  closeHistoryStore();
});

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

test('Ingestion resilience: live 6-feed normalization populates OBSERVED provenance and per-dataset sourceUrl', async () => {
  const now = new Date();
  const recentIso = new Date(now.getTime() - 120_000).toISOString();
  const dateStamp = recentIso.slice(0, 10);
  const timeStamp = recentIso.slice(11, 19);

  globalThis.fetch = async (input) => {
    const url = String(input);
    if (url.includes('noaa-scales.json')) {
      return jsonResponse({ '0': { DateStamp: dateStamp, TimeStamp: timeStamp, R: { Scale: '1' }, S: { Scale: '0' }, G: { Scale: '2' } } });
    }
    if (url.includes('noaa-planetary-k-index.json')) {
      return jsonResponse([{ time_tag: recentIso, kp_index: 5.33 }]);
    }
    if (url.includes('noaa-planetary-k-index-forecast.json')) {
      const futureIso = new Date(now.getTime() + 3 * 3600_000).toISOString();
      return jsonResponse([
        { time_tag: recentIso, kp: 5.33, observed: 'observed' },
        { time_tag: futureIso, kp: 4.67, observed: 'predicted' },
      ]);
    }
    if (url.includes('rtsw_wind_1m.json')) {
      return jsonResponse([{ time_tag: recentIso, proton_speed: 590, proton_density: 6.4, active: true, source: 'DSCOVR' }]);
    }
    if (url.includes('rtsw_mag_1m.json')) {
      return jsonResponse([{ time_tag: recentIso, bz_gsm: -8.5, bt: 11.2, active: true }]);
    }
    if (url.includes('xrays-1-day.json')) {
      return jsonResponse([{ time_tag: recentIso, satellite: 18, flux: 1.8e-5, energy: '0.1-0.8nm' }]);
    }
    if (url.includes('integral-protons-1-day.json')) {
      return jsonResponse([{ time_tag: recentIso, satellite: 18, flux: 0.35, energy: '>=10 MeV' }]);
    }
    if (url.includes('alerts.json')) {
      return jsonResponse([]);
    }
    if (url.includes('DONKI/FLR')) {
      return jsonResponse([{ flrID: 'FLR-LIVE-1', classType: 'M1.8', beginTime: recentIso, link: 'https://kauai.ccmc.gsfc.nasa.gov/DONKI/' }]);
    }
    if (url.includes('DONKI/CME')) {
      return jsonResponse([{ activityID: 'CME-LIVE-1', startTime: recentIso, cmeAnalyses: [{ speed: 920, type: 'C' }] }]);
    }
    if (url.includes('DONKI/GST')) {
      return jsonResponse([{ gstID: 'GST-LIVE-1', startTime: recentIso, allKpIndex: [{ kpIndex: 6.0 }] }]);
    }
    return jsonResponse({}, 404);
  };

  const snap = await getSpaceWeatherSnapshot(true);
  assert.equal(snap.dataFreshnessStatus, 'live');
  assert.equal(snap.scales.r.level, 1);
  assert.equal(snap.scales.g.level, 2);
  assert.equal(snap.latestSolarWind?.speedKms, 590);
  assert.equal(snap.latestSolarWind?.bzNt, -8.5);
  assert.equal(snap.latestGoesXray?.flareClass, 'M1.8');
  assert.equal(snap.latestGoesProton?.sScaleLevel, 0);
  for (const ds of Object.values(snap.datasets)) {
    assert.equal(ds.provenance, 'OBSERVED', `${ds.dataset} must be OBSERVED`);
    assert.ok(ds.sourceUrl.startsWith('https://'), `${ds.dataset} must carry clickable sourceUrl`);
  }
  assert.equal(snap.kpForecastSeries?.length, 1);
  assert.equal(snap.kpForecastSeries?.[0]?.provenance, 'FORECAST');
  assert.equal(snap.kpForecastSeries?.[0]?.kpValue, 4.67);
});

test('Ingestion resilience: HTTP 429 does NOT retry-amplify while HTTP 503 retries and malformed/missing feeds degrade honestly', async () => {
  const attemptsByUrl = new Map<string, number>();

  globalThis.fetch = async (input) => {
    const url = String(input);
    const count = (attemptsByUrl.get(url) ?? 0) + 1;
    attemptsByUrl.set(url, count);

    if (url.includes('noaa-scales.json')) {
      // Simulate malformed non-JSON body
      return new Response('<html>502 Bad Gateway</html>', { status: 200 });
    }
    if (url.includes('noaa-planetary-k-index.json')) {
      // HTTP 503 should retry cleanly (1 initial + 2 retries = 3)
      return new Response('Service Unavailable', { status: 503 });
    }
    if (url.includes('rtsw_wind_1m.json')) {
      // Missing/empty required numeric fields
      return jsonResponse([{ time_tag: 'invalid', proton_speed: -10, proton_density: null }]);
    }
    if (url.includes('rtsw_mag_1m.json') || url.includes('xrays-1-day.json') || url.includes('integral-protons-1-day.json') || url.includes('alerts.json')) {
      // Simulate aborted network timeout
      throw new Error('AbortError: The operation was aborted due to timeout');
    }
    if (url.includes('DONKI/')) {
      // HTTP 429 must NOT be retried (only 1 call per endpoint)
      return jsonResponse({ error: { code: 'OVER_RATE_LIMIT' } }, 429);
    }
    return jsonResponse({}, 500);
  };

  const snap = await getSpaceWeatherSnapshot(true);
  assert.equal(snap.dataFreshnessStatus, 'fallback');
  assert.equal(attemptsByUrl.get('https://services.swpc.noaa.gov/products/noaa-planetary-k-index.json'), 3, 'HTTP 503 must retry up to maxRetries=2');
  const donkiFlrAttempt = Array.from(attemptsByUrl.entries()).find(([u]) => u.includes('DONKI/FLR'))?.[1];
  assert.equal(donkiFlrAttempt, 1, 'HTTP 429 must fail immediately without retry amplification');

  assert.equal(snap.datasets.noaaScales.provenance, 'UNAVAILABLE');
  assert.equal(snap.datasets.noaaKp.provenance, 'UNAVAILABLE');
  assert.equal(snap.datasets.noaaSolarWind.provenance, 'UNAVAILABLE');
  assert.equal(snap.datasets.noaaXray.provenance, 'UNAVAILABLE');
  assert.equal(snap.datasets.noaaProton.provenance, 'UNAVAILABLE');
  assert.equal(snap.datasets.nasaDonki.provenance, 'SAMPLE');
  assert.ok(snap.datasets.nasaDonki.error?.includes('429'));
});

test('Ingestion resilience: partial failure and stale timestamps accurately report partial freshness and STALE provenance', async () => {
  const now = Date.now();
  const staleWindIso = new Date(now - 3600_000).toISOString(); // 1 hour old (>1800s threshold)
  const freshKpIso = new Date(now - 600_000).toISOString(); // 10 min old

  globalThis.fetch = async (input) => {
    const url = String(input);
    if (url.includes('noaa-planetary-k-index.json')) {
      return jsonResponse([{ time_tag: freshKpIso, kp_index: 4.0 }]);
    }
    if (url.includes('rtsw_wind_1m.json')) {
      return jsonResponse([{ time_tag: staleWindIso, proton_speed: 450, proton_density: 5.0, active: true }]);
    }
    if (url.includes('rtsw_mag_1m.json')) {
      return jsonResponse([{ time_tag: staleWindIso, bz_gsm: -3.2, bt: 6.1, active: true }]);
    }
    return new Response('Upstream error', { status: 500 });
  };

  const snap = await getSpaceWeatherSnapshot(true);
  assert.equal(snap.dataFreshnessStatus, 'partial');
  assert.equal(snap.datasets.noaaKp.provenance, 'OBSERVED');
  assert.equal(snap.datasets.noaaSolarWind.provenance, 'STALE');
  assert.equal(snap.datasets.noaaSolarWind.dataStatus, 'degraded');
  assert.equal(snap.latestSolarWind?.provenance, 'STALE', 'Series point provenance must reflect STALE cutoff');
  assert.equal(snap.datasets.noaaXray.provenance, 'UNAVAILABLE', 'Failed feed must remain UNAVAILABLE, never OBSERVED');
});

test('Ingestion resilience: concurrent callers coalesce into a single upstream fetch batch', async () => {
  let fetchCalls = 0;
  const recentIso = new Date(Date.now() - 60_000).toISOString();

  globalThis.fetch = async (input) => {
    fetchCalls += 1;
    await new Promise((r) => setTimeout(r, 30));
    const url = String(input);
    if (url.includes('noaa-scales.json')) {
      return jsonResponse({ '0': { DateStamp: recentIso.slice(0, 10), TimeStamp: recentIso.slice(11, 19), R: { Scale: '0' }, S: { Scale: '0' }, G: { Scale: '0' } } });
    }
    if (url.includes('noaa-planetary-k-index.json')) {
      return jsonResponse([{ time_tag: recentIso, kp_index: 2.0 }]);
    }
    return jsonResponse([]);
  };

  const results = await Promise.all([
    getSpaceWeatherSnapshot(false),
    getSpaceWeatherSnapshot(false),
    getSpaceWeatherSnapshot(false),
    getSpaceWeatherSnapshot(false),
  ]);

  assert.equal(fetchCalls, 11, '4 concurrent cold callers must trigger exactly 1 batch of 11 upstream feeds');
  assert.equal(results[0].fetchedAtUtc, results[3].fetchedAtUtc);
});


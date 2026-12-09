import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  closeHistoryStore,
  getHistorySummary,
  initHistoryStore,
  persistObservedSnapshot,
  pruneHistoryRetention,
  queryRecentHistory,
} from '../server/historyStore.js';
import type { SpaceWeatherSnapshot } from '../src/types/spaceWeather.js';

process.env.SQLITE_DB_PATH = ':memory:';

after(() => {
  closeHistoryStore();
});

function buildTestSnapshot(customIso?: string): SpaceWeatherSnapshot {
  const nowIso = customIso || new Date().toISOString();
  return {
    fetchedAtUtc: nowIso,
    dataFreshnessStatus: 'partial',
    datasets: {
      noaaScales: { source: 'NOAA', sourceUrl: 'https://services.swpc.noaa.gov/products/noaa-scales.json', dataset: 'noaaScales', label: 'Scales', observedAtUtc: nowIso, fetchedAtUtc: nowIso, receivedAtUtc: nowIso, dataStatus: 'ok', provenance: 'OBSERVED', units: '0-5', validationStatus: 'valid', error: null, freshnessSeconds: 0, recordCount: 3 },
      noaaKp: { source: 'NOAA', sourceUrl: 'https://services.swpc.noaa.gov/products/noaa-planetary-k-index.json', dataset: 'noaaKp', label: 'Kp', observedAtUtc: nowIso, fetchedAtUtc: nowIso, receivedAtUtc: nowIso, dataStatus: 'ok', provenance: 'OBSERVED', units: 'Kp', validationStatus: 'valid', error: null, freshnessSeconds: 0, recordCount: 2 },
      noaaSolarWind: { source: 'NOAA', sourceUrl: 'https://services.swpc.noaa.gov/json/rtsw/rtsw_wind_1m.json', dataset: 'noaaSolarWind', label: 'Wind', observedAtUtc: nowIso, fetchedAtUtc: nowIso, receivedAtUtc: nowIso, dataStatus: 'ok', provenance: 'OBSERVED', units: 'km/s', validationStatus: 'valid', error: null, freshnessSeconds: 0, recordCount: 2 },
      noaaXray: { source: 'GOES', sourceUrl: 'https://services.swpc.noaa.gov/json/goes/primary/xrays-1-day.json', dataset: 'noaaXray', label: 'X-Ray', observedAtUtc: nowIso, fetchedAtUtc: nowIso, receivedAtUtc: nowIso, dataStatus: 'ok', provenance: 'OBSERVED', units: 'W/m2', validationStatus: 'valid', error: null, freshnessSeconds: 0, recordCount: 1 },
      noaaProton: { source: 'GOES', sourceUrl: 'https://services.swpc.noaa.gov/json/goes/primary/integral-protons-1-day.json', dataset: 'noaaProton', label: 'Proton', observedAtUtc: nowIso, fetchedAtUtc: nowIso, receivedAtUtc: nowIso, dataStatus: 'ok', provenance: 'OBSERVED', units: 'pfu', validationStatus: 'valid', error: null, freshnessSeconds: 0, recordCount: 1 },
      nasaDonki: { source: 'NASA', sourceUrl: 'https://kauai.ccmc.gsfc.nasa.gov/DONKI/', dataset: 'nasaDonki', label: 'DONKI', observedAtUtc: nowIso, fetchedAtUtc: nowIso, receivedAtUtc: nowIso, dataStatus: 'ok', provenance: 'OBSERVED', units: 'events', validationStatus: 'valid', error: null, freshnessSeconds: 0, recordCount: 2 },
    },
    scales: {
      r: { category: 'R', name: 'Radio Blackouts', level: 1, label: 'R1 · Minor', minorEffects: 'Minor HF attenuation', timestampUtc: nowIso, source: 'NOAA SWPC', provenance: 'OBSERVED' },
      s: { category: 'S', name: 'Solar Radiation Storms', level: 0, label: 'S0 · Quiet / None', minorEffects: 'Quiet', timestampUtc: nowIso, source: 'NOAA SWPC', provenance: 'OBSERVED' },
      g: { category: 'G', name: 'Geomagnetic Storms', level: 0, label: 'G0 · Quiet / None', minorEffects: 'Quiet', timestampUtc: nowIso, source: 'NOAA SWPC', provenance: 'OBSERVED' },
    },
    latestSolarWind: { timestampUtc: nowIso, speedKms: 480, densityCm3: 5.1, bzNt: -4.2, btNt: 7.4, provenance: 'OBSERVED', source: 'NOAA SWPC L1' },
    solarWindSeries: [
      { timestampUtc: nowIso, speedKms: 480, densityCm3: 5.1, bzNt: -4.2, btNt: 7.4, provenance: 'OBSERVED', source: 'NOAA SWPC L1' },
      // Invalid timestamp row MUST be skipped cleanly without aborting batch
      { timestampUtc: 'not-a-valid-date', speedKms: 500, densityCm3: 4.0, bzNt: 0, btNt: 4, provenance: 'OBSERVED', source: 'Corrupt' },
      // SAMPLE row MUST NOT be written into sqlite history
      { timestampUtc: '2026-01-01T00:00:00.000Z', speedKms: 999, densityCm3: 10, bzNt: -20, btNt: 25, provenance: 'SAMPLE', source: 'Fallback' },
    ],
    kpSeries: [
      { timestampUtc: nowIso, kpValue: 3.33, status: 'Observed', provenance: 'OBSERVED', gScale: 'G0', source: 'NOAA SWPC' },
      { timestampUtc: '2026-01-01T00:00:00.000Z', kpValue: 8.0, status: 'Sample', provenance: 'SAMPLE', gScale: 'G4', source: 'Fallback' },
    ],
    latestGoesXray: { timestampUtc: nowIso, satellite: 18, fluxWm2: 1.5e-5, energyChannel: '0.1-0.8nm', flareClass: 'M1.5', rScaleLevel: 1, provenance: 'OBSERVED', source: 'NOAA GOES-18' },
    goesXraySeries: [{ timestampUtc: nowIso, satellite: 18, fluxWm2: 1.5e-5, energyChannel: '0.1-0.8nm', flareClass: 'M1.5', rScaleLevel: 1, provenance: 'OBSERVED', source: 'NOAA GOES-18' }],
    latestGoesProton: { timestampUtc: nowIso, satellite: 18, fluxPfu: 0.45, energyChannel: '>=10 MeV', sScaleLevel: 0, provenance: 'OBSERVED', source: 'NOAA GOES-18' },
    goesProtonSeries: [{ timestampUtc: nowIso, satellite: 18, fluxPfu: 0.45, energyChannel: '>=10 MeV', sScaleLevel: 0, provenance: 'OBSERVED', source: 'NOAA GOES-18' }],
    events: [
      {
        id: 'TEST-OBS-FLR-1',
        source: 'NASA DONKI',
        category: 'FLR',
        title: 'Solar Flare M1.5',
        officialClassification: 'M1.5 Solar Flare',
        severityScale: 'R1 Minor',
        severityRank: 1,
        startTimeUtc: nowIso,
        summaryNote: 'Observed GOES flare test record.',
        sourceUrl: 'https://kauai.ccmc.gsfc.nasa.gov/DONKI/',
        provenance: 'OBSERVED',
        isFallback: false,
      },
      {
        id: 'TEST-SAMPLE-SHOULD-NOT-PERSIST',
        source: 'NASA DONKI',
        category: 'FLR',
        title: 'Sample Event',
        officialClassification: 'X8.7 Solar Flare',
        severityScale: 'R3 Strong',
        severityRank: 3,
        startTimeUtc: '2024-05-14T16:46:00Z',
        summaryNote: 'Sample record.',
        sourceUrl: 'https://kauai.ccmc.gsfc.nasa.gov/DONKI/',
        provenance: 'SAMPLE',
        isFallback: true,
      },
    ],
    analytics: {
      flareClassCounts: [{ classLabel: 'M', count: 1 }],
      kpDistribution: [{ rangeLabel: 'Kp 3–4 (Unsettled/Active)', count: 1 }],
      averageCmeSpeedKms: null,
      peakCmeSpeedKms: null,
      maxKp24h: 3.33,
      kp24hWindowStartUtc: nowIso,
      kp24hWindowEndUtc: nowIso,
      kp24hSampleCount: 1,
      totalEventsWindow: 2,
      provenance: 'DERIVED',
      methodologyNote: 'Test snapshot',
    },
  };
}

test('SQLite historyStore persists OBSERVED records, excludes SAMPLE/malformed records, and deduplicates repeat inserts', () => {
  process.env.SQLITE_DB_PATH = ':memory:';
  closeHistoryStore();
  const db = initHistoryStore();
  assert.ok(db, 'SQLite in-memory database must initialize');

  const snapshot = buildTestSnapshot();
  persistObservedSnapshot(snapshot);
  // Persist a second time to test PRIMARY KEY deduplication
  persistObservedSnapshot(snapshot);

  const summary = getHistorySummary();
  assert.equal(summary.storageEngine, 'sqlite-node-builtin');
  assert.equal(summary.totalSolarWindRows, 1, 'Only valid OBSERVED solar wind row stored; SAMPLE and invalid date excluded');
  assert.equal(summary.totalKpRows, 1, 'Only OBSERVED Kp row stored; SAMPLE excluded & deduplicated');
  assert.equal(summary.totalXrayRows, 1);
  assert.equal(summary.totalProtonRows, 1);
  assert.equal(summary.totalEventRows, 1, 'Only non-fallback OBSERVED event persisted');

  const history = queryRecentHistory(10);
  assert.equal(history.eventsHistory[0].id, 'TEST-OBS-FLR-1');
  assert.equal(history.goesXrayHistory[0].flareClass, 'M1.5');
});

test('SQLite historyStore persists data on disk across close/reopen restart and enforces 90-day retention pruning', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cd-sqlite-test-'));
  const dbFile = path.join(tmpDir, 'history.sqlite');
  process.env.SQLITE_DB_PATH = dbFile;
  closeHistoryStore();

  try {
    const db = initHistoryStore();
    assert.ok(db, 'File-backed SQLite DB must initialize');

    const recentIso = new Date().toISOString();
    const expiredIso = new Date(Date.now() - 95 * 86400 * 1000).toISOString();

    const oldSnap = buildTestSnapshot(expiredIso);
    oldSnap.events[0].id = 'OLD-95D-EVENT';
    persistObservedSnapshot(oldSnap);

    const recentSnap = buildTestSnapshot(recentIso);
    recentSnap.events[0].id = 'RECENT-OBS-EVENT';
    persistObservedSnapshot(recentSnap);

    // Simulate process shutdown and restart against same SQLite file
    closeHistoryStore();
    const reopened = initHistoryStore();
    assert.ok(reopened, 'File-backed SQLite DB must reopen cleanly');

    const beforePrune = getHistorySummary();
    assert.equal(beforePrune.totalSolarWindRows, 2, 'Both recent and 95d observations survive DB restart');
    assert.equal(beforePrune.totalKpRows, 2);

    // Prune at 90-day boundary
    pruneHistoryRetention(90);

    const afterPrune = getHistorySummary();
    assert.equal(afterPrune.totalSolarWindRows, 1, 'Observations older than 90 days must be pruned');
    assert.equal(afterPrune.totalKpRows, 1);
    assert.equal(afterPrune.totalXrayRows, 1);
    assert.equal(afterPrune.totalProtonRows, 1);
    assert.equal(afterPrune.totalEventRows, 2, 'Event catalog retains 365 days by default');

    const hist = queryRecentHistory(10);
    assert.equal(hist.kpHistory[0].timestampUtc, recentIso);
  } finally {
    closeHistoryStore();
    process.env.SQLITE_DB_PATH = ':memory:';
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

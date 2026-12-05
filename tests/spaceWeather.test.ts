import test, { after } from 'node:test';
import assert from 'node:assert/strict';

process.env.SQLITE_DB_PATH = ':memory:';

import { getSpaceWeatherSnapshot } from '../server/spaceWeatherService.js';
import { generateSpaceWeatherExplanation } from '../server/geminiExplainer.js';
import { closeHistoryStore } from '../server/historyStore.js';

after(() => {
  closeHistoryStore();
});

test('getSpaceWeatherSnapshot returns 6 dataset health checks, NOAA scales, rolling Kp, and provenance', async () => {
  const snapshot = await getSpaceWeatherSnapshot(false);

  assert.ok(snapshot.fetchedAtUtc, 'fetchedAtUtc must be populated');
  assert.ok(!Number.isNaN(Date.parse(snapshot.fetchedAtUtc)), 'fetchedAtUtc must be valid ISO-8601 UTC timestamp');
  assert.ok(['live', 'partial', 'cached', 'fallback'].includes(snapshot.dataFreshnessStatus));

  const datasetKeys = Object.keys(snapshot.datasets);
  assert.deepEqual(
    datasetKeys.sort(),
    ['nasaDonki', 'noaaKp', 'noaaProton', 'noaaScales', 'noaaSolarWind', 'noaaXray']
  );

  for (const ds of Object.values(snapshot.datasets)) {
    assert.ok(['ok', 'degraded', 'unavailable'].includes(ds.dataStatus));
    assert.ok(['OBSERVED', 'FORECAST', 'DERIVED', 'SIMULATED', 'SAMPLE', 'STALE', 'UNAVAILABLE'].includes(ds.provenance));
    assert.ok(ds.units.length > 0);
  }

  for (const key of ['r', 's', 'g'] as const) {
    const scale = snapshot.scales[key];
    assert.ok(scale.level >= 0 && scale.level <= 5, `Scale ${key} level must be between 0 and 5`);
    assert.equal(scale.source, 'NOAA SWPC');
    assert.ok(scale.label.length > 0);
  }

  assert.ok(snapshot.events.length > 0, 'events list must contain at least one event');
  assert.equal(snapshot.analytics.totalEventsWindow, snapshot.events.length);
  assert.equal(snapshot.analytics.provenance, 'DERIVED');
  assert.ok(snapshot.analytics.kp24hWindowStartUtc);
  assert.ok(snapshot.analytics.kp24hWindowEndUtc);
  assert.ok(snapshot.analytics.methodologyNote.includes('causation'), 'Methodology note must clarify correlation vs causation');
});

test('generateSpaceWeatherExplanation returns grounded 4-domain structure without throwing', async () => {
  const snapshot = await getSpaceWeatherSnapshot(false);
  const leadEvent = snapshot.events[0] ?? null;

  const explanation = await generateSpaceWeatherExplanation({
    event: leadEvent,
    snapshot,
    question: 'How could this affect aviation HF radio and GNSS signals?',
    audienceLevel: 'intermediate',
  });

  assert.ok(['gemini', 'verified-fallback'].includes(explanation.mode));
  assert.ok(explanation.plainLanguageSummary.length > 20);
  assert.ok(explanation.scientificMechanism.length > 20);
  assert.ok(explanation.observedVsForecast.length > 20);
  assert.ok(explanation.sourcesCited.length >= 1);

  for (const domain of ['hfRadio', 'gpsGnss', 'satelliteOps', 'powerGrid'] as const) {
    const entry = explanation.technologyImpacts[domain];
    assert.ok(['Minimal', 'Low', 'Moderate', 'Elevated', 'High'].includes(entry.statusLevel));
    assert.ok(entry.explanation.length > 10);
    assert.ok(entry.operationalNote.length > 5);
  }
});

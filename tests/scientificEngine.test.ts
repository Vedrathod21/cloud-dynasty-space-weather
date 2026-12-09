import test from 'node:test';
import assert from 'node:assert/strict';
import {
  classifyProtonFlux,
  classifyXrayFlux,
  computeRolling24hKpMax,
  flareClassToRScale,
  kpToGScale,
} from '../server/scientificEngine.js';
import type { KpIndexSample } from '../src/types/spaceWeather.js';

test('GOES X-ray 0.1-0.8nm flux classification matches NOAA A/B/C/M/X and R0-R5 thresholds', () => {
  assert.deepEqual(classifyXrayFlux(0), {
    flareClass: 'Below A1.0',
    rScaleLevel: 0,
    rScaleLabel: 'R0 · Quiet / None',
    provenance: 'DERIVED',
  });

  assert.equal(classifyXrayFlux(1.2e-8).flareClass, 'A1.2');
  assert.equal(classifyXrayFlux(1.2e-8).rScaleLevel, 0);

  assert.equal(classifyXrayFlux(3.4e-7).flareClass, 'B3.4');
  assert.equal(classifyXrayFlux(3.4e-7).rScaleLevel, 0);

  assert.equal(classifyXrayFlux(2.5e-6).flareClass, 'C2.5');
  assert.equal(classifyXrayFlux(2.5e-6).rScaleLevel, 0);

  assert.equal(classifyXrayFlux(1.0e-5).flareClass, 'M1.0');
  assert.equal(classifyXrayFlux(1.0e-5).rScaleLevel, 1);

  assert.equal(classifyXrayFlux(5.0e-5).flareClass, 'M5.0');
  assert.equal(classifyXrayFlux(5.0e-5).rScaleLevel, 2);

  assert.equal(classifyXrayFlux(1.0e-4).flareClass, 'X1.0');
  assert.equal(classifyXrayFlux(1.0e-4).rScaleLevel, 3);

  assert.equal(classifyXrayFlux(1.0e-3).flareClass, 'X10.0');
  assert.equal(classifyXrayFlux(1.0e-3).rScaleLevel, 4);

  assert.equal(classifyXrayFlux(2.0e-3).flareClass, 'X20.0');
  assert.equal(classifyXrayFlux(2.0e-3).rScaleLevel, 5);
});

test('GOES >=10 MeV integral proton flux matches NOAA S0-S5 thresholds', () => {
  assert.equal(classifyProtonFlux(0.4).sScaleLevel, 0);
  assert.equal(classifyProtonFlux(9.99).sScaleLevel, 0);
  assert.equal(classifyProtonFlux(10).sScaleLevel, 1);
  assert.equal(classifyProtonFlux(100).sScaleLevel, 2);
  assert.equal(classifyProtonFlux(1000).sScaleLevel, 3);
  assert.equal(classifyProtonFlux(10000).sScaleLevel, 4);
  assert.equal(classifyProtonFlux(100000).sScaleLevel, 5);
});

test('kpToGScale and flareClassToRScale map official boundaries accurately', () => {
  assert.equal(kpToGScale(4.67).rank, 0);
  assert.equal(kpToGScale(5.0).rank, 1);
  assert.equal(kpToGScale(6.0).rank, 2);
  assert.equal(kpToGScale(7.0).rank, 3);
  assert.equal(kpToGScale(8.0).rank, 4);
  assert.equal(kpToGScale(9.0).rank, 5);

  assert.equal(flareClassToRScale('C9.9').rank, 0);
  assert.equal(flareClassToRScale('M4.9').rank, 1);
  assert.equal(flareClassToRScale('M5.0').rank, 2);
  assert.equal(flareClassToRScale('X9.9').rank, 3);
  assert.equal(flareClassToRScale('X10.0').rank, 4);
  assert.equal(flareClassToRScale('X20.0').rank, 5);
});

test('computeRolling24hKpMax enforces strict 24h UTC window, deduplication, and provenance filtering', () => {
  const refUtc = '2026-05-10T12:00:00Z';
  const samples: KpIndexSample[] = [
    // Exactly 24h ago -> MUST be excluded (strictly > windowStartUtc)
    { timestampUtc: '2026-05-09T12:00:00Z', kpValue: 8.67, status: 'Observed', provenance: 'OBSERVED', gScale: 'G4', source: 'NOAA' },
    // Future sample -> MUST be excluded
    { timestampUtc: '2026-05-10T15:00:00Z', kpValue: 9.0, status: 'Forecast', provenance: 'OBSERVED', gScale: 'G5', source: 'NOAA' },
    // SAMPLE and FORECAST samples inside window -> MUST be excluded
    { timestampUtc: '2026-05-10T06:00:00Z', kpValue: 8.0, status: 'Sample', provenance: 'SAMPLE', gScale: 'G4', source: 'Sample' },
    { timestampUtc: '2026-05-10T03:00:00Z', kpValue: 7.33, status: 'Forecast', provenance: 'FORECAST', gScale: 'G3', source: 'NOAA' },
    // Valid duplicate instant with timezone offset (+05:30 for 09:00 UTC)
    { timestampUtc: '2026-05-10T09:00:00Z', kpValue: 4.33, status: 'Observed', provenance: 'OBSERVED', gScale: 'G0', source: 'NOAA' },
    { timestampUtc: '2026-05-10T14:30:00+05:30', kpValue: 5.67, status: 'Observed', provenance: 'OBSERVED', gScale: 'G1', source: 'NOAA' },
    // Exact upper boundary (t === refUtc) -> MUST be included
    { timestampUtc: '2026-05-10T12:00:00Z', kpValue: 3.67, status: 'Observed', provenance: 'OBSERVED', gScale: 'G0', source: 'NOAA' },
    // Out-of-bounds invalid value -> MUST be ignored
    { timestampUtc: '2026-05-10T00:00:00Z', kpValue: 12.0, status: 'Observed', provenance: 'OBSERVED', gScale: 'G5', source: 'NOAA' },
  ];

  const result = computeRolling24hKpMax(samples, refUtc);
  assert.equal(result.provenance, 'DERIVED');
  assert.equal(result.windowStartUtc, '2026-05-09T12:00:00.000Z');
  assert.equal(result.windowEndUtc, '2026-05-10T12:00:00.000Z');
  assert.equal(result.sampleCount, 2, 'Two distinct valid UTC timestamps inside (windowStart, refUtc]');
  assert.equal(result.maxKp24h, 5.67);

  const empty = computeRolling24hKpMax([], refUtc);
  assert.equal(empty.maxKp24h, null);
  assert.equal(empty.sampleCount, 0);
});

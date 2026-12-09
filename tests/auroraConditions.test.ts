import test from 'node:test';
import assert from 'node:assert/strict';
import {
  geomagneticLatitude,
  auroralBoundaryGeomagLat,
  validateCoordinates,
  assessGeomagneticVisibility,
  assessSky,
  computeAuroraConditions,
  describeWmoWeatherCode,
} from '../server/auroraConditions.js';

const okFetch = (cloud: number) => (async () => new Response(JSON.stringify({ current: { cloud_cover: cloud } }), { status: 200 })) as unknown as typeof fetch;

const fullWeatherFetch = (payload: Record<string, unknown>) =>
  (async () => new Response(JSON.stringify({ current: payload }), { status: 200 })) as unknown as typeof fetch;

test('geomagnetic latitude: pole ~90, Delhi low, Fairbanks high', () => {
  assert.ok(Math.abs(geomagneticLatitude(80.7, -72.7) - 90) < 0.01);
  assert.ok(geomagneticLatitude(28.6, 77.2) < 25);
  assert.ok(geomagneticLatitude(64.8, -147.7) > 60);
});

test('boundary moves equatorward with Kp and is clamped', () => {
  assert.ok(auroralBoundaryGeomagLat(7) < auroralBoundaryGeomagLat(2));
  assert.equal(auroralBoundaryGeomagLat(99), auroralBoundaryGeomagLat(9));
  assert.equal(auroralBoundaryGeomagLat(-3), auroralBoundaryGeomagLat(0));
});

test('coordinate validation rejects bad input', () => {
  assert.throws(() => validateCoordinates('abc', 1), RangeError);
  assert.throws(() => validateCoordinates(91, 0), RangeError);
  assert.throws(() => validateCoordinates(0, 181), RangeError);
  assert.throws(() => validateCoordinates(undefined, 0), RangeError);
  assert.deepEqual(validateCoordinates('10.5', '-20'), { lat: 10.5, lon: -20 });
});

test('visibility + sky thresholds', () => {
  assert.equal(assessGeomagneticVisibility(70, 5), 'likely');
  assert.equal(assessGeomagneticVisibility(20, 5), 'unlikely');
  assert.equal(assessSky(10), 'clear'); assert.equal(assessSky(50), 'partly-cloudy'); assert.equal(assessSky(95), 'overcast'); assert.equal(assessSky(null), 'unknown');
});

test('compute: Delhi at Kp 5 is poor; Fairbanks clear at Kp 5 is good; overcast downgrades', async () => {
  assert.equal((await computeAuroraConditions({ lat: 28.6, lon: 77.2, kp: 5, fetchImpl: okFetch(0) })).overall, 'poor');
  const good = await computeAuroraConditions({ lat: 64.8, lon: -147.7, kp: 5, fetchImpl: okFetch(5) });
  assert.equal(good.overall, 'good'); assert.equal(good.provenance.model, 'APPROXIMATE_HEURISTIC');
  assert.equal((await computeAuroraConditions({ lat: 64.8, lon: -147.7, kp: 5, fetchImpl: okFetch(95) })).overall, 'poor');
});

test('compute: Open-Meteo failure degrades to unknown sky, never throws', async () => {
  const bad = (async () => { throw new Error('net down'); }) as unknown as typeof fetch;
  const r = await computeAuroraConditions({ lat: 64.8, lon: -147.7, kp: 5, fetchImpl: bad });
  assert.equal(r.cloudCoverPct, null); assert.equal(r.skyAssessment, 'unknown');
  assert.equal(r.weather?.weatherSummary, 'Unavailable');
  const r500 = await computeAuroraConditions({ lat: 64.8, lon: -147.7, kp: 5, fetchImpl: (async () => new Response('x', { status: 500 })) as unknown as typeof fetch });
  assert.equal(r500.cloudCoverPct, null);
});

test('WMO weather codes and surface weather telemetry parse cleanly', async () => {
  assert.equal(describeWmoWeatherCode(0), 'Clear sky');
  assert.equal(describeWmoWeatherCode(3), 'Overcast');
  assert.equal(describeWmoWeatherCode(63), 'Rain');
  assert.equal(describeWmoWeatherCode(95), 'Thunderstorm');
  assert.equal(describeWmoWeatherCode(null), 'Unavailable');

  const res = await computeAuroraConditions({
    lat: 64.8,
    lon: -147.7,
    kp: 5,
    fetchImpl: fullWeatherFetch({
      cloud_cover: 12,
      temperature_2m: -4.5,
      wind_speed_10m: 11.2,
      relative_humidity_2m: 68,
      is_day: 0,
      weather_code: 1,
    }),
  });
  assert.equal(res.weather?.temperatureC, -4.5);
  assert.equal(res.weather?.windSpeedKmh, 11.2);
  assert.equal(res.weather?.humidityPct, 68);
  assert.equal(res.weather?.isDay, false);
  assert.equal(res.weather?.weatherSummary, 'Mainly clear');
});

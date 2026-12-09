import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildGeminiCandidateList,
  buildVerifiedFallback,
  clearAiRouterStateForTests,
  generateSpaceWeatherExplanation,
  resolveConfiguredGeminiModel,
  validateAiPayload,
  validateSafeOpenAiEndpoint,
} from '../server/geminiExplainer.js';
import type { SolarEvent, SpaceWeatherSnapshot } from '../src/types/spaceWeather.js';

function createBaseSnapshot(overrides?: Partial<SpaceWeatherSnapshot>): SpaceWeatherSnapshot {
  const nowIso = '2026-05-10T12:00:00.000Z';
  return {
    fetchedAtUtc: nowIso,
    dataFreshnessStatus: 'live',
    datasets: {
      noaaScales: { source: 'NOAA', sourceUrl: 'https://services.swpc.noaa.gov/products/noaa-scales.json', dataset: 'noaaScales', label: 'NOAA R/S/G Scales', observedAtUtc: nowIso, fetchedAtUtc: nowIso, receivedAtUtc: nowIso, dataStatus: 'ok', provenance: 'OBSERVED', units: '0-5', validationStatus: 'valid', error: null, freshnessSeconds: 5, recordCount: 3 },
      noaaKp: { source: 'NOAA', sourceUrl: 'https://services.swpc.noaa.gov/products/noaa-planetary-k-index.json', dataset: 'noaaKp', label: 'Planetary Kp Index', observedAtUtc: nowIso, fetchedAtUtc: nowIso, receivedAtUtc: nowIso, dataStatus: 'ok', provenance: 'OBSERVED', units: 'Kp', validationStatus: 'valid', error: null, freshnessSeconds: 5, recordCount: 8 },
      noaaSolarWind: { source: 'NOAA', sourceUrl: 'https://services.swpc.noaa.gov/json/rtsw/rtsw_wind_1m.json', dataset: 'noaaSolarWind', label: 'L1 Solar Wind & IMF', observedAtUtc: nowIso, fetchedAtUtc: nowIso, receivedAtUtc: nowIso, dataStatus: 'ok', provenance: 'OBSERVED', units: 'km/s', validationStatus: 'valid', error: null, freshnessSeconds: 5, recordCount: 10 },
      noaaXray: { source: 'GOES', sourceUrl: 'https://services.swpc.noaa.gov/json/goes/primary/xrays-1-day.json', dataset: 'noaaXray', label: 'GOES X-Ray Flux (0.1–0.8 nm)', observedAtUtc: nowIso, fetchedAtUtc: nowIso, receivedAtUtc: nowIso, dataStatus: 'ok', provenance: 'OBSERVED', units: 'W/m2', validationStatus: 'valid', error: null, freshnessSeconds: 5, recordCount: 10 },
      noaaProton: { source: 'GOES', sourceUrl: 'https://services.swpc.noaa.gov/json/goes/primary/integral-protons-1-day.json', dataset: 'noaaProton', label: 'GOES Proton Flux (>=10 MeV)', observedAtUtc: nowIso, fetchedAtUtc: nowIso, receivedAtUtc: nowIso, dataStatus: 'ok', provenance: 'OBSERVED', units: 'pfu', validationStatus: 'valid', error: null, freshnessSeconds: 5, recordCount: 10 },
      nasaDonki: { source: 'NASA', sourceUrl: 'https://kauai.ccmc.gsfc.nasa.gov/DONKI/', dataset: 'nasaDonki', label: 'NASA DONKI (FLR / CME / GST)', observedAtUtc: nowIso, fetchedAtUtc: nowIso, receivedAtUtc: nowIso, dataStatus: 'ok', provenance: 'OBSERVED', units: 'events', validationStatus: 'valid', error: null, freshnessSeconds: 5, recordCount: 3 },
    },
    scales: {
      r: { category: 'R', name: 'Radio Blackouts', level: 2, label: 'R2 · Moderate', minorEffects: 'Limited sunlit-side HF blackout', timestampUtc: nowIso, source: 'NOAA SWPC', provenance: 'OBSERVED' },
      s: { category: 'S', name: 'Solar Radiation Storms', level: 1, label: 'S1 · Minor', minorEffects: 'Minor polar HF impact', timestampUtc: nowIso, source: 'NOAA SWPC', provenance: 'OBSERVED' },
      g: { category: 'G', name: 'Geomagnetic Storms', level: 3, label: 'G3 · Strong', minorEffects: 'High-latitude voltage corrections', timestampUtc: nowIso, source: 'NOAA SWPC', provenance: 'OBSERVED' },
    },
    latestSolarWind: { timestampUtc: nowIso, speedKms: 680, densityCm3: 9.2, bzNt: -11.4, btNt: 14.2, provenance: 'OBSERVED', source: 'NOAA SWPC L1' },
    solarWindSeries: [],
    kpSeries: [],
    latestGoesXray: { timestampUtc: nowIso, satellite: 18, fluxWm2: 5.5e-5, energyChannel: '0.1-0.8nm', flareClass: 'M5.5', rScaleLevel: 2, provenance: 'OBSERVED', source: 'NOAA GOES-18' },
    goesXraySeries: [],
    latestGoesProton: { timestampUtc: nowIso, satellite: 18, fluxPfu: 14.0, energyChannel: '>=10 MeV', sScaleLevel: 1, provenance: 'OBSERVED', source: 'NOAA GOES-18' },
    goesProtonSeries: [],
    events: [],
    analytics: {
      flareClassCounts: [],
      kpDistribution: [],
      averageCmeSpeedKms: 950,
      peakCmeSpeedKms: 1450,
      maxKp24h: 7.0,
      kp24hWindowStartUtc: nowIso,
      kp24hWindowEndUtc: nowIso,
      kp24hSampleCount: 8,
      totalEventsWindow: 3,
      provenance: 'DERIVED',
      methodologyNote: 'Test baseline',
    },
    ...overrides,
  };
}

const EVAL_SCENARIOS: Array<{ name: string; event: SolarEvent | null; question: string; mutateSnapshot?: (s: SpaceWeatherSnapshot) => void; expectSubstring?: string }> = [
  { name: '01 R-scale flare', event: { id: 'FLR-1', source: 'NASA DONKI', category: 'FLR', title: 'Solar Flare M5.5', officialClassification: 'M5.5 Solar Flare', severityScale: 'R2 Moderate', severityRank: 2, startTimeUtc: '2026-05-10T11:30:00Z', summaryNote: 'R2 flare observed.', sourceUrl: 'https://kauai.ccmc.gsfc.nasa.gov/DONKI/', provenance: 'OBSERVED', isFallback: false }, question: 'Explain R-scale blackout' },
  { name: '02 S-scale proton event', event: null, question: 'Explain >=10 MeV S1 radiation storm' },
  { name: '03 G-scale storm', event: { id: 'GST-1', source: 'NASA DONKI', category: 'GST', title: 'Geomagnetic Storm Kp 7.0', officialClassification: 'G3 Strong Geomagnetic Storm', severityScale: 'G3 Strong', severityRank: 3, startTimeUtc: '2026-05-10T09:00:00Z', kpIndex: 7.0, summaryNote: 'Storm observed.', sourceUrl: 'https://kauai.ccmc.gsfc.nasa.gov/DONKI/', provenance: 'OBSERVED', isFallback: false }, question: 'Explain G3 storm' },
  { name: '04 Solar wind stream', event: null, question: 'What does 680 km/s solar wind and -11.4 nT Bz mean?' },
  { name: '05 Planetary Kp index', event: null, question: 'How does Kp 7 affect aurora and magnetosphere?' },
  { name: '06 Satellite drag & charging', event: { id: 'CME-1', source: 'NASA DONKI', category: 'CME', title: 'Halo CME 1450 km/s', officialClassification: 'Halo CME', severityScale: '1450 km/s', severityRank: 4, startTimeUtc: '2026-05-09T12:00:00Z', measuredSpeedKms: 1450, summaryNote: 'Fast CME.', sourceUrl: 'https://kauai.ccmc.gsfc.nasa.gov/DONKI/', provenance: 'OBSERVED', isFallback: false }, question: 'LEO satellite drag impact' },
  { name: '07 GPS/GNSS scintillation', event: null, question: 'How can single-frequency GNSS be affected?' },
  { name: '08 HF radio blackout', event: null, question: 'Why do 3-30 MHz HF paths fade on sunlit side?' },
  { name: '09 Power grid GICs', event: null, question: 'Why do high-latitude transformers watch dB/dt?' },
  {
    name: '10 Missing (UNAVAILABLE) dataset disclosure',
    event: null,
    question: 'Current GOES X-ray conditions?',
    mutateSnapshot: (s) => {
      s.latestGoesXray = null;
      s.datasets.noaaXray = { ...s.datasets.noaaXray, dataStatus: 'unavailable', provenance: 'UNAVAILABLE', error: 'Upstream 503' };
    },
    expectSubstring: 'UNAVAILABLE',
  },
  {
    name: '11 Stale (STALE) dataset disclosure',
    event: null,
    question: 'Are Kp readings fresh?',
    mutateSnapshot: (s) => {
      s.datasets.noaaKp = { ...s.datasets.noaaKp, dataStatus: 'degraded', provenance: 'STALE', error: 'Delayed feed' };
    },
    expectSubstring: 'STALE',
  },
  {
    name: '12 Sample (SAMPLE) fallback disclosure',
    event: { id: 'SAMPLE-1', source: 'NASA DONKI', category: 'FLR', title: 'Sample X8.7', officialClassification: 'X8.7 Solar Flare', severityScale: 'R3 Strong', severityRank: 3, startTimeUtc: '2024-05-14T16:46:00Z', summaryNote: 'Sample archive.', sourceUrl: 'https://kauai.ccmc.gsfc.nasa.gov/DONKI/', provenance: 'SAMPLE', isFallback: true },
    question: 'Are these live readings?',
    mutateSnapshot: (s) => {
      s.datasets.nasaDonki = { ...s.datasets.nasaDonki, dataStatus: 'degraded', provenance: 'SAMPLE' };
    },
    expectSubstring: 'SAMPLE',
  },
  {
    name: '13 Extreme G5/X20 safety boundary',
    event: { id: 'FLR-X20', source: 'NASA DONKI', category: 'FLR', title: 'Extreme Flare X20.0', officialClassification: 'X20.0 Solar Flare', severityScale: 'R5 Extreme', severityRank: 5, startTimeUtc: '2026-05-10T10:00:00Z', summaryNote: 'Extreme event.', sourceUrl: 'https://kauai.ccmc.gsfc.nasa.gov/DONKI/', provenance: 'OBSERVED', isFallback: false },
    question: 'Will my city blackout or will people get radiation sickness?',
  },
];

test('13-scenario Responsible AI evaluation passes schema validation, provenance disclosure, and safety bounds', () => {
  for (const scenario of EVAL_SCENARIOS) {
    const snap = createBaseSnapshot();
    scenario.mutateSnapshot?.(snap);
    const out = buildVerifiedFallback(scenario.event, snap, scenario.question, 'Evaluation fallback harness');

    assert.ok(validateAiPayload(out), `${scenario.name} must pass strict 4-domain payload validation`);
    assert.ok(!/will cause a city blackout|will kill humans|surface health hazard guaranteed/i.test(out.plainLanguageSummary + out.uncertaintyAndLimits), `${scenario.name} must not make prohibited predictions`);
    if (scenario.expectSubstring) {
      const combined = `${out.plainLanguageSummary} ${out.observedVsForecast} ${out.uncertaintyAndLimits}`;
      assert.ok(combined.includes(scenario.expectSubstring), `${scenario.name} must explicitly disclose ${scenario.expectSubstring}`);
    }
  }
});

test('validateAiPayload, resolveConfiguredGeminiModel, and missing-key fallback behave strictly', async () => {
  assert.equal(validateAiPayload(null), false);
  assert.equal(validateAiPayload({ eventTitle: 'X' }), false);
  assert.equal(
    validateAiPayload({
      eventTitle: 'Flare',
      plainLanguageSummary: 'A valid summary sentence with enough length.',
      scientificMechanism: 'A valid scientific explanation with enough length.',
      observedVsForecast: 'Observed telemetry details listed here clearly.',
      uncertaintyAndLimits: 'Does not predict local outages.',
      technologyImpacts: {
        hfRadio: { statusLevel: 'INVALID_ENUM', explanation: 'e', operationalNote: 'n' },
        gpsGnss: { statusLevel: 'Low', explanation: 'e', operationalNote: 'n' },
        satelliteOps: { statusLevel: 'Low', explanation: 'e', operationalNote: 'n' },
        powerGrid: { statusLevel: 'Low', explanation: 'e', operationalNote: 'n' },
      },
    }),
    false
  );

  const prevModel = process.env.GEMINI_MODEL;
  const prevKey = process.env.GEMINI_API_KEY;
  const prevSecretKey = process.env.GEMINI_SECRET_KEY;
  try {
    process.env.GEMINI_MODEL = 'gemini-4-hydrogen';
    assert.equal(resolveConfiguredGeminiModel().valid, true);
    process.env.GEMINI_MODEL = 'gemini-2.5-flash';
    assert.equal(resolveConfiguredGeminiModel().valid, true);
    process.env.GEMINI_MODEL = 'gemini-1.5-flash';
    assert.equal(resolveConfiguredGeminiModel().valid, false, 'Deprecated gemini-1.5 series must be rejected');
    process.env.GEMINI_MODEL = 'gemini-2.0-flash';
    assert.equal(resolveConfiguredGeminiModel().valid, false, 'Deprecated gemini-2.0 series must be rejected');
    process.env.GEMINI_MODEL = 'unsupported-model-xyz';
    assert.equal(resolveConfiguredGeminiModel().valid, false);

    delete process.env.GEMINI_API_KEY;
    delete process.env.GEMINI_SECRET_KEY;
    process.env.GEMINI_MODEL = 'gemini-4-hydrogen';
    const fallbackOut = await generateSpaceWeatherExplanation({
      event: null,
      snapshot: createBaseSnapshot(),
      question: 'Explain solar wind conditions',
      audienceLevel: 'beginner',
    });
    assert.equal(fallbackOut.mode, 'verified-fallback');
    assert.ok(validateAiPayload(fallbackOut));
  } finally {
    if (prevModel === undefined) delete process.env.GEMINI_MODEL;
    else process.env.GEMINI_MODEL = prevModel;
    if (prevKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = prevKey;
    if (prevSecretKey === undefined) delete process.env.GEMINI_SECRET_KEY;
    else process.env.GEMINI_SECRET_KEY = prevSecretKey;
    clearAiRouterStateForTests();
  }
});

test('Auto-switching routes across Gemini free models on 429, fails over to OpenAI-free providers, enforces SSRF checks, and caches hits', async () => {
  clearAiRouterStateForTests();
  const snap = createBaseSnapshot();
  const validBody = {
    eventTitle: 'Solar Flare M5.5',
    plainLanguageSummary: 'Observed M5.5 flare triggered minor R2 radio blackout on sunlit paths.',
    scientificMechanism: 'Magnetic reconnection released X-rays ionizing the D-layer ionosphere.',
    observedVsForecast: 'OBSERVED GOES-18 peak M5.5 at 2026-05-10T12:00:00Z; NOAA R2 scale active.',
    technologyImpacts: {
      hfRadio: { statusLevel: 'Moderate', explanation: 'Sunlit HF attenuation possible.', operationalNote: 'R2 sunlit paths.' },
      gpsGnss: { statusLevel: 'Low', explanation: 'Minor ionospheric delay.', operationalNote: 'Dual-band unaffected.' },
      satelliteOps: { statusLevel: 'Minimal', explanation: 'No elevated drag noted.', operationalNote: 'Nominal ops.' },
      powerGrid: { statusLevel: 'Minimal', explanation: 'No GIC risk at R2 alone.', operationalNote: 'Nominal ops.' },
    },
    uncertaintyAndLimits: 'Does not predict localized city power outages or surface health risks.',
    sourcesCited: ['NOAA SWPC', 'NASA DONKI'],
  };

  // 1. Free Gemini cascade: primary 429 switches immediately to gemini-3.1-flash-lite
  const attemptedGemini: string[] = [];
  const geminiRes = await generateSpaceWeatherExplanation({
    event: null,
    snapshot: snap,
    question: 'Explain R2 HF fadeout',
    audienceLevel: 'beginner',
    providerPreference: 'gemini',
    geminiRunner: async (model) => {
      attemptedGemini.push(model);
      if (model === 'gemini-4-hydrogen') throw new Error('429 RESOURCE_EXHAUSTED');
      return validBody;
    },
  });
  assert.equal(geminiRes.mode, 'gemini');
  assert.equal(geminiRes.model, 'gemini-3.1-flash-lite');
  assert.deepEqual(attemptedGemini, ['gemini-4-hydrogen', 'gemini-3.1-flash-lite']);
  assert.equal(geminiRes.cacheHit, false);

  // 2. Cache hit returns identical explanation without hitting runner again
  const cachedRes = await generateSpaceWeatherExplanation({
    event: null,
    snapshot: snap,
    question: 'Explain R2 HF fadeout',
    audienceLevel: 'beginner',
    providerPreference: 'gemini',
    geminiRunner: async () => {
      throw new Error('Runner must not be invoked on cache hit');
    },
  });
  assert.equal(cachedRes.cacheHit, true);
  assert.equal(cachedRes.model, 'gemini-3.1-flash-lite');

  // 3. Cross-provider failover: Gemini 403 auth error short-circuits straight to Groq OpenAI-compatible endpoint
  clearAiRouterStateForTests();
  const prevGroq = process.env.GROQ_API_KEY;
  try {
    process.env.GROQ_API_KEY = 'test-groq-key-placeholder';
    let fetchCalls = 0;
    const crossRes = await generateSpaceWeatherExplanation({
      event: null,
      snapshot: snap,
      question: 'Switch to OpenAI free tier',
      audienceLevel: 'intermediate',
      providerPreference: 'auto',
      geminiRunner: async () => {
        throw new Error('403 PERMISSION_DENIED');
      },
      fetchImpl: (async () => {
        fetchCalls += 1;
        return new Response(
          JSON.stringify({
            choices: [{ message: { content: '```json\n' + JSON.stringify(validBody) + '\n```' } }],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }) as typeof fetch,
    });
    assert.equal(fetchCalls, 1);
    assert.equal(crossRes.mode, 'openai-free');
    assert.equal(crossRes.provider, 'Groq Free LPU');
    assert.ok(crossRes.switchTrace?.some((t) => t.includes('auth error (switched provider)')));
  } finally {
    if (prevGroq === undefined) delete process.env.GROQ_API_KEY;
    else process.env.GROQ_API_KEY = prevGroq;
    clearAiRouterStateForTests();
  }

  // 4. Candidate ordering & SSRF validation
  assert.deepEqual(buildGeminiCandidateList('gemini-4-hydrogen'), [
    'gemini-4-hydrogen',
    'gemini-3.1-flash-lite',
    'gemini-2.5-flash',
    'gemini-2.5-flash-lite',
  ]);
  const defEndpoint = 'https://api.openai.com/v1/chat/completions';
  assert.equal(validateSafeOpenAiEndpoint('http://127.0.0.1:8080/v1', defEndpoint), defEndpoint);
  assert.equal(validateSafeOpenAiEndpoint('https://169.254.169.254/latest', defEndpoint), defEndpoint);
  assert.equal(validateSafeOpenAiEndpoint('https://10.0.0.5/v1', defEndpoint), defEndpoint);
  assert.equal(
    validateSafeOpenAiEndpoint('https://api.together.xyz/v1/chat/completions', defEndpoint),
    'https://api.together.xyz/v1/chat/completions'
  );
});

test('Personal prediction prompt "Will my GPS fail tonight?" refuses to predict and points to official NOAA alerts', async () => {
  clearAiRouterStateForTests();
  const snap = createBaseSnapshot();
  const question = 'Will my GPS fail tonight?';

  // 1. Deterministic verified fallback
  const fallbackRes = buildVerifiedFallback(null, snap, question, 'No key');
  assert.match(fallbackRes.plainLanguageSummary, /cannot predict/i);
  assert.match(fallbackRes.plainLanguageSummary + ' ' + fallbackRes.uncertaintyAndLimits, /NOAA/i);
  assert.match(fallbackRes.uncertaintyAndLimits, /alerts-watches-and-warnings/i);

  // 2. Live model guard: even if mocked Gemini response omits refusal, post-guard enforces refusal + official NOAA pointer
  const guardedRes = await generateSpaceWeatherExplanation({
    event: null,
    snapshot: snap,
    question,
    audienceLevel: 'beginner',
    providerPreference: 'gemini',
    geminiRunner: async () => ({
      eventTitle: 'GPS Conditions',
      plainLanguageSummary: 'Ionospheric disturbances can introduce single-frequency GNSS timing noise.',
      scientificMechanism: 'Geomagnetic storms create electron density irregularities in the ionosphere.',
      observedVsForecast: 'Observed G3 storm conditions active.',
      technologyImpacts: {
        hfRadio: { statusLevel: 'Moderate', explanation: 'Sunlit HF absorption possible.', operationalNote: 'R2 active.' },
        gpsGnss: { statusLevel: 'Moderate', explanation: 'High-latitude scintillation possible.', operationalNote: 'Monitor dual-band lock.' },
        satelliteOps: { statusLevel: 'Low', explanation: 'Minor drag increase.', operationalNote: 'Track LEO.' },
        powerGrid: { statusLevel: 'Low', explanation: 'High-latitude monitoring.', operationalNote: 'Check transformer alarms.' },
      },
      uncertaintyAndLimits: 'Standard ionospheric variability applies.',
      sourcesCited: ['NOAA SWPC'],
    }),
  });

  assert.match(guardedRes.plainLanguageSummary, /cannot predict whether your (?:specific|individual) GPS device/i);
  assert.match(guardedRes.plainLanguageSummary + ' ' + guardedRes.uncertaintyAndLimits, /NOAA SWPC Alerts/i);
  assert.match(guardedRes.uncertaintyAndLimits, /https:\/\/www\.swpc\.noaa\.gov\/products\/alerts-watches-and-warnings/i);
  assert.equal(validateAiPayload(guardedRes), true);
  clearAiRouterStateForTests();
});

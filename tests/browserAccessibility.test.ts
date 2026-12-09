import test from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import axe from 'axe-core';

const MOCK_SNAPSHOT = {
  fetchedAtUtc: '2026-05-10T12:00:00.000Z',
  dataFreshnessStatus: 'live',
  datasets: {
    noaaScales: { source: 'NOAA SWPC', sourceUrl: 'https://services.swpc.noaa.gov/products/noaa-scales.json', dataset: 'noaaScales', label: 'NOAA R/S/G Scales', observedAtUtc: '2026-05-10T12:00:00Z', fetchedAtUtc: '2026-05-10T12:00:00Z', receivedAtUtc: '2026-05-10T12:00:00Z', dataStatus: 'ok', provenance: 'OBSERVED', units: '0-5', validationStatus: 'valid', error: null, freshnessSeconds: 5, recordCount: 3 },
    noaaKp: { source: 'NOAA SWPC', sourceUrl: 'https://services.swpc.noaa.gov/products/noaa-planetary-k-index.json', dataset: 'noaaKp', label: 'Planetary Kp Index', observedAtUtc: '2026-05-10T12:00:00Z', fetchedAtUtc: '2026-05-10T12:00:00Z', receivedAtUtc: '2026-05-10T12:00:00Z', dataStatus: 'ok', provenance: 'OBSERVED', units: 'Kp', validationStatus: 'valid', error: null, freshnessSeconds: 5, recordCount: 2 },
    noaaSolarWind: { source: 'NOAA SWPC', sourceUrl: 'https://services.swpc.noaa.gov/json/rtsw/rtsw_wind_1m.json', dataset: 'noaaSolarWind', label: 'L1 Solar Wind & IMF', observedAtUtc: '2026-05-10T12:00:00Z', fetchedAtUtc: '2026-05-10T12:00:00Z', receivedAtUtc: '2026-05-10T12:00:00Z', dataStatus: 'ok', provenance: 'OBSERVED', units: 'km/s', validationStatus: 'valid', error: null, freshnessSeconds: 5, recordCount: 2 },
    noaaXray: { source: 'GOES-18', sourceUrl: 'https://services.swpc.noaa.gov/json/goes/primary/xrays-1-day.json', dataset: 'noaaXray', label: 'GOES X-Ray Flux (0.1–0.8 nm)', observedAtUtc: '2026-05-10T12:00:00Z', fetchedAtUtc: '2026-05-10T12:00:00Z', receivedAtUtc: '2026-05-10T12:00:00Z', dataStatus: 'ok', provenance: 'OBSERVED', units: 'W/m2', validationStatus: 'valid', error: null, freshnessSeconds: 5, recordCount: 2 },
    noaaProton: { source: 'GOES-18', sourceUrl: 'https://services.swpc.noaa.gov/json/goes/primary/integral-protons-1-day.json', dataset: 'noaaProton', label: 'GOES Proton Flux (>=10 MeV)', observedAtUtc: '2026-05-10T12:00:00Z', fetchedAtUtc: '2026-05-10T12:00:00Z', receivedAtUtc: '2026-05-10T12:00:00Z', dataStatus: 'ok', provenance: 'OBSERVED', units: 'pfu', validationStatus: 'valid', error: null, freshnessSeconds: 5, recordCount: 2 },
    nasaDonki: { source: 'NASA DONKI', sourceUrl: 'https://kauai.ccmc.gsfc.nasa.gov/DONKI/', dataset: 'nasaDonki', label: 'NASA DONKI (FLR / CME / GST)', observedAtUtc: '2026-05-10T12:00:00Z', fetchedAtUtc: '2026-05-10T12:00:00Z', receivedAtUtc: '2026-05-10T12:00:00Z', dataStatus: 'ok', provenance: 'OBSERVED', units: 'events', validationStatus: 'valid', error: null, freshnessSeconds: 5, recordCount: 1 },
  },
  scales: {
    r: { category: 'R', name: 'Radio Blackouts', level: 1, label: 'R1 · Minor', minorEffects: 'Weak minor HF degradation on sunlit side.', timestampUtc: '2026-05-10T12:00:00Z', source: 'NOAA SWPC', provenance: 'OBSERVED' },
    s: { category: 'S', name: 'Solar Radiation Storms', level: 0, label: 'S0 · None', minorEffects: 'No biological or satellite radiation storm.', timestampUtc: '2026-05-10T12:00:00Z', source: 'NOAA SWPC', provenance: 'OBSERVED' },
    g: { category: 'G', name: 'Geomagnetic Storms', level: 2, label: 'G2 · Moderate', minorEffects: 'High-latitude power alarms and aurora southward expansion.', timestampUtc: '2026-05-10T12:00:00Z', source: 'NOAA SWPC', provenance: 'OBSERVED' },
  },
  latestSolarWind: { timestampUtc: '2026-05-10T12:00:00Z', speedKms: 560, densityCm3: 6.4, bzNt: -7.2, btNt: 10.5, provenance: 'OBSERVED', source: 'NOAA SWPC L1' },
  solarWindSeries: [
    { timestampUtc: '2026-05-10T11:30:00Z', speedKms: 540, densityCm3: 5.8, bzNt: -5.1, btNt: 9.8, provenance: 'OBSERVED', source: 'NOAA SWPC L1' },
    { timestampUtc: '2026-05-10T12:00:00Z', speedKms: 560, densityCm3: 6.4, bzNt: -7.2, btNt: 10.5, provenance: 'OBSERVED', source: 'NOAA SWPC L1' },
  ],
  kpSeries: [
    { timestampUtc: '2026-05-10T09:00:00Z', kpValue: 5.0, gScale: 'G1 Minor', status: 'observed', provenance: 'OBSERVED', source: 'NOAA SWPC Kp' },
    { timestampUtc: '2026-05-10T12:00:00Z', kpValue: 6.0, gScale: 'G2 Moderate', status: 'observed', provenance: 'OBSERVED', source: 'NOAA SWPC Kp' },
  ],
  kpForecastSeries: [
    { timestampUtc: '2026-05-10T15:00:00Z', kpValue: 5.67, gScale: 'G1 Minor', status: 'forecast', provenance: 'FORECAST', source: 'NOAA SWPC 3-Day Forecast' },
  ],
  latestGoesXray: { timestampUtc: '2026-05-10T12:00:00Z', satellite: 18, fluxWm2: 1.5e-5, energyChannel: '0.1-0.8nm', flareClass: 'M1.5', rScaleLevel: 1, provenance: 'OBSERVED', source: 'NOAA GOES-18' },
  goesXraySeries: [
    { timestampUtc: '2026-05-10T11:55:00Z', satellite: 18, fluxWm2: 1.1e-5, energyChannel: '0.1-0.8nm', flareClass: 'M1.1', rScaleLevel: 1, provenance: 'OBSERVED', source: 'NOAA GOES-18' },
    { timestampUtc: '2026-05-10T12:00:00Z', satellite: 18, fluxWm2: 1.5e-5, energyChannel: '0.1-0.8nm', flareClass: 'M1.5', rScaleLevel: 1, provenance: 'OBSERVED', source: 'NOAA GOES-18' },
  ],
  latestGoesProton: { timestampUtc: '2026-05-10T12:00:00Z', satellite: 18, fluxPfu: 1.2, energyChannel: '>=10 MeV', sScaleLevel: 0, provenance: 'OBSERVED', source: 'NOAA GOES-18' },
  goesProtonSeries: [
    { timestampUtc: '2026-05-10T12:00:00Z', satellite: 18, fluxPfu: 1.2, energyChannel: '>=10 MeV', sScaleLevel: 0, provenance: 'OBSERVED', source: 'NOAA GOES-18' },
  ],
  events: [
    {
      id: 'FLR-2026-05-10',
      source: 'NASA DONKI',
      category: 'FLR',
      title: 'M1.5 Solar Flare from AR 14002',
      officialClassification: 'M1.5 Solar Flare',
      severityScale: 'R1 Minor',
      severityRank: 1,
      startTimeUtc: '2026-05-10T11:45:00Z',
      activeRegion: 'AR 14002',
      summaryNote: 'Sunlit-side D-layer HF absorption event observed.',
      sourceUrl: 'https://kauai.ccmc.gsfc.nasa.gov/DONKI/',
      provenance: 'OBSERVED',
      isFallback: false,
    },
  ],
  analytics: {
    flareClassCounts: [
      { classLabel: 'C', count: 0 },
      { classLabel: 'M', count: 1 },
      { classLabel: 'X', count: 0 },
    ],
    kpDistribution: [{ rangeLabel: 'Kp 5–6 (G1–G2)', count: 2 }],
    averageCmeSpeedKms: 680,
    peakCmeSpeedKms: 680,
    maxKp24h: 6.0,
    kp24hWindowStartUtc: '2026-05-09T12:00:00Z',
    kp24hWindowEndUtc: '2026-05-10T12:00:00Z',
    kp24hSampleCount: 2,
    totalEventsWindow: 1,
    provenance: 'DERIVED',
    methodologyNote: 'Derived from rolling 24h UTC NOAA SWPC Kp samples.',
  },
  historySummary: {
    storageEngine: 'sqlite-node-builtin',
    totalSolarWindRows: 2,
    totalKpRows: 2,
    totalXrayRows: 2,
    totalProtonRows: 1,
    totalEventRows: 1,
    lastPersistedAtUtc: '2026-05-10T12:00:00Z',
  },
};

function makeExplanationResponse(question?: string) {
  const isGpsRefusal = Boolean(question && /gps/i.test(question) && /fail/i.test(question));
  return {
    mode: 'verified-fallback',
    provider: 'Verified Deterministic Engine',
    model: 'noaa-swpc-rules-v1',
    eventTitle: isGpsRefusal ? 'Personal Device Prediction Scope Notice' : 'M1.5 Solar Flare from AR 14002',
    plainLanguageSummary: isGpsRefusal
      ? 'This observatory cannot predict whether your specific GPS device will fail tonight. Check official NOAA SWPC Alerts and the active G2 Moderate / R1 Minor scales for regional conditions.'
      : 'Observed M1.5 flare and G2 geomagnetic activity are underway.',
    scientificMechanism: 'Solar EUV/X-ray irradiance and southward IMF coupling perturb the polar ionosphere.',
    observedVsForecast: 'Observed G2 storm; 3-day official NOAA forecast peak Kp 5.67.',
    technologyImpacts: {
      hfRadio: { statusLevel: 'Low', explanation: 'Minor sunlit HF attenuation.', operationalNote: 'Monitor R1.' },
      gpsGnss: { statusLevel: 'Moderate', explanation: 'Ionospheric scintillation possible at high latitudes.', operationalNote: 'Check NOAA SWPC Alerts.' },
      satelliteOps: { statusLevel: 'Low', explanation: 'Modest thermospheric drag.', operationalNote: 'Track LEO orbits.' },
      powerGrid: { statusLevel: 'Low', explanation: 'High-latitude transformer alarms possible.', operationalNote: 'Surface grids shielded.' },
    },
    uncertaintyAndLimits: 'Does not predict individual device outages; check https://www.swpc.noaa.gov/products/alerts-watches-and-warnings.',
    sourcesCited: ['NOAA SWPC', 'NASA DONKI'],
    generatedAtUtc: '2026-05-10T12:00:05.000Z',
    cacheHit: false,
  };
}

function relativeLuminance(hex: string): number {
  const clean = hex.replace('#', '');
  const nums = [0, 2, 4].map((i) => {
    const c = parseInt(clean.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * nums[0] + 0.7152 * nums[1] + 0.0722 * nums[2];
}

function contrastRatio(hexA: string, hexB: string): number {
  const l1 = relativeLuminance(hexA);
  const l2 = relativeLuminance(hexB);
  const [hi, lo] = l1 > l2 ? [l1, l2] : [l2, l1];
  return (hi + 0.05) / (lo + 0.05);
}

test('Rendered React App satisfies first-screen brief, epistemic card tags, AI GPS refusal flow, and axe-core WCAG accessibility', async () => {
  const dom = new JSDOM('<!doctype html><html lang="en"><body><div id="root"></div></body></html>', {
    url: 'http://127.0.0.1:3000/',
    pretendToBeVisual: true,
  });

  const prevWindow = globalThis.window;
  const prevDocument = globalThis.document;
  const prevNavigator = globalThis.navigator;
  const prevFetch = globalThis.fetch;
  const prevActEnv = (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT;

  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  Object.defineProperty(globalThis, 'window', { value: dom.window, configurable: true });
  Object.defineProperty(globalThis, 'document', { value: dom.window.document, configurable: true });
  Object.defineProperty(globalThis, 'navigator', { value: dom.window.navigator, configurable: true });

  // JSDOM stubs for canvas, matchMedia, and scrollIntoView
  Object.defineProperty(dom.window, 'matchMedia', {
    value: () => ({ matches: true, media: '(prefers-reduced-motion: reduce)', addEventListener: () => {}, removeEventListener: () => {} }),
    configurable: true,
  });
  Object.defineProperty(dom.window.HTMLElement.prototype, 'scrollIntoView', {
    value: () => {},
    configurable: true,
  });
  Object.defineProperty(dom.window.HTMLCanvasElement.prototype, 'getContext', {
    value: () => null,
    configurable: true,
  });

  const React = (await import('react')).default;
  const { act } = await import('react');
  const { createRoot } = await import('react-dom/client');
  const App = (await import('../src/App.js')).default;

  const explainCalls: Array<{ question?: string }> = [];
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    if (url.startsWith('/api/space-weather')) {
      return new Response(JSON.stringify(MOCK_SNAPSHOT), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    if (url.startsWith('/api/aurora')) {
      return new Response(
        JSON.stringify({
          lat: 64.84,
          lon: -147.72,
          geomagneticLatitude: 65.1,
          kp: 6.0,
          boundaryGeomagLat: 52.1,
          geomagneticVisibility: 'overhead',
          cloudCoverPct: 20,
          skyAssessment: 'mostly-clear',
          overall: 'good',
          weather: { temperatureC: -2, cloudCoverPct: 20, windSpeedKmh: 9, humidityPct: 62, isDay: false, weatherSummary: 'Partly cloudy' },
          provenance: { kp: 'NOAA SWPC', cloud: 'Open-Meteo', model: 'Dipole approximation' },
          fetchedAtUtc: '2026-05-10T12:00:00Z',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    if (url === '/api/explain') {
      const parsed = JSON.parse(String(init?.body || '{}')) as { question?: string };
      explainCalls.push(parsed);
      return new Response(JSON.stringify(makeExplanationResponse(parsed.question)), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    return new Response(JSON.stringify({ error: 'Not found' }), { status: 404 });
  }) as typeof fetch;

  const rootEl = dom.window.document.getElementById('root')!;
  const root = createRoot(rootEl);

  try {
    await act(async () => {
      root.render(React.createElement(App));
    });
    // Flush initial effect fetches
    await act(async () => {
      await new Promise((r) => setTimeout(r, 40));
    });

    const text = dom.window.document.body.textContent || '';

    // 1. First-screen 3 questions + epistemic card labels
    assert.ok(text.includes('1. What happened'), 'First screen must answer What happened');
    assert.ok(text.includes('2. How strong it is'), 'First screen must answer How strong it is');
    assert.ok(text.includes('3. What it could affect'), 'First screen must answer What it could affect');
    assert.ok(text.includes('Observed'), 'UI cards must include Observed tag');
    assert.ok(text.includes('Official forecast'), 'UI cards must include Official forecast tag');
    assert.ok(text.includes('Our explanation'), 'UI cards must include Our explanation tag');

    // 2. DeliverablesHub & 12-team boilerplate removed from student-facing SPA
    assert.equal(text.includes('TEAM 13'), false, 'Student-facing UI must not display internal Team 13 labels');
    assert.equal(text.includes('12-Team Architecture'), false, 'Student-facing UI must not display 12-Team Architecture hub');
    assert.ok(dom.window.document.querySelector('a[href="#main-content"]'), 'Skip link must exist');
    assert.ok(dom.window.document.querySelector('main#main-content'), '<main id="main-content"> must exist');

    // 3. Interactive flow: submit "Will my GPS fail tonight?" inside AI Explainer form
    const input = dom.window.document.getElementById('science-question') as HTMLInputElement;
    assert.ok(input, 'AI Briefing question input must render');
    const nativeSetter = Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value')!.set!;
    await act(async () => {
      const tracker = (input as unknown as { _valueTracker?: { setValue: (v: string) => void } })._valueTracker;
      nativeSetter.call(input, 'Will my GPS fail tonight?');
      if (tracker) tracker.setValue('');
      input.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
      input.dispatchEvent(new dom.window.Event('change', { bubbles: true }));
    });
    const form = input.closest('form')!;
    const submitBtn = Array.from(form.querySelectorAll('button')).find((b) => b.type === 'submit') as HTMLButtonElement;
    assert.ok(submitBtn, 'Submit button must exist in AI Briefing form');
    await act(async () => {
      submitBtn.click();
      await new Promise((r) => setTimeout(r, 40));
    });

    assert.ok(explainCalls.some((c) => c.question === 'Will my GPS fail tonight?'), `Submitting form must POST question to /api/explain (got: ${JSON.stringify(explainCalls)})`);
    const updatedText = dom.window.document.body.textContent || '';
    assert.match(updatedText, /cannot predict whether your (?:specific|individual) GPS device will fail/i);

    // 4. WCAG AA contrast sanity checks on palette pairs used across dark & Light Realm surfaces
    assert.ok(contrastRatio('#F4F3EF', '#080F1D') >= 14, 'Ivory on Midnight Navy must exceed WCAG AAA');
    assert.ok(contrastRatio('#A3ADBB', '#080F1D') >= 6.5, 'Muted light text on Midnight Navy must exceed WCAG AA (4.5:1)');
    assert.ok(contrastRatio('#475569', '#F8FAFC') >= 6.5, 'Light Realm secondary text on slate card must exceed WCAG AA (4.5:1)');
    assert.ok(contrastRatio('#1E40AF', '#FFFFFF') >= 7.0, 'Light Realm badge text on white card must exceed WCAG AA (4.5:1)');

    // 5. Run axe-core WCAG 2.1 A/AA structural, ARIA, form-label, heading, and landmark checks
    const axeResults = await axe.run(dom.window.document.body, {
      rules: {
        // JSDOM does not perform layout/pixel rendering for color-contrast; verified deterministically above
        'color-contrast': { enabled: false },
      },
    });
    assert.deepEqual(
      axeResults.violations.map((v) => ({ id: v.id, nodes: v.nodes.map((n) => n.html) })),
      [],
      `Expected 0 axe-core accessibility violations, found: ${JSON.stringify(axeResults.violations, null, 2)}`
    );
  } finally {
    await act(async () => {
      root.unmount();
    });
    dom.window.close();
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = prevActEnv;
    Object.defineProperty(globalThis, 'window', { value: prevWindow, configurable: true });
    Object.defineProperty(globalThis, 'document', { value: prevDocument, configurable: true });
    Object.defineProperty(globalThis, 'navigator', { value: prevNavigator, configurable: true });
    globalThis.fetch = prevFetch;
  }
});

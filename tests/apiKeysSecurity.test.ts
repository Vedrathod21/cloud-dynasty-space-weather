import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import type http from 'node:http';

process.env.NODE_ENV = 'test';
process.env.SQLITE_DB_PATH = ':memory:';

import {
  clearAiRouterStateForTests,
  generateSpaceWeatherExplanation,
  OPENAI_FREE_PROVIDERS,
} from '../server/geminiExplainer.js';
import { getSpaceWeatherSnapshot, resetSpaceWeatherCache } from '../server/spaceWeatherService.js';
import { createRateLimiter } from '../server.js';
import type { SpaceWeatherSnapshot } from '../src/types/spaceWeather.js';

function withEnv(vars: Record<string, string | undefined>, fn: () => Promise<void> | void) {
  return async () => {
    const previous: Record<string, string | undefined> = {};
    for (const [k, v] of Object.entries(vars)) {
      previous[k] = process.env[k];
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
    try {
      await fn();
    } finally {
      for (const [k, v] of Object.entries(previous)) {
        if (v === undefined) delete process.env[k];
        else process.env[k] = v;
      }
    }
  };
}

function makeSnapshot(): SpaceWeatherSnapshot {
  const nowIso = '2026-05-10T12:00:00.000Z';
  return {
    fetchedAtUtc: nowIso,
    dataFreshnessStatus: 'live',
    datasets: {
      noaaScales: { source: 'NOAA', sourceUrl: 'https://services.swpc.noaa.gov/products/noaa-scales.json', dataset: 'noaaScales', label: 'NOAA R/S/G Scales', observedAtUtc: nowIso, fetchedAtUtc: nowIso, receivedAtUtc: nowIso, dataStatus: 'ok', provenance: 'OBSERVED', units: '0-5', validationStatus: 'valid', error: null, freshnessSeconds: 5, recordCount: 3 },
      noaaKp: { source: 'NOAA', sourceUrl: 'https://services.swpc.noaa.gov/products/noaa-planetary-k-index.json', dataset: 'noaaKp', label: 'Planetary Kp Index', observedAtUtc: nowIso, fetchedAtUtc: nowIso, receivedAtUtc: nowIso, dataStatus: 'ok', provenance: 'OBSERVED', units: 'Kp', validationStatus: 'valid', error: null, freshnessSeconds: 5, recordCount: 8 },
      noaaSolarWind: { source: 'NOAA', sourceUrl: 'https://services.swpc.noaa.gov/json/rtsw/rtsw_wind_1m.json', dataset: 'noaaSolarWind', label: 'L1 Solar Wind & IMF', observedAtUtc: nowIso, fetchedAtUtc: nowIso, receivedAtUtc: nowIso, dataStatus: 'ok', provenance: 'OBSERVED', units: 'km/s', validationStatus: 'valid', error: null, freshnessSeconds: 5, recordCount: 10 },
      noaaXray: { source: 'GOES', sourceUrl: 'https://services.swpc.noaa.gov/json/goes/primary/xrays-1-day.json', dataset: 'noaaXray', label: 'GOES X-Ray Flux', observedAtUtc: nowIso, fetchedAtUtc: nowIso, receivedAtUtc: nowIso, dataStatus: 'ok', provenance: 'OBSERVED', units: 'W/m2', validationStatus: 'valid', error: null, freshnessSeconds: 5, recordCount: 10 },
      noaaProton: { source: 'GOES', sourceUrl: 'https://services.swpc.noaa.gov/json/goes/primary/integral-protons-1-day.json', dataset: 'noaaProton', label: 'GOES Proton Flux', observedAtUtc: nowIso, fetchedAtUtc: nowIso, receivedAtUtc: nowIso, dataStatus: 'ok', provenance: 'OBSERVED', units: 'pfu', validationStatus: 'valid', error: null, freshnessSeconds: 5, recordCount: 10 },
      nasaDonki: { source: 'NASA', sourceUrl: 'https://kauai.ccmc.gsfc.nasa.gov/DONKI/', dataset: 'nasaDonki', label: 'NASA DONKI', observedAtUtc: nowIso, fetchedAtUtc: nowIso, receivedAtUtc: nowIso, dataStatus: 'ok', provenance: 'OBSERVED', units: 'events', validationStatus: 'valid', error: null, freshnessSeconds: 5, recordCount: 3 },
    },
    scales: {
      r: { category: 'R', name: 'Radio Blackouts', level: 1, label: 'R1 · Minor', minorEffects: 'Minor sunlit HF.', timestampUtc: nowIso, source: 'NOAA SWPC', provenance: 'OBSERVED' },
      s: { category: 'S', name: 'Solar Radiation Storms', level: 0, label: 'S0 · None', minorEffects: 'None.', timestampUtc: nowIso, source: 'NOAA SWPC', provenance: 'OBSERVED' },
      g: { category: 'G', name: 'Geomagnetic Storms', level: 2, label: 'G2 · Moderate', minorEffects: 'High-latitude monitoring.', timestampUtc: nowIso, source: 'NOAA SWPC', provenance: 'OBSERVED' },
    },
    latestSolarWind: { timestampUtc: nowIso, speedKms: 520, densityCm3: 5.2, bzNt: -6.1, btNt: 8.4, provenance: 'OBSERVED', source: 'NOAA SWPC L1' },
    solarWindSeries: [],
    kpSeries: [],
    latestGoesXray: { timestampUtc: nowIso, satellite: 18, fluxWm2: 1.4e-5, energyChannel: '0.1-0.8nm', flareClass: 'M1.4', rScaleLevel: 1, provenance: 'OBSERVED', source: 'NOAA GOES-18' },
    goesXraySeries: [],
    latestGoesProton: { timestampUtc: nowIso, satellite: 18, fluxPfu: 0.4, energyChannel: '>=10 MeV', sScaleLevel: 0, provenance: 'OBSERVED', source: 'NOAA GOES-18' },
    goesProtonSeries: [],
    events: [],
    analytics: {
      flareClassCounts: [],
      kpDistribution: [],
      averageCmeSpeedKms: 600,
      peakCmeSpeedKms: 600,
      maxKp24h: 6,
      kp24hWindowStartUtc: nowIso,
      kp24hWindowEndUtc: nowIso,
      kp24hSampleCount: 4,
      totalEventsWindow: 1,
      provenance: 'DERIVED',
      methodologyNote: 'Test snapshot',
    },
  };
}

test(
  'API Key 1 (GEMINI_SECRET_KEY): skips cleanly when unset, masks secret on auth errors, and enforces server-side execution',
  withEnv({ GEMINI_SECRET_KEY: undefined, GEMINI_API_KEY: undefined }, async () => {
    clearAiRouterStateForTests();
    const snap = makeSnapshot();

    // Unset key falls back cleanly
    const unsetRes = await generateSpaceWeatherExplanation({
      event: null,
      snapshot: snap,
      question: 'Summarize current solar wind',
      audienceLevel: 'beginner',
    });
    assert.equal(unsetRes.mode, 'verified-fallback');
    assert.ok(unsetRes.switchTrace?.some((t) => t.includes('GEMINI_SECRET_KEY unset')));

    // Configured synthetic GEMINI_SECRET_KEY that fails must never echo secret into response fields
    const syntheticGeminiSecret = 'synth_gemini_secret_9988776655';
    process.env.GEMINI_SECRET_KEY = syntheticGeminiSecret;
    clearAiRouterStateForTests();
    const errorRes = await generateSpaceWeatherExplanation({
      event: null,
      snapshot: snap,
      question: 'Summarize current solar wind',
      audienceLevel: 'beginner',
      providerPreference: 'gemini',
      geminiRunner: async () => {
        throw new Error(`403 PERMISSION_DENIED for key ${syntheticGeminiSecret}`);
      },
    });
    assert.equal(errorRes.mode, 'verified-fallback');
    assert.equal(JSON.stringify(errorRes).includes(syntheticGeminiSecret), false, 'GEMINI_SECRET_KEY must never appear in response payload');

    // Misconfigured GEMINI_MODEL containing a credential-like token must fall back to default model without leaking into switchTrace or aiNotice
    const misconfiguredToken = 'AQ.synth_misplaced_token_112233';
    process.env.GEMINI_MODEL = misconfiguredToken;
    clearAiRouterStateForTests();
    const badModelRes = await generateSpaceWeatherExplanation({
      event: null,
      snapshot: snap,
      question: 'Summarize current solar wind',
      audienceLevel: 'beginner',
      providerPreference: 'gemini',
      geminiRunner: async (model) => {
        throw new Error(`403 PERMISSION_DENIED on ${model}`);
      },
    });
    assert.equal(JSON.stringify(badModelRes).includes(misconfiguredToken), false, 'Misconfigured GEMINI_MODEL token must never leak into response JSON');
    delete process.env.GEMINI_MODEL;
    clearAiRouterStateForTests();
  })
);

test(
  'API Key 2 (NASA_API_KEY): defaults to DEMO_KEY when unset, attaches custom key server-side, and redacts key on upstream failure',
  withEnv({ NASA_API_KEY: undefined }, async () => {
    const prevFetch = globalThis.fetch;
    const requestedUrls: string[] = [];
    const syntheticNasaSecret = 'synth_nasa_secret_44332211';

    try {
      // 1. Default DEMO_KEY path
      resetSpaceWeatherCache();
      globalThis.fetch = (async (input: string | URL | Request) => {
        const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
        requestedUrls.push(url);
        if (url.includes('api.nasa.gov/DONKI')) {
          return new Response(JSON.stringify([]), { status: 200, headers: { 'Content-Type': 'application/json' } });
        }
        return new Response(JSON.stringify([]), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }) as typeof fetch;

      await getSpaceWeatherSnapshot(true);
      const demoDonkiUrls = requestedUrls.filter((u) => u.includes('api.nasa.gov/DONKI'));
      assert.equal(demoDonkiUrls.length, 3);
      assert.ok(demoDonkiUrls.every((u) => u.includes('api_key=DEMO_KEY')));

      // 2. Configured NASA_API_KEY + error redaction guarantee
      requestedUrls.length = 0;
      process.env.NASA_API_KEY = syntheticNasaSecret;
      resetSpaceWeatherCache();
      globalThis.fetch = (async (input: string | URL | Request) => {
        const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
        requestedUrls.push(url);
        if (url.includes('api.nasa.gov/DONKI')) {
          throw new Error(`network failure contacting ${url}`);
        }
        return new Response(JSON.stringify([]), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }) as typeof fetch;

      const snap = await getSpaceWeatherSnapshot(true);
      const authDonkiUrls = requestedUrls.filter((u) => u.includes('api.nasa.gov/DONKI'));
      assert.ok(authDonkiUrls.length >= 3);
      assert.ok(authDonkiUrls.every((u) => u.includes(`api_key=${syntheticNasaSecret}`)));
      assert.equal(
        JSON.stringify(snap).includes(syntheticNasaSecret),
        false,
        'NASA_API_KEY must be redacted from dataset error diagnostics returned to clients'
      );
      assert.ok((snap.datasets.nasaDonki.error || '').includes('api_key=REDACTED'));
    } finally {
      globalThis.fetch = prevFetch;
      resetSpaceWeatherCache();
    }
  })
);

test(
  'API Key 3 (OpenAI-compatible provider keys & UPSTASH_REDIS_REST_TOKEN): sends Bearer auth server-side, isolates secrets, and falls back safely',
  withEnv(
    {
      GEMINI_SECRET_KEY: undefined,
      GEMINI_API_KEY: undefined,
      GROQ_API_KEY: undefined,
      CEREBRAS_API_KEY: undefined,
      OPENROUTER_API_KEY: undefined,
      GITHUB_MODELS_TOKEN: undefined,
      OPENAI_API_KEY: undefined,
      UPSTASH_REDIS_REST_URL: undefined,
      UPSTASH_REDIS_REST_TOKEN: undefined,
    },
    async () => {
      clearAiRouterStateForTests();
      const snap = makeSnapshot();

      // Test every OpenAI-compatible provider envKey cleanly sends Authorization Bearer to its HTTPS endpoint and never leaks key on 401
      for (const provider of OPENAI_FREE_PROVIDERS) {
        const synthKey = `synth_${provider.id}_key_7711`;
        process.env[provider.envKey] = synthKey;
        clearAiRouterStateForTests();
        const seenAuthHeaders: string[] = [];
        const seenEndpoints: string[] = [];

        const out = await generateSpaceWeatherExplanation({
          event: null,
          snapshot: snap,
          question: `Test ${provider.id}`,
          providerPreference: 'openai-free',
          fetchImpl: (async (url: string | URL | Request, init?: RequestInit) => {
            seenEndpoints.push(String(url));
            const headers = init?.headers as Record<string, string> | undefined;
            seenAuthHeaders.push(headers?.Authorization || '');
            return new Response(`Invalid API key ${synthKey}`, { status: 401 });
          }) as typeof fetch,
        });

        assert.equal(out.mode, 'verified-fallback');
        assert.ok(seenEndpoints[0]?.startsWith('https://'));
        assert.equal(seenAuthHeaders[0], `Bearer ${synthKey}`);
        assert.equal(JSON.stringify(out).includes(synthKey), false, `${provider.envKey} must never leak into response JSON`);
        delete process.env[provider.envKey];
      }

      // Test UPSTASH_REDIS_REST_URL + UPSTASH_REDIS_REST_TOKEN distributed rate limiter
      const synthUpstashToken = 'synth_upstash_tok_5544';
      const prevFetch = globalThis.fetch;
      let upstashAuthSeen = '';
      let redisCount = 0;

      process.env.UPSTASH_REDIS_REST_URL = 'https://example-upstash-redis.test';
      process.env.UPSTASH_REDIS_REST_TOKEN = synthUpstashToken;

      globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
        const url = String(input);
        if (url.startsWith('https://example-upstash-redis.test/pipeline')) {
          const headers = init?.headers as Record<string, string> | undefined;
          upstashAuthSeen = headers?.Authorization || '';
          redisCount += 1;
          return new Response(JSON.stringify([{ result: redisCount }, { result: 1 }]), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        return prevFetch(input, init);
      }) as typeof fetch;

      const app = express();
      app.set('trust proxy', 1);
      app.get('/rl-upstash', createRateLimiter(1, 60_000, 'upstash-test'), (_req, res) => res.json({ ok: true }));
      const srv = await new Promise<http.Server>((resolve) => {
        const s = app.listen(0, '127.0.0.1', () => resolve(s));
      });

      try {
        const port = (srv.address() as { port: number }).port;
        const r1 = await prevFetch(`http://127.0.0.1:${port}/rl-upstash`, { headers: { 'X-Forwarded-For': '198.51.100.77' } });
        const r2 = await prevFetch(`http://127.0.0.1:${port}/rl-upstash`, { headers: { 'X-Forwarded-For': '198.51.100.77' } });
        assert.equal(r1.status, 200);
        assert.equal(r1.headers.get('x-ratelimit-store'), 'distributed-rest');
        assert.equal(r2.status, 429);
        assert.equal(r2.headers.get('x-ratelimit-store'), 'distributed-rest');
        assert.equal(upstashAuthSeen, `Bearer ${synthUpstashToken}`);
        assert.equal((await r2.text()).includes(synthUpstashToken), false);
      } finally {
        globalThis.fetch = prevFetch;
        await new Promise<void>((resolve) => srv.close(() => resolve()));
      }
    }
  )
);

test('Client source code contains zero VITE_* secrets, zero @google/genai imports, and zero committed secret files', () => {
  const srcRoot = path.resolve(process.cwd(), 'src');
  const walk = (dir: string): string[] =>
    fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
      const full = path.join(dir, entry.name);
      return entry.isDirectory() ? walk(full) : [full];
    });

  const srcFiles = walk(srcRoot);
  for (const file of srcFiles) {
    const content = fs.readFileSync(file, 'utf8');
    assert.equal(content.includes('@google/genai'), false, `${file} must not import @google/genai in client bundle`);
    assert.equal(/VITE_[A-Z0-9_]*(KEY|TOKEN|SECRET)/i.test(content), false, `${file} must not reference client secret env vars`);
    assert.equal(
      /GEMINI_SECRET_KEY|GEMINI_API_KEY|NASA_API_KEY|GROQ_API_KEY|UPSTASH_REDIS_REST_TOKEN/.test(content),
      false,
      `${file} must not reference server secret env names`
    );
  }

  assert.equal(fs.existsSync(path.resolve(process.cwd(), '.env')), false, 'No real .env secret file should be committed');
});

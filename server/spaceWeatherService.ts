import type {
  DatasetHealth,
  DatasetKey,
  GoesProtonSample,
  GoesXraySample,
  KpIndexSample,
  ScaleCategory,
  SolarEvent,
  SolarWindSample,
  SpaceWeatherAnalytics,
  SpaceWeatherSnapshot,
} from '../src/types/spaceWeather.js';
import {
  classifyProtonFlux,
  classifyXrayFlux,
  computeRolling24hKpMax,
  flareClassToRScale,
  kpToGScale,
} from './scientificEngine.js';
import { getHistorySummary, persistObservedSnapshot, pruneHistoryRetention } from './historyStore.js';

const CACHE_TTL_MS = 5 * 60 * 1000;
const SWR_MAX_AGE_MS = 15 * 60 * 1000;
const PRUNE_INTERVAL_MS = 60 * 60 * 1000;

let cachedSnapshot: SpaceWeatherSnapshot | null = null;
let cachedAtMs = 0;
let lastPrunedAtMs = 0;
let inFlightSnapshotPromise: Promise<SpaceWeatherSnapshot> | null = null;

export function resetSpaceWeatherCache(): void {
  cachedSnapshot = null;
  cachedAtMs = 0;
  lastPrunedAtMs = 0;
  inFlightSnapshotPromise = null;
}

function scaleLabel(category: ScaleCategory, level: number): string {
  const names: Record<number, string> = {
    0: 'Quiet / None',
    1: 'Minor',
    2: 'Moderate',
    3: 'Strong',
    4: 'Severe',
    5: 'Extreme',
  };
  return `${category}${level} · ${names[level] ?? 'Observed'}`;
}

function scaleEffectSummary(category: ScaleCategory, level: number): string {
  if (level <= 0) {
    return 'No storm-level disturbance reported on official NOAA Space Weather Scales.';
  }
  if (category === 'R') {
    const effects: Record<number, string> = {
      1: 'Weak or minor degradation of sunlit-side HF radio communication; low-frequency navigation signals degraded briefly.',
      2: 'Limited blackout of HF radio communication on sunlit side; loss of radio contact for tens of minutes.',
      3: 'Wide-area blackout of HF radio communication on sunlit side for about an hour; low-frequency navigation outage possible.',
      4: 'HF radio blackout on most of sunlit side for 1–2 hours; minor outages on sunlit-side navigation.',
      5: 'Complete HF radio blackout on entire sunlit side lasting several hours; low-frequency navigation outages for hours.',
    };
    return effects[level] ?? effects[1];
  }
  if (category === 'S') {
    const effects: Record<number, string> = {
      1: 'Minor impacts on HF radio in polar regions; negligible biological or satellite effects.',
      2: 'Small effects on HF polar propagation; infrequent single-event upsets in spacecraft memory.',
      3: 'Degraded HF polar communication; elevated radiation exposure at high polar latitudes and potential star-tracker noise.',
      4: 'Blackout of HF radio in polar regions; elevated satellite solar-panel degradation and memory upset risk.',
      5: 'Complete polar HF blackout; high risk of spacecraft electronics upsets and solar array degradation.',
    };
    return effects[level] ?? effects[1];
  }
  const effects: Record<number, string> = {
    1: 'Weak power-grid fluctuations possible; minor impact on satellite operations; aurora visible at high latitudes.',
    2: 'High-latitude power systems may experience voltage alarms; spacecraft orientation adjustments may be needed.',
    3: 'Surface charging on satellites and intermittent low-frequency/HF navigation issues possible; voltage corrections required in some grids.',
    4: 'Possible widespread voltage control problems in high-latitude grids; induced pipeline currents; degraded HF/GPS tracking.',
    5: 'Widespread grid voltage control and transformer protection challenges possible; degraded satellite navigation and HF blackout.',
  };
  return effects[level] ?? effects[1];
}

function normalizeUtcIso(raw: string): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  const candidate = trimmed.includes('T')
    ? trimmed.endsWith('Z') || /[+-]\d{2}:?\d{2}$/.test(trimmed)
      ? trimmed
      : `${trimmed}Z`
    : `${trimmed.replace(' ', 'T')}Z`;
  const parsed = Date.parse(candidate);
  if (Number.isNaN(parsed)) return null;
  return new Date(parsed).toISOString();
}

/** NOAA uses -9999 / null for missing values; Number(null) is 0, which would fabricate a reading. */
function finiteOrNull(v: unknown): number | null {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) && n > -9990 ? n : null;
}

/** RTSW files carry one row per spacecraft per minute; pre-parse timestamp once per row for O(N) extraction. */
function newestFirst<T extends Record<string, any>>(rows: T[]): T[] {
  const keyed = rows.map((row) => ({
    row,
    ts: Date.parse(normalizeUtcIso(String(row?.time_tag ?? '')) ?? '') || 0,
  }));
  keyed.sort((a, b) => b.ts - a.ts);
  return keyed.map((k) => k.row);
}

function freshnessSecondsFrom(observedAtUtc: string | null, nowIso: string): number | null {
  if (!observedAtUtc) return null;
  const obsMs = Date.parse(observedAtUtc);
  const nowMs = Date.parse(nowIso);
  if (Number.isNaN(obsMs) || Number.isNaN(nowMs)) return null;
  return Math.max(0, Math.round((nowMs - obsMs) / 1000));
}

function sanitizeHttpUrl(raw: unknown, fallback: string): string {
  if (typeof raw !== 'string' || !raw.trim()) return fallback;
  try {
    const parsed = new URL(raw.trim());
    return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? parsed.toString() : fallback;
  } catch {
    return fallback;
  }
}

function getSampleReferenceEvents(): SolarEvent[] {
  return [
    {
      id: 'SAMPLE-DONKI-FLR-20240514-X87',
      source: 'NASA DONKI',
      category: 'FLR',
      title: 'Solar Flare Class X8.7 (Historical Reference Sample)',
      officialClassification: 'X8.7 Solar Flare',
      severityScale: 'R3 Strong',
      severityRank: 3,
      startTimeUtc: '2024-05-14T16:46:00Z',
      peakTimeUtc: '2024-05-14T16:51:00Z',
      sourceLocation: 'S18W89',
      activeRegion: 'AR 13664',
      summaryNote:
        'Historical Solar Cycle 25 reference sample from NASA DONKI archive (displayed only when live DONKI feed is unavailable).',
      sourceUrl: 'https://kauai.ccmc.gsfc.nasa.gov/DONKI/',
      provenance: 'SAMPLE',
      isFallback: true,
    },
    {
      id: 'SAMPLE-DONKI-CME-20240510-HALO',
      source: 'NASA DONKI',
      category: 'CME',
      title: 'Earth-Directed Halo Coronal Mass Ejection (Historical Sample)',
      officialClassification: 'Halo CME · 1,450 km/s',
      severityScale: 'CME High Speed',
      severityRank: 4,
      startTimeUtc: '2024-05-10T06:54:00Z',
      measuredSpeedKms: 1450,
      sourceLocation: 'S18W17',
      activeRegion: 'AR 13664',
      summaryNote:
        'Historical NASA DONKI Halo CME reference record preserved for educational comparison when live API feeds are unavailable.',
      sourceUrl: 'https://kauai.ccmc.gsfc.nasa.gov/DONKI/',
      provenance: 'SAMPLE',
      isFallback: true,
    },
    {
      id: 'SAMPLE-DONKI-GST-20240510-G5',
      source: 'NASA DONKI',
      category: 'GST',
      title: 'Extreme Geomagnetic Storm Interval (Kp 9.0 Historical Sample)',
      officialClassification: 'G5 Extreme Geomagnetic Storm',
      severityScale: 'G5 Extreme',
      severityRank: 5,
      startTimeUtc: '2024-05-10T17:00:00Z',
      kpIndex: 9.0,
      summaryNote:
        'Historical G5 benchmark interval (labeled SAMPLE; not a live observation).',
      sourceUrl: 'https://www.swpc.noaa.gov/noaa-scales-explanation',
      provenance: 'SAMPLE',
      isFallback: true,
    },
  ];
}

function computeAnalytics(
  events: SolarEvent[],
  kpSeries: KpIndexSample[],
  referenceTimeUtc: string
): SpaceWeatherAnalytics {
  const classCounts: Record<string, number> = { C: 0, M: 0, X: 0, Other: 0 };
  const cmeSpeeds: number[] = [];

  for (const ev of events) {
    if (ev.category === 'FLR') {
      const cls = ev.officialClassification.trim().toUpperCase();
      if (cls.startsWith('X')) classCounts.X += 1;
      else if (cls.startsWith('M')) classCounts.M += 1;
      else if (cls.startsWith('C')) classCounts.C += 1;
      else classCounts.Other += 1;
    }
    if (ev.category === 'CME' && typeof ev.measuredSpeedKms === 'number' && Number.isFinite(ev.measuredSpeedKms)) {
      cmeSpeeds.push(ev.measuredSpeedKms);
    }
  }

  const kpBins: Record<string, number> = {
    'Kp 0–2 (Quiet)': 0,
    'Kp 3–4 (Unsettled/Active)': 0,
    'Kp 5–6 (G1–G2 Storm)': 0,
    'Kp 7–9 (G3–G5 Storm)': 0,
  };
  for (const kp of kpSeries) {
    if (kp.provenance !== 'OBSERVED' && kp.provenance !== 'STALE') continue;
    if (kp.kpValue < 3) kpBins['Kp 0–2 (Quiet)'] += 1;
    else if (kp.kpValue < 5) kpBins['Kp 3–4 (Unsettled/Active)'] += 1;
    else if (kp.kpValue < 7) kpBins['Kp 5–6 (G1–G2 Storm)'] += 1;
    else kpBins['Kp 7–9 (G3–G5 Storm)'] += 1;
  }

  const kp24h = computeRolling24hKpMax(kpSeries, referenceTimeUtc, ['OBSERVED', 'STALE']);

  const avgSpeed =
    cmeSpeeds.length > 0
      ? Math.round(cmeSpeeds.reduce((acc, v) => acc + v, 0) / cmeSpeeds.length)
      : null;
  const peakSpeed = cmeSpeeds.length > 0 ? Math.max(...cmeSpeeds) : null;

  return {
    flareClassCounts: Object.entries(classCounts).map(([classLabel, count]) => ({ classLabel, count })),
    kpDistribution: Object.entries(kpBins).map(([rangeLabel, count]) => ({ rangeLabel, count })),
    averageCmeSpeedKms: avgSpeed,
    peakCmeSpeedKms: peakSpeed,
    maxKp24h: kp24h.maxKp24h,
    kp24hWindowStartUtc: kp24h.windowStartUtc,
    kp24hWindowEndUtc: kp24h.windowEndUtc,
    kp24hSampleCount: kp24h.sampleCount,
    totalEventsWindow: events.length,
    provenance: 'DERIVED',
    methodologyNote:
      'Derived descriptive summary over retrieved observations (rolling 24h UTC window for Kp max). Correlations do not imply causation or local outage guarantees.',
  };
}

async function fetchJsonWithRetry<T>(url: string, timeoutMs = 5500, maxRetries = 2): Promise<{ data: T; receivedAtUtc: string }> {
  let lastError: unknown;
  const backoffs = [400, 900];

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(url, {
        signal: controller.signal,
        headers: { Accept: 'application/json', 'User-Agent': 'CloudDynasty-SpaceWeather/2.0' },
      });
      if (!res.ok) {
        const retryable = res.status >= 500;
        const err = new Error(`HTTP ${res.status} from ${new URL(url).hostname}`);
        (err as Error & { nonRetryable?: boolean }).nonRetryable = !retryable;
        if (retryable && attempt < maxRetries) {
          lastError = err;
          await new Promise((r) => setTimeout(r, backoffs[attempt] ?? 800));
          continue;
        }
        throw err;
      }
      // NOAA file servers occasionally append trailing NUL bytes (observed live, 2026); res.json() would throw.
      const data = JSON.parse((await res.text()).replace(/\u0000+$/g, '').trim()) as T;
      return { data, receivedAtUtc: new Date().toISOString() };
    } catch (err) {
      lastError = err;
      const nonRetryable = Boolean((err as { nonRetryable?: boolean })?.nonRetryable);
      if (!nonRetryable && attempt < maxRetries) {
        await new Promise((r) => setTimeout(r, backoffs[attempt] ?? 800));
        continue;
      }
      throw lastError;
    } finally {
      clearTimeout(timer);
    }
  }
  throw lastError instanceof Error ? lastError : new Error('Upstream fetch failed');
}

function isoDateDaysAgo(days: number): string {
  const d = new Date(Date.now() - days * 86400 * 1000);
  return d.toISOString().slice(0, 10);
}

function buildUnavailableDataset(
  dataset: DatasetKey,
  source: string,
  sourceUrl: string,
  label: string,
  units: string,
  fetchedAtUtc: string,
  errorMsg: string
): DatasetHealth {
  return {
    source,
    sourceUrl,
    dataset,
    label,
    observedAtUtc: null,
    fetchedAtUtc,
    receivedAtUtc: fetchedAtUtc,
    dataStatus: 'unavailable',
    provenance: 'UNAVAILABLE',
    units,
    validationStatus: 'invalid',
    error: errorMsg,
    freshnessSeconds: null,
    recordCount: 0,
  };
}

export async function getSpaceWeatherSnapshot(forceRefresh = false): Promise<SpaceWeatherSnapshot> {
  const ageMs = cachedSnapshot ? Date.now() - cachedAtMs : Number.POSITIVE_INFINITY;

  if (!forceRefresh && cachedSnapshot && ageMs < CACHE_TTL_MS) {
    return {
      ...cachedSnapshot,
      dataFreshnessStatus: cachedSnapshot.dataFreshnessStatus === 'fallback' ? 'fallback' : 'cached',
    };
  }

  // Stale-While-Revalidate: return warm non-fallback snapshot immediately and refresh in background
  if (
    !forceRefresh &&
    cachedSnapshot &&
    cachedSnapshot.dataFreshnessStatus !== 'fallback' &&
    ageMs < SWR_MAX_AGE_MS
  ) {
    if (!inFlightSnapshotPromise) {
      inFlightSnapshotPromise = fetchAndBuildSnapshot()
        .catch(() => cachedSnapshot as SpaceWeatherSnapshot)
        .finally(() => {
          inFlightSnapshotPromise = null;
        });
    }
    return {
      ...cachedSnapshot,
      dataFreshnessStatus: 'cached',
    };
  }

  if (inFlightSnapshotPromise) {
    return inFlightSnapshotPromise;
  }

  inFlightSnapshotPromise = fetchAndBuildSnapshot().finally(() => {
    inFlightSnapshotPromise = null;
  });
  return inFlightSnapshotPromise;
}

async function fetchAndBuildSnapshot(): Promise<SpaceWeatherSnapshot> {
  const fetchedAtUtc = new Date().toISOString();
  const nasaKey = process.env.NASA_API_KEY || 'DEMO_KEY';
  const startDate = isoDateDaysAgo(21);
  const endDate = isoDateDaysAgo(0);

  const [
    scalesRes,
    kpRes,
    kpForecastRes,
    plasmaRes,
    magRes,
    xrayRes,
    protonRes,
    alertsRes,
    flrRes,
    cmeRes,
    gstRes,
  ] = await Promise.allSettled([
    fetchJsonWithRetry<Record<string, any>>('https://services.swpc.noaa.gov/products/noaa-scales.json'),
    fetchJsonWithRetry<Array<Record<string, any> | string[]>>('https://services.swpc.noaa.gov/products/noaa-planetary-k-index.json'),
    fetchJsonWithRetry<Array<Record<string, any>>>('https://services.swpc.noaa.gov/products/noaa-planetary-k-index-forecast.json', 3500, 0),
    fetchJsonWithRetry<Array<Record<string, any>>>('https://services.swpc.noaa.gov/json/rtsw/rtsw_wind_1m.json'),
    fetchJsonWithRetry<Array<Record<string, any>>>('https://services.swpc.noaa.gov/json/rtsw/rtsw_mag_1m.json'),
    fetchJsonWithRetry<Array<Record<string, any>>>('https://services.swpc.noaa.gov/json/goes/primary/xrays-1-day.json'),
    fetchJsonWithRetry<Array<Record<string, any>>>('https://services.swpc.noaa.gov/json/goes/primary/integral-protons-1-day.json'),
    fetchJsonWithRetry<Array<{ product_id: string; issue_datetime: string; message: string }>>(
      'https://services.swpc.noaa.gov/products/alerts.json'
    ),
    fetchJsonWithRetry<Array<Record<string, any>>>(
      `https://api.nasa.gov/DONKI/FLR?startDate=${startDate}&endDate=${endDate}&api_key=${encodeURIComponent(nasaKey)}`
    ),
    fetchJsonWithRetry<Array<Record<string, any>>>(
      `https://api.nasa.gov/DONKI/CME?startDate=${startDate}&endDate=${endDate}&api_key=${encodeURIComponent(nasaKey)}`
    ),
    fetchJsonWithRetry<Array<Record<string, any>>>(
      `https://api.nasa.gov/DONKI/GST?startDate=${startDate}&endDate=${endDate}&api_key=${encodeURIComponent(nasaKey)}`
    ),
  ]);

  // 1. NOAA Scales
  const SCALES_URL = 'https://services.swpc.noaa.gov/products/noaa-scales.json';
  let scalesHealth = buildUnavailableDataset(
    'noaaScales',
    'NOAA SWPC',
    SCALES_URL,
    'NOAA R/S/G Scales',
    'Scale 0–5',
    fetchedAtUtc,
    scalesRes.status === 'rejected' ? String(scalesRes.reason) : 'Invalid scales payload'
  );
  let scales: SpaceWeatherSnapshot['scales'] = {
    r: {
      category: 'R',
      name: 'Radio Blackouts',
      level: 0,
      label: 'Unavailable',
      minorEffects: 'Official NOAA R-scale telemetry temporarily unavailable.',
      timestampUtc: fetchedAtUtc,
      source: 'NOAA SWPC',
      provenance: 'UNAVAILABLE',
    },
    s: {
      category: 'S',
      name: 'Solar Radiation Storms',
      level: 0,
      label: 'Unavailable',
      minorEffects: 'Official NOAA S-scale telemetry temporarily unavailable.',
      timestampUtc: fetchedAtUtc,
      source: 'NOAA SWPC',
      provenance: 'UNAVAILABLE',
    },
    g: {
      category: 'G',
      name: 'Geomagnetic Storms',
      level: 0,
      label: 'Unavailable',
      minorEffects: 'Official NOAA G-scale telemetry temporarily unavailable.',
      timestampUtc: fetchedAtUtc,
      source: 'NOAA SWPC',
      provenance: 'UNAVAILABLE',
    },
  };

  if (scalesRes.status === 'fulfilled' && scalesRes.value.data?.['0']) {
    const curr = scalesRes.value.data['0'];
    const rawTime = typeof curr.TimeStamp === 'string' ? curr.TimeStamp.replace(/Z$/i, '') : '';
    const rawStamp = curr.DateStamp && rawTime ? `${curr.DateStamp}T${rawTime}Z` : fetchedAtUtc;
    const obsIso = normalizeUtcIso(rawStamp) ?? fetchedAtUtc;
    const rLevel = parseInt(curr.R?.Scale ?? '0', 10) || 0;
    const sLevel = parseInt(curr.S?.Scale ?? '0', 10) || 0;
    const gLevel = parseInt(curr.G?.Scale ?? '0', 10) || 0;
    const freshSec = freshnessSecondsFrom(obsIso, fetchedAtUtc);
    const prov = freshSec !== null && freshSec > 3600 ? 'STALE' : 'OBSERVED';

    scales = {
      r: {
        category: 'R',
        name: 'Radio Blackouts',
        level: rLevel,
        label: scaleLabel('R', rLevel),
        minorEffects: scaleEffectSummary('R', rLevel),
        timestampUtc: obsIso,
        source: 'NOAA SWPC',
        provenance: prov,
      },
      s: {
        category: 'S',
        name: 'Solar Radiation Storms',
        level: sLevel,
        label: scaleLabel('S', sLevel),
        minorEffects: scaleEffectSummary('S', sLevel),
        timestampUtc: obsIso,
        source: 'NOAA SWPC',
        provenance: prov,
      },
      g: {
        category: 'G',
        name: 'Geomagnetic Storms',
        level: gLevel,
        label: scaleLabel('G', gLevel),
        minorEffects: scaleEffectSummary('G', gLevel),
        timestampUtc: obsIso,
        source: 'NOAA SWPC',
        provenance: prov,
      },
    };
    scalesHealth = {
      source: 'NOAA SWPC',
      sourceUrl: SCALES_URL,
      dataset: 'noaaScales',
      label: 'NOAA R/S/G Scales',
      observedAtUtc: obsIso,
      fetchedAtUtc,
      receivedAtUtc: scalesRes.value.receivedAtUtc,
      dataStatus: prov === 'STALE' ? 'degraded' : 'ok',
      provenance: prov,
      units: 'NOAA Scale (0–5)',
      validationStatus: 'valid',
      error: null,
      freshnessSeconds: freshSec,
      recordCount: 3,
    };
  }

  // 2. NOAA Planetary Kp Index (keep up to 48 hours of 3h records so rolling 24h UTC filter has full history)
  const KP_URL = 'https://services.swpc.noaa.gov/products/noaa-planetary-k-index.json';
  let kpSeries: KpIndexSample[] = [];
  let kpHealth = buildUnavailableDataset(
    'noaaKp',
    'NOAA SWPC',
    KP_URL,
    'Planetary Kp Index',
    'Kp (0–9)',
    fetchedAtUtc,
    kpRes.status === 'rejected' ? String(kpRes.reason) : 'Invalid Kp payload'
  );
  if (kpRes.status === 'fulfilled' && Array.isArray(kpRes.value.data) && kpRes.value.data.length > 0) {
    const parsedKp: KpIndexSample[] = [];
    const rows = Array.isArray(kpRes.value.data[0]) ? kpRes.value.data.slice(1) : kpRes.value.data;
    for (const row of rows.slice(-24)) {
      const rawTime = Array.isArray(row) ? row[0] : (row as Record<string, any>).time_tag;
      const rawKp = Array.isArray(row) ? row[1] : (row as Record<string, any>).Kp ?? (row as Record<string, any>).kp_index;
      const iso = normalizeUtcIso(String(rawTime ?? ''));
      const kpNum = parseFloat(String(rawKp ?? ''));
      if (!iso || Number.isNaN(kpNum) || kpNum < 0 || kpNum > 9) continue;
      const g = kpToGScale(kpNum);
      parsedKp.push({
        timestampUtc: iso,
        kpValue: Number(kpNum.toFixed(2)),
        status: 'Observed',
        provenance: 'OBSERVED',
        gScale: g.label.split(' ')[0],
        source: 'NOAA SWPC',
      });
    }
    if (parsedKp.length > 0) {
      parsedKp.sort((a, b) => Date.parse(a.timestampUtc) - Date.parse(b.timestampUtc));
      kpSeries = parsedKp;
      const latestObs = kpSeries[kpSeries.length - 1].timestampUtc;
      const freshSec = freshnessSecondsFrom(latestObs, fetchedAtUtc);
      const isStale = freshSec !== null && freshSec > 6 * 3600;
      if (isStale) {
        kpSeries = kpSeries.map((k) => ({ ...k, provenance: 'STALE' }));
      }
      kpHealth = {
        source: 'NOAA SWPC',
        sourceUrl: KP_URL,
        dataset: 'noaaKp',
        label: 'Planetary Kp Index',
        observedAtUtc: latestObs,
        fetchedAtUtc,
        receivedAtUtc: kpRes.value.receivedAtUtc,
        dataStatus: isStale ? 'degraded' : 'ok',
        provenance: isStale ? 'STALE' : 'OBSERVED',
        units: 'Kp (0–9)',
        validationStatus: 'valid',
        error: null,
        freshnessSeconds: freshSec,
        recordCount: kpSeries.length,
      };
    }
  }

  // 2b. NOAA Official 3-Day Kp Forecast (strictly labeled FORECAST)
  let kpForecastSeries: KpIndexSample[] = [];
  if (kpForecastRes.status === 'fulfilled' && Array.isArray(kpForecastRes.value.data)) {
    const parsedForecast: KpIndexSample[] = [];
    for (const row of kpForecastRes.value.data) {
      if (!row || typeof row !== 'object') continue;
      const obsFlag = String((row as Record<string, unknown>).observed ?? '').toLowerCase();
      if (obsFlag !== 'predicted') continue;
      const iso = normalizeUtcIso(String((row as Record<string, unknown>).time_tag ?? ''));
      const kpNum = parseFloat(String((row as Record<string, unknown>).kp ?? ''));
      if (!iso || Number.isNaN(kpNum) || kpNum < 0 || kpNum > 9) continue;
      const g = kpToGScale(kpNum);
      parsedForecast.push({
        timestampUtc: iso,
        kpValue: Number(kpNum.toFixed(2)),
        status: 'Forecast',
        provenance: 'FORECAST',
        gScale: g.label.split(' ')[0],
        source: 'NOAA SWPC 3-Day Forecast',
      });
    }
    kpForecastSeries = parsedForecast
      .sort((a, b) => Date.parse(a.timestampUtc) - Date.parse(b.timestampUtc))
      .slice(0, 24);
  }

  // 3. NOAA Real-Time Solar Wind (RTSW) Plasma & IMF
  const WIND_URL = 'https://services.swpc.noaa.gov/json/rtsw/rtsw_wind_1m.json';
  let solarWindSeries: SolarWindSample[] = [];
  let solarWindHealth = buildUnavailableDataset(
    'noaaSolarWind',
    'NOAA SWPC (DSCOVR/ACE L1)',
    WIND_URL,
    'L1 Solar Wind & IMF',
    'km/s, p/cm³, nT',
    fetchedAtUtc,
    plasmaRes.status === 'rejected' ? String(plasmaRes.reason) : 'Invalid solar wind payload'
  );
  if (plasmaRes.status === 'fulfilled' && Array.isArray(plasmaRes.value.data) && plasmaRes.value.data.length > 0) {
    const magMap = new Map<string, { bz: number; bt: number; active: boolean }>();
    if (magRes.status === 'fulfilled' && Array.isArray(magRes.value.data)) {
      for (const mRow of newestFirst(magRes.value.data).slice(0, 600)) {
        if (!mRow || typeof mRow !== 'object') continue;
        const tIso = normalizeUtcIso(String(mRow.time_tag ?? ''));
        const bz = finiteOrNull(mRow.bz_gsm) ?? finiteOrNull(mRow.bz_gse);
        const bt = finiteOrNull(mRow.bt);
        if (!tIso || bz === null || bt === null) continue;
        const minuteKey = tIso.slice(0, 16);
        const existing = magMap.get(minuteKey);
        if (!existing || (!existing.active && mRow.active === true)) {
          magMap.set(minuteKey, {
            bz: Number(bz.toFixed(2)),
            bt: Number(bt.toFixed(2)),
            active: mRow.active === true,
          });
        }
      }
    }

    // Deduplicate newest-first minute buckets, preferring active primary spacecraft
    const windByMinute = new Map<string, { sample: SolarWindSample; active: boolean }>();
    for (const pRow of newestFirst(plasmaRes.value.data).slice(0, 600)) {
      if (!pRow || typeof pRow !== 'object') continue;
      const iso = normalizeUtcIso(String(pRow.time_tag ?? ''));
      const speed = finiteOrNull(pRow.proton_speed);
      const density = finiteOrNull(pRow.proton_density);
      if (!iso || speed === null || density === null || speed <= 0 || density < 0) continue;
      const minuteKey = iso.slice(0, 16);
      const existing = windByMinute.get(minuteKey);
      const isActive = pRow.active === true;
      if (!existing || (!existing.active && isActive)) {
        const mag = magMap.get(minuteKey);
        windByMinute.set(minuteKey, {
          active: isActive,
          sample: {
            timestampUtc: iso,
            speedKms: Math.round(speed),
            densityCm3: Number(density.toFixed(2)),
            bzNt: mag ? mag.bz : 0,
            btNt: mag ? mag.bt : 0,
            provenance: 'OBSERVED',
            source: `NOAA SWPC RTSW (${String(pRow.source || 'L1')})`,
          },
        });
      }
    }

    const chronological = Array.from(windByMinute.values())
      .map((v) => v.sample)
      .sort((a, b) => Date.parse(a.timestampUtc) - Date.parse(b.timestampUtc));

    if (chronological.length > 0) {
      // Subsample ~24 points from most recent 120 minutes
      const recent = chronological.slice(-120);
      const sampled: SolarWindSample[] = [];
      const step = recent.length > 24 ? Math.floor(recent.length / 24) : 1;
      for (let i = 0; i < recent.length; i += step) {
        sampled.push(recent[i]);
      }
      if (sampled[sampled.length - 1]?.timestampUtc !== recent[recent.length - 1]?.timestampUtc) {
        sampled.push(recent[recent.length - 1]);
      }
      solarWindSeries = sampled.slice(-24);
      const latestObs = solarWindSeries[solarWindSeries.length - 1].timestampUtc;
      const freshSec = freshnessSecondsFrom(latestObs, fetchedAtUtc);
      const isStale = freshSec !== null && freshSec > 1800;
      if (isStale) {
        solarWindSeries = solarWindSeries.map((s) => ({ ...s, provenance: 'STALE' }));
      }
      solarWindHealth = {
        source: 'NOAA SWPC RTSW (L1)',
        sourceUrl: WIND_URL,
        dataset: 'noaaSolarWind',
        label: 'L1 Solar Wind & IMF',
        observedAtUtc: latestObs,
        fetchedAtUtc,
        receivedAtUtc: plasmaRes.value.receivedAtUtc,
        dataStatus: isStale || magRes.status === 'rejected' ? 'degraded' : 'ok',
        provenance: isStale ? 'STALE' : 'OBSERVED',
        units: 'km/s, p/cm³, nT',
        validationStatus: magRes.status === 'fulfilled' ? 'valid' : 'partial',
        error: magRes.status === 'rejected' ? 'IMF mag feed unavailable; plasma speed/density observed.' : null,
        freshnessSeconds: freshSec,
        recordCount: solarWindSeries.length,
      };
    }
  }

  // 4. GOES Primary X-Ray Flux (0.1-0.8nm channel)
  const XRAY_URL = 'https://services.swpc.noaa.gov/json/goes/primary/xrays-1-day.json';
  let goesXraySeries: GoesXraySample[] = [];
  let xrayHealth = buildUnavailableDataset(
    'noaaXray',
    'NOAA SWPC GOES Primary',
    XRAY_URL,
    'GOES X-Ray Flux (0.1–0.8 nm)',
    'W/m²',
    fetchedAtUtc,
    xrayRes.status === 'rejected' ? String(xrayRes.reason) : 'Invalid GOES X-ray payload'
  );
  if (xrayRes.status === 'fulfilled' && Array.isArray(xrayRes.value.data)) {
    const filtered = xrayRes.value.data
      .filter((row) => row.energy === '0.1-0.8nm' && typeof row.flux === 'number' && Number.isFinite(row.flux) && row.flux > 0)
      .slice(-120);

    // Subsample every 5th minute to keep ~24 clean series points
    const sampled: GoesXraySample[] = [];
    for (let i = 0; i < filtered.length; i++) {
      if (filtered.length > 30 && i % 5 !== 0 && i !== filtered.length - 1) continue;
      const row = filtered[i];
      const iso = normalizeUtcIso(String(row.time_tag ?? ''));
      if (!iso) continue;
      const cls = classifyXrayFlux(Number(row.flux));
      sampled.push({
        timestampUtc: iso,
        satellite: Number(row.satellite) || 18,
        fluxWm2: Number(row.flux),
        energyChannel: '0.1-0.8nm',
        flareClass: cls.flareClass,
        rScaleLevel: cls.rScaleLevel,
        provenance: 'OBSERVED',
        source: `NOAA GOES-${Number(row.satellite) || 18}`,
      });
    }
    if (sampled.length > 0) {
      goesXraySeries = sampled.slice(-24);
      const latestObs = goesXraySeries[goesXraySeries.length - 1].timestampUtc;
      const freshSec = freshnessSecondsFrom(latestObs, fetchedAtUtc);
      const isStale = freshSec !== null && freshSec > 1800;
      if (isStale) {
        goesXraySeries = goesXraySeries.map((x) => ({ ...x, provenance: 'STALE' }));
      }
      xrayHealth = {
        source: goesXraySeries[goesXraySeries.length - 1].source,
        sourceUrl: XRAY_URL,
        dataset: 'noaaXray',
        label: 'GOES X-Ray Flux (0.1–0.8 nm)',
        observedAtUtc: latestObs,
        fetchedAtUtc,
        receivedAtUtc: xrayRes.value.receivedAtUtc,
        dataStatus: isStale ? 'degraded' : 'ok',
        provenance: isStale ? 'STALE' : 'OBSERVED',
        units: 'W/m²',
        validationStatus: 'valid',
        error: null,
        freshnessSeconds: freshSec,
        recordCount: goesXraySeries.length,
      };
    }
  }

  // 5. GOES Primary Integral Protons (>=10 MeV)
  const PROTON_URL = 'https://services.swpc.noaa.gov/json/goes/primary/integral-protons-1-day.json';
  let goesProtonSeries: GoesProtonSample[] = [];
  let protonHealth = buildUnavailableDataset(
    'noaaProton',
    'NOAA SWPC GOES Primary',
    PROTON_URL,
    'GOES Proton Flux (>=10 MeV)',
    'pfu',
    fetchedAtUtc,
    protonRes.status === 'rejected' ? String(protonRes.reason) : 'Invalid GOES proton payload'
  );
  if (protonRes.status === 'fulfilled' && Array.isArray(protonRes.value.data)) {
    const filtered = protonRes.value.data
      .filter((row) => row.energy === '>=10 MeV' && typeof row.flux === 'number' && Number.isFinite(row.flux) && row.flux >= 0)
      .slice(-120);

    const sampled: GoesProtonSample[] = [];
    for (let i = 0; i < filtered.length; i++) {
      if (filtered.length > 30 && i % 5 !== 0 && i !== filtered.length - 1) continue;
      const row = filtered[i];
      const iso = normalizeUtcIso(String(row.time_tag ?? ''));
      if (!iso) continue;
      const cls = classifyProtonFlux(Number(row.flux));
      sampled.push({
        timestampUtc: iso,
        satellite: Number(row.satellite) || 18,
        fluxPfu: Number(Number(row.flux).toFixed(4)),
        energyChannel: '>=10 MeV',
        sScaleLevel: cls.sScaleLevel,
        provenance: 'OBSERVED',
        source: `NOAA GOES-${Number(row.satellite) || 18}`,
      });
    }
    if (sampled.length > 0) {
      goesProtonSeries = sampled.slice(-24);
      const latestObs = goesProtonSeries[goesProtonSeries.length - 1].timestampUtc;
      const freshSec = freshnessSecondsFrom(latestObs, fetchedAtUtc);
      const isStale = freshSec !== null && freshSec > 1800;
      if (isStale) {
        goesProtonSeries = goesProtonSeries.map((p) => ({ ...p, provenance: 'STALE' }));
      }
      protonHealth = {
        source: goesProtonSeries[goesProtonSeries.length - 1].source,
        sourceUrl: PROTON_URL,
        dataset: 'noaaProton',
        label: 'GOES Proton Flux (>=10 MeV)',
        observedAtUtc: latestObs,
        fetchedAtUtc,
        receivedAtUtc: protonRes.value.receivedAtUtc,
        dataStatus: isStale ? 'degraded' : 'ok',
        provenance: isStale ? 'STALE' : 'OBSERVED',
        units: 'pfu (p/cm²·s·sr)',
        validationStatus: 'valid',
        error: null,
        freshnessSeconds: freshSec,
        recordCount: goesProtonSeries.length,
      };
    }
  }

  // 6. NASA DONKI + NOAA Alerts
  const collectedEvents: SolarEvent[] = [];
  let donkiSuccessCount = 0;
  const donkiIssues: string[] = [];

  const describeRejection = (label: string, res: PromiseSettledResult<{ data: Array<Record<string, any>> | null }>): string => {
    if (res.status === 'rejected') {
      const rawMsg = res.reason instanceof Error ? res.reason.message : String(res.reason);
      const safeMsg = rawMsg.replace(/([?&]api_key=)[^&\s]+/gi, '$1REDACTED');
      return `${label}: ${safeMsg}`;
    }
    return `${label}: unexpected payload`;
  };

  let noaaFlareFallbackUsed = false;
  if (flrRes.status === 'fulfilled' && (Array.isArray(flrRes.value.data) || flrRes.value.data === null)) {
    donkiSuccessCount++;
    const flrItems = Array.isArray(flrRes.value.data) ? flrRes.value.data : [];
    for (const item of flrItems.slice(-15)) {
      const classType = String(item.classType || 'C1.0');
      const rInfo = flareClassToRScale(classType);
      const startIso = normalizeUtcIso(String(item.beginTime ?? '')) ?? fetchedAtUtc;
      const peakIso = item.peakTime ? normalizeUtcIso(String(item.peakTime)) ?? undefined : undefined;
      collectedEvents.push({
        id: String(item.flrID || `FLR-${startIso}`),
        source: 'NASA DONKI',
        category: 'FLR',
        title: `Solar Flare ${classType}`,
        officialClassification: `${classType} Solar Flare`,
        severityScale: rInfo.label,
        severityRank: rInfo.rank,
        startTimeUtc: startIso,
        peakTimeUtc: peakIso,
        sourceLocation: item.sourceLocation ? String(item.sourceLocation) : undefined,
        activeRegion: item.activeRegionNum ? `AR ${item.activeRegionNum}` : undefined,
        summaryNote: String(
          item.note ||
            `X-ray flare classification ${classType} recorded by GOES spacecraft and cataloged in NASA DONKI.`
        ).slice(0, 320),
        sourceUrl: sanitizeHttpUrl(item.link, 'https://kauai.ccmc.gsfc.nasa.gov/DONKI/'),
        provenance: 'OBSERVED',
        isFallback: false,
      });
    }
  } else {
    donkiIssues.push(describeRejection('FLR', flrRes));
    try {
      const goesFlaresRes = await fetchJsonWithRetry<Array<Record<string, any>>>(
        'https://services.swpc.noaa.gov/json/goes/primary/xray-flares-7-day.json',
        3500,
        0
      );
      if (Array.isArray(goesFlaresRes.data) && goesFlaresRes.data.length > 0) {
        noaaFlareFallbackUsed = true;
        for (const item of goesFlaresRes.data.slice(-15)) {
          const classType = String(item.max_class || item.begin_class || 'B1.0');
          const rInfo = flareClassToRScale(classType);
          const startIso = normalizeUtcIso(String(item.begin_time ?? item.time_tag ?? '')) ?? fetchedAtUtc;
          const peakIso = item.max_time ? normalizeUtcIso(String(item.max_time)) ?? undefined : undefined;
          const sat = Number(item.satellite) || 18;
          collectedEvents.push({
            id: `SWPC-GOES${sat}-FLR-${startIso}-${classType}`,
            source: 'NOAA SWPC',
            category: 'FLR',
            title: `Solar Flare ${classType}`,
            officialClassification: `${classType} Solar Flare`,
            severityScale: rInfo.label,
            severityRank: rInfo.rank,
            startTimeUtc: startIso,
            peakTimeUtc: peakIso,
            summaryNote: `Observed solar X-ray flare (${classType} peak) detected by NOAA GOES-${sat} primary X-ray sensor.`,
            sourceUrl: 'https://www.swpc.noaa.gov/products/goes-x-ray-flux',
            provenance: 'OBSERVED',
            isFallback: false,
          });
        }
      }
    } catch {
      // Secondary GOES flare feed also unavailable; keep honest partial status
    }
  }

  if (cmeRes.status === 'fulfilled' && (Array.isArray(cmeRes.value.data) || cmeRes.value.data === null)) {
    donkiSuccessCount++;
    const cmeItems = Array.isArray(cmeRes.value.data) ? cmeRes.value.data : [];
    for (const item of cmeItems.slice(-15)) {
      const analysis = Array.isArray(item.cmeAnalyses) && item.cmeAnalyses.length > 0 ? item.cmeAnalyses[0] : null;
      const speed = analysis?.speed ? Math.round(Number(analysis.speed)) : undefined;
      const rank = speed ? (speed >= 1500 ? 4 : speed >= 900 ? 3 : speed >= 500 ? 2 : 1) : 1;
      const startIso = normalizeUtcIso(String(item.startTime ?? '')) ?? fetchedAtUtc;
      collectedEvents.push({
        id: String(item.activityID || `CME-${startIso}`),
        source: 'NASA DONKI',
        category: 'CME',
        title: speed ? `Coronal Mass Ejection · ${speed} km/s` : 'Coronal Mass Ejection',
        officialClassification: analysis?.type ? `Type ${analysis.type} CME` : 'Coronal Mass Ejection',
        severityScale: speed ? `${speed} km/s` : 'Observed CME',
        severityRank: rank,
        startTimeUtc: startIso,
        sourceLocation: item.sourceLocation ? String(item.sourceLocation) : undefined,
        activeRegion: item.activeRegionNum ? `AR ${item.activeRegionNum}` : undefined,
        measuredSpeedKms: speed,
        summaryNote: String(
          item.note ||
            'Coronal mass ejection cataloged by NASA CCMC DONKI.'
        ).slice(0, 320),
        sourceUrl: sanitizeHttpUrl(item.link, 'https://kauai.ccmc.gsfc.nasa.gov/DONKI/'),
        provenance: 'OBSERVED',
        isFallback: false,
      });
    }
  } else {
    donkiIssues.push(describeRejection('CME', cmeRes));
  }

  if (gstRes.status === 'fulfilled' && (Array.isArray(gstRes.value.data) || gstRes.value.data === null)) {
    donkiSuccessCount++;
    const gstItems = Array.isArray(gstRes.value.data) ? gstRes.value.data : [];
    for (const item of gstItems.slice(-10)) {
      const kpList = Array.isArray(item.allKpIndex) ? item.allKpIndex : [];
      const maxKp = kpList.reduce((max: number, k: any) => Math.max(max, Number(k.kpIndex) || 0), 0);
      const gInfo = kpToGScale(maxKp);
      const startIso = normalizeUtcIso(String(item.startTime ?? '')) ?? fetchedAtUtc;
      collectedEvents.push({
        id: String(item.gstID || `GST-${startIso}`),
        source: 'NASA DONKI',
        category: 'GST',
        title: `Geomagnetic Storm · Kp ${maxKp.toFixed(1)}`,
        officialClassification: `${gInfo.label} Geomagnetic Storm`,
        severityScale: gInfo.label,
        severityRank: gInfo.rank,
        startTimeUtc: startIso,
        kpIndex: maxKp,
        summaryNote: `Geomagnetic storm interval observed with peak planetary Kp index of ${maxKp.toFixed(1)}.`,
        sourceUrl: sanitizeHttpUrl(item.link, 'https://kauai.ccmc.gsfc.nasa.gov/DONKI/'),
        provenance: 'OBSERVED',
        isFallback: false,
      });
    }
  } else {
    donkiIssues.push(describeRejection('GST', gstRes));
  }

  if (alertsRes.status === 'fulfilled' && Array.isArray(alertsRes.value.data)) {
    for (const alert of alertsRes.value.data.slice(0, 4)) {
      const firstLine =
        (alert.message || '')
          .split('\n')
          .find((l) => l.includes('SUMMARY:') || l.includes('WARNING:') || l.includes('WATCH:') || l.includes('ALERT:')) ||
        'NOAA SWPC Official Bulletin';
      const iso = normalizeUtcIso(String(alert.issue_datetime ?? '')) ?? fetchedAtUtc;
      collectedEvents.push({
        id: `SWPC-${alert.product_id}-${iso}`,
        source: 'NOAA SWPC',
        category: 'ALERT',
        title: firstLine.replace(/^(SUMMARY|WARNING|WATCH|ALERT):\s*/i, '').slice(0, 72) || 'NOAA SWPC Bulletin',
        officialClassification: `Product ${alert.product_id}`,
        severityScale: 'Official Bulletin',
        severityRank: 2,
        startTimeUtc: iso,
        summaryNote: (alert.message || '').replace(/\s+/g, ' ').trim().slice(0, 320),
        sourceUrl: 'https://www.swpc.noaa.gov/products/alerts-watches-and-warnings',
        provenance: 'FORECAST',
        isFallback: false,
      });
    }
  }

  const donkiEventsOk = donkiSuccessCount > 0;
  const seenIds = new Set<string>();
  // Preserve live NOAA bulletins even if NASA DONKI is rate-limited; only inject SAMPLE archive if zero live events exist
  const baseEvents = donkiEventsOk
    ? collectedEvents
    : collectedEvents.length > 0
      ? [...collectedEvents, ...getSampleReferenceEvents()]
      : getSampleReferenceEvents();
  const finalEvents = baseEvents
    .filter((ev) => {
      if (seenIds.has(ev.id)) return false;
      seenIds.add(ev.id);
      return true;
    })
    .sort((a, b) => Date.parse(b.startTimeUtc) - Date.parse(a.startTimeUtc))
    .slice(0, 24);

  const donkiRateLimited = [flrRes, cmeRes, gstRes].some(
    (r) => r.status === 'rejected' && String(r.reason).includes('429')
  );
  const donkiErrorReason = donkiRateLimited
    ? 'Upstream NASA DONKI notice ("External api.nasa.gov HTTP 429 rate-limit — not an application error"): configure NASA_API_KEY for dedicated quota. Historical reference events labeled SAMPLE shown.'
    : donkiIssues.length > 0
      ? `Upstream NASA DONKI notice ("External NASA CCMC / api.nasa.gov upstream unavailable — not an application error": ${donkiIssues.join('; ')}): displaying historical reference events labeled SAMPLE.`
      : 'Upstream NASA DONKI notice ("External NASA CCMC / api.nasa.gov upstream unavailable — not an application error"): displaying historical reference events labeled SAMPLE.';

  const DONKI_URL = 'https://kauai.ccmc.gsfc.nasa.gov/DONKI/';
  const donkiLatestObs = finalEvents.find((e) => !e.isFallback)?.startTimeUtc ?? null;
  const donkiHealth: DatasetHealth = donkiEventsOk
    ? {
        source: 'NASA CCMC DONKI',
        sourceUrl: DONKI_URL,
        dataset: 'nasaDonki',
        label: 'NASA DONKI (FLR / CME / GST)',
        observedAtUtc: donkiLatestObs,
        fetchedAtUtc,
        receivedAtUtc: fetchedAtUtc,
        dataStatus: donkiSuccessCount === 3 ? 'ok' : 'degraded',
        provenance: 'OBSERVED',
        units: 'Event Catalog',
        validationStatus: donkiSuccessCount === 3 ? 'valid' : 'partial',
        error:
          donkiSuccessCount < 3
            ? `Upstream NASA DONKI notice ("External NASA CCMC / api.nasa.gov server issue — not an application error"): Partial feeds succeeded (${donkiSuccessCount}/3${donkiIssues.length ? ` · ${donkiIssues.join('; ')}` : ''})${noaaFlareFallbackUsed ? '. Live solar flares supplemented from NOAA GOES 7-day catalog.' : '.'}`
            : null,
        freshnessSeconds: freshnessSecondsFrom(donkiLatestObs, fetchedAtUtc),
        recordCount: finalEvents.filter((e) => e.source === 'NASA DONKI' && !e.isFallback).length,
      }
    : {
        ...buildUnavailableDataset(
          'nasaDonki',
          'NASA CCMC DONKI',
          DONKI_URL,
          'NASA DONKI (FLR / CME / GST)',
          'Event Catalog',
          fetchedAtUtc,
          donkiErrorReason
        ),
        provenance: 'SAMPLE',
        dataStatus: 'degraded',
        recordCount: finalEvents.filter((e) => e.isFallback).length,
      };

  const datasets: SpaceWeatherSnapshot['datasets'] = {
    noaaScales: scalesHealth,
    noaaKp: kpHealth,
    noaaSolarWind: solarWindHealth,
    noaaXray: xrayHealth,
    noaaProton: protonHealth,
    nasaDonki: donkiHealth,
  };

  const okCount = Object.values(datasets).filter((d) => d.dataStatus === 'ok').length;
  const anyObserved = Object.values(datasets).some((d) => d.provenance === 'OBSERVED' || d.provenance === 'STALE');
  const dataFreshnessStatus: SpaceWeatherSnapshot['dataFreshnessStatus'] =
    okCount === 6 ? 'live' : anyObserved ? 'partial' : 'fallback';

  const snapshot: SpaceWeatherSnapshot = {
    fetchedAtUtc,
    dataFreshnessStatus,
    datasets,
    scales,
    latestSolarWind: solarWindSeries.length > 0 ? solarWindSeries[solarWindSeries.length - 1] : null,
    solarWindSeries,
    kpSeries,
    kpForecastSeries,
    latestGoesXray: goesXraySeries.length > 0 ? goesXraySeries[goesXraySeries.length - 1] : null,
    goesXraySeries,
    latestGoesProton: goesProtonSeries.length > 0 ? goesProtonSeries[goesProtonSeries.length - 1] : null,
    goesProtonSeries,
    events: finalEvents,
    analytics: computeAnalytics(finalEvents, kpSeries, fetchedAtUtc),
  };

  persistObservedSnapshot(snapshot);
  const nowMs = Date.now();
  if (nowMs - lastPrunedAtMs >= PRUNE_INTERVAL_MS) {
    pruneHistoryRetention();
    lastPrunedAtMs = nowMs;
  }
  snapshot.historySummary = getHistorySummary();

  cachedSnapshot = snapshot;
  cachedAtMs = Date.now();
  return snapshot;
}

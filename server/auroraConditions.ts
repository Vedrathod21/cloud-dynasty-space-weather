/**
 * CLOUD DYNASTY — Aurora Viewing Conditions
 * Combines NOAA Kp (from the existing snapshot) with Open-Meteo cloud cover.
 * The Kp -> equatorward-boundary mapping is an APPROXIMATE HEURISTIC,
 * not a NOAA product. Output is labelled accordingly.
 */

export const OPEN_METEO_URL = 'https://api.open-meteo.com/v1/forecast';

// Approximate geomagnetic north pole (IGRF-era, ~2025): 80.7N, 72.7W.
const POLE_LAT = 80.7;
const POLE_LON = -72.7;

const rad = (d: number) => (d * Math.PI) / 180;
const deg = (r: number) => (r * 180) / Math.PI;

export function geomagneticLatitude(lat: number, lon: number): number {
  const s =
    Math.sin(rad(lat)) * Math.sin(rad(POLE_LAT)) +
    Math.cos(rad(lat)) * Math.cos(rad(POLE_LAT)) * Math.cos(rad(lon - POLE_LON));
  return deg(Math.asin(Math.max(-1, Math.min(1, s))));
}

/** Heuristic equatorward edge of the visible auroral oval, in geomagnetic degrees. */
export function auroralBoundaryGeomagLat(kp: number): number {
  const k = Math.max(0, Math.min(9, kp));
  return 66.5 - 2.4 * k;
}

export interface LiveSurfaceWeather {
  temperatureC: number | null;
  windSpeedKmh: number | null;
  humidityPct: number | null;
  isDay: boolean | null;
  weatherSummary: string;
}

export interface AuroraConditions {
  latitude: number;
  longitude: number;
  kp: number;
  geomagneticLatitude: number;
  boundaryGeomagLat: number;
  geomagneticVisibility: 'unlikely' | 'possible' | 'likely';
  cloudCoverPct: number | null;
  skyAssessment: 'clear' | 'partly-cloudy' | 'overcast' | 'unknown';
  overall: 'good' | 'fair' | 'poor';
  weather?: LiveSurfaceWeather;
  provenance: { kp: string; cloud: string; model: 'APPROXIMATE_HEURISTIC' };
  fetchedAtUtc: string;
}

export function describeWmoWeatherCode(code: unknown): string {
  if (typeof code !== 'number' || !Number.isFinite(code)) return 'Unavailable';
  if (code === 0) return 'Clear sky';
  if (code === 1) return 'Mainly clear';
  if (code === 2) return 'Partly cloudy';
  if (code === 3) return 'Overcast';
  if (code === 45 || code === 48) return 'Fog / rime fog';
  if (code >= 51 && code <= 57) return 'Drizzle';
  if (code >= 61 && code <= 67) return 'Rain';
  if (code >= 71 && code <= 77) return 'Snowfall';
  if (code >= 80 && code <= 82) return 'Rain showers';
  if (code >= 85 && code <= 86) return 'Snow showers';
  if (code >= 95 && code <= 99) return 'Thunderstorm';
  return `WMO Code ${code}`;
}

export function validateCoordinates(lat: unknown, lon: unknown): { lat: number; lon: number } {
  const la = Number(lat);
  const lo = Number(lon);
  if (lat === '' || lon === '' || lat == null || lon == null || !Number.isFinite(la) || !Number.isFinite(lo)) {
    throw new RangeError('lat and lon must be finite numbers');
  }
  if (la < -90 || la > 90 || lo < -180 || lo > 180) throw new RangeError('lat must be in [-90,90] and lon in [-180,180]');
  return { lat: la, lon: lo };
}

export function assessGeomagneticVisibility(geomagLat: number, kp: number): AuroraConditions['geomagneticVisibility'] {
  const boundary = auroralBoundaryGeomagLat(kp);
  const absLat = Math.abs(geomagLat);
  if (absLat >= boundary + 3) return 'likely';
  if (absLat >= boundary - 3) return 'possible';
  return 'unlikely';
}

export function assessSky(cloudPct: number | null): AuroraConditions['skyAssessment'] {
  if (cloudPct == null) return 'unknown';
  if (cloudPct <= 30) return 'clear';
  if (cloudPct <= 70) return 'partly-cloudy';
  return 'overcast';
}

interface CachedMeteoReading {
  cloudCoverPct: number | null;
  weather: LiveSurfaceWeather;
}

const CLOUD_CACHE_TTL_MS = 5 * 60 * 1000;
const MAX_CLOUD_CACHE_ENTRIES = 128;
const cloudCoverCache = new Map<string, { expiresAtMs: number; value: CachedMeteoReading }>();
const inFlightMeteo = new Map<string, Promise<CachedMeteoReading>>();

async function fetchOpenMeteoCurrent(
  lat: number,
  lon: number,
  fetchImpl: typeof fetch = fetch,
  baseUrl = OPEN_METEO_URL,
  timeoutMs = 8000
): Promise<CachedMeteoReading> {
  const useCache = fetchImpl === fetch && baseUrl === OPEN_METEO_URL;
  const cacheKey = `${lat.toFixed(2)},${lon.toFixed(2)}`;
  if (useCache) {
    const cached = cloudCoverCache.get(cacheKey);
    if (cached && cached.expiresAtMs > Date.now()) {
      return cached.value;
    }
    const pending = inFlightMeteo.get(cacheKey);
    if (pending) {
      return pending;
    }
  }

  const unavailable: CachedMeteoReading = {
    cloudCoverPct: null,
    weather: {
      temperatureC: null,
      windSpeedKmh: null,
      humidityPct: null,
      isDay: null,
      weatherSummary: 'Unavailable',
    },
  };

  const runFetch = async (): Promise<CachedMeteoReading> => {
    const url = `${baseUrl}?latitude=${encodeURIComponent(lat)}&longitude=${encodeURIComponent(lon)}&current=cloud_cover,temperature_2m,wind_speed_10m,relative_humidity_2m,is_day,weather_code&timezone=UTC`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetchImpl(url, { signal: controller.signal, headers: { Accept: 'application/json' } });
      if (!res.ok) return unavailable;
      const body: any = await res.json();
      const cur = body?.current;
      const v = cur?.cloud_cover;
      const pct = typeof v === 'number' && v >= 0 && v <= 100 ? v : null;
      const reading: CachedMeteoReading = {
        cloudCoverPct: pct,
        weather: {
          temperatureC: typeof cur?.temperature_2m === 'number' && Number.isFinite(cur.temperature_2m) ? cur.temperature_2m : null,
          windSpeedKmh: typeof cur?.wind_speed_10m === 'number' && Number.isFinite(cur.wind_speed_10m) ? cur.wind_speed_10m : null,
          humidityPct: typeof cur?.relative_humidity_2m === 'number' && Number.isFinite(cur.relative_humidity_2m) ? cur.relative_humidity_2m : null,
          isDay: typeof cur?.is_day === 'number' ? cur.is_day === 1 : null,
          weatherSummary: describeWmoWeatherCode(cur?.weather_code),
        },
      };
      if (useCache && (pct !== null || reading.weather.temperatureC !== null)) {
        const now = Date.now();
        for (const [k, entry] of cloudCoverCache) {
          if (entry.expiresAtMs <= now) cloudCoverCache.delete(k);
        }
        if (cloudCoverCache.size >= MAX_CLOUD_CACHE_ENTRIES) {
          const oldestKey = cloudCoverCache.keys().next().value;
          if (oldestKey) cloudCoverCache.delete(oldestKey);
        }
        cloudCoverCache.set(cacheKey, { expiresAtMs: now + CLOUD_CACHE_TTL_MS, value: reading });
      }
      return reading;
    } catch {
      return unavailable;
    } finally {
      clearTimeout(timer);
    }
  };

  if (!useCache) {
    return runFetch();
  }

  const promise = runFetch().finally(() => {
    inFlightMeteo.delete(cacheKey);
  });
  inFlightMeteo.set(cacheKey, promise);
  return promise;
}

export async function fetchCloudCoverPct(lat: number, lon: number, fetchImpl: typeof fetch = fetch, baseUrl = OPEN_METEO_URL, timeoutMs = 8000): Promise<number | null> {
  const reading = await fetchOpenMeteoCurrent(lat, lon, fetchImpl, baseUrl, timeoutMs);
  return reading.cloudCoverPct;
}

export async function computeAuroraConditions(params: {
  lat: number;
  lon: number;
  kp: number;
  kpProvenance?: string;
  fetchImpl?: typeof fetch;
  openMeteoUrl?: string;
}): Promise<AuroraConditions> {
  const { lat, lon, kp } = params;
  const reading = await fetchOpenMeteoCurrent(lat, lon, params.fetchImpl ?? fetch, params.openMeteoUrl ?? OPEN_METEO_URL);
  const cloud = reading.cloudCoverPct;
  const gl = geomagneticLatitude(lat, lon);
  const vis = assessGeomagneticVisibility(gl, kp);
  const sky = assessSky(cloud);
  let overall: AuroraConditions['overall'] = 'poor';
  if (vis === 'unlikely') overall = 'poor';
  else if (sky === 'overcast') overall = 'poor';
  else if (vis === 'likely' && (sky === 'clear' || sky === 'unknown')) overall = 'good';
  else overall = 'fair';
  return {
    latitude: lat,
    longitude: lon,
    kp,
    geomagneticLatitude: Math.round(gl * 10) / 10,
    boundaryGeomagLat: Math.round(auroralBoundaryGeomagLat(kp) * 10) / 10,
    geomagneticVisibility: vis,
    cloudCoverPct: cloud,
    skyAssessment: sky,
    overall,
    weather: reading.weather,
    provenance: { kp: params.kpProvenance ?? 'NOAA SWPC', cloud: cloud == null ? 'Open-Meteo (unavailable)' : 'Open-Meteo', model: 'APPROXIMATE_HEURISTIC' },
    fetchedAtUtc: new Date().toISOString(),
  };
}

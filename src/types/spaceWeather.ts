export type EventCategory = 'FLR' | 'CME' | 'GST' | 'SEP' | 'ALERT';

export type ScaleCategory = 'R' | 'S' | 'G';

export type ProvenanceTag =
  | 'OBSERVED'
  | 'FORECAST'
  | 'DERIVED'
  | 'SIMULATED'
  | 'SAMPLE'
  | 'STALE'
  | 'UNAVAILABLE';

export type DatasetKey =
  | 'noaaScales'
  | 'noaaKp'
  | 'noaaSolarWind'
  | 'noaaXray'
  | 'noaaProton'
  | 'nasaDonki';

export interface DatasetHealth {
  source: string;
  sourceUrl: string;
  dataset: DatasetKey;
  label: string;
  observedAtUtc: string | null;
  fetchedAtUtc: string;
  receivedAtUtc: string;
  dataStatus: 'ok' | 'degraded' | 'unavailable';
  provenance: ProvenanceTag;
  units: string;
  validationStatus: 'valid' | 'partial' | 'invalid';
  error: string | null;
  freshnessSeconds: number | null;
  recordCount: number;
}

export interface ScaleStatus {
  category: ScaleCategory;
  name: string;
  level: number; // 0 to 5
  label: string;
  minorEffects: string;
  timestampUtc: string;
  source: 'NOAA SWPC';
  provenance: ProvenanceTag;
}

export interface SolarEvent {
  id: string;
  source: 'NASA DONKI' | 'NOAA SWPC';
  category: EventCategory;
  title: string;
  officialClassification: string;
  severityScale: string;
  severityRank: number; // 0-5 normalized
  startTimeUtc: string;
  peakTimeUtc?: string;
  sourceLocation?: string;
  activeRegion?: string;
  measuredSpeedKms?: number;
  kpIndex?: number;
  summaryNote: string;
  sourceUrl: string;
  provenance: ProvenanceTag;
  isFallback: boolean;
}

export interface SolarWindSample {
  timestampUtc: string;
  speedKms: number;
  densityCm3: number;
  bzNt: number;
  btNt: number;
  provenance: ProvenanceTag;
  source: string;
}

export interface KpIndexSample {
  timestampUtc: string;
  kpValue: number;
  status: 'Observed' | 'Estimated' | 'Forecast' | 'Sample' | 'Simulated';
  provenance: ProvenanceTag;
  gScale: string;
  source: string;
}

export interface GoesXraySample {
  timestampUtc: string;
  satellite: number;
  fluxWm2: number;
  energyChannel: '0.1-0.8nm' | string;
  flareClass: string;
  rScaleLevel: number;
  provenance: ProvenanceTag;
  source: string;
}

export interface GoesProtonSample {
  timestampUtc: string;
  satellite: number;
  fluxPfu: number;
  energyChannel: '>=10 MeV' | string;
  sScaleLevel: number;
  provenance: ProvenanceTag;
  source: string;
}

export interface SpaceWeatherAnalytics {
  flareClassCounts: { classLabel: string; count: number }[];
  kpDistribution: { rangeLabel: string; count: number }[];
  averageCmeSpeedKms: number | null;
  peakCmeSpeedKms: number | null;
  maxKp24h: number | null;
  kp24hWindowStartUtc: string;
  kp24hWindowEndUtc: string;
  kp24hSampleCount: number;
  totalEventsWindow: number;
  provenance: 'DERIVED';
  methodologyNote: string;
}

export interface HistorySummary {
  storageEngine: 'sqlite-node-builtin' | 'unavailable';
  totalSolarWindRows: number;
  totalKpRows: number;
  totalXrayRows: number;
  totalProtonRows: number;
  totalEventRows: number;
  oldestObservationUtc: string | null;
  newestObservationUtc: string | null;
}

export interface SpaceWeatherSnapshot {
  fetchedAtUtc: string;
  dataFreshnessStatus: 'live' | 'partial' | 'cached' | 'fallback';
  datasets: Record<DatasetKey, DatasetHealth>;
  scales: {
    r: ScaleStatus;
    s: ScaleStatus;
    g: ScaleStatus;
  };
  latestSolarWind: SolarWindSample | null;
  solarWindSeries: SolarWindSample[];
  kpSeries: KpIndexSample[];
  kpForecastSeries?: KpIndexSample[];
  latestGoesXray: GoesXraySample | null;
  goesXraySeries: GoesXraySample[];
  latestGoesProton: GoesProtonSample | null;
  goesProtonSeries: GoesProtonSample[];
  events: SolarEvent[];
  analytics: SpaceWeatherAnalytics;
  historySummary?: HistorySummary;
}

export interface TechImpactDomain {
  statusLevel: 'Minimal' | 'Low' | 'Moderate' | 'Elevated' | 'High';
  explanation: string;
  operationalNote: string;
}

export type AiProviderPreference = 'auto' | 'gemini' | 'openai-free';

export interface ExplanationResponse {
  mode: 'gemini' | 'openai-free' | 'verified-fallback';
  provider?: string;
  model: string;
  latencyMs?: number;
  cacheHit?: boolean;
  switchTrace?: string[];
  aiNotice?: string;
  generatedAtUtc: string;
  eventTitle: string;
  plainLanguageSummary: string;
  scientificMechanism: string;
  observedVsForecast: string;
  technologyImpacts: {
    hfRadio: TechImpactDomain;
    gpsGnss: TechImpactDomain;
    satelliteOps: TechImpactDomain;
    powerGrid: TechImpactDomain;
  };
  uncertaintyAndLimits: string;
  sourcesCited: string[];
}

export interface PackageAssetItem {
  path: string;
  category: string;
  description: string;
  sizeBytes: number;
}

export interface PackageManifest {
  filename: string;
  downloadUrl: string;
  generatedAtUtc: string;
  totalFiles: number;
  totalSizeBytes: number;
  items: PackageAssetItem[];
}

export interface LiveSurfaceWeather {
  temperatureC: number | null;
  windSpeedKmh: number | null;
  humidityPct: number | null;
  isDay: boolean | null;
  weatherSummary: string;
}

export interface AuroraConditionsResponse {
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
  provenance: {
    kp: string;
    cloud: string;
    model: 'APPROXIMATE_HEURISTIC';
  };
  fetchedAtUtc: string;
}

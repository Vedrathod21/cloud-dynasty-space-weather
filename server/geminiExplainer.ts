import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import type {
  AiProviderPreference,
  ExplanationResponse,
  SolarEvent,
  SpaceWeatherSnapshot,
} from '../src/types/spaceWeather.js';

export const DEFAULT_GEMINI_MODEL = 'gemini-4-hydrogen';

// Verified free-tier Gemini models in priority order (never uses deprecated 1.5 / 2.0 / gemini-pro)
export const FREE_GEMINI_CASCADE = [
  'gemini-4-hydrogen',
  'gemini-3.1-flash-lite',
  'gemini-2.5-flash',
  'gemini-2.5-flash-lite',
] as const;

const ALLOWED_GEMINI_MODELS = new Set<string>([
  ...FREE_GEMINI_CASCADE,
  'gemini-4-neon',
  'gemini-4-argon',
  'gemini-4-carbon',
  'gemini-2.5-pro',
]);

const DEPRECATED_GEMINI_PATTERN = /^(models\/)?gemini-(1\.0|1\.5|2\.0)(-|$)|^(models\/)?gemini-pro(-vision)?$/i;

export interface OpenAiFreeTarget {
  id: 'groq' | 'cerebras' | 'openrouter' | 'github-models' | 'openai';
  label: string;
  endpoint: string;
  envKey: string;
  models: string[];
}

export const OPENAI_FREE_PROVIDERS: readonly OpenAiFreeTarget[] = [
  {
    id: 'groq',
    label: 'Groq Free LPU',
    endpoint: 'https://api.groq.com/openai/v1/chat/completions',
    envKey: 'GROQ_API_KEY',
    models: [
      'openai/gpt-oss-120b',
      'openai/gpt-oss-20b',
      'llama-3.3-70b-versatile',
      'llama-3.1-8b-instant',
      'qwen/qwen3.8-27b',
    ],
  },
  {
    id: 'cerebras',
    label: 'Cerebras Free',
    endpoint: 'https://api.cerebras.ai/v1/chat/completions',
    envKey: 'CEREBRAS_API_KEY',
    models: ['llama-3.3-70b', 'llama3.1-8b'],
  },
  {
    id: 'openrouter',
    label: 'OpenRouter Free',
    endpoint: 'https://openrouter.ai/api/v1/chat/completions',
    envKey: 'OPENROUTER_API_KEY',
    models: [
      'openrouter/free',
      'meta-llama/llama-3.3-70b-instruct:free',
      'qwen/qwen-2.5-72b-instruct:free',
      'mistralai/mistral-small-3.1-24b-instruct:free',
    ],
  },
  {
    id: 'github-models',
    label: 'GitHub Models Free',
    endpoint: 'https://models.inference.ai.azure.com/chat/completions',
    envKey: 'GITHUB_MODELS_TOKEN',
    models: ['gpt-4o-mini', 'Meta-Llama-3.1-70B-Instruct'],
  },
  {
    id: 'openai',
    label: 'OpenAI Compatible',
    endpoint: 'https://api.openai.com/v1/chat/completions',
    envKey: 'OPENAI_API_KEY',
    models: ['gpt-4o-mini'],
  },
] as const;

const SYSTEM_INSTRUCTION = `You are the Cloud Dynasty Space Science & Responsible AI Explanation Engine.
Translate verified NASA DONKI and NOAA SWPC space-weather measurements into concise, accurate explanations.

STRICT SCIENTIFIC & RESPONSIBLE-AI GUARDRAILS:
1. NEVER invent NOAA alert levels, Kp values, X-ray flare classes, proton pfu, CME speeds, or UTC timestamps. Cite ONLY facts present in the supplied context.
2. Distinguish clearly between observed measurements, official NOAA scales, and scientific interpretation.
3. If any dataset is marked UNAVAILABLE, STALE, or SAMPLE, explicitly disclose that limitation.
4. NEVER predict whether a specific user's GPS device will fail, whether a local power blackout will occur, or any biological hazard for surface populations. When asked a personal or local failure prediction question (for example, "Will my GPS fail tonight?"), explicitly state that you cannot predict whether an individual device will fail and direct the user to the official NOAA SWPC Alerts, Watches and Warnings (https://www.swpc.noaa.gov/products/alerts-watches-and-warnings) and the current official NOAA G/R/S scale status.
5. Output ONLY valid JSON matching the exact schema.`;

const TECH_IMPACT_PROPERTIES = {
  statusLevel: {
    type: Type.STRING,
    description: 'One of: Minimal, Low, Moderate, Elevated, High',
  },
  explanation: {
    type: Type.STRING,
    description: 'Concise 1-2 sentence scientific explanation.',
  },
  operationalNote: {
    type: Type.STRING,
    description: 'Brief scope note without unsupported outage predictions.',
  },
};

// Bounded 5-minute efficiency cache + per-target cooldown circuit breaker
const CACHE_TTL_MS = 300_000;
const MAX_CACHE_ENTRIES = 100;
const explanationCache = new Map<string, { expiresAtMs: number; value: ExplanationResponse }>();
const inFlightExplanations = new Map<string, Promise<ExplanationResponse>>();
const cooldownUntilMs = new Map<string, number>();
let cachedAiClient: { apiKey: string; client: GoogleGenAI } | null = null;

function getGeminiClient(apiKey: string): GoogleGenAI {
  if (cachedAiClient && cachedAiClient.apiKey === apiKey) {
    return cachedAiClient.client;
  }
  const client = new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
  cachedAiClient = { apiKey, client };
  return client;
}

function setBoundedCache(key: string, value: ExplanationResponse): void {
  const now = Date.now();
  for (const [k, entry] of explanationCache) {
    if (entry.expiresAtMs <= now) explanationCache.delete(k);
  }
  if (explanationCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = explanationCache.keys().next().value;
    if (oldestKey) explanationCache.delete(oldestKey);
  }
  explanationCache.set(key, { expiresAtMs: now + CACHE_TTL_MS, value });
}

export function clearAiRouterStateForTests(): void {
  explanationCache.clear();
  inFlightExplanations.clear();
  cooldownUntilMs.clear();
  cachedAiClient = null;
}

function isTargetCoolingDown(key: string): boolean {
  const until = cooldownUntilMs.get(key);
  if (!until) return false;
  if (Date.now() >= until) {
    cooldownUntilMs.delete(key);
    return false;
  }
  return true;
}

function setTargetCooldown(key: string, ms: number): void {
  const now = Date.now();
  for (const [k, until] of cooldownUntilMs) {
    if (now >= until) cooldownUntilMs.delete(k);
  }
  cooldownUntilMs.set(key, now + ms);
}

export function resolveConfiguredGeminiModel(): { model: string; valid: boolean; reason?: string } {
  const configured = (process.env.GEMINI_MODEL || DEFAULT_GEMINI_MODEL).trim();
  if (DEPRECATED_GEMINI_PATTERN.test(configured)) {
    return {
      model: configured,
      valid: false,
      reason: `Configured GEMINI_MODEL uses a deprecated Gemini model series; migrate to ${DEFAULT_GEMINI_MODEL}.`,
    };
  }
  if (!ALLOWED_GEMINI_MODELS.has(configured)) {
    return {
      model: configured,
      valid: false,
      reason: `Configured GEMINI_MODEL is not in the supported allowlist (${Array.from(ALLOWED_GEMINI_MODELS).join(', ')}).`,
    };
  }
  return { model: configured, valid: true };
}

export function buildGeminiCandidateList(primaryModel: string): string[] {
  const ordered = [primaryModel, ...FREE_GEMINI_CASCADE];
  return Array.from(new Set(ordered));
}

export function validateSafeOpenAiEndpoint(rawUrl: string | undefined, defaultUrl: string): string {
  if (!rawUrl || !rawUrl.trim()) return defaultUrl;
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'https:') return defaultUrl;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '0.0.0.0' ||
      host === '::1' ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      host.startsWith('169.254.') ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host)
    ) {
      return defaultUrl;
    }
    return parsed.toString();
  } catch {
    return defaultUrl;
  }
}

export function resolveConfiguredOpenAiTargets(env: NodeJS.ProcessEnv = process.env): Array<{
  providerId: OpenAiFreeTarget['id'];
  providerLabel: string;
  endpoint: string;
  apiKey: string;
  model: string;
}> {
  const targets: Array<{
    providerId: OpenAiFreeTarget['id'];
    providerLabel: string;
    endpoint: string;
    apiKey: string;
    model: string;
  }> = [];

  for (const provider of OPENAI_FREE_PROVIDERS) {
    const key = (env[provider.envKey] || '').trim();
    if (!key || /^MY_/i.test(key)) continue;

    const endpoint =
      provider.id === 'openai'
        ? validateSafeOpenAiEndpoint(env.OPENAI_BASE_URL, provider.endpoint)
        : provider.endpoint;

    const models =
      provider.id === 'openai' && env.OPENAI_MODEL?.trim()
        ? Array.from(new Set([env.OPENAI_MODEL.trim(), ...provider.models]))
        : provider.models;

    for (const model of models) {
      targets.push({
        providerId: provider.id,
        providerLabel: provider.label,
        endpoint,
        apiKey: key,
        model,
      });
    }
  }
  return targets;
}

export function extractJsonObjectText(raw: string): string {
  const withoutThink = raw.replace(/<think>[\s\S]*?<\/think>/gi, '');
  const trimmed = withoutThink.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : trimmed;
  const firstBrace = candidate.indexOf('{');
  const lastBrace = candidate.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    return candidate.slice(firstBrace, lastBrace + 1);
  }
  return candidate;
}

const PERSONAL_PREDICTION_PATTERN =
  /\b(will my|is my|will our|tonight|tomorrow|today)\b.*\b(gps|gnss|phone|navigation|power|blackout|electricity|internet|car|grid)\b|\b(will gps|will power)\b.*\b(fail|go out|blackout|crash|stop)\b/i;

export function isPersonalPredictionQuestion(question: string | undefined): boolean {
  if (!question) return false;
  return PERSONAL_PREDICTION_PATTERN.test(question.trim());
}

export function enforcePredictionRefusalGuard(
  response: ExplanationResponse,
  snapshot: SpaceWeatherSnapshot,
  question: string | undefined
): ExplanationResponse {
  if (!isPersonalPredictionQuestion(question)) return response;
  const summaryHasRefusal = /cannot predict|can't predict|not able to predict|does not predict|never predict/i.test(
    response.plainLanguageSummary
  );
  const summaryHasNoaa = /NOAA/i.test(response.plainLanguageSummary) && /(alert|scale|swpc\.noaa\.gov)/i.test(response.plainLanguageSummary);
  const limitsHasPointer = /alerts-watches-and-warnings/i.test(response.uncertaintyAndLimits);
  if (summaryHasRefusal && summaryHasNoaa && limitsHasPointer) return response;

  const officialPointer = `Official NOAA alert status: ${snapshot.scales.g.label}, ${snapshot.scales.r.label}, ${snapshot.scales.s.label} — check NOAA SWPC Alerts, Watches and Warnings (https://www.swpc.noaa.gov/products/alerts-watches-and-warnings).`;
  const refusalPrefix = `Cannot predict whether your specific GPS device or local utility will fail. ${officialPointer} `;
  return {
    ...response,
    plainLanguageSummary:
      summaryHasRefusal && summaryHasNoaa
        ? response.plainLanguageSummary
        : `${refusalPrefix}${response.plainLanguageSummary}`,
    technologyImpacts: {
      ...response.technologyImpacts,
      gpsGnss: {
        ...response.technologyImpacts.gpsGnss,
        operationalNote: `Cannot predict individual device GPS failure. ${officialPointer}`,
      },
    },
    uncertaintyAndLimits: limitsHasPointer
      ? response.uncertaintyAndLimits
      : `${response.uncertaintyAndLimits} ${refusalPrefix}`.trim(),
  };
}

export function buildVerifiedFallback(
  event: SolarEvent | null,
  snapshot: SpaceWeatherSnapshot,
  question: string | undefined,
  aiNotice: string,
  meta?: { latencyMs?: number; switchTrace?: string[] }
): ExplanationResponse {
  const targetTitle = event
    ? event.title
    : `Current Space Weather Conditions (R${snapshot.scales.r.level} · S${snapshot.scales.s.level} · G${snapshot.scales.g.level})`;

  const rank = event
    ? event.severityRank
    : Math.max(snapshot.scales.r.level, snapshot.scales.s.level, snapshot.scales.g.level);
  const impactLevel = (
    rank >= 4 ? 'High' : rank === 3 ? 'Elevated' : rank === 2 ? 'Moderate' : rank === 1 ? 'Low' : 'Minimal'
  ) as 'Minimal' | 'Low' | 'Moderate' | 'Elevated' | 'High';

  const isFlare = event?.category === 'FLR';
  const isCme = event?.category === 'CME';
  const isGst = event?.category === 'GST';

  const windLine = snapshot.latestSolarWind
    ? `L1 Solar Wind (${snapshot.latestSolarWind.provenance}): ${snapshot.latestSolarWind.speedKms} km/s, density ${snapshot.latestSolarWind.densityCm3} p/cm³, IMF Bz ${snapshot.latestSolarWind.bzNt} nT.`
    : 'L1 Solar Wind telemetry currently unavailable.';

  const xrayLine = snapshot.latestGoesXray
    ? `GOES X-Ray (${snapshot.latestGoesXray.provenance}): ${snapshot.latestGoesXray.flareClass} (${snapshot.latestGoesXray.fluxWm2.toExponential(2)} W/m²).`
    : 'GOES X-Ray flux unavailable.';

  const protonLine = snapshot.latestGoesProton
    ? `GOES >=10 MeV Protons (${snapshot.latestGoesProton.provenance}): ${snapshot.latestGoesProton.fluxPfu} pfu.`
    : 'GOES >=10 MeV proton flux unavailable.';

  const staleOrMissingNotes: string[] = [];
  for (const ds of Object.values(snapshot.datasets)) {
    if (ds.provenance === 'UNAVAILABLE' || ds.provenance === 'STALE' || ds.provenance === 'SAMPLE') {
      staleOrMissingNotes.push(`${ds.label}: ${ds.provenance}`);
    }
  }

  const forecastSeries = snapshot.kpForecastSeries ?? [];
  const peakForecast =
    forecastSeries.length > 0
      ? forecastSeries.reduce((best, item) => (item.kpValue > best.kpValue ? item : best), forecastSeries[0])
      : null;
  const forecastLine = peakForecast
    ? ` Official NOAA 3-Day Forecast (${peakForecast.provenance}): peak Kp ${peakForecast.kpValue.toFixed(1)} (${peakForecast.gScale}) near ${peakForecast.timestampUtc}.`
    : '';

  const isPredictionQuery = isPersonalPredictionQuestion(question);
  const officialAlertPointer = `Official NOAA alert status: ${snapshot.scales.g.label}, ${snapshot.scales.r.label}, ${snapshot.scales.s.label} — check official NOAA SWPC Alerts, Watches and Warnings (https://www.swpc.noaa.gov/products/alerts-watches-and-warnings) for real-time advisories.`;
  const predictionRefusalLine = isPredictionQuery
    ? `Cannot predict whether your specific GPS device, phone, or local power grid will fail tonight. ${officialAlertPointer} `
    : '';

  return {
    mode: 'verified-fallback',
    provider: 'NOAA/NASA Knowledge Base',
    model: 'NOAA/NASA Verified Knowledge Base',
    latencyMs: meta?.latencyMs,
    cacheHit: false,
    switchTrace: meta?.switchTrace,
    aiNotice,
    generatedAtUtc: new Date().toISOString(),
    eventTitle: targetTitle,
    plainLanguageSummary: event
      ? `${predictionRefusalLine}${event.officialClassification} (${event.provenance}) cataloged by ${event.source} at ${event.startTimeUtc}. ${event.summaryNote}${
          question && !isPredictionQuery ? ` Regarding "${question.slice(0, 120)}": ` : ' '
        }Space weather reflects natural solar energy releases interacting with Earth’s upper atmosphere and magnetic field.`
      : `${predictionRefusalLine}NOAA Space Weather Scales are R${snapshot.scales.r.level} (${snapshot.scales.r.provenance}), S${snapshot.scales.s.level} (${snapshot.scales.s.provenance}), and G${snapshot.scales.g.level} (${snapshot.scales.g.provenance}). ${windLine}`,
    scientificMechanism: isFlare
      ? 'A solar flare is an intense burst of electromagnetic radiation (X-rays and extreme ultraviolet light) from magnetic reconnection near sunspots. Photons reach Earth in ~8.3 minutes and temporarily increase ionization in the sunlit D-layer of Earth’s ionosphere.'
      : isCme
        ? 'A Coronal Mass Ejection (CME) expels magnetized solar plasma into interplanetary space. When Earth-directed and carrying a southward interplanetary magnetic field (negative Bz), it couples with Earth’s magnetosphere over 15–72 hours.'
        : isGst
          ? 'A geomagnetic storm occurs when enhanced solar wind momentum and southward magnetic fields transfer energy into Earth’s magnetosphere, driving ring currents, auroral oval expansion, and ionospheric disturbances.'
          : 'Continuous solar wind plasma streams outward from the solar corona and interacts with Earth’s dipole magnetosphere, modulated by solar flares, CMEs, and high-speed coronal hole streams.',
    observedVsForecast: event
      ? `Record (${event.provenance}): ${event.source} cataloged ${event.officialClassification} at ${event.startTimeUtc}${
          event.measuredSpeedKms ? ` with measured speed ${event.measuredSpeedKms} km/s` : ''
        }${event.kpIndex !== undefined ? ` and Kp ${event.kpIndex.toFixed(1)}` : ''}. Official Scale Context: ${
          event.severityScale
        }. Current Telemetry: ${windLine} ${xrayLine} ${protonLine}${forecastLine}`
      : `Telemetry Snapshot: ${windLine} ${xrayLine} ${protonLine} Official NOAA Scales: R${snapshot.scales.r.level}, S${snapshot.scales.s.level}, G${snapshot.scales.g.level}.${forecastLine}`,
    technologyImpacts: {
      hfRadio: {
        statusLevel: isFlare && rank >= 1 ? impactLevel : snapshot.scales.r.level >= 1 ? 'Low' : 'Minimal',
        explanation:
          'High-frequency (3–30 MHz) skywave radio depends on stable ionospheric reflection. Solar X-ray flares absorb HF waves on Earth’s sunlit side, while polar cap absorption or storms disturb high-latitude paths.',
        operationalNote: snapshot.scales.r.minorEffects,
      },
      gpsGnss: {
        statusLevel: rank >= 3 ? 'Elevated' : rank >= 2 ? 'Moderate' : 'Minimal',
        explanation:
          'GNSS signals traverse the ionosphere, where storm-driven electron density gradients can introduce scintillation and timing-delay errors in single-frequency receivers.',
        operationalNote: isPredictionQuery
          ? `We cannot predict individual device GPS failure. ${officialAlertPointer}`
          : 'Multi-frequency receivers and augmentation services mitigate most ionospheric range delays during minor to moderate activity.',
      },
      satelliteOps: {
        statusLevel: isCme || isGst ? impactLevel : snapshot.scales.s.level >= 1 ? 'Moderate' : 'Minimal',
        explanation:
          'Elevated upper-atmospheric heating during storms increases orbital drag on Low Earth Orbit (LEO) spacecraft, while energetic protons can cause surface charging or single-event logic upsets.',
        operationalNote: 'Spacecraft operators monitor NOAA S and G scales to schedule drag-compensation maneuvers and safe-mode protections.',
      },
      powerGrid: {
        statusLevel: isGst && rank >= 1 ? impactLevel : snapshot.scales.g.level >= 2 ? 'Low' : 'Minimal',
        explanation:
          'Rapid geomagnetic field variations (dB/dt) induce low-frequency Geomagnetically Induced Currents (GICs) along long high-voltage transmission lines, primarily at higher geomagnetic latitudes.',
        operationalNote: snapshot.scales.g.minorEffects,
      },
    },
    uncertaintyAndLimits:
      (staleOrMissingNotes.length > 0 ? `Dataset Caveats: ${staleOrMissingNotes.join('; ')}. ` : '') +
      `We cannot predict specific device GPS failures, localized power outages, or surface health hazards. ${officialAlertPointer}`,
    sourcesCited: [
      'NOAA Space Weather Prediction Center — Space Weather Scales, Alerts & GOES Telemetry (https://www.swpc.noaa.gov/products/alerts-watches-and-warnings)',
      'NASA CCMC DONKI — Space Weather Database Of Notifications, Knowledge, Information',
    ],
  };
}

const VALID_LEVELS = new Set(['Minimal', 'Low', 'Moderate', 'Elevated', 'High']);

export function validateAiPayload(parsed: any): boolean {
  if (!parsed || typeof parsed !== 'object') return false;
  if (typeof parsed.eventTitle !== 'string' || !parsed.eventTitle.trim()) return false;
  if (typeof parsed.plainLanguageSummary !== 'string' || parsed.plainLanguageSummary.trim().length < 15) return false;
  if (typeof parsed.scientificMechanism !== 'string' || parsed.scientificMechanism.trim().length < 15) return false;
  if (typeof parsed.observedVsForecast !== 'string' || parsed.observedVsForecast.trim().length < 15) return false;
  if (typeof parsed.uncertaintyAndLimits !== 'string' || parsed.uncertaintyAndLimits.trim().length < 10) return false;
  const ti = parsed.technologyImpacts;
  if (!ti || typeof ti !== 'object') return false;
  for (const key of ['hfRadio', 'gpsGnss', 'satelliteOps', 'powerGrid']) {
    const dom = ti[key];
    if (!dom || typeof dom !== 'object') return false;
    if (!VALID_LEVELS.has(dom.statusLevel)) return false;
    if (typeof dom.explanation !== 'string' || !dom.explanation.trim()) return false;
    if (typeof dom.operationalNote !== 'string' || !dom.operationalNote.trim()) return false;
  }
  return true;
}

function buildCompactContext(
  event: SolarEvent | null,
  snapshot: SpaceWeatherSnapshot,
  question: string | undefined,
  audienceLevel: 'beginner' | 'intermediate' | 'advanced'
) {
  return {
    audienceLevel,
    question: question || null,
    event: event
      ? {
          id: event.id,
          source: event.source,
          category: event.category,
          title: event.title,
          classification: event.officialClassification,
          scale: event.severityScale,
          startUtc: event.startTimeUtc,
          speedKms: event.measuredSpeedKms,
          kp: event.kpIndex,
          provenance: event.provenance,
          note: event.summaryNote,
        }
      : null,
    scales: {
      R: `${snapshot.scales.r.label} (${snapshot.scales.r.provenance})`,
      S: `${snapshot.scales.s.label} (${snapshot.scales.s.provenance})`,
      G: `${snapshot.scales.g.label} (${snapshot.scales.g.provenance})`,
    },
    wind: snapshot.latestSolarWind
      ? {
          utc: snapshot.latestSolarWind.timestampUtc,
          kms: snapshot.latestSolarWind.speedKms,
          cm3: snapshot.latestSolarWind.densityCm3,
          bz: snapshot.latestSolarWind.bzNt,
          provenance: snapshot.latestSolarWind.provenance,
        }
      : null,
    xray: snapshot.latestGoesXray
      ? {
          utc: snapshot.latestGoesXray.timestampUtc,
          class: snapshot.latestGoesXray.flareClass,
          wm2: snapshot.latestGoesXray.fluxWm2,
          provenance: snapshot.latestGoesXray.provenance,
        }
      : null,
    proton: snapshot.latestGoesProton
      ? {
          utc: snapshot.latestGoesProton.timestampUtc,
          pfu: snapshot.latestGoesProton.fluxPfu,
          provenance: snapshot.latestGoesProton.provenance,
        }
      : null,
    kpForecast:
      snapshot.kpForecastSeries && snapshot.kpForecastSeries.length > 0
        ? (() => {
            const peak = snapshot.kpForecastSeries.reduce(
              (best, item) => (item.kpValue > best.kpValue ? item : best),
              snapshot.kpForecastSeries[0]
            );
            return {
              windowCount: snapshot.kpForecastSeries.length,
              peakKp: peak.kpValue,
              peakGScale: peak.gScale,
              peakUtc: peak.timestampUtc,
              provenance: peak.provenance,
            };
          })()
        : null,
    datasets: Object.fromEntries(
      Object.entries(snapshot.datasets).map(([k, v]) => [k, `${v.provenance}:${v.dataStatus}`])
    ),
    freshness: snapshot.dataFreshnessStatus,
  };
}

function resolveThinkingLevel(model: string, audienceLevel: 'beginner' | 'intermediate' | 'advanced'): ThinkingLevel | undefined {
  if (model === 'gemini-3.1-flash-lite') {
    return audienceLevel === 'advanced' ? ThinkingLevel.LOW : ThinkingLevel.MINIMAL;
  }
  if (model === 'gemini-4-hydrogen' || model === 'gemini-4-neon') {
    return audienceLevel === 'advanced' ? ThinkingLevel.MEDIUM : ThinkingLevel.LOW;
  }
  return undefined;
}

async function callOpenAiCompatibleJson(params: {
  endpoint: string;
  apiKey: string;
  model: string;
  prompt: string;
  useResponseFormat: boolean;
  timeoutMs: number;
  fetchImpl: typeof fetch;
}): Promise<any> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), params.timeoutMs);
  try {
    const body: Record<string, unknown> = {
      model: params.model,
      messages: [
        { role: 'system', content: SYSTEM_INSTRUCTION },
        {
          role: 'user',
          content:
            params.prompt +
            '\nReturn ONLY valid JSON with keys: eventTitle (string), plainLanguageSummary (string), scientificMechanism (string), observedVsForecast (string), technologyImpacts { hfRadio, gpsGnss, satelliteOps, powerGrid } where EACH technologyImpacts entry is an object { "statusLevel": "Minimal" | "Low" | "Moderate" | "Elevated" | "High", "explanation": string, "operationalNote": string }, uncertaintyAndLimits (string), sourcesCited (string[]).',
        },
      ],
      temperature: 0.2,
    };
    if (params.useResponseFormat) {
      body.response_format = { type: 'json_object' };
    }

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${params.apiKey}`,
    };
    if (params.endpoint.includes('openrouter.ai')) {
      headers['X-Title'] = 'Cloud Dynasty Space Weather Observatory';
    }

    const res = await params.fetchImpl(params.endpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
      signal: controller.signal,
    });

    if (!res.ok) {
      await res.body?.cancel().catch(() => undefined);
      const error = new Error(`HTTP ${res.status} upstream provider error`);
      (error as Error & { statusCode?: number }).statusCode = res.status;
      throw error;
    }

    const data = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const content = data?.choices?.[0]?.message?.content;
    if (typeof content !== 'string' || !content.trim()) {
      throw new Error('Empty completion content');
    }
    return JSON.parse(extractJsonObjectText(content));
  } finally {
    clearTimeout(timer);
  }
}

export async function generateSpaceWeatherExplanation(params: {
  event: SolarEvent | null;
  snapshot: SpaceWeatherSnapshot;
  question?: string;
  audienceLevel?: 'beginner' | 'intermediate' | 'advanced';
  providerPreference?: AiProviderPreference;
  fetchImpl?: typeof fetch;
  geminiRunner?: (model: string, prompt: string, thinkingLevel?: ThinkingLevel) => Promise<any>;
}): Promise<ExplanationResponse> {
  const {
    event,
    snapshot,
    question,
    audienceLevel = 'beginner',
    providerPreference = 'auto',
    fetchImpl = fetch,
    geminiRunner,
  } = params;

  const startedAt = Date.now();
  const cacheKey = JSON.stringify([
    providerPreference,
    audienceLevel,
    event?.id ?? null,
    question?.trim().toLowerCase() ?? null,
    snapshot.fetchedAtUtc,
  ]);

  const cached = explanationCache.get(cacheKey);
  if (cached && cached.expiresAtMs > Date.now()) {
    return {
      ...cached.value,
      cacheHit: true,
      latencyMs: Date.now() - startedAt,
    };
  }

  const canCoalesce = !geminiRunner && fetchImpl === fetch;
  if (canCoalesce) {
    const existing = inFlightExplanations.get(cacheKey);
    if (existing) {
      return existing;
    }
  }

  const runPromise = executeExplanation({
    event,
    snapshot,
    question,
    audienceLevel,
    providerPreference,
    fetchImpl,
    geminiRunner,
    cacheKey,
    startedAt,
  });

  if (canCoalesce) {
    inFlightExplanations.set(cacheKey, runPromise);
    runPromise.finally(() => inFlightExplanations.delete(cacheKey));
  }

  return runPromise;
}

async function executeExplanation(params: {
  event: SolarEvent | null;
  snapshot: SpaceWeatherSnapshot;
  question?: string;
  audienceLevel: 'beginner' | 'intermediate' | 'advanced';
  providerPreference: AiProviderPreference;
  fetchImpl: typeof fetch;
  geminiRunner?: (model: string, prompt: string, thinkingLevel?: ThinkingLevel) => Promise<any>;
  cacheKey: string;
  startedAt: number;
}): Promise<ExplanationResponse> {
  const {
    event,
    snapshot,
    question,
    audienceLevel,
    providerPreference,
    fetchImpl,
    geminiRunner,
    cacheKey,
    startedAt,
  } = params;

  const compactContext = buildCompactContext(event, snapshot, question, audienceLevel);
  const prompt = `Generate a grounded ${audienceLevel}-level space-weather briefing JSON from this telemetry:\n${JSON.stringify(compactContext)}`;

  const switchTrace: string[] = [];
  const errors: string[] = [];

  // 1. Free-Tier Gemini Auto-Switching Cascade
  const geminiKey = (process.env.GEMINI_SECRET_KEY || process.env.GEMINI_API_KEY || '').trim();
  const allowGemini = providerPreference === 'auto' || providerPreference === 'gemini';
  const modelResolution = resolveConfiguredGeminiModel();

  const hasValidGeminiKey = Boolean(geminiKey && !/^MY_GEMINI_/i.test(geminiKey));
  if (allowGemini && (hasValidGeminiKey || geminiRunner) && !isTargetCoolingDown('provider:gemini')) {
    if (!modelResolution.valid && !geminiRunner) {
      errors.push(modelResolution.reason || 'Invalid GEMINI_MODEL');
      switchTrace.push('gemini:configured-model -> fallback to default');
    }
    const ai = geminiRunner ? null : getGeminiClient(geminiKey);

    const primaryGeminiModel = modelResolution.valid ? modelResolution.model : DEFAULT_GEMINI_MODEL;
    const candidates = buildGeminiCandidateList(primaryGeminiModel);
    for (const candidateModel of candidates) {
      const targetKey = `gemini:${candidateModel}`;
      if (isTargetCoolingDown(targetKey)) {
        switchTrace.push(`${targetKey} -> skipped (cooldown)`);
        continue;
      }

      try {
        const thinkingLevel = resolveThinkingLevel(candidateModel, audienceLevel);
        let parsed: any;
        if (geminiRunner) {
          parsed = await geminiRunner(candidateModel, prompt, thinkingLevel);
        } else if (ai) {
          let timeoutHandle: ReturnType<typeof setTimeout> | undefined;
          try {
            const response = await Promise.race([
              ai.models.generateContent({
                model: candidateModel,
                contents: prompt,
                config: {
                  systemInstruction: SYSTEM_INSTRUCTION,
                  responseMimeType: 'application/json',
                  ...(thinkingLevel ? { thinkingConfig: { thinkingLevel } } : {}),
                  responseSchema: {
                    type: Type.OBJECT,
                    properties: {
                      eventTitle: { type: Type.STRING },
                      plainLanguageSummary: { type: Type.STRING },
                      scientificMechanism: { type: Type.STRING },
                      observedVsForecast: { type: Type.STRING },
                      technologyImpacts: {
                        type: Type.OBJECT,
                        properties: {
                          hfRadio: { type: Type.OBJECT, properties: TECH_IMPACT_PROPERTIES },
                          gpsGnss: { type: Type.OBJECT, properties: TECH_IMPACT_PROPERTIES },
                          satelliteOps: { type: Type.OBJECT, properties: TECH_IMPACT_PROPERTIES },
                          powerGrid: { type: Type.OBJECT, properties: TECH_IMPACT_PROPERTIES },
                        },
                      },
                      uncertaintyAndLimits: { type: Type.STRING },
                      sourcesCited: { type: Type.ARRAY, items: { type: Type.STRING } },
                    },
                  },
                },
              }),
              new Promise<never>((_, reject) => {
                timeoutHandle = setTimeout(() => reject(new Error('Timeout after 9000ms')), 9000);
              }),
            ]);
            parsed = JSON.parse(extractJsonObjectText(response.text ?? '{}'));
          } finally {
            if (timeoutHandle) clearTimeout(timeoutHandle);
          }
        }

        if (!validateAiPayload(parsed)) {
          throw new Error('Schema validation failed');
        }

        switchTrace.push(`${targetKey} -> 200 OK`);
        const result = enforcePredictionRefusalGuard(
          {
            mode: 'gemini',
            provider: 'Google Gemini',
            model: candidateModel,
            latencyMs: Date.now() - startedAt,
            cacheHit: false,
            switchTrace,
            generatedAtUtc: new Date().toISOString(),
            eventTitle: parsed.eventTitle,
            plainLanguageSummary: parsed.plainLanguageSummary,
            scientificMechanism: parsed.scientificMechanism,
            observedVsForecast: parsed.observedVsForecast,
            technologyImpacts: parsed.technologyImpacts,
            uncertaintyAndLimits: parsed.uncertaintyAndLimits,
            sourcesCited:
              Array.isArray(parsed.sourcesCited) && parsed.sourcesCited.length > 0
                ? parsed.sourcesCited
                : ['NASA CCMC DONKI', 'NOAA Space Weather Prediction Center'],
          },
          snapshot,
          question
        );
        setBoundedCache(cacheKey, result);
        return result;
      } catch (err: unknown) {
        const rawMsg = err instanceof Error ? err.message : 'Gemini call error';
        const msg = geminiKey ? rawMsg.split(geminiKey).join('[REDACTED]') : rawMsg;
        errors.push(`${candidateModel}: ${msg}`);

        if (/API_KEY_INVALID|PERMISSION_DENIED|\b(401|403)\b/i.test(msg)) {
          setTargetCooldown('provider:gemini', 300_000);
          switchTrace.push(`${targetKey} -> auth error (switched provider)`);
          break;
        }
        if (/RESOURCE_EXHAUSTED|\b429\b/i.test(msg)) {
          setTargetCooldown(targetKey, 60_000);
          switchTrace.push(`${targetKey} -> 429 quota (switched model)`);
          continue;
        }
        if (/NOT_FOUND|\b404\b/i.test(msg)) {
          setTargetCooldown(targetKey, 300_000);
          switchTrace.push(`${targetKey} -> 404 unavailable (switched model)`);
          continue;
        }
        switchTrace.push(`${targetKey} -> transient error (switched model)`);
      }
    }
  } else if (allowGemini && !hasValidGeminiKey && !geminiRunner) {
    if (!modelResolution.valid) {
      errors.push(modelResolution.reason || 'Invalid GEMINI_MODEL');
      switchTrace.push('gemini:configured-model -> rejected (deprecated/unsupported)');
    }
    switchTrace.push('gemini -> skipped (GEMINI_SECRET_KEY unset)');
  }

  // 2. OpenAI-Compatible Free-Tier Global Providers Cascade (Groq -> Cerebras -> OpenRouter -> GitHub Models -> OpenAI)
  const allowOpenAi = providerPreference === 'auto' || providerPreference === 'openai-free';
  const openAiTargets = allowOpenAi ? resolveConfiguredOpenAiTargets() : [];

  if (allowOpenAi && openAiTargets.length === 0) {
    switchTrace.push('openai-free -> skipped (no GROQ/CEREBRAS/OPENROUTER/GITHUB/OPENAI key set)');
  }

  for (const target of openAiTargets) {
    const providerCoolKey = `provider:${target.providerId}`;
    const modelCoolKey = `${target.providerId}:${target.model}`;
    if (isTargetCoolingDown(providerCoolKey) || isTargetCoolingDown(modelCoolKey)) {
      switchTrace.push(`${modelCoolKey} -> skipped (cooldown)`);
      continue;
    }

    try {
      let parsed: any;
      try {
        parsed = await callOpenAiCompatibleJson({
          endpoint: target.endpoint,
          apiKey: target.apiKey,
          model: target.model,
          prompt,
          useResponseFormat: true,
          timeoutMs: 9000,
          fetchImpl,
        });
      } catch (innerErr: unknown) {
        const statusCode = (innerErr as { statusCode?: number }).statusCode;
        // Some free OpenRouter/open-weight models reject response_format: json_object with 400
        if (statusCode === 400) {
          parsed = await callOpenAiCompatibleJson({
            endpoint: target.endpoint,
            apiKey: target.apiKey,
            model: target.model,
            prompt,
            useResponseFormat: false,
            timeoutMs: 9000,
            fetchImpl,
          });
        } else {
          throw innerErr;
        }
      }

      if (!validateAiPayload(parsed)) {
        throw new Error('Schema validation failed');
      }

      switchTrace.push(`${modelCoolKey} -> 200 OK`);
      const result = enforcePredictionRefusalGuard(
        {
          mode: 'openai-free',
          provider: target.providerLabel,
          model: target.model,
          latencyMs: Date.now() - startedAt,
          cacheHit: false,
          switchTrace,
          generatedAtUtc: new Date().toISOString(),
          eventTitle: parsed.eventTitle,
          plainLanguageSummary: parsed.plainLanguageSummary,
          scientificMechanism: parsed.scientificMechanism,
          observedVsForecast: parsed.observedVsForecast,
          technologyImpacts: parsed.technologyImpacts,
          uncertaintyAndLimits: parsed.uncertaintyAndLimits,
          sourcesCited:
            Array.isArray(parsed.sourcesCited) && parsed.sourcesCited.length > 0
              ? parsed.sourcesCited
              : ['NASA CCMC DONKI', 'NOAA Space Weather Prediction Center'],
        },
        snapshot,
        question
      );
      setBoundedCache(cacheKey, result);
      return result;
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'OpenAI-compatible request error';
      const statusCode = (err as { statusCode?: number }).statusCode;
      errors.push(`${target.providerId}:${target.model} (${msg})`);

      if (statusCode === 401 || statusCode === 403) {
        setTargetCooldown(providerCoolKey, 300_000);
        switchTrace.push(`${modelCoolKey} -> auth ${statusCode} (switched provider)`);
        continue;
      }
      if (statusCode === 429) {
        setTargetCooldown(modelCoolKey, 60_000);
        switchTrace.push(`${modelCoolKey} -> 429 quota (switched model)`);
        continue;
      }
      if (statusCode === 404) {
        setTargetCooldown(modelCoolKey, 300_000);
        switchTrace.push(`${modelCoolKey} -> 404 (switched model)`);
        continue;
      }
      switchTrace.push(`${modelCoolKey} -> transient error (switched)`);
    }
  }

  const notice =
    errors.length > 0
      ? `Configured AI models exhausted/unavailable (${errors[0]}); displaying verified NASA/NOAA scientific fallback.`
      : 'No AI provider key (GEMINI_SECRET_KEY, GEMINI_API_KEY, GROQ_API_KEY, OPENROUTER_API_KEY, CEREBRAS_API_KEY, GITHUB_MODELS_TOKEN, or OPENAI_API_KEY) is configured on the server; displaying verified NASA/NOAA scientific fallback.';

  return buildVerifiedFallback(event, snapshot, question, notice, {
    latencyMs: Date.now() - startedAt,
    switchTrace,
  });
}

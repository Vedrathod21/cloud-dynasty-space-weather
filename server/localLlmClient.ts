/**
 * CLOUD DYNASTY — Local open-weight LLM client (Ollama / LM Studio / llama.cpp
 * / vLLM via the OpenAI-compatible /v1/chat/completions API).
 *
 * Safety: only loopback hosts are allowed unless the operator explicitly lists
 * hosts in LOCAL_LLM_ALLOWED_HOSTS (SSRF guard). No API key is required.
 */

export const DEFAULT_LOCAL_BASE_URL = 'http://127.0.0.1:11434/v1';

export interface LocalLlmConfig {
  baseUrl: string;
  model: string;
  timeoutMs: number;
}

export interface LocalBriefing {
  eventTitle: string;
  plainLanguageSummary: string;
  scientificMechanism: string;
  observedVsForecast: string;
  technologyImpacts: { hfRadio: string; gpsGnss: string; satelliteOps: string; powerGrid: string };
  uncertaintyAndLimits: string;
  sourcesCited: string[];
}

export interface LocalExplainResult {
  mode: 'local-open-weight';
  provider: string;
  model: string;
  latencyMs: number;
  briefing: LocalBriefing;
  disclaimer: string;
}

const LOOPBACK = new Set(['127.0.0.1', 'localhost', '::1', '[::1]']);

export function resolveLocalConfig(env: NodeJS.ProcessEnv = process.env): LocalLlmConfig | null {
  const model = (env.LOCAL_LLM_MODEL || '').trim();
  if (!model) return null; // feature is opt-in: no model configured -> disabled
  const baseUrl = validateLocalEndpoint(env.LOCAL_LLM_BASE_URL || DEFAULT_LOCAL_BASE_URL, env.LOCAL_LLM_ALLOWED_HOSTS);
  const timeoutMs = Math.min(Math.max(Number(env.LOCAL_LLM_TIMEOUT_MS) || 60_000, 2_000), 300_000);
  return { baseUrl, model, timeoutMs };
}

export function validateLocalEndpoint(raw: string, allowedHostsCsv?: string): string {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    throw new Error('LOCAL_LLM_BASE_URL is not a valid URL');
  }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') throw new Error('LOCAL_LLM_BASE_URL must be http(s)');
  if (u.username || u.password) throw new Error('LOCAL_LLM_BASE_URL must not embed credentials');
  const allowed = new Set((allowedHostsCsv || '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean));
  const host = u.hostname.toLowerCase();
  if (!LOOPBACK.has(host) && !allowed.has(host)) {
    throw new Error(`Host "${host}" is not loopback and not listed in LOCAL_LLM_ALLOWED_HOSTS`);
  }
  return u.toString().replace(/\/+$/, '');
}

export function extractJson(raw: string): unknown {
  // Reasoning models (e.g. Qwen3) may prepend <think>...</think>; drop it so stray braces cannot confuse parsing.
  const trimmed = raw.replace(/<think>[\s\S]*?<\/think>/gi, '').trim().replace(/^```(?:json)?/i, '').replace(/```$/, '').trim();
  const start = trimmed.indexOf('{');
  const end = trimmed.lastIndexOf('}');
  if (start < 0 || end <= start) throw new Error('No JSON object in model output');
  return JSON.parse(trimmed.slice(start, end + 1));
}

const str = (v: unknown) => typeof v === 'string' && v.trim().length > 0;

export function validateBriefing(p: any): p is LocalBriefing {
  return Boolean(
    p && str(p.eventTitle) && str(p.plainLanguageSummary) && str(p.scientificMechanism) && str(p.observedVsForecast) &&
      str(p.uncertaintyAndLimits) && p.technologyImpacts && ['hfRadio', 'gpsGnss', 'satelliteOps', 'powerGrid'].every((k) => str(p.technologyImpacts[k])) &&
      Array.isArray(p.sourcesCited) && p.sourcesCited.length > 0 && p.sourcesCited.every((s: unknown) => typeof s === 'string')
  );
}

/**
 * Cheap grounding guard: every "Kp <number>" the model writes must be within
 * 0.5 of a Kp value present in the telemetry we supplied. Catches the most
 * common hallucination (invented storm strength) without a second model.
 */
export function kpClaimsAreGrounded(briefing: LocalBriefing, allowedKp: number[]): boolean {
  const text = JSON.stringify(briefing);
  const claims = [...text.matchAll(/\bKp\s*(?:index\s*)?(?:of|=|:)?\s*(\d(?:\.\d+)?)/gi)].map((m) => Number(m[1]));
  return claims.every((c) => allowedKp.some((k) => Math.abs(k - c) <= 0.5));
}

const SYSTEM =
  'You are the Cloud Dynasty space-weather explainer. Use ONLY the telemetry JSON provided. ' +
  'Never invent numbers, never predict beyond the provided data, state uncertainty. Reply with JSON only.';

export async function generateLocalExplanation(params: {
  config: LocalLlmConfig;
  telemetry: unknown;
  allowedKp: number[];
  audienceLevel?: 'beginner' | 'intermediate' | 'advanced';
  fetchImpl?: typeof fetch;
}): Promise<LocalExplainResult> {
  const { config, telemetry, allowedKp, audienceLevel = 'beginner', fetchImpl = fetch } = params;
  const started = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), config.timeoutMs);
  try {
    const res = await fetchImpl(`${config.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        model: config.model,
        temperature: 0.2,
        stream: false,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: SYSTEM },
          {
            role: 'user',
            content:
              `Audience: ${audienceLevel}. Telemetry:\n${JSON.stringify(telemetry)}\n` +
              'Return ONLY JSON with keys: eventTitle, plainLanguageSummary, scientificMechanism, observedVsForecast, ' +
              'technologyImpacts{hfRadio,gpsGnss,satelliteOps,powerGrid}, uncertaintyAndLimits, sourcesCited[].',
          },
        ],
      }),
    });
    if (!res.ok) throw new Error(`Local LLM HTTP ${res.status}`);
    const body: any = await res.json();
    const content = body?.choices?.[0]?.message?.content;
    if (typeof content !== 'string') throw new Error('Local LLM returned no content');
    const parsed = extractJson(content);
    if (!validateBriefing(parsed)) throw new Error('Local LLM JSON failed schema validation');
    if (!kpClaimsAreGrounded(parsed, allowedKp)) throw new Error('Local LLM cited a Kp value not present in telemetry');
    return {
      mode: 'local-open-weight',
      provider: 'Local OpenAI-compatible runtime',
      model: config.model,
      latencyMs: Date.now() - started,
      briefing: parsed,
      disclaimer: 'AI narration of NOAA/NASA telemetry. Numbers come from the deterministic engine; not an official forecast.',
    };
  } finally {
    clearTimeout(timer);
  }
}

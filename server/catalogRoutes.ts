/**
 * CLOUD DYNASTY — Catalog / model / aurora / local-LLM routes.
 * Written against a minimal structural Express type so it can be tested
 * with a fake app, and mounted from server.ts with one call.
 */
import { buildCatalogReport, loadApiLibrary, relevantEntries, type CatalogReport } from './apiCatalog.js';
import { listModels, recommendModel, estimateMemoryGb, type ModelTask } from './modelRegistry.js';
import { computeAuroraConditions, validateCoordinates } from './auroraConditions.js';
import { generateLocalExplanation, resolveLocalConfig } from './localLlmClient.js';

type Handler = (req: any, res: any, next?: any) => unknown;
export interface MinimalApp {
  get(path: string, ...handlers: Handler[]): unknown;
  post(path: string, ...handlers: Handler[]): unknown;
}

export interface CatalogDeps {
  getSnapshot: () => Promise<any>;
  limiter?: Handler;
  readLimiter?: Handler;
  fetchImpl?: typeof fetch;
  env?: NodeJS.ProcessEnv;
  libraryPath?: string;
  openMeteoUrl?: string;
}

const TASKS: ModelTask[] = ['explain', 'embed', 'vision', 'speech-to-text', 'text-to-speech', 'code'];

export function latestKp(snapshot: any): { kp: number; provenance: string } | null {
  const series = Array.isArray(snapshot?.kpSeries) ? snapshot.kpSeries : [];
  for (let i = series.length - 1; i >= 0; i -= 1) {
    const s = series[i];
    if (s && typeof s.kpValue === 'number' && s.status !== 'Sample' && s.status !== 'Simulated') {
      return { kp: s.kpValue, provenance: `NOAA SWPC (${s.status})` };
    }
  }
  return null;
}

export function registerCatalogRoutes(app: MinimalApp, deps: CatalogDeps): void {
  const env = deps.env ?? process.env;
  let cachedCatalogPayload: { summary: Omit<CatalogReport, 'entries'>; relevant: ReturnType<typeof relevantEntries> } | null = null;
  const getCatalogPayload = () => {
    if (!cachedCatalogPayload) {
      const r = buildCatalogReport(loadApiLibrary(deps.libraryPath));
      const { entries: _all, ...summary } = r;
      cachedCatalogPayload = { summary, relevant: relevantEntries(r) };
    }
    return cachedCatalogPayload;
  };
  const limit: Handler = deps.limiter ?? ((_req, _res, next) => next && next());
  const readLimit: Handler = deps.readLimiter ?? limit;

  app.get('/api/models', readLimit, (req, res) => {
    const rawTask = req.query?.task;
    if (rawTask !== undefined && !TASKS.includes(rawTask as ModelTask)) {
      return res.status(400).json({ error: `Unsupported task filter. Allowed values: ${TASKS.join(', ')}` });
    }
    const task = rawTask ? (rawTask as ModelTask) : undefined;
    const hasGpu = req.query?.hasGpu === 'true';
    const rawMem = req.query?.memoryGb;
    const parsedMem = rawMem !== undefined ? Number(rawMem) : 8;
    if (!Number.isFinite(parsedMem) || parsedMem <= 0) {
      return res.status(400).json({ error: 'memoryGb must be a positive finite number.' });
    }
    const memoryGb = Math.min(Math.max(parsedMem, 1), 1024);
    const models = listModels({ task, includeUnverified: req.query?.includeUnverified === 'true' });
    return res.json({
      count: listModels({ task }).length,
      models: models.map((m) => ({ ...m, estMemoryGb: estimateMemoryGb(m.paramsB) })),
      recommendation: recommendModel(task ?? 'explain', { hasGpu, memoryGb }),
      localRuntimeConfigured: resolveLocalConfigSafe(env) !== null,
      note: 'No benchmark figures are bundled. Measure latency on your own host.',
    });
  });

  app.get('/api/api-catalog', readLimit, (_req, res) => {
    try {
      res.json(getCatalogPayload());
    } catch (err) {
      console.error('API catalog error:', err);
      res.status(500).json({ error: 'API catalog is temporarily unavailable.' });
    }
  });

  app.get('/api/aurora', limit, async (req, res) => {
    try {
      const { lat, lon } = validateCoordinates(req.query?.lat, req.query?.lon);
      const kp = latestKp(await deps.getSnapshot());
      if (!kp) return res.status(503).json({ error: 'No observed Kp available' });
      res.json(await computeAuroraConditions({ lat, lon, kp: kp.kp, kpProvenance: kp.provenance, fetchImpl: deps.fetchImpl, openMeteoUrl: deps.openMeteoUrl }));
    } catch (err) {
      if (err instanceof RangeError) return res.status(400).json({ error: err.message });
      console.error('Aurora conditions error:', err);
      res.status(500).json({ error: 'Unable to compute sky and aurora conditions.' });
    }
  });

  app.post('/api/explain-local', limit, async (req, res) => {
    const cfg = resolveLocalConfigSafe(env);
    if (!cfg) return res.status(503).json({ error: 'Local LLM not configured (set LOCAL_LLM_MODEL). Use /api/explain instead.' });
    try {
      const body = req.body ?? {};
      const audienceLevel = body.audienceLevel === 'intermediate' || body.audienceLevel === 'advanced' ? body.audienceLevel : 'beginner';
      const snapshot = await deps.getSnapshot();
      const kp = latestKp(snapshot);
      const telemetry = {
        kp: kp?.kp ?? null,
        maxKp24h: snapshot?.analytics?.maxKp24h ?? null,
        scales: { r: snapshot?.scales?.r?.level ?? null, s: snapshot?.scales?.s?.level ?? null, g: snapshot?.scales?.g?.level ?? null },
        xrayClass: snapshot?.latestGoesXray?.flareClass ?? null,
        protonPfu: snapshot?.latestGoesProton?.fluxPfu ?? null,
        freshness: snapshot?.dataFreshnessStatus ?? null,
        topEvent: snapshot?.events?.[0]?.id ?? null,
      };
      const allowedKp = [kp?.kp, snapshot?.analytics?.maxKp24h].filter((v): v is number => typeof v === 'number');
      res.json(await generateLocalExplanation({ config: cfg, telemetry, allowedKp, audienceLevel, fetchImpl: deps.fetchImpl }));
    } catch (err) {
      console.error('Local LLM explanation error:', err);
      res.status(502).json({ error: 'Local explanation service is temporarily unavailable.', fallbackEndpoint: '/api/explain' });
    }
  });
}

function resolveLocalConfigSafe(env: NodeJS.ProcessEnv) {
  try {
    return resolveLocalConfig(env);
  } catch {
    return null;
  }
}

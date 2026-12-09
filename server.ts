import express from 'express';
import path from 'node:path';
import dotenv from 'dotenv';
import { getSpaceWeatherSnapshot } from './server/spaceWeatherService.js';
import { generateSpaceWeatherExplanation } from './server/geminiExplainer.js';
import { getDeliverablePackage } from './server/packageBuilder.js';
import { closeHistoryStore, initHistoryStore, queryRecentHistory } from './server/historyStore.js';
import { evaluateSnapshotLogic } from './server/logicDesignEngine.js';
import { registerCatalogRoutes, type MinimalApp } from './server/catalogRoutes.js';

dotenv.config();

const PORT = Number(process.env.PORT) || 3000;

interface RateEntry {
  count: number;
  resetAtMs: number;
}

function createRateLimiter(maxRequests: number, windowMs: number) {
  const buckets = new Map<string, RateEntry>();
  return (req: express.Request, res: express.Response, next: express.NextFunction) => {
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    const now = Date.now();
    if (buckets.size > 1000) {
      for (const [k, v] of buckets) {
        if (now >= v.resetAtMs) buckets.delete(k);
      }
    }
    const entry = buckets.get(ip);
    if (!entry || now >= entry.resetAtMs) {
      buckets.set(ip, { count: 1, resetAtMs: now + windowMs });
      return next();
    }
    if (entry.count >= maxRequests) {
      res.setHeader('Retry-After', String(Math.ceil((entry.resetAtMs - now) / 1000)));
      return res.status(429).json({ error: 'Rate limit exceeded. Please wait before retrying.' });
    }
    entry.count += 1;
    return next();
  };
}

export async function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '256kb' }));

  // Baseline security headers (without X-Frame-Options so preview iframes work)
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  // Strict production CORS allowlist (same-origin requests always allowed)
  const allowedOrigins = new Set(
    (process.env.ALLOWED_ORIGINS || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
  );
  if (process.env.APP_URL && process.env.APP_URL !== 'MY_APP_URL') {
    allowedOrigins.add(process.env.APP_URL.trim());
  }
  if (process.env.VERCEL_URL) {
    allowedOrigins.add(`https://${process.env.VERCEL_URL.trim()}`);
  }
  if (process.env.VERCEL_PROJECT_PRODUCTION_URL) {
    allowedOrigins.add(`https://${process.env.VERCEL_PROJECT_PRODUCTION_URL.trim()}`);
  }

  app.use((req, res, next) => {
    const origin = req.headers.origin;
    const isAllowed = !origin || process.env.NODE_ENV !== 'production' || allowedOrigins.has(origin);
    if (origin && isAllowed) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    }
    if (req.method === 'OPTIONS') {
      return res.status(isAllowed ? 204 : 403).end();
    }
    return next();
  });

  // Structured non-sensitive request logging
  app.use((req, res, next) => {
    const start = Date.now();
    res.on('finish', () => {
      if (req.path.startsWith('/api/')) {
        console.log(
          JSON.stringify({
            ts: new Date().toISOString(),
            method: req.method,
            path: req.path,
            status: res.statusCode,
            durationMs: Date.now() - start,
          })
        );
      }
    });
    next();
  });

  // Initialize SQLite history store
  initHistoryStore();

  // Warm Cloud Dynasty package manifest asynchronously without blocking server/Vercel cold starts
  if (!process.env.VERCEL && process.env.NODE_ENV !== 'test') {
    void getDeliverablePackage().catch((err) => {
      console.error('Background package warm-up error:', err);
    });
  }

  const explainLimiter = createRateLimiter(20, 60_000);
  const refreshLimiter = createRateLimiter(12, 60_000);

  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'nominal',
      service: 'cloud-dynasty-space-weather-intelligence',
      runtime: process.env.NODE_ENV === 'production' ? 'production-node' : 'development',
      timestampUtc: new Date().toISOString(),
    });
  });

  app.get('/api/space-weather', (req, res, next) => {
    if (req.query.refresh === 'true') {
      return refreshLimiter(req, res, next);
    }
    return next();
  }, async (req, res) => {
    try {
      const forceRefresh = req.query.refresh === 'true';
      const snapshot = await getSpaceWeatherSnapshot(forceRefresh);
      res.json(snapshot);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Unable to fetch telemetry';
      res.status(500).json({ error: msg });
    }
  });

  app.get('/api/history', (req, res) => {
    try {
      const rawLimit = Number(req.query.limit ?? 48);
      const limit = Number.isFinite(rawLimit) ? rawLimit : 48;
      res.json(queryRecentHistory(limit));
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Unable to read historical observations';
      res.status(500).json({ error: msg });
    }
  });

  app.post('/api/explain', explainLimiter, async (req, res) => {
    try {
      const body = req.body ?? {};
      const eventId = typeof body.eventId === 'string' ? body.eventId.slice(0, 140) : undefined;
      const rawQuestion = typeof body.question === 'string' ? body.question.trim().slice(0, 400) : undefined;
      const audienceLevel =
        body.audienceLevel === 'intermediate' || body.audienceLevel === 'advanced'
          ? body.audienceLevel
          : 'beginner';
      const providerPreference =
        body.providerPreference === 'gemini' || body.providerPreference === 'openai-free'
          ? body.providerPreference
          : 'auto';

      const snapshot = await getSpaceWeatherSnapshot(false);
      const matchedEvent = eventId
        ? snapshot.events.find((e) => e.id === eventId) ?? snapshot.events[0] ?? null
        : snapshot.events[0] ?? null;

      const explanation = await generateSpaceWeatherExplanation({
        event: matchedEvent,
        snapshot,
        question: rawQuestion || undefined,
        audienceLevel,
        providerPreference,
      });

      res.json(explanation);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Explanation generation failed';
      res.status(500).json({ error: msg });
    }
  });

  // v2.1 — model registry, API catalog, aurora conditions, local open-weight explainer
  registerCatalogRoutes(app as unknown as MinimalApp, { getSnapshot: () => getSpaceWeatherSnapshot(false), limiter: explainLimiter });

  app.get('/api/logic/evaluate', async (_req, res) => {
    try {
      const snapshot = await getSpaceWeatherSnapshot(false);
      res.json(evaluateSnapshotLogic(snapshot));
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Logic evaluation failed';
      res.status(500).json({ error: msg });
    }
  });

  app.get('/api/package/manifest', async (_req, res) => {
    try {
      const { manifest } = await getDeliverablePackage();
      res.json(manifest);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Manifest unavailable';
      res.status(500).json({ error: msg });
    }
  });

  app.get('/api/package/download', async (_req, res) => {
    try {
      const { buffer, manifest } = await getDeliverablePackage();
      res.setHeader('Content-Type', 'application/zip');
      res.setHeader('Content-Disposition', `attachment; filename="${manifest.filename}"`);
      res.setHeader('Content-Length', String(buffer.length));
      res.send(buffer);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Archive download failed';
      res.status(500).json({ error: msg });
    }
  });

  app.use('/downloads', express.static(path.resolve(process.cwd(), 'public', 'downloads')));

  const NOAA_IMAGERY_ALLOWLIST: Record<string, { url: string; contentType: string }> = {
    'suvi-195': {
      url: 'https://services.swpc.noaa.gov/images/animations/suvi/primary/195/latest.png',
      contentType: 'image/png',
    },
    'suvi-304': {
      url: 'https://services.swpc.noaa.gov/images/animations/suvi/primary/304/latest.png',
      contentType: 'image/png',
    },
    'aurora-north': {
      url: 'https://services.swpc.noaa.gov/images/aurora-forecast-northern-hemisphere.jpg',
      contentType: 'image/jpeg',
    },
    'aurora-south': {
      url: 'https://services.swpc.noaa.gov/images/aurora-forecast-southern-hemisphere.jpg',
      contentType: 'image/jpeg',
    },
  };
  const IMAGERY_FRESH_TTL_MS = 5 * 60 * 1000;
  const IMAGERY_STALE_GRACE_MS = 15 * 60 * 1000;
  const imageryCache = new Map<
    string,
    { expiresAtMs: number; staleUntilMs: number; contentType: string; buf: Buffer }
  >();
  const inFlightImagery = new Map<string, Promise<{ contentType: string; buf: Buffer }>>();

  app.get('/api/noaa-imagery/:channel', async (req, res) => {
    const channel = String(req.params.channel || '');
    const target = NOAA_IMAGERY_ALLOWLIST[channel];
    if (!target) {
      return res.status(404).json({ error: 'Unknown NOAA imagery channel' });
    }
    const now = Date.now();
    const cached = imageryCache.get(channel);
    if (cached && cached.expiresAtMs > now) {
      res.setHeader('Content-Type', cached.contentType);
      res.setHeader('Cache-Control', 'public, max-age=300');
      res.setHeader('X-Imagery-Status', 'fresh-cache');
      return res.send(cached.buf);
    }

    let pending = inFlightImagery.get(channel);
    if (!pending) {
      pending = (async () => {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 7000);
        try {
          const upstream = await fetch(target.url, { signal: controller.signal });
          if (!upstream.ok) {
            throw new Error(`NOAA imagery HTTP ${upstream.status}`);
          }
          const rawCt = (upstream.headers.get('content-type') || target.contentType).split(';')[0].trim().toLowerCase();
          if (!rawCt.startsWith('image/')) {
            throw new Error(`Unexpected upstream content-type: ${rawCt}`);
          }
          const arrBuf = await upstream.arrayBuffer();
          const buf = Buffer.from(arrBuf);
          if (buf.length === 0 || buf.length > 10 * 1024 * 1024) {
            throw new Error('Invalid imagery payload size');
          }
          const fetchedNow = Date.now();
          imageryCache.set(channel, {
            expiresAtMs: fetchedNow + IMAGERY_FRESH_TTL_MS,
            staleUntilMs: fetchedNow + IMAGERY_FRESH_TTL_MS + IMAGERY_STALE_GRACE_MS,
            contentType: rawCt,
            buf,
          });
          return { contentType: rawCt, buf };
        } finally {
          clearTimeout(timer);
        }
      })().finally(() => {
        inFlightImagery.delete(channel);
      });
      inFlightImagery.set(channel, pending);
    }

    try {
      const fresh = await pending;
      res.setHeader('Content-Type', fresh.contentType);
      res.setHeader('Cache-Control', 'public, max-age=300');
      res.setHeader('X-Imagery-Status', 'live');
      return res.send(fresh.buf);
    } catch {
      if (cached && cached.staleUntilMs > Date.now()) {
        res.setHeader('Content-Type', cached.contentType);
        res.setHeader('Cache-Control', 'public, max-age=60');
        res.setHeader('X-Imagery-Status', 'stale-grace');
        return res.send(cached.buf);
      }
      return res.status(503).json({ error: 'NOAA imagery temporarily unavailable' });
    }
  });

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API route not found' });
  });

  if (process.env.NODE_ENV !== 'production' && process.env.NODE_ENV !== 'test') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else if (process.env.NODE_ENV === 'production' && !process.env.VERCEL) {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.use((err: unknown, req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (res.headersSent) return next(err);
    const syntaxErr = err as { type?: string; status?: number };
    if (syntaxErr?.type === 'entity.parse.failed' || syntaxErr?.status === 400) {
      return res.status(400).json({ error: 'Malformed JSON request body.' });
    }
    if (req.path.startsWith('/api/')) {
      return res.status(500).json({ error: 'Internal server error.' });
    }
    return next(err);
  });

  return app;
}

const isDirectExecution =
  typeof process.argv[1] === 'string' &&
  (process.argv[1].endsWith('server.ts') || process.argv[1].endsWith('server.mjs'));

if (isDirectExecution) {
  createApp().then((app) => {
    const server = app.listen(PORT, '0.0.0.0', () => {
      console.log(
        JSON.stringify({
          ts: new Date().toISOString(),
          event: 'server_started',
          port: PORT,
          env: process.env.NODE_ENV || 'development',
        })
      );
    });

    const shutdown = (signal: string) => {
      console.log(JSON.stringify({ ts: new Date().toISOString(), event: 'shutdown_initiated', signal }));
      server.close(() => {
        closeHistoryStore();
        process.exit(0);
      });
      setTimeout(() => {
        closeHistoryStore();
        process.exit(0);
      }, 5000).unref();
    };

    process.on('SIGTERM', () => shutdown('SIGTERM'));
    process.on('SIGINT', () => shutdown('SIGINT'));
  });
}

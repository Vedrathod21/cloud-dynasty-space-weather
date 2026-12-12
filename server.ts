import express from 'express';
import helmet from 'helmet';
import path from 'node:path';
import dotenv from 'dotenv';
import { getSpaceWeatherSnapshot } from './server/spaceWeatherService.js';
import { generateSpaceWeatherExplanation } from './server/geminiExplainer.js';
import { getDeliverablePackage } from './server/packageBuilder.js';
import { closeHistoryStore, initHistoryStore, queryRecentHistory } from './server/historyStore.js';
import { evaluateSnapshotLogic } from './server/logicDesignEngine.js';
import { registerCatalogRoutes, type MinimalApp } from './server/catalogRoutes.js';
import { generatePitchDeckPdfBuffer, verifyPitchDeckPin } from './server/pitchDeckPdf.js';

dotenv.config();

const PORT = Number(process.env.PORT) || 3000;

interface RateEntry {
  count: number;
  resetAtMs: number;
}

const MAX_RATE_BUCKETS = 2000;

async function incrementUpstashCounter(
  restUrl: string,
  restToken: string,
  key: string,
  windowMs: number
): Promise<{ count: number; ttlMs: number } | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 1200);
  try {
    const cleanBase = restUrl.replace(/\/+$/, '');
    const res = await fetch(`${cleanBase}/pipeline`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${restToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify([
        ['INCR', key],
        ['PTTL', key],
      ]),
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const data = (await res.json()) as Array<{ result?: number }>;
    const count = Number(data?.[0]?.result);
    let ttlMs = Number(data?.[1]?.result);
    if (!Number.isFinite(count)) return null;
    if (!Number.isFinite(ttlMs) || ttlMs < 0) {
      ttlMs = windowMs;
      await fetch(`${cleanBase}/pexpire/${encodeURIComponent(key)}/${windowMs}`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${restToken}` },
        signal: controller.signal,
      }).catch(() => undefined);
    }
    return { count, ttlMs };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export function createRateLimiter(maxRequests: number, windowMs: number, scope = 'api') {
  const buckets = new Map<string, RateEntry>();
  return async (req: express.Request, res: express.Response, next: express.NextFunction) => {
    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    const now = Date.now();
    const upstashUrl = process.env.UPSTASH_REDIS_REST_URL?.trim();
    const upstashToken = process.env.UPSTASH_REDIS_REST_TOKEN?.trim();

    if (upstashUrl && upstashToken && upstashUrl.startsWith('https://')) {
      const remoteKey = `cd:rl:${scope}:${clientIp}`;
      const remote = await incrementUpstashCounter(upstashUrl, upstashToken, remoteKey, windowMs);
      if (remote) {
        const remaining = Math.max(0, maxRequests - remote.count);
        res.setHeader('X-RateLimit-Limit', String(maxRequests));
        res.setHeader('X-RateLimit-Remaining', String(remaining));
        res.setHeader('X-RateLimit-Store', 'distributed-rest');
        if (remote.count > maxRequests) {
          res.setHeader('Retry-After', String(Math.max(1, Math.ceil(remote.ttlMs / 1000))));
          return res.status(429).json({ error: 'Rate limit exceeded. Please wait before retrying.' });
        }
        return next();
      }
    }

    if (buckets.size > MAX_RATE_BUCKETS) {
      for (const [k, v] of buckets) {
        if (now >= v.resetAtMs) buckets.delete(k);
      }
      if (buckets.size > MAX_RATE_BUCKETS) {
        const oldestKey = buckets.keys().next().value;
        if (oldestKey) buckets.delete(oldestKey);
      }
    }
    const entry = buckets.get(clientIp);
    if (!entry || now >= entry.resetAtMs) {
      buckets.set(clientIp, { count: 1, resetAtMs: now + windowMs });
      res.setHeader('X-RateLimit-Limit', String(maxRequests));
      res.setHeader('X-RateLimit-Remaining', String(Math.max(0, maxRequests - 1)));
      res.setHeader('X-RateLimit-Store', 'memory');
      return next();
    }
    if (entry.count >= maxRequests) {
      res.setHeader('X-RateLimit-Limit', String(maxRequests));
      res.setHeader('X-RateLimit-Remaining', '0');
      res.setHeader('X-RateLimit-Store', 'memory');
      res.setHeader('Retry-After', String(Math.max(1, Math.ceil((entry.resetAtMs - now) / 1000))));
      return res.status(429).json({ error: 'Rate limit exceeded. Please wait before retrying.' });
    }
    entry.count += 1;
    res.setHeader('X-RateLimit-Limit', String(maxRequests));
    res.setHeader('X-RateLimit-Remaining', String(Math.max(0, maxRequests - entry.count)));
    res.setHeader('X-RateLimit-Store', 'memory');
    return next();
  };
}

export async function createApp() {
  const app = express();
  // Trust the first proxy hop (Vercel / Cloud Run / Nginx) so req.ip reflects the caller IP, not the proxy IP
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(express.json({ limit: '256kb' }));

  const isProd = process.env.NODE_ENV === 'production';
  // Helmet baseline headers + Content Security Policy (X-Frame-Options disabled so preview iframes work)
  app.use(
    helmet({
      frameguard: false,
      crossOriginEmbedderPolicy: false,
      crossOriginResourcePolicy: { policy: 'same-site' },
      referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
      contentSecurityPolicy: {
        useDefaults: false,
        directives: {
          defaultSrc: ["'self'"],
          baseUri: ["'self'"],
          objectSrc: ["'none'"],
          scriptSrc: isProd ? ["'self'"] : ["'self'", "'unsafe-inline'"],
          styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
          fontSrc: ["'self'", 'https://fonts.gstatic.com', 'data:'],
          imgSrc: ["'self'", 'data:', 'blob:'],
          connectSrc: ["'self'"],
          formAction: ["'self'"],
        },
      },
    })
  );

  // Explicit browser hardware feature permissions policy
  app.use((_req, res, next) => {
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(self)');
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

  const explainLimiter = createRateLimiter(20, 60_000, 'explain');
  const refreshLimiter = createRateLimiter(12, 60_000, 'refresh');
  const downloadLimiter = createRateLimiter(20, 60_000, 'download');
  const readApiLimiter = createRateLimiter(120, 60_000, 'read');
  const pitchPdfLimiter = createRateLimiter(15, 60_000, 'pitch-pdf');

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
    return readApiLimiter(req, res, next);
  }, async (req, res) => {
    try {
      const forceRefresh = req.query.refresh === 'true';
      const snapshot = await getSpaceWeatherSnapshot(forceRefresh);
      res.json(snapshot);
    } catch (err: unknown) {
      console.error('Space weather telemetry error:', err);
      res.status(500).json({ error: 'Space weather telemetry is temporarily unavailable.' });
    }
  });

  app.get('/api/history', readApiLimiter, (req, res) => {
    try {
      const rawQuery = req.query.limit;
      let limit = 48;
      if (rawQuery !== undefined) {
        const strLimit = String(rawQuery).trim();
        if (!/^\d+$/.test(strLimit)) {
          return res.status(400).json({ error: 'Invalid limit parameter. Expected an integer between 1 and 200.' });
        }
        limit = Number(strLimit);
        if (!Number.isInteger(limit) || limit < 1 || limit > 200) {
          return res.status(400).json({ error: 'Invalid limit parameter. Expected an integer between 1 and 200.' });
        }
      }
      return res.json(queryRecentHistory(limit));
    } catch (err: unknown) {
      console.error('History query error:', err);
      return res.status(500).json({ error: 'Historical observation records are temporarily unavailable.' });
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
      console.error('Explain route error:', err);
      res.status(500).json({ error: 'Unable to generate scientific explanation at this time.' });
    }
  });

  // v2.1 — model registry, API catalog, aurora conditions, local open-weight explainer
  registerCatalogRoutes(app as unknown as MinimalApp, {
    getSnapshot: () => getSpaceWeatherSnapshot(false),
    limiter: explainLimiter,
    readLimiter: readApiLimiter,
  });

  app.get('/api/logic/evaluate', readApiLimiter, async (_req, res) => {
    try {
      const snapshot = await getSpaceWeatherSnapshot(false);
      res.json(evaluateSnapshotLogic(snapshot));
    } catch (err: unknown) {
      console.error('Logic evaluation error:', err);
      res.status(500).json({ error: 'Logic evaluation is temporarily unavailable.' });
    }
  });

  app.get('/api/package/manifest', readApiLimiter, async (_req, res) => {
    try {
      const { manifest } = await getDeliverablePackage();
      res.json(manifest);
    } catch (err: unknown) {
      console.error('Package manifest error:', err);
      res.status(500).json({ error: 'Package manifest is temporarily unavailable.' });
    }
  });

  app.post('/api/pitch-deck/pdf', pitchPdfLimiter, async (req, res) => {
    try {
      const candidatePin = typeof req.body?.pin === 'string' ? req.body.pin : '';
      if (!verifyPitchDeckPin(candidatePin)) {
        return res.status(401).json({ error: 'Invalid access PIN for executive pitch deck download.' });
      }
      const pdfBuffer = await generatePitchDeckPdfBuffer();
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', 'attachment; filename="cloud-dynasty-jury-pitch-deck.pdf"');
      res.setHeader('Content-Length', String(pdfBuffer.length));
      res.setHeader('Cache-Control', 'no-store');
      return res.send(pdfBuffer);
    } catch (err: unknown) {
      console.error('Pitch deck PDF error:', err);
      return res.status(500).json({ error: 'Unable to generate pitch deck PDF at this time.' });
    }
  });

  app.get('/api/package/download', downloadLimiter, async (_req, res) => {
    try {
      const { buffer, manifest } = await getDeliverablePackage();
      res.setHeader('Content-Type', 'application/zip');
      res.setHeader('Content-Disposition', `attachment; filename="${manifest.filename}"`);
      res.setHeader('Content-Length', String(buffer.length));
      res.send(buffer);
    } catch (err: unknown) {
      console.error('Archive download error:', err);
      res.status(500).json({ error: 'Archive download is temporarily unavailable.' });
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

  app.get('/api/noaa-imagery/:channel', readApiLimiter, async (req, res) => {
    const channel = String(req.params.channel || '');
    const target = /^[a-z0-9-]+$/.test(channel) ? NOAA_IMAGERY_ALLOWLIST[channel] : undefined;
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

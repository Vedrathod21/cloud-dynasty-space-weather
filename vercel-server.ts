import express from 'express';
import { createApp } from './server.js';

const app = express();
app.set('trust proxy', 1);
app.disable('x-powered-by');
let appPromise: Promise<express.Express> | null = null;

app.use(async (req, res, next) => {
  try {
    if (!appPromise) {
      appPromise = createApp();
    }
    const resolvedApp = await appPromise;
    return resolvedApp(req, res, next);
  } catch (err) {
    console.error('Serverless app initialization error:', err);
    return res.status(500).json({ error: 'Service temporarily unavailable.' });
  }
});

export default app;

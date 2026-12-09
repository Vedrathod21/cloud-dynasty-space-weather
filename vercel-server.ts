import express from 'express';
import { createApp } from './server.js';

const app = express();
let appPromise: Promise<express.Express> | null = null;

app.use(async (req, res, next) => {
  try {
    if (!appPromise) {
      appPromise = createApp();
    }
    const resolvedApp = await appPromise;
    return resolvedApp(req, res, next);
  } catch (err) {
    return next(err);
  }
});

export default app;

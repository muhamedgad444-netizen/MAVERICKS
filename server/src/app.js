import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cors from 'cors';
import { initDatabase, isPgConnected } from './db/pool.js';
import modelsRouter from './routes/models.js';
import configurationsRouter from './routes/configurations.js';
import ordersRouter from './routes/orders.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..', '..');
const clientDist = path.join(repoRoot, 'client', 'dist');

const app = express();

let dbInitPromise = null;
export function ensureDbInitialized() {
  if (!dbInitPromise) {
    dbInitPromise = initDatabase();
  }
  return dbInitPromise;
}

app.use(
  cors({
    origin: process.env.CLIENT_ORIGIN ? process.env.CLIENT_ORIGIN.split(',') : true,
  })
);
app.use(express.json({ limit: '1mb' }));

// Ensure DB connection / fallback is initialized once per warm instance
app.use('/api', async (_req, _res, next) => {
  try {
    await ensureDbInitialized();
    next();
  } catch (err) {
    next(err);
  }
});

// Serve vehicle image folders locally when running Express directly
if (!process.env.VERCEL) {
  for (const folder of ['911', 'bmwm4', 'ams']) {
    const dir = path.join(repoRoot, folder);
    if (fs.existsSync(dir)) {
      app.use(`/assets/${folder}`, express.static(dir, { maxAge: '7d' }));
    }
  }
}

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    database: isPgConnected() ? 'postgresql' : 'fallback',
    timestamp: new Date().toISOString(),
  });
});

app.use('/api/models', modelsRouter);
app.use('/api/configurations', configurationsRouter);
app.use('/api/orders', ordersRouter);

// Serve built React app in local standalone production (`npm start`)
if (!process.env.VERCEL && fs.existsSync(clientDist)) {
  app.use(express.static(clientDist));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api/') || req.path.startsWith('/assets/')) return next();
    res.sendFile(path.join(clientDist, 'index.html'));
  });
}

app.use((err, _req, res, _next) => {
  console.error('[api error]', err);
  res.status(500).json({ error: err.message || 'Internal server error' });
});

export default app;

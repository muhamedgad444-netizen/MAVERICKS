import app, { ensureDbInitialized } from './app.js';

const PORT = Number(process.env.PORT) || 4000;

async function start() {
  await ensureDbInitialized();
  app.listen(PORT, () => {
    console.log(`[api] Mavericks API running on http://localhost:${PORT}`);
  });
}

start();

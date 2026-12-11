import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { SEED_MODELS } from './seedData.js';

const { Pool } = pg;
const __dirname = path.dirname(fileURLToPath(import.meta.url));

const connectionString =
  process.env.DATABASE_URL ||
  'postgres://postgres:postgres@localhost:5432/mavericks_configurator';

export const pool = new Pool({
  connectionString,
  connectionTimeoutMillis: 2500,
  idleTimeoutMillis: 30000,
});

// Prevent unhandled error crashes on idle client disconnect
pool.on('error', (err) => {
  console.warn('[pg] idle client error:', err.message);
});

let pgConnected = false;

// In-memory fallback store used ONLY if PostgreSQL is not running locally yet
export const memoryStore = {
  models: SEED_MODELS,
  configurations: new Map(),
  orders: [],
};

export function isPgConnected() {
  return pgConnected;
}

export async function seedDatabase(client) {
  const schemaPath = path.join(__dirname, 'schema.sql');
  const ddl = await fs.readFile(schemaPath, 'utf8');
  await client.query(ddl);

  for (let mIdx = 0; mIdx < SEED_MODELS.length; mIdx++) {
    const m = SEED_MODELS[mIdx];
    await client.query(
      `INSERT INTO models (
        id, sort_order, short_name, name, brand, price_display, price_num,
        wheel_sheet, wheel_sub, spec_a_label, spec_a_value, spec_b_label, spec_b_value, geo
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)
      ON CONFLICT (id) DO UPDATE SET
        sort_order = EXCLUDED.sort_order,
        short_name = EXCLUDED.short_name,
        name = EXCLUDED.name,
        brand = EXCLUDED.brand,
        price_display = EXCLUDED.price_display,
        price_num = EXCLUDED.price_num,
        wheel_sheet = EXCLUDED.wheel_sheet,
        wheel_sub = EXCLUDED.wheel_sub,
        spec_a_label = EXCLUDED.spec_a_label,
        spec_a_value = EXCLUDED.spec_a_value,
        spec_b_label = EXCLUDED.spec_b_label,
        spec_b_value = EXCLUDED.spec_b_value,
        geo = EXCLUDED.geo`,
      [
        m.id,
        mIdx,
        m.shortName,
        m.name,
        m.brand,
        m.price,
        m.priceNum,
        m.wheelSheet,
        m.wheelSub,
        m.specs.a[0],
        m.specs.a[1],
        m.specs.b[0],
        m.specs.b[1],
        JSON.stringify(m.geo),
      ]
    );

    for (let pIdx = 0; pIdx < m.paints.length; pIdx++) {
      const p = m.paints[pIdx];
      await client.query(
        `INSERT INTO paints (model_id, sort_order, name, dot, stage, side_url, top_url, price, align_side, align_top)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
         ON CONFLICT (model_id, sort_order) DO UPDATE SET
           name = EXCLUDED.name,
           dot = EXCLUDED.dot,
           stage = EXCLUDED.stage,
           side_url = EXCLUDED.side_url,
           top_url = EXCLUDED.top_url,
           price = EXCLUDED.price,
           align_side = EXCLUDED.align_side,
           align_top = EXCLUDED.align_top`,
        [
          m.id,
          pIdx,
          p.name,
          p.dot,
          p.stage,
          p.side,
          p.top,
          p.price || 0,
          p.alignSide ? JSON.stringify(p.alignSide) : null,
          p.alignTop ? JSON.stringify(p.alignTop) : null,
        ]
      );
    }

    for (let wIdx = 0; wIdx < m.wheels.length; wIdx++) {
      const wPrice = m.wheelPrices?.[wIdx] || 0;
      await client.query(
        `INSERT INTO wheels (model_id, sort_order, name, price)
         VALUES ($1,$2,$3,$4)
         ON CONFLICT (model_id, sort_order) DO UPDATE SET
           name = EXCLUDED.name,
           price = EXCLUDED.price`,
        [m.id, wIdx, m.wheels[wIdx], wPrice]
      );
    }

    for (let iIdx = 0; iIdx < m.interiors.length; iIdx++) {
      const intItem = m.interiors[iIdx];
      await client.query(
        `INSERT INTO interiors (model_id, sort_order, name, sub, url, price)
         VALUES ($1,$2,$3,$4,$5,$6)
         ON CONFLICT (model_id, sort_order) DO UPDATE SET
           name = EXCLUDED.name,
           sub = EXCLUDED.sub,
           url = EXCLUDED.url,
           price = EXCLUDED.price`,
        [m.id, iIdx, intItem.name, intItem.sub || '', intItem.url, intItem.price || 0]
      );
    }
  }
}

export async function initDatabase() {
  try {
    const client = await pool.connect();
    try {
      await seedDatabase(client);
      pgConnected = true;
      console.log('[db] Connected to PostgreSQL and ensured schema + seed data.');
    } finally {
      client.release();
    }
  } catch (err) {
    pgConnected = false;
    console.warn(
      `[db] PostgreSQL not reachable (${err.message}). Running with in-memory fallback until PostgreSQL is started (run "docker compose up -d" or configure server/.env DATABASE_URL).`
    );
  }
}

-- Multi-model Car Configurator PostgreSQL Schema

CREATE TABLE IF NOT EXISTS models (
  id TEXT PRIMARY KEY,
  sort_order INTEGER NOT NULL DEFAULT 0,
  short_name TEXT NOT NULL,
  name TEXT NOT NULL,
  brand TEXT NOT NULL,
  price_display TEXT NOT NULL,
  price_num INTEGER NOT NULL,
  wheel_sheet TEXT NOT NULL,
  wheel_sub TEXT NOT NULL,
  spec_a_label TEXT NOT NULL,
  spec_a_value TEXT NOT NULL,
  spec_b_label TEXT NOT NULL,
  spec_b_value TEXT NOT NULL,
  geo JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS paints (
  id SERIAL PRIMARY KEY,
  model_id TEXT NOT NULL REFERENCES models(id) ON DELETE CASCADE,
  sort_order INTEGER NOT NULL DEFAULT 0,
  name TEXT NOT NULL,
  dot TEXT NOT NULL,
  stage TEXT NOT NULL,
  side_url TEXT NOT NULL,
  top_url TEXT NOT NULL,
  price INTEGER NOT NULL DEFAULT 0,
  align_side JSONB,
  align_top JSONB,
  UNIQUE (model_id, sort_order)
);

ALTER TABLE paints ADD COLUMN IF NOT EXISTS price INTEGER NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS wheels (
  id SERIAL PRIMARY KEY,
  model_id TEXT NOT NULL REFERENCES models(id) ON DELETE CASCADE,
  sort_order INTEGER NOT NULL DEFAULT 0,
  name TEXT NOT NULL,
  price INTEGER NOT NULL DEFAULT 0,
  UNIQUE (model_id, sort_order)
);

ALTER TABLE wheels ADD COLUMN IF NOT EXISTS price INTEGER NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS interiors (
  id SERIAL PRIMARY KEY,
  model_id TEXT NOT NULL REFERENCES models(id) ON DELETE CASCADE,
  sort_order INTEGER NOT NULL DEFAULT 0,
  name TEXT NOT NULL,
  sub TEXT NOT NULL DEFAULT '',
  url TEXT NOT NULL,
  price INTEGER NOT NULL DEFAULT 0,
  UNIQUE (model_id, sort_order)
);

ALTER TABLE interiors ADD COLUMN IF NOT EXISTS price INTEGER NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS configurations (
  id SERIAL PRIMARY KEY,
  share_code TEXT NOT NULL UNIQUE,
  model_id TEXT NOT NULL REFERENCES models(id) ON DELETE CASCADE,
  paint_index INTEGER NOT NULL DEFAULT 0,
  wheel_index INTEGER NOT NULL DEFAULT 0,
  interior_index INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS orders (
  id SERIAL PRIMARY KEY,
  order_code TEXT NOT NULL UNIQUE,
  model_id TEXT NOT NULL REFERENCES models(id) ON DELETE CASCADE,
  paint_index INTEGER NOT NULL,
  wheel_index INTEGER NOT NULL,
  interior_index INTEGER NOT NULL,
  total_price INTEGER NOT NULL,
  customer_name TEXT NOT NULL,
  customer_email TEXT NOT NULL,
  notes TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'reserved',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_paints_model ON paints(model_id, sort_order);
CREATE INDEX IF NOT EXISTS idx_wheels_model ON wheels(model_id, sort_order);
CREATE INDEX IF NOT EXISTS idx_interiors_model ON interiors(model_id, sort_order);
CREATE INDEX IF NOT EXISTS idx_orders_created ON orders(created_at DESC);

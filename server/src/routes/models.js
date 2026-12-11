import { Router } from 'express';
import { pool, isPgConnected, memoryStore } from '../db/pool.js';

const router = Router();

async function fetchModelsFromPg() {
  const [modelsRes, paintsRes, wheelsRes, interiorsRes] = await Promise.all([
    pool.query('SELECT * FROM models ORDER BY sort_order ASC'),
    pool.query('SELECT * FROM paints ORDER BY model_id, sort_order ASC'),
    pool.query('SELECT * FROM wheels ORDER BY model_id, sort_order ASC'),
    pool.query('SELECT * FROM interiors ORDER BY model_id, sort_order ASC'),
  ]);

  const paintsByModel = new Map();
  for (const row of paintsRes.rows) {
    if (!paintsByModel.has(row.model_id)) paintsByModel.set(row.model_id, []);
    paintsByModel.get(row.model_id).push({
      name: row.name,
      dot: row.dot,
      stage: row.stage,
      price: row.price || 0,
      side: row.side_url,
      top: row.top_url,
      ...(row.align_side ? { alignSide: row.align_side } : {}),
      ...(row.align_top ? { alignTop: row.align_top } : {}),
    });
  }

  const wheelsByModel = new Map();
  const wheelPricesByModel = new Map();
  for (const row of wheelsRes.rows) {
    if (!wheelsByModel.has(row.model_id)) {
      wheelsByModel.set(row.model_id, []);
      wheelPricesByModel.set(row.model_id, []);
    }
    wheelsByModel.get(row.model_id).push(row.name);
    wheelPricesByModel.get(row.model_id).push(row.price || 0);
  }

  const interiorsByModel = new Map();
  for (const row of interiorsRes.rows) {
    if (!interiorsByModel.has(row.model_id)) interiorsByModel.set(row.model_id, []);
    interiorsByModel.get(row.model_id).push({
      name: row.name,
      sub: row.sub,
      price: row.price || 0,
      url: row.url,
    });
  }

  return modelsRes.rows.map((m) => ({
    id: m.id,
    shortName: m.short_name,
    name: m.name,
    brand: m.brand,
    price: m.price_display,
    priceNum: m.price_num,
    paints: paintsByModel.get(m.id) || [],
    wheelSheet: m.wheel_sheet,
    wheels: wheelsByModel.get(m.id) || [],
    wheelPrices: wheelPricesByModel.get(m.id) || [],
    wheelSub: m.wheel_sub,
    interiors: interiorsByModel.get(m.id) || [],
    specs: {
      a: [m.spec_a_label, m.spec_a_value],
      b: [m.spec_b_label, m.spec_b_value],
    },
    geo: m.geo,
  }));
}

router.get('/', async (_req, res, next) => {
  try {
    const models = isPgConnected() ? await fetchModelsFromPg() : memoryStore.models;
    res.set('X-DB-Mode', isPgConnected() ? 'postgresql' : 'fallback');
    res.json({ models });
  } catch (err) {
    next(err);
  }
});

router.get('/:id', async (req, res, next) => {
  try {
    const models = isPgConnected() ? await fetchModelsFromPg() : memoryStore.models;
    const found = models.find((m) => m.id === req.params.id);
    if (!found) return res.status(404).json({ error: 'Model not found' });
    res.json({ model: found });
  } catch (err) {
    next(err);
  }
});

export default router;

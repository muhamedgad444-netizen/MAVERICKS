import crypto from 'node:crypto';
import { Router } from 'express';
import { metric } from '@vercel/functions';
import { pool, isPgConnected, memoryStore } from '../db/pool.js';

const router = Router();

function makeCode(prefix) {
  return `${prefix}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
}

router.post('/', async (req, res, next) => {
  const startedAt = performance.now();
  try {
    const { modelId, paintIndex = 0, wheelIndex = 0, interiorIndex = 0 } = req.body || {};
    if (!modelId || typeof modelId !== 'string') {
      metric('configurations.saved', 1, { outcome: 'invalid' });
      return res.status(400).json({ error: 'modelId is required' });
    }
    const shareCode = makeCode('CFG');
    const record = {
      shareCode,
      modelId,
      paintIndex: Number(paintIndex) || 0,
      wheelIndex: Number(wheelIndex) || 0,
      interiorIndex: Number(interiorIndex) || 0,
      createdAt: new Date().toISOString(),
    };

    if (isPgConnected()) {
      const { rows } = await pool.query(
        `INSERT INTO configurations (share_code, model_id, paint_index, wheel_index, interior_index)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING share_code, model_id, paint_index, wheel_index, interior_index, created_at`,
        [record.shareCode, record.modelId, record.paintIndex, record.wheelIndex, record.interiorIndex]
      );
      const r = rows[0];
      metric('configurations.saved', 1, { outcome: 'success', model: record.modelId });
      return res.status(201).json({
        configuration: {
          shareCode: r.share_code,
          modelId: r.model_id,
          paintIndex: r.paint_index,
          wheelIndex: r.wheel_index,
          interiorIndex: r.interior_index,
          createdAt: r.created_at,
        },
      });
    }

    memoryStore.configurations.set(shareCode, record);
    metric('configurations.saved', 1, { outcome: 'success', model: record.modelId });
    return res.status(201).json({ configuration: record });
  } catch (err) {
    metric('configurations.saved', 1, { outcome: 'error' });
    next(err);
  } finally {
    metric('configurations.save.duration_ms', performance.now() - startedAt);
  }
});

router.get('/:code', async (req, res, next) => {
  try {
    const code = String(req.params.code || '').trim().toUpperCase();
    if (isPgConnected()) {
      const { rows } = await pool.query(
        `SELECT share_code, model_id, paint_index, wheel_index, interior_index, created_at
         FROM configurations WHERE share_code = $1`,
        [code]
      );
      if (!rows.length) return res.status(404).json({ error: 'Configuration not found' });
      const r = rows[0];
      return res.json({
        configuration: {
          shareCode: r.share_code,
          modelId: r.model_id,
          paintIndex: r.paint_index,
          wheelIndex: r.wheel_index,
          interiorIndex: r.interior_index,
          createdAt: r.created_at,
        },
      });
    }

    const found = memoryStore.configurations.get(code);
    if (!found) return res.status(404).json({ error: 'Configuration not found' });
    return res.json({ configuration: found });
  } catch (err) {
    next(err);
  }
});

export default router;

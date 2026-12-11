import crypto from 'node:crypto';
import { Router } from 'express';
import { metric } from '@vercel/functions';
import { pool, isPgConnected, memoryStore } from '../db/pool.js';

const router = Router();

function makeOrderCode() {
  return `ORD-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
}

router.post('/', async (req, res, next) => {
  const startedAt = performance.now();
  try {
    const {
      modelId,
      paintIndex = 0,
      wheelIndex = 0,
      interiorIndex = 0,
      totalPrice,
      customerName,
      customerEmail,
      notes = '',
    } = req.body || {};

    if (!modelId || !customerName?.trim() || !customerEmail?.trim()) {
      metric('orders.created', 1, { outcome: 'invalid' });
      return res.status(400).json({ error: 'modelId, customerName, and customerEmail are required' });
    }

    const orderCode = makeOrderCode();
    const record = {
      orderCode,
      modelId: String(modelId),
      paintIndex: Number(paintIndex) || 0,
      wheelIndex: Number(wheelIndex) || 0,
      interiorIndex: Number(interiorIndex) || 0,
      totalPrice: Number(totalPrice) || 0,
      customerName: customerName.trim(),
      customerEmail: customerEmail.trim(),
      notes: String(notes || '').trim(),
      status: 'reserved',
      createdAt: new Date().toISOString(),
    };

    if (isPgConnected()) {
      const { rows } = await pool.query(
        `INSERT INTO orders (
           order_code, model_id, paint_index, wheel_index, interior_index,
           total_price, customer_name, customer_email, notes, status
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
         RETURNING order_code, model_id, paint_index, wheel_index, interior_index,
                   total_price, customer_name, customer_email, notes, status, created_at`,
        [
          record.orderCode,
          record.modelId,
          record.paintIndex,
          record.wheelIndex,
          record.interiorIndex,
          record.totalPrice,
          record.customerName,
          record.customerEmail,
          record.notes,
          record.status,
        ]
      );
      const r = rows[0];
      metric('orders.created', 1, { outcome: 'success', model: record.modelId });
      return res.status(201).json({
        order: {
          orderCode: r.order_code,
          modelId: r.model_id,
          paintIndex: r.paint_index,
          wheelIndex: r.wheel_index,
          interiorIndex: r.interior_index,
          totalPrice: r.total_price,
          customerName: r.customer_name,
          customerEmail: r.customer_email,
          notes: r.notes,
          status: r.status,
          createdAt: r.created_at,
        },
      });
    }

    memoryStore.orders.unshift(record);
    metric('orders.created', 1, { outcome: 'success', model: record.modelId });
    return res.status(201).json({ order: record });
  } catch (err) {
    metric('orders.created', 1, { outcome: 'error' });
    next(err);
  } finally {
    metric('orders.create.duration_ms', performance.now() - startedAt);
  }
});

router.get('/', async (_req, res, next) => {
  try {
    if (isPgConnected()) {
      const { rows } = await pool.query(
        `SELECT order_code, model_id, paint_index, wheel_index, interior_index,
                total_price, customer_name, customer_email, notes, status, created_at
         FROM orders ORDER BY created_at DESC LIMIT 50`
      );
      return res.json({
        orders: rows.map((r) => ({
          orderCode: r.order_code,
          modelId: r.model_id,
          paintIndex: r.paint_index,
          wheelIndex: r.wheel_index,
          interiorIndex: r.interior_index,
          totalPrice: r.total_price,
          customerName: r.customer_name,
          customerEmail: r.customer_email,
          notes: r.notes,
          status: r.status,
          createdAt: r.created_at,
        })),
      });
    }

    return res.json({ orders: memoryStore.orders.slice(0, 50) });
  } catch (err) {
    next(err);
  }
});

export default router;

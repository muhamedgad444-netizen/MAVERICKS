export const STEP_TO_TAB = [0, 2, 3, 4, 5];

export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const outCubic = (t) => 1 - Math.pow(1 - t, 3);
export const inOutCubic = (t) =>
  t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
export const inOutQuart = (t) =>
  t < 0.5 ? 8 * t * t * t * t : 1 - Math.pow(-2 * t + 2, 4) / 2;

export function cubicBezier(p1x, p1y, p2x, p2y) {
  const cx = 3 * p1x;
  const bx = 3 * (p2x - p1x) - cx;
  const ax = 1 - cx - bx;
  const cy = 3 * p1y;
  const by = 3 * (p2y - p1y) - cy;
  const ay = 1 - cy - by;
  const sx = (t) => ((ax * t + bx) * t + cx) * t;
  const dx = (t) => (3 * ax * t + 2 * bx) * t + cx;
  const sy = (t) => ((ay * t + by) * t + cy) * t;
  return (x) => {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    let t = x;
    for (let i = 0; i < 6; i++) {
      const d = dx(t);
      if (Math.abs(d) < 1e-6) break;
      t -= (sx(t) - x) / d;
      t = clamp(t, 0, 1);
    }
    return sy(t);
  };
}

export const tickerEase = cubicBezier(0.6, 0, 0.2, 1);

const WIPE_TABLE = [
  [0, 0], [0.03, 0.03], [0.086, 0.26], [0.157, 0.53], [0.229, 0.68],
  [0.3, 0.77], [0.371, 0.85], [0.443, 0.895], [0.57, 0.945], [0.72, 0.975], [1, 1],
];

export function tableEase(table, t) {
  if (t <= table[0][0]) return table[0][1];
  const last = table[table.length - 1];
  if (t >= last[0]) return last[1];
  for (let i = 1; i < table.length; i++) {
    const [t1, v1] = table[i];
    if (t <= t1) {
      const [t0, v0] = table[i - 1];
      return lerp(v0, v1, (t - t0) / (t1 - t0));
    }
  }
  return last[1];
}

export const wipeEase = (t) => tableEase(WIPE_TABLE, t);

export function logTableInterp(table, t) {
  if (t <= table[0][0]) return table[0][1];
  const last = table[table.length - 1];
  if (t >= last[0]) return last[1];
  for (let i = 1; i < table.length; i++) {
    const [t1, v1] = table[i];
    if (t <= t1) {
      const [t0, v0] = table[i - 1];
      const f = (t - t0) / (t1 - t0);
      return Math.exp(lerp(Math.log(v0), Math.log(v1), f));
    }
  }
  return last[1];
}

export const COLOUR_RAD_TABLE = [[0, 15], [0.25, 64], [0.53, 316]];
export const INTERIOR_RAD_TABLE = [
  [0, 9], [0.07, 14], [0.15, 19], [0.22, 25], [0.28, 29],
  [0.37, 38], [0.43, 62], [0.52, 110], [0.58, 200], [0.65, 330],
];
export const MAT_RAD_TABLE = [
  [0, 2.6], [0.15, 5], [0.22, 9], [0.3, 14], [0.39, 21],
  [0.45, 28], [0.54, 40], [0.62, 57], [0.69, 80], [0.77, 130],
  [0.84, 190], [0.92, 260], [0.99, 350],
];

export function tween(durationMs, onUpdate, { delay = 0, ease = (t) => t, onDone = null } = {}) {
  return new Promise((resolve) => {
    const start = performance.now() + delay;
    function tick(now) {
      if (now < start) {
        requestAnimationFrame(tick);
        return;
      }
      const raw = durationMs <= 0 ? 1 : clamp((now - start) / durationMs, 0, 1);
      onUpdate(ease(raw), raw);
      if (raw < 1) {
        requestAnimationFrame(tick);
      } else {
        if (onDone) onDone();
        resolve(true);
      }
    }
    requestAnimationFrame(tick);
  });
}

export const waitMs = (ms) => tween(ms, () => {});

export function formatFullModelName(m) {
  const tail = m.brand.split('-').pop();
  if (m.name.startsWith(tail + ' ')) {
    return `${m.brand}${m.name.slice(tail.length)}`;
  }
  return `${m.brand} ${m.name}`;
}

export function computeBuildPricing(model, paintIdx = 0, wheelIdx = 0, matIdx = 0) {
  const basePrice = model.priceNum || 0;
  const paintPrice = model.paints?.[paintIdx]?.price || 0;
  const wheelPrice = model.wheelPrices?.[wheelIdx] || 0;
  const interiorPrice = model.interiors?.[matIdx]?.price || 0;
  const optionsTotal = paintPrice + wheelPrice + interiorPrice;
  const totalPrice = basePrice + optionsTotal;
  return { basePrice, paintPrice, wheelPrice, interiorPrice, optionsTotal, totalPrice };
}

export function formatOptionDelta(amount) {
  if (!amount || amount <= 0) return 'Included';
  return `+ $ ${amount.toLocaleString('en-US')}`;
}

export function formatCurrency(amount) {
  return `$ ${Math.round(amount).toLocaleString('en-US')}`;
}

export function computeMonthlyEstimate(totalPrice, mode = 'lease') {
  // Editorial illustrative agency calculator:
  // Lease: 36 months, 15% down, 58% residual, ~0.0024 money factor
  // Finance: 60 months, 15% down, 5.9% APR
  const down = totalPrice * 0.15;
  if (mode === 'lease') {
    const residual = totalPrice * 0.58;
    const dep = (totalPrice - down - residual) / 36;
    const rent = (totalPrice - down + residual) * 0.0024;
    return Math.round(dep + rent);
  }
  const principal = totalPrice - down;
  const r = 0.059 / 12;
  const n = 60;
  const pmt = (principal * r * Math.pow(1 + r, n)) / (Math.pow(1 + r, n) - 1);
  return Math.round(pmt);
}

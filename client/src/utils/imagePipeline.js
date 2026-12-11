import { clamp, lerp } from './math.js';

const yieldMacro = () => new Promise((r) => setTimeout(r, 0));

export function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    if (/^https?:/i.test(src)) img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = (e) => reject(e);
    img.src = encodeURI(src);
  });
}

function canvasToUrl(canvas, type, quality) {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (!blob) return reject(new Error('toBlob failed'));
      resolve(URL.createObjectURL(blob));
    }, type, quality);
  });
}

export async function processSideImage(src, align = null) {
  const img = await loadImage(src);
  const w = img.naturalWidth;
  const h = img.naturalHeight;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  if (align) {
    ctx.fillStyle = '#080808';
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(img, align.dx, align.dy, w * align.scale, h * align.scale);
  } else {
    ctx.drawImage(img, 0, 0);
  }
  try {
    const id = ctx.getImageData(0, 0, w, h);
    const d = id.data;
    const lut = new Uint8ClampedArray(256);
    for (let v = 0; v < 256; v++) {
      lut[v] = clamp(Math.round(((v - 10) * 255) / 245), 0, 255);
    }
    for (let i = 0; i < d.length; i += 4) {
      d[i] = lut[d[i]];
      d[i + 1] = lut[d[i + 1]];
      d[i + 2] = lut[d[i + 2]];
    }
    ctx.putImageData(id, 0, 0);
    return await canvasToUrl(c, 'image/jpeg', 0.92);
  } catch {
    return encodeURI(src);
  }
}

export async function processTopImage(src, align = null) {
  const encoded = encodeURI(src);
  if (!align) return encoded;
  const img = await loadImage(src);
  const w = img.naturalWidth;
  const h = img.naturalHeight;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  try {
    ctx.drawImage(img, 0, 0);
    const px = ctx.getImageData(20, 20, 1, 1).data;
    ctx.fillStyle = `rgb(${px[0]},${px[1]},${px[2]})`;
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(img, align.dx, align.dy, w * align.scale, h * align.scale);
    return await canvasToUrl(c, 'image/jpeg', 0.92);
  } catch {
    return encoded;
  }
}

export async function processWheelSheet(src, modelGeo, yieldBetween = false) {
  const sheet = await loadImage(src);
  const results = [];

  for (const [hx, hy] of modelGeo.sheetHubs) {
    if (yieldBetween) await yieldMacro();

    const S = 680;
    const HALF = 340;
    const cTmp = document.createElement('canvas');
    cTmp.width = S;
    cTmp.height = S;
    const ctxT = cTmp.getContext('2d', { willReadFrequently: true });
    ctxT.drawImage(sheet, hx - HALF, hy - HALF, S, S, 0, 0, S, S);

    try {
      const srcData = ctxT.getImageData(0, 0, S, S).data;

      const red = new Float32Array(S * S);
      for (let i = 0, p = 0; i < S * S; i++, p += 4) {
        const r = srcData[p], g = srcData[p + 1], b = srcData[p + 2];
        const mx = g > b ? g : b;
        red[i] = clamp((r - 1.5 * mx - 25) / 40, 0, 1);
      }

      const grown = new Float32Array(S * S);
      for (let y = 0; y < S; y++) {
        const y0 = y - 3 < 0 ? 0 : y - 3;
        const y1 = y + 3 >= S ? S - 1 : y + 3;
        for (let x = 0; x < S; x++) {
          const x0 = x - 3 < 0 ? 0 : x - 3;
          const x1 = x + 3 >= S ? S - 1 : x + 3;
          let best = 0;
          for (let ny = y0; ny <= y1; ny++) {
            const ady = Math.abs(ny - y);
            const row = ny * S;
            for (let nx = x0; nx <= x1; nx++) {
              const adx = Math.abs(nx - x);
              const dmax = adx > ady ? adx : ady;
              const val = red[row + nx] * (1 - 0.12 * dmax);
              if (val > best) best = val;
            }
          }
          grown[y * S + x] = best;
        }
      }

      const cRim = document.createElement('canvas');
      cRim.width = S;
      cRim.height = S;
      const ctxRim = cRim.getContext('2d');
      const rimImg = ctxRim.createImageData(S, S);
      const rimD = rimImg.data;

      const cCal = document.createElement('canvas');
      cCal.width = S;
      cCal.height = S;
      const ctxCal = cCal.getContext('2d');
      const calImg = ctxCal.createImageData(S, S);
      const calD = calImg.data;

      for (let y = 0; y < S; y++) {
        const dy = y - HALF;
        for (let x = 0; x < S; x++) {
          const dx = x - HALF;
          const dist = Math.hypot(dx, dy);
          const roundA = clamp((330 - dist) / 6, 0, 1);
          const idx = y * S + x;
          const p = idx * 4;
          const gVal = grown[idx];
          const r = srcData[p], g = srcData[p + 1], b = srcData[p + 2];

          rimD[p] = Math.round(lerp(r, 34, gVal));
          rimD[p + 1] = Math.round(lerp(g, 33, gVal));
          rimD[p + 2] = Math.round(lerp(b, 34, gVal));
          rimD[p + 3] = Math.round(roundA * 255);

          calD[p] = r;
          calD[p + 1] = g;
          calD[p + 2] = b;
          calD[p + 3] = Math.round(roundA * gVal * 255);
        }
      }
      ctxRim.putImageData(rimImg, 0, 0);
      ctxCal.putImageData(calImg, 0, 0);

      const TS = 780;
      const TH = 390;
      const cThSrc = document.createElement('canvas');
      cThSrc.width = TS;
      cThSrc.height = TS;
      const ctxThSrc = cThSrc.getContext('2d', { willReadFrequently: true });
      ctxThSrc.drawImage(sheet, hx - TH, hy - TH, TS, TS, 0, 0, TS, TS);
      const thId = ctxThSrc.getImageData(0, 0, TS, TS);
      const thD = thId.data;
      for (let y = 0; y < TS; y++) {
        const dy = y - TH;
        for (let x = 0; x < TS; x++) {
          const dx = x - TH;
          const dist = Math.hypot(dx, dy);
          const a = clamp((382 - dist) / 4, 0, 1);
          const p = (y * TS + x) * 4;
          thD[p + 3] = Math.round(a * 255);
        }
      }
      ctxThSrc.putImageData(thId, 0, 0);

      const cThOut = document.createElement('canvas');
      cThOut.width = 300;
      cThOut.height = 300;
      const ctxThOut = cThOut.getContext('2d');
      ctxThOut.imageSmoothingQuality = 'high';
      ctxThOut.drawImage(cThSrc, 0, 0, 300, 300);

      const [rimUrl, calUrl, thumbUrl] = await Promise.all([
        canvasToUrl(cRim, 'image/webp', 0.9),
        canvasToUrl(cCal, 'image/webp', 0.9),
        canvasToUrl(cThOut, 'image/webp', 0.9),
      ]);
      results.push({ rimUrl, calUrl, thumbUrl });
    } catch {
      const fallback = encodeURI(src);
      results.push({ rimUrl: fallback, calUrl: '', thumbUrl: fallback });
    }
  }
  return results;
}

export async function processSwatch(src) {
  const img = await loadImage(src);
  const scale = img.naturalWidth / 2688;
  const c = document.createElement('canvas');
  c.width = 240;
  c.height = 240;
  const ctx = c.getContext('2d');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 380 * scale, 560 * scale, 700 * scale, 700 * scale, 0, 0, 240, 240);
  try {
    const url = await canvasToUrl(c, 'image/webp', 0.9);
    return { img, url };
  } catch {
    return { img, url: encodeURI(src) };
  }
}

export async function buildModelAssets(mod, onProgress = null, yieldBetween = false) {
  const total = mod.paints.length * 2 + 1 + mod.interiors.length + 1;
  let done = 0;
  const bump = () => {
    done += 1;
    if (onProgress) onProgress(done / total);
  };

  const [sideUrls, topUrls, wheels, swatches] = await Promise.all([
    Promise.all(
      mod.paints.map((p) =>
        processSideImage(p.side, p.alignSide).then((u) => {
          bump();
          return u;
        })
      )
    ),
    Promise.all(
      mod.paints.map((p) =>
        processTopImage(p.top, p.alignTop).then((u) => {
          bump();
          return u;
        })
      )
    ),
    processWheelSheet(mod.wheelSheet, mod.geo, yieldBetween).then((w) => {
      bump();
      return w;
    }),
    Promise.all(
      mod.interiors.map((intItem) =>
        processSwatch(intItem.url).then((s) => {
          bump();
          return s;
        })
      )
    ),
  ]);

  // Pre-decode processed URLs so circle reveals run at 60fps
  const decodeUrls = [
    ...sideUrls,
    ...wheels.flatMap((w) => [w.rimUrl, w.calUrl, w.thumbUrl].filter(Boolean)),
  ];
  await Promise.all([
    ...decodeUrls.map((u) => {
      const i = new Image();
      i.src = u;
      return i.decode().catch(() => {});
    }),
    ...swatches.map(({ img }) => img.decode().catch(() => {})),
  ]);
  bump();

  return {
    sideUrls,
    topUrls,
    wheels,
    swatches: swatches.map((s) => s.url),
  };
}

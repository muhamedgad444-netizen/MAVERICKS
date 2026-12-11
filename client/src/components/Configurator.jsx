import React, { useEffect, useRef, useState } from 'react';
import {
  STEP_TO_TAB,
  clamp,
  lerp,
  outCubic,
  inOutCubic,
  inOutQuart,
  tickerEase,
  wipeEase,
  logTableInterp,
  COLOUR_RAD_TABLE,
  INTERIOR_RAD_TABLE,
  MAT_RAD_TABLE,
  tween,
  waitMs,
  formatFullModelName,
  computeBuildPricing,
  computeMonthlyEstimate,
  formatOptionDelta,
  formatCurrency,
} from '../utils/math.js';
import { buildModelAssets, isLowMemoryDevice } from '../utils/imagePipeline.js';
import { saveConfiguration } from '../utils/api.js';
import CheckoutModal from './CheckoutModal.jsx';

export default function Configurator({ models, initialConfig = null, onBackHome = null }) {
  const rootRef = useRef(null);
  const [checkoutState, setCheckoutState] = useState(null);
  const [shareInfo, setShareInfo] = useState({ saving: false, code: '', copied: false });
  const engineRef = useRef(null);

  useEffect(() => {
    document.body.classList.add('in-configurator');
    window.scrollTo(0, 0);
    return () => {
      document.body.classList.remove('in-configurator');
    };
  }, []);

  useEffect(() => {
    const root = rootRef.current;
    if (!root || !models.length) return;

    const MODELS = models;
    const $ = (sel) => root.querySelector(sel);

    const app = $('#app');
    const darkEl = $('#dark');
    const lightEl = $('#light');
    const darkHdr = $('#darkHdr');
    const lightHdr = $('#lightHdr');
    const darkBrand = $('#darkBrand');
    const lightBrand = $('#lightBrand');
    const darkPrice = $('#darkPrice');
    const lightPrice = $('#lightPrice');
    const darkPill = $('#darkPill');
    const lightPill = $('#lightPill');
    const world = $('#world');
    const modelStagesEl = $('#modelStages');
    const ticker = $('#ticker');
    const trackModel = $('#trackModel');
    const trackColour = $('#trackColour');
    const modelProgressEl = $('#modelProgress');
    const arrowEl = $('#arrow');
    const wheelCardsEl = $('#wheelCards');
    const interiorEl = $('#interior');
    const frameEl = $('#frame');
    const matCardsEl = $('#matCards');
    const topboxEl = $('#topbox');
    const specsEl = $('#specs');
    const nextBtn = $('#nextBtn');
    const checkoutBtn = $('#checkoutBtn');

    // Determine initial model/choices (supports ?build=CFG-XXXXXX shared links!)
    let initModelIdx = 0;
    let initPaint = 0;
    let initWheel = 0;
    let initMat = 0;
    if (initialConfig) {
      const idx = MODELS.findIndex((m) => m.id === initialConfig.modelId);
      if (idx >= 0) {
        initModelIdx = idx;
        initPaint = clamp(initialConfig.paintIndex || 0, 0, MODELS[idx].paints.length - 1);
        initWheel = clamp(initialConfig.wheelIndex || 0, 0, MODELS[idx].wheels.length - 1);
        initMat = clamp(initialConfig.interiorIndex || 0, 0, MODELS[idx].interiors.length - 1);
      }
    }

    const state = {
      step: 0,
      model: initModelIdx,
      paint: initPaint,
      wheel: initWheel,
      mat: initMat,
      zoom: 0,
      push: 0,
      tickerModelPos: initModelIdx,
      tickerColourPos: initPaint,
      slideDark: 0,
      slideTop: 0,
      rimAngle: 0,
      framingIdx: 0,
      pillDarkPos: 0,
      pillLightPos: 5,
      zTopStage: 2,
      zTopPaint: 2,
      zTopShot: 2,
      finMode: 'cash',
      displayedPrice: computeBuildPricing(MODELS[initModelIdx], initPaint, initWheel, initMat).totalPrice,
    };

    let geo = {
      vw: window.innerWidth,
      vh: window.innerHeight,
      mob: false,
      tab: false,
      hdr: 100,
      carW: 0,
      k: 0,
      boxL: 0,
      boxT: 0,
      boxW: 0,
      boxH: 0,
      cy: 0,
      oy: 0,
      hubX: 0,
      hubY: 0,
      ox: 0,
      spacing: 242,
      modelSpacing: 242,
      slideDist: 0,
    };

    let destroyed = false;
    const modelStages = [];
    const modelDom = [];
    const modelAssets = new Array(MODELS.length).fill(null);
    const modelPromises = new Array(MODELS.length).fill(null);
    const modelProgressListeners = MODELS.map(() => new Set());

    const tkModelEls = [];
    let tkColourEls = [];
    let wcEls = [];
    let mcEls = [];
    let shotEls = [];
    let topImgs = [];

    function showModelProgress(pct) {
      modelProgressEl.style.opacity = '1';
      modelProgressEl.style.width = `${clamp(pct * 100, 4, 100)}%`;
    }

    function hideModelProgress() {
      modelProgressEl.style.opacity = '0';
      setTimeout(() => {
        if (!destroyed && modelProgressEl.style.opacity === '0') {
          modelProgressEl.style.width = '0%';
        }
      }, 220);
    }

    function isModelReady(m) {
      return Boolean(modelAssets[m]);
    }

    function ensureModelReady(m, onProgress = null, yieldBetween = false) {
      if (modelAssets[m]) {
        if (onProgress) onProgress(1);
        return Promise.resolve(modelAssets[m]);
      }
      if (onProgress) modelProgressListeners[m].add(onProgress);
      if (!modelPromises[m]) {
        modelPromises[m] = (async () => {
          const mod = MODELS[m];
          const result = await buildModelAssets(
            mod,
            (pct) => modelProgressListeners[m].forEach((fn) => fn(pct)),
            yieldBetween
          );
          if (destroyed) return result;
          const dom = modelDom[m];
          dom.sideCarImgs.forEach((img, i) => {
            img.src = result.sideUrls[i];
          });
          mod.wheels.forEach((_, wi) => {
            const wa = result.wheels[wi];
            ['rear', 'front'].forEach((key) => {
              const st = dom.slotStacks[key][wi];
              st.rim.src = wa.rimUrl;
              st.cal.src = wa.calUrl;
            });
          });
          modelAssets[m] = result;
          modelProgressListeners[m].forEach((fn) => fn(1));
          modelProgressListeners[m].clear();
          return result;
        })();
      }
      return modelPromises[m];
    }

    function scheduleBackgroundBuilds() {
      if (isLowMemoryDevice()) return;
      const queue = MODELS.map((_, idx) => idx).filter((idx) => idx !== initModelIdx);
      const runNext = () => {
        if (destroyed || !queue.length) return;
        const nextModel = queue.shift();
        const start = () => {
          if (destroyed) return;
          ensureModelReady(nextModel, null, true).finally(() => {
            if (!destroyed && queue.length) setTimeout(runNext, 80);
          });
        };
        if ('requestIdleCallback' in window) {
          requestIdleCallback(start, { timeout: 600 });
        } else {
          setTimeout(start, 120);
        }
      };
      setTimeout(runNext, 150);
    }

    function buildShellDom() {
      trackModel.innerHTML = '';
      modelStagesEl.innerHTML = '';

      MODELS.forEach((mod, i) => {
        const tk = document.createElement('div');
        tk.className = 'tk' + (i === state.model ? ' cur' : '');
        tk.innerHTML =
          `<div class="tk-num">0${i + 1}</div>` +
          `<div class="tk-name">${mod.name}</div>` +
          `<div class="tk-dot" style="background:${mod.paints[0].dot}"></div>` +
          (i < MODELS.length - 1 ? `<div class="tk-sep"></div>` : '');
        tk.addEventListener('click', (e) => {
          e.stopPropagation();
          if (state.step !== 0) return;
          enqueue({ type: 'model', index: i });
        });
        trackModel.appendChild(tk);
        tkModelEls.push(tk);
      });

      MODELS.forEach((mod, m) => {
        const g = mod.geo;
        const stage = document.createElement('div');
        stage.className = 'model-stage' + (m === state.model ? ' vis' : '');
        if (m === state.model) stage.style.zIndex = 2;

        const layers = document.createElement('div');
        layers.className = 'layers';
        const carboxEls = [];
        const paintLayers = [];
        const sideCarImgs = [];
        const fullName = formatFullModelName(mod);

        mod.paints.forEach((p, i) => {
          const isInitPaint = m === state.model ? i === state.paint : i === 0;
          const layer = document.createElement('div');
          layer.className = 'paint-layer' + (isInitPaint ? ' vis' : '');
          layer.style.background = p.stage;
          if (isInitPaint) layer.style.zIndex = 2;
          const cb = document.createElement('div');
          cb.className = 'carbox';
          const img = document.createElement('img');
          img.className = 'car-img';
          img.alt = `${fullName} ${p.name}`;
          cb.appendChild(img);
          layer.appendChild(cb);
          layers.appendChild(layer);
          carboxEls.push(cb);
          paintLayers.push(layer);
          sideCarImgs.push(img);
        });

        const rimbox = document.createElement('div');
        rimbox.className = 'rimbox carbox';
        carboxEls.push(rimbox);

        const slotRear = document.createElement('div');
        slotRear.className = 'slot';
        const slotFront = document.createElement('div');
        slotFront.className = 'slot';
        rimbox.appendChild(slotRear);
        rimbox.appendChild(slotFront);

        const slotStacks = { rear: [], front: [] };
        const dipEls = { rear: null, front: null };
        const discR = g.rimR * (340 / g.sheetRimR);

        [
          { el: slotRear, key: 'rear', hub: g.hubRear },
          { el: slotFront, key: 'front', hub: g.hubFront },
        ].forEach(({ el, key, hub }) => {
          el.style.width = ((2 * discR) / g.sideW) * 100 + '%';
          el.style.height = ((2 * discR) / g.sideH) * 100 + '%';
          el.style.left = ((hub[0] - discR) / g.sideW) * 100 + '%';
          el.style.top = ((hub[1] - discR) / g.sideH) * 100 + '%';

          const dip = document.createElement('div');
          dip.className = 'dip';
          el.appendChild(dip);
          dipEls[key] = dip;

          mod.wheels.forEach((_, wi) => {
            const isInitWheel = m === state.model ? wi === state.wheel : wi === 0;
            const rs = document.createElement('div');
            rs.className = 'rs';
            rs.style.opacity = isInitWheel ? '1' : '0';
            const rim = document.createElement('img');
            rim.className = 'rim';
            rim.alt = '';
            const cal = document.createElement('img');
            cal.className = 'cal';
            cal.alt = '';
            rs.appendChild(rim);
            rs.appendChild(cal);
            el.appendChild(rs);
            slotStacks[key].push({ rs, rim, cal });
          });
        });

        stage.appendChild(layers);
        stage.appendChild(rimbox);
        modelStagesEl.appendChild(stage);
        modelStages.push(stage);
        modelDom.push({ stage, carboxEls, paintLayers, sideCarImgs, slotStacks, dipEls });
      });
    }

    function syncActiveModelDom(m) {
      const mod = MODELS[m];
      const assets = modelAssets[m];
      const fullName = formatFullModelName(mod);

      trackColour.innerHTML = '';
      tkColourEls = [];
      mod.paints.forEach((p, i) => {
        const tk = document.createElement('div');
        tk.className = 'tk' + (i === state.paint ? ' cur' : '');
        tk.innerHTML =
          `<div class="tk-num">0${i + 1}</div>` +
          `<div class="tk-name">${p.name}</div>` +
          `<div class="tk-price">${formatOptionDelta(p.price)}</div>` +
          `<div class="tk-dot" style="background:${p.dot}"></div>` +
          (i < mod.paints.length - 1 ? `<div class="tk-sep"></div>` : '');
        tk.addEventListener('click', (e) => {
          e.stopPropagation();
          if (state.step !== 1) return;
          enqueue({ type: 'colour', index: i });
        });
        trackColour.appendChild(tk);
        tkColourEls.push(tk);
      });
      state.tickerColourPos = state.paint;
      applyColourTicker();

      wheelCardsEl.innerHTML = '';
      wcEls = [];
      mod.wheels.forEach((wName, i) => {
        const wPrice = mod.wheelPrices?.[i] || 0;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'wc' + (i === state.wheel ? ' sel' : '');
        btn.style.opacity = state.step === 2 ? '1' : '0';
        btn.innerHTML =
          `<div class="wc-info">` +
            `<div class="wc-title"><span class="wc-num">0${i + 1}</span><span>${wName}</span></div>` +
            `<div class="wc-sub">${mod.wheelSub}</div>` +
            `<div class="wc-price">${formatOptionDelta(wPrice)}</div>` +
          `</div>` +
          `<img class="wc-thumb" src="${assets.wheels[i].thumbUrl}" alt="${wName}">`;
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          if (state.step !== 2) return;
          enqueue({ type: 'wheel', index: i });
        });
        wheelCardsEl.appendChild(btn);
        wcEls.push(btn);
      });

      frameEl.innerHTML = '';
      shotEls = [];
      mod.interiors.forEach((intItem, i) => {
        const shot = document.createElement('div');
        shot.className = 'shot' + (i === state.mat ? ' vis' : '');
        if (i === state.mat) shot.style.zIndex = 2;
        const img = document.createElement('img');
        img.src = encodeURI(intItem.url);
        img.alt = `${intItem.name}${intItem.sub ? ' — ' + intItem.sub : ''}`;
        shot.appendChild(img);
        frameEl.appendChild(shot);
        shotEls.push(shot);
      });
      state.zTopShot = 2;

      matCardsEl.innerHTML = '';
      mcEls = [];
      mod.interiors.forEach((intItem, i) => {
        const swUrl = assets.swatches[i];
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'mc' + (i === state.mat ? ' sel' : '');
        btn.style.opacity = state.step === 3 ? '1' : '0';
        btn.innerHTML =
          `<div class="mc-title"><span class="mc-num">0${i + 1}</span>${intItem.name}${intItem.sub ? `<br>${intItem.sub}` : ''}<br><span class="mc-price">${formatOptionDelta(intItem.price)}</span></div>` +
          `<div class="mc-swatch">` +
            `<div class="sw-l" style="background-image:url('${swUrl}')"></div>` +
            `<div class="sw-r" style="background-image:url('${swUrl}')"></div>` +
          `</div>`;
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          if (state.step !== 3) return;
          enqueue({ type: 'mat', index: i });
        });
        matCardsEl.appendChild(btn);
        mcEls.push(btn);
      });

      topboxEl.innerHTML = '';
      topImgs = [];
      mod.paints.forEach((p, i) => {
        const img = document.createElement('img');
        img.src = assets.topUrls[i];
        img.alt = `${fullName} ${p.name} top view`;
        if (i === state.paint) img.classList.add('on');
        topboxEl.appendChild(img);
        topImgs.push(img);
      });

      setCardInteractivity(state.step);
    }

    function snapStageToDefaults(m) {
      const dom = modelDom[m];
      dom.paintLayers.forEach((layer, i) => {
        layer.classList.toggle('vis', i === 0);
        layer.style.zIndex = i === 0 ? 2 : 1;
        layer.style.clipPath = '';
      });
      state.zTopPaint = 2;
      ['rear', 'front'].forEach((key) => {
        dom.slotStacks[key].forEach((st, wi) => {
          st.rs.style.opacity = wi === 0 ? '1' : '0';
          st.rim.style.transform = 'rotate(0deg)';
          st.rim.style.filter = '';
          st.cal.style.filter = '';
        });
        dom.dipEls[key].style.opacity = '0';
      });
    }

    function computeModelBox(m, vw, vh, mob, tab, hdr) {
      const g = MODELS[m].geo;
      const carSpan = g.carX1 - g.carX0;
      let carW = mob ? 0.94 * vw : tab ? 0.8 * vw : 0.55 * vw;
      const avail = mob ? 0.36 * vh : tab ? 0.34 * vh : 0.42 * vh;
      carW = Math.min(carW, (avail * carSpan) / g.carHeight);
      const k = carW / carSpan;
      const boxW = g.sideW * k;
      const boxH = g.sideH * k;
      const cy = mob ? hdr + 0.38 * (vh - hdr) : tab ? hdr + 0.43 * (vh - hdr) : 0.46 * vh;
      const boxL = vw / 2 - g.cx * k;
      const boxT = cy - g.cy * k;
      const oy = boxT + g.groundY * k;
      const hubX = boxL + g.hubFront[0] * k;
      const hubY = boxT + g.hubFront[1] * k;
      const target = tab ? 0.5 * vw : 0.36 * vw;
      const ox = (2.23 * hubX - target) / 1.23;
      return { carW, k, boxL, boxT, boxW, boxH, cy, oy, hubX, hubY, ox };
    }

    function computeLayout() {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const mob = vw <= 600;
      const tab = vw <= 1100;
      const hdr = darkHdr.getBoundingClientRect().bottom || 100;

      let activeBox = null;
      MODELS.forEach((_, m) => {
        const b = computeModelBox(m, vw, vh, mob, tab, hdr);
        if (m === state.model) activeBox = b;
        modelDom[m].carboxEls.forEach((el) => {
          el.style.left = b.boxL + 'px';
          el.style.top = b.boxT + 'px';
          el.style.width = b.boxW + 'px';
          el.style.height = b.boxH + 'px';
        });
      });

      const spacing = mob ? 130 : 242;
      const modelSpacing = mob ? 142 : 242;
      const slideDist = tab ? 0.16 * vw : 0.3125 * vw;

      geo = { vw, vh, mob, tab, hdr, ...activeBox, spacing, modelSpacing, slideDist };

      let tickerTop = mob
        ? geo.oy + 60
        : tab
        ? geo.oy + 70
        : vh * 0.57 + Math.max(0, geo.oy - 0.57 * vh) + 40;
      tickerTop = Math.min(tickerTop, mob ? vh - 110 : vh - 130);
      ticker.style.top = tickerTop + 'px';

      if (!tab) {
        wheelCardsEl.style.right = '40px';
        wheelCardsEl.style.left = '';
        wheelCardsEl.style.bottom = '';
        wheelCardsEl.style.top = Math.max(hdr + 20, 0.5 * vh - 176) + 'px';
      } else {
        wheelCardsEl.style.top = '';
        wheelCardsEl.style.right = '';
        wheelCardsEl.style.left = '';
        wheelCardsEl.style.bottom = '';
      }

      const activeGeo = MODELS[state.model].geo;
      const lightHdrRect = lightHdr.getBoundingClientRect();
      const lhdr = lightHdrRect.height ? lightHdrRect.bottom : hdr;
      let sumCarW, sumCx, sumCy;
      if (!tab) {
        sumCarW = 0.41 * vw;
        sumCx = 0.305 * vw;
        sumCy = 0.56 * vh;
      } else if (!mob) {
        sumCarW = Math.min(0.7 * vw, vh - lhdr);
        sumCx = 0.5 * vw;
        sumCy = lhdr + 0.24 * (vh - lhdr) + 10;
      } else {
        sumCarW = 0.86 * vw;
        sumCx = 0.5 * vw;
        sumCy = lhdr + 0.2 * (vh - lhdr);
      }
      const topSpan = activeGeo.topCarX1 - activeGeo.topCarX0;
      const topW = sumCarW / (topSpan / activeGeo.topW);
      const topH = topW * (activeGeo.topH / activeGeo.topW);
      topboxEl.style.width = topW + 'px';
      topboxEl.style.height = topH + 'px';
      topboxEl.style.left = sumCx - topW / 2 + 'px';
      topboxEl.style.top = sumCy - topH / 2 + 'px';

      if (!tab) {
        const spW = 0.37 * vw;
        specsEl.style.width = spW + 'px';
        specsEl.style.right = 0.038 * vw + 'px';
        specsEl.style.left = '';
        specsEl.style.top = 0.56 * vh + 'px';
        specsEl.style.transform = 'translateY(-50%)';
      } else {
        const pad = mob ? 16 : 28;
        const spW = Math.min(640, vw - pad * 2);
        specsEl.style.width = spW + 'px';
        specsEl.style.left = (vw - spW) / 2 + 'px';
        specsEl.style.right = '';
        specsEl.style.top = sumCy + topH / 2 + (mob ? 18 : 26) + 'px';
        specsEl.style.transform = '';
      }

      applyCamera();
      applyModelTicker();
      applyColourTicker();
      applySlides();
      positionPill(darkPill, darkHdr, state.pillDarkPos);
      positionPill(lightPill, lightHdr, state.pillLightPos);
    }

    function currentScale() {
      return 1 + 1.23 * state.zoom + state.push;
    }

    function liveHubScreen() {
      const s = currentScale();
      const g = MODELS[state.model].geo;
      return {
        x: geo.ox + (geo.hubX - geo.ox) * s,
        y: geo.oy + (geo.hubY - geo.oy) * s,
        rimScreenR: g.rimR * geo.k * s,
      };
    }

    function applyCamera() {
      const s = currentScale();
      const { ox, oy } = geo;
      world.style.transform = `translate(${ox}px, ${oy}px) scale(${s}) translate(${-ox}px, ${-oy}px)`;
    }

    function applyTrack(trackEl, els, pos, spacing) {
      trackEl.style.transform = `translateX(${geo.vw / 2 - pos * spacing}px)`;
      els.forEach((el, i) => {
        el.style.left = i * spacing + 'px';
        const d = Math.min(1, Math.abs(i - pos));
        el.style.opacity = String(lerp(1, 0.38, d));
        el.style.transform = `scale(${lerp(1, 0.86, d)})`;
        el.classList.toggle('cur', Math.abs(i - pos) < 0.45);
      });
    }

    function applyModelTicker() {
      applyTrack(trackModel, tkModelEls, state.tickerModelPos, geo.modelSpacing);
    }

    function applyColourTicker() {
      applyTrack(trackColour, tkColourEls, state.tickerColourPos, geo.spacing);
    }

    function applySlides() {
      const tx = state.slideDark ? `${state.slideDark}px 0` : '';
      world.style.translate = tx;
      ticker.style.translate = tx;
      wheelCardsEl.style.translate = tx;
      interiorEl.style.translate = tx;
      matCardsEl.style.translate = tx;
      topboxEl.style.transform = state.slideTop ? `translateX(${state.slideTop}px)` : '';
    }

    function positionPill(pillEl, hdrEl, posIndex) {
      const tabsEl = hdrEl.querySelector('.tabs');
      const w = tabsEl.clientWidth / 6;
      pillEl.style.width = w + 'px';
      pillEl.style.transform = `translateX(${posIndex * w}px)`;
    }

    function updateHeaderTabs(stepIdx) {
      const targetTab = STEP_TO_TAB[stepIdx];
      darkHdr.querySelectorAll('.tab').forEach((el, idx) => {
        el.classList.toggle('active', idx === targetTab);
      });
      lightHdr.querySelectorAll('.tab').forEach((el, idx) => {
        el.classList.toggle('active', idx === targetTab);
      });
    }

    function crossfadeBrandEl(brandEl, text) {
      const oldSpan = brandEl.querySelector('.cur');
      if (oldSpan && oldSpan.textContent === text) return;
      if (oldSpan) {
        oldSpan.classList.remove('cur');
        oldSpan.style.opacity = '0';
        setTimeout(() => oldSpan.remove(), 320);
      }
      const nextSpan = document.createElement('span');
      nextSpan.className = 'cur';
      nextSpan.textContent = text;
      nextSpan.style.opacity = '0';
      brandEl.appendChild(nextSpan);
      void nextSpan.offsetWidth;
      nextSpan.style.opacity = '1';
    }

    let priceAnimCancel = null;
    function animateTotalPrice() {
      const { totalPrice: toVal } = computeBuildPricing(
        MODELS[state.model],
        state.paint,
        state.wheel,
        state.mat
      );
      if (priceAnimCancel) priceAnimCancel.cancelled = true;
      const fromVal = state.displayedPrice;
      if (Math.round(fromVal) === Math.round(toVal)) {
        const formatted = formatCurrency(toVal);
        darkPrice.textContent = formatted;
        lightPrice.textContent = formatted;
        return;
      }
      const start = performance.now();
      const token = { cancelled: false };
      priceAnimCancel = token;
      function stepPrice(now) {
        if (destroyed || token.cancelled) return;
        const raw = clamp((now - start) / 400, 0, 1);
        const val = lerp(fromVal, toVal, outCubic(raw));
        state.displayedPrice = val;
        const formatted = formatCurrency(val);
        darkPrice.textContent = formatted;
        lightPrice.textContent = formatted;
        if (raw < 1) requestAnimationFrame(stepPrice);
        else state.displayedPrice = toVal;
      }
      requestAnimationFrame(stepPrice);
    }

    function animateBrandAndPrice(modelIdx) {
      const mod = MODELS[modelIdx];
      document.title = `${mod.shortName} \u2014 Configurator`;
      crossfadeBrandEl(darkBrand, mod.shortName);
      crossfadeBrandEl(lightBrand, mod.shortName);
      animateTotalPrice();
    }

    function applyFraming(shotEl, fIdx) {
      if (fIdx === 0) {
        shotEl.style.transformOrigin = '50% 50%';
        shotEl.style.transform = 'scale(1)';
      } else if (fIdx % 2 === 1) {
        shotEl.style.transformOrigin = '28% 38%';
        shotEl.style.transform = 'scale(1.55)';
      } else {
        shotEl.style.transformOrigin = '72% 62%';
        shotEl.style.transform = 'scale(1.45)';
      }
    }

    function setCardInteractivity(step) {
      trackModel.style.pointerEvents = step === 0 ? 'auto' : 'none';
      trackColour.style.pointerEvents = step === 1 ? 'auto' : 'none';
      ticker.style.pointerEvents = step === 0 || step === 1 ? 'auto' : 'none';
      wheelCardsEl.style.pointerEvents = step === 2 ? 'auto' : 'none';
      matCardsEl.style.pointerEvents = step === 3 ? 'auto' : 'none';
    }

    function renderSummary(fadeInAssets = false) {
      const m = MODELS[state.model];
      const p = m.paints[state.paint];
      const wName = m.wheels[state.wheel];
      const intItem = m.interiors[state.mat];
      const assets = modelAssets[state.model];
      const thUrl = assets.wheels[state.wheel].thumbUrl;
      const swUrl = assets.swatches[state.mat];
      const op = fadeInAssets ? '0' : '1';
      const fullName = formatFullModelName(m);
      const pricing = computeBuildPricing(m, state.paint, state.wheel, state.mat);

      const getFinHtml = (mode) => {
        if (mode === 'lease') {
          return `${formatCurrency(computeMonthlyEstimate(pricing.totalPrice, 'lease'))} / mo<span class="fin-note">36 mo · 15% down est.</span>`;
        }
        if (mode === 'finance') {
          return `${formatCurrency(computeMonthlyEstimate(pricing.totalPrice, 'finance'))} / mo<span class="fin-note">60 mo · 5.9% APR est.</span>`;
        }
        return `${formatCurrency(pricing.totalPrice)}<span class="fin-note">Base ${formatCurrency(pricing.basePrice)} + Options ${formatCurrency(pricing.optionsTotal)}</span>`;
      };

      specsEl.innerHTML =
        `<div class="sc wide sc-stack">` +
          `<div class="sc-lbl">Model</div>` +
          `<div class="sc-val sc-model">${fullName}</div>` +
          `<div class="sc-price-tag">Base MSRP ${formatCurrency(pricing.basePrice)}${pricing.optionsTotal > 0 ? ` · Selected Options + ${formatCurrency(pricing.optionsTotal)}` : ' · Standard Specification'}</div>` +
        `</div>` +
        `<div class="sc">` +
          `<div class="sc-lbl">${m.specs.a[0]}</div>` +
          `<div class="sc-val">${m.specs.a[1]}</div>` +
        `</div>` +
        `<div class="sc">` +
          `<div class="sc-lbl">${m.specs.b[0]}</div>` +
          `<div class="sc-val">${m.specs.b[1]}</div>` +
        `</div>` +
        `<div class="sc">` +
          `<div class="sc-lbl">Colour</div>` +
          `<div class="sc-row">` +
            `<div><div class="sc-val">${p.name}</div><div class="sc-price-tag">${formatOptionDelta(pricing.paintPrice)}</div></div>` +
            `<div class="sc-dot sum-fade" style="background:${p.dot};opacity:${op}"></div>` +
          `</div>` +
        `</div>` +
        `<div class="sc">` +
          `<div class="sc-lbl">Wheels</div>` +
          `<div class="sc-row">` +
            `<div><div class="sc-val">${wName}</div><div class="sc-price-tag">${formatOptionDelta(pricing.wheelPrice)}</div></div>` +
            `<img class="sc-wthumb sum-fade" src="${thUrl}" alt="${wName}" style="opacity:${op}">` +
          `</div>` +
        `</div>` +
        `<div class="sc wide">` +
          `<div style="min-width:0">` +
            `<div class="sc-lbl">Interior</div>` +
            `<div class="sc-val">${intItem.name}${intItem.sub ? ' \u2014 ' + intItem.sub : ''}</div>` +
            `<div class="sc-price-tag">${formatOptionDelta(pricing.interiorPrice)}</div>` +
          `</div>` +
          `<div class="sc-swatch sum-fade" style="opacity:${op}">` +
            `<div class="sw-l" style="background-image:url('${swUrl}')"></div>` +
            `<div class="sw-r" style="background-image:url('${swUrl}')"></div>` +
          `</div>` +
        `</div>` +
        `<div class="sc-fin-bar">` +
          `<div class="fin-pills">` +
            `<button type="button" class="fin-pill${state.finMode === 'cash' ? ' active' : ''}" data-fin="cash">Cash</button>` +
            `<button type="button" class="fin-pill${state.finMode === 'lease' ? ' active' : ''}" data-fin="lease">Lease 36m</button>` +
            `<button type="button" class="fin-pill${state.finMode === 'finance' ? ' active' : ''}" data-fin="finance">Finance 60m</button>` +
          `</div>` +
          `<div class="fin-val" id="finValDisplay">${getFinHtml(state.finMode)}</div>` +
        `</div>` +
        `<div class="sc-actions">` +
          `<div class="sc-action-btns">` +
            `<button type="button" class="share-btn" id="saveBuildBtn">Save &amp; Share Build</button>` +
            `<button type="button" class="share-btn" id="printBuildBtn">Print Spec Sheet</button>` +
          `</div>` +
          `<span class="share-code-pill" id="shareCodeLabel"></span>` +
        `</div>`;

      const finValEl = specsEl.querySelector('#finValDisplay');
      specsEl.querySelectorAll('.fin-pill[data-fin]').forEach((btn) => {
        btn.addEventListener('click', () => {
          state.finMode = btn.dataset.fin;
          specsEl.querySelectorAll('.fin-pill').forEach((b) => b.classList.toggle('active', b === btn));
          finValEl.innerHTML = getFinHtml(state.finMode);
        });
      });

      specsEl.querySelector('#printBuildBtn').addEventListener('click', () => {
        window.print();
      });

      const saveBtn = specsEl.querySelector('#saveBuildBtn');
      const codeLabel = specsEl.querySelector('#shareCodeLabel');
      saveBtn.addEventListener('click', async () => {
        saveBtn.disabled = true;
        saveBtn.textContent = 'Saving...';
        try {
          const saved = await saveConfiguration({
            modelId: m.id,
            paintIndex: state.paint,
            wheelIndex: state.wheel,
            interiorIndex: state.mat,
          });
          const url = new URL(window.location.href);
          url.searchParams.set('build', saved.shareCode);
          window.history.replaceState({}, '', url.toString());
          if (navigator.clipboard?.writeText) {
            navigator.clipboard.writeText(url.toString()).catch(() => {});
          }
          codeLabel.textContent = `Saved: ${saved.shareCode} (link copied)`;
          saveBtn.textContent = 'Build Saved';
          setShareInfo({ saving: false, code: saved.shareCode, copied: true });
        } catch (err) {
          codeLabel.textContent = err.message || 'Save failed';
          saveBtn.textContent = 'Save & Share Build';
        } finally {
          saveBtn.disabled = false;
        }
      });

      topImgs.forEach((img, i) => img.classList.toggle('on', i === state.paint));
    }

    // Floating arrow cursor
    const cursor = {
      tx: window.innerWidth * 0.65,
      ty: window.innerHeight * 0.5,
      x: window.innerWidth * 0.65,
      y: window.innerHeight * 0.5,
      angle: 0,
      vis: 0,
      ghostMult: 1,
      hasMoved: false,
    };

    const onPointerMove = (e) => {
      if (e.pointerType === 'touch') return;
      cursor.tx = e.clientX;
      cursor.ty = e.clientY;
      if (!cursor.hasMoved) {
        cursor.x = cursor.tx;
        cursor.y = cursor.ty;
        cursor.hasMoved = true;
      }
    };
    window.addEventListener('pointermove', onPointerMove);

    let arrowRaf = 0;
    function tickArrow() {
      if (destroyed) return;
      const targetVis = (state.step === 0 || state.step === 1) && !geo.mob && cursor.hasMoved ? 1 : 0;
      const targetAngle = cursor.tx < geo.vw / 2 ? 180 : 0;
      cursor.x += (cursor.tx - cursor.x) * 0.22;
      cursor.y += (cursor.ty - cursor.y) * 0.22;
      cursor.angle += (targetAngle - cursor.angle) * 0.18;
      cursor.vis += (targetVis - cursor.vis) * 0.12;

      if (cursor.vis > 0.005) {
        arrowEl.style.transform = `translate(${cursor.x + 16}px, ${cursor.y + 14}px) rotate(${cursor.angle}deg)`;
        arrowEl.style.opacity = String(cursor.vis * cursor.ghostMult);
      } else {
        arrowEl.style.opacity = '0';
      }
      arrowRaf = requestAnimationFrame(tickArrow);
    }
    arrowRaf = requestAnimationFrame(tickArrow);

    // 1-deep request queue
    let running = false;
    let queued = null;
    let lastScrollTime = 0;

    function enqueue(req) {
      if (running) {
        queued = req;
        return;
      }
      runRequest(req);
    }

    async function runRequest(req) {
      running = true;
      try {
        await executeRequest(req);
      } finally {
        running = false;
        if (!destroyed && queued) {
          const next = queued;
          queued = null;
          if (next.type === 'scroll') {
            const wait = Math.max(0, 1100 - (performance.now() - lastScrollTime));
            if (wait > 0) {
              setTimeout(() => !destroyed && enqueue(next), wait);
              return;
            }
          }
          runRequest(next);
        }
      }
    }

    async function executeRequest(req) {
      const curModel = MODELS[state.model];
      if (req.type === 'scroll') {
        lastScrollTime = performance.now();
        const dir = req.dir;
        if (state.step === 0) {
          const idx = clamp(state.model + dir, 0, MODELS.length - 1);
          if (idx !== state.model) await doModel(idx);
        } else if (state.step === 1) {
          const idx = clamp(state.paint + dir, 0, curModel.paints.length - 1);
          if (idx !== state.paint) await doColour(idx);
        } else if (state.step === 2) {
          const idx = clamp(state.wheel + dir, 0, curModel.wheels.length - 1);
          if (idx !== state.wheel) await doWheel(idx);
        } else if (state.step === 3) {
          const idx = clamp(state.mat + dir, 0, curModel.interiors.length - 1);
          if (idx !== state.mat) await doMaterial(idx);
        }
        return;
      }

      if (req.type === 'model' && state.step === 0) {
        if (req.index !== state.model) await doModel(req.index);
      } else if (req.type === 'colour' && state.step === 1) {
        if (req.index !== state.paint) await doColour(req.index);
      } else if (req.type === 'wheel' && state.step === 2) {
        if (req.index !== state.wheel) await doWheel(req.index);
      } else if (req.type === 'mat' && state.step === 3) {
        if (req.index !== state.mat) await doMaterial(req.index);
      } else if (req.type === 'step') {
        await doStep(req.step);
      }
    }

    async function doModel(newIdx) {
      const oldIdx = state.model;
      if (newIdx === oldIdx) return;
      const fromPos = state.tickerModelPos;

      tween(550, (t) => {
        cursor.ghostMult = 1 - 0.75 * Math.sin(Math.PI * t);
      }, { delay: 50, onDone: () => { cursor.ghostMult = 1; } });

      const tickerP = tween(620, (t) => {
        state.tickerModelPos = lerp(fromPos, newIdx, t);
        applyModelTicker();
      }, { ease: tickerEase });

      const wasReady = isModelReady(newIdx);
      if (!wasReady) {
        showModelProgress(0.05);
        await Promise.all([
          tickerP,
          ensureModelReady(newIdx, (pct) => showModelProgress(pct)),
        ]);
        hideModelProgress();
      }

      state.model = newIdx;
      state.paint = 0;
      state.wheel = 0;
      state.mat = 0;
      state.rimAngle = 0;
      state.framingIdx = 0;

      snapStageToDefaults(newIdx);
      syncActiveModelDom(newIdx);
      computeLayout();
      animateBrandAndPrice(newIdx);

      const oldStage = modelStages[oldIdx];
      const newStage = modelStages[newIdx];
      const maxR = Math.hypot(geo.vw / 2, Math.max(geo.cy, geo.vh - geo.cy));

      const circleP = (async () => {
        if (wasReady) await waitMs(100);
        state.zTopStage += 1;
        newStage.style.zIndex = state.zTopStage;
        newStage.classList.add('vis');
        newStage.style.clipPath = `circle(0px at ${geo.vw / 2}px ${geo.cy}px)`;

        await tween(530, (_, raw) => {
          const sec = raw * 0.53;
          const tblR = logTableInterp(COLOUR_RAD_TABLE, sec);
          const r = (tblR / 316) * maxR;
          newStage.style.clipPath = `circle(${r}px at ${geo.vw / 2}px ${geo.cy}px)`;
        });
        newStage.style.clipPath = '';
        oldStage.classList.remove('vis');
      })();

      await Promise.all([tickerP, circleP]);
    }

    async function doColour(newIdx) {
      const oldIdx = state.paint;
      state.paint = newIdx;
      animateTotalPrice();
      const fromPos = state.tickerColourPos;

      tween(550, (t) => {
        cursor.ghostMult = 1 - 0.75 * Math.sin(Math.PI * t);
      }, { delay: 50, onDone: () => { cursor.ghostMult = 1; } });

      const tickerP = tween(620, (t) => {
        state.tickerColourPos = lerp(fromPos, newIdx, t);
        applyColourTicker();
      }, { ease: tickerEase });

      const layers = modelDom[state.model].paintLayers;
      const oldLayer = layers[oldIdx];
      const newLayer = layers[newIdx];
      const maxR = Math.hypot(geo.vw / 2, Math.max(geo.cy, geo.vh - geo.cy));

      const circleP = (async () => {
        await waitMs(100);
        state.zTopPaint += 1;
        newLayer.style.zIndex = state.zTopPaint;
        newLayer.classList.add('vis');
        newLayer.style.clipPath = `circle(0px at ${geo.vw / 2}px ${geo.cy}px)`;

        await tween(530, (_, raw) => {
          const sec = raw * 0.53;
          const tblR = logTableInterp(COLOUR_RAD_TABLE, sec);
          const r = (tblR / 316) * maxR;
          newLayer.style.clipPath = `circle(${r}px at ${geo.vw / 2}px ${geo.cy}px)`;
        });
        newLayer.style.clipPath = '';
        oldLayer.classList.remove('vis');
      })();

      await Promise.all([tickerP, circleP]);
    }

    function setSlotRimAngle(angleDeg) {
      state.rimAngle = angleDeg;
      const w = state.wheel;
      const stacks = modelDom[state.model].slotStacks;
      stacks.rear[w].rim.style.transform = `rotate(${angleDeg}deg)`;
      stacks.front[w].rim.style.transform = `rotate(${angleDeg}deg)`;
    }

    let landingSpinToken = null;
    function cancelLandingSpin() {
      if (landingSpinToken) {
        landingSpinToken.cancelled = true;
        landingSpinToken = null;
      }
    }

    async function doWheel(newIdx) {
      cancelLandingSpin();
      const oldIdx = state.wheel;
      state.wheel = newIdx;
      animateTotalPrice();
      wcEls.forEach((el, i) => el.classList.toggle('sel', i === newIdx));

      const g = MODELS[state.model].geo;
      const b = (g.rimR * geo.k * currentScale()) / 0.55;
      const startAngle = state.rimAngle;

      const dom = modelDom[state.model];
      const oldRear = dom.slotStacks.rear[oldIdx];
      const oldFront = dom.slotStacks.front[oldIdx];
      const newRear = dom.slotStacks.rear[newIdx];
      const newFront = dom.slotStacks.front[newIdx];

      [newRear, newFront].forEach((st) => {
        st.rs.style.opacity = '0';
        st.rim.style.transform = 'rotate(210deg)';
        st.rim.style.filter = `blur(${3.2 * b}px) brightness(0.3)`;
        st.cal.style.filter = 'brightness(0.3)';
      });

      const dipP = tween(360, (t) => {
        const op = 0.85 * Math.sin(Math.PI * t);
        dom.dipEls.rear.style.opacity = String(op);
        dom.dipEls.front.style.opacity = String(op);
      }, {
        delay: 50,
        onDone: () => {
          dom.dipEls.rear.style.opacity = '0';
          dom.dipEls.front.style.opacity = '0';
        },
      });

      const oldP = tween(220, (_, raw) => {
        const sec = raw * 0.22;
        const dAng = 0.5 * 1400 * sec * sec;
        const blurPx = lerp(0, 3.2 * b, raw);
        const bri = lerp(1, 0.3, raw);
        const op = raw > 0.6 ? 1 - (raw - 0.6) / 0.4 : 1;
        [oldRear, oldFront].forEach((st) => {
          st.rim.style.transform = `rotate(${startAngle + dAng}deg)`;
          st.rim.style.filter = `blur(${blurPx}px) brightness(${bri})`;
          st.rs.style.opacity = String(op);
        });
      }, {
        delay: 120,
        onDone: () => {
          [oldRear, oldFront].forEach((st) => {
            st.rs.style.opacity = '0';
            st.rim.style.filter = '';
            st.rim.style.transform = '';
          });
        },
      });

      const newP = tween(300, (_, raw) => {
        const u = 1 - raw;
        const ang = 210 * u * u;
        const blurPx = lerp(3.2 * b, 0, raw);
        const bri = lerp(0.3, 1, raw);
        const op = raw < 0.25 ? raw / 0.25 : 1;
        [newRear, newFront].forEach((st) => {
          st.rim.style.transform = `rotate(${ang}deg)`;
          st.rim.style.filter = `blur(${blurPx}px) brightness(${bri})`;
          st.cal.style.filter = `brightness(${bri})`;
          st.rs.style.opacity = String(op);
        });
      }, {
        delay: 170,
        onDone: () => {
          state.rimAngle = 0;
          [newRear, newFront].forEach((st) => {
            st.rim.style.transform = 'rotate(0deg)';
            st.rim.style.filter = '';
            st.cal.style.filter = '';
            st.rs.style.opacity = '1';
          });
        },
      });

      await Promise.all([dipP, oldP, newP]);
    }

    async function doMaterial(newIdx) {
      const oldIdx = state.mat;
      state.mat = newIdx;
      animateTotalPrice();
      mcEls.forEach((el, i) => el.classList.toggle('sel', i === newIdx));

      await waitMs(130);
      state.framingIdx += 1;
      shotEls.forEach((sh) => applyFraming(sh, state.framingIdx));
      await waitMs(230);

      const oldShot = shotEls[oldIdx];
      const newShot = shotEls[newIdx];
      state.zTopShot += 1;
      newShot.style.zIndex = state.zTopShot;
      newShot.classList.add('vis');
      const cx = geo.vw / 2;
      const cy = geo.vh / 2;
      const halfDiag = Math.hypot(geo.vw, geo.vh) / 2;
      newShot.style.clipPath = `circle(0px at ${cx}px ${cy}px)`;

      await tween(990, (_, raw) => {
        const sec = raw * 0.99;
        const tblR = logTableInterp(MAT_RAD_TABLE, sec);
        const r = (tblR / 316) * halfDiag;
        newShot.style.clipPath = `circle(${r}px at ${cx}px ${cy}px)`;
      });

      newShot.style.clipPath = '';
      oldShot.classList.remove('vis');
    }

    function animatePill(pillEl, hdrEl, targetIdx, duration = 600, delay = 0) {
      const startIdx = hdrEl === darkHdr ? state.pillDarkPos : state.pillLightPos;
      return tween(duration, (t) => {
        const p = lerp(startIdx, targetIdx, t);
        if (hdrEl === darkHdr) state.pillDarkPos = p;
        else state.pillLightPos = p;
        positionPill(pillEl, hdrEl, p);
      }, { delay, ease: outCubic });
    }

    function fadeWheelCards(show, staggers) {
      return Promise.all(
        wcEls.map((el, i) => {
          const from = parseFloat(el.style.opacity || '0');
          const to = show ? 1 : 0;
          return tween(500, (t) => {
            el.style.opacity = String(lerp(from, to, t));
          }, { delay: staggers[i], ease: outCubic });
        })
      );
    }

    function fadeMatCards(show, reverse = false) {
      return Promise.all(
        mcEls.map((el, i) => {
          const from = parseFloat(el.style.opacity || '0');
          const to = show ? 1 : 0;
          const idx = reverse ? mcEls.length - 1 - i : i;
          return tween(200, (t) => {
            el.style.opacity = String(lerp(from, to, t));
          }, { delay: show ? 500 + idx * 75 : idx * 50, ease: outCubic });
        })
      );
    }

    async function doStep(target) {
      const cur = state.step;
      if (target === cur) return;

      if (cur === 4 && target < 4) {
        await finishToDark(target);
        return;
      }
      if (target === 4) {
        await darkToFinish();
        return;
      }
      if (cur === 0 && target === 1) {
        await modelToColours();
        return;
      }
      if (cur === 1 && target === 0) {
        await coloursToModel();
        return;
      }
      if (cur <= 1 && target === 3) {
        await tickerToWheels(false, cur);
        await wheelsToInterior();
        return;
      }
      if (cur === 3 && target <= 1) {
        await interiorToWheels(false);
        await wheelsToTicker(target);
        return;
      }
      if (cur <= 1 && target === 2) {
        await tickerToWheels(true, cur);
      } else if (cur === 2 && target <= 1) {
        await wheelsToTicker(target);
      } else if (cur === 2 && target === 3) {
        await wheelsToInterior();
      } else if (cur === 3 && target === 2) {
        await interiorToWheels(true);
      }
    }

    async function modelToColours() {
      setCardInteractivity(-1);
      updateHeaderTabs(1);
      const pillP = animatePill(darkPill, darkHdr, 2, 600, 0);
      const fadeP = tween(600, (t) => {
        trackModel.style.opacity = String(1 - t);
        trackColour.style.opacity = String(t);
      });
      await Promise.all([pillP, fadeP]);
      state.step = 1;
      setCardInteractivity(1);
    }

    async function coloursToModel() {
      setCardInteractivity(-1);
      updateHeaderTabs(0);
      const pillP = animatePill(darkPill, darkHdr, 0, 600, 0);
      const fadeP = tween(600, (t) => {
        trackColour.style.opacity = String(1 - t);
        trackModel.style.opacity = String(t);
      });
      await Promise.all([pillP, fadeP]);
      state.step = 0;
      setCardInteractivity(0);
    }

    async function tickerToWheels(withLandingSpin = true, fromStep = 1) {
      setCardInteractivity(-1);
      updateHeaderTabs(2);
      const activeTrack = fromStep === 0 ? trackModel : trackColour;
      const pillP = animatePill(darkPill, darkHdr, 3, 600, 0);
      const tickerP = tween(600, (t) => {
        ticker.style.opacity = String(1 - t);
      });
      const zoomP = tween(1250, (t) => {
        state.zoom = t;
        applyCamera();
      }, { delay: 600, ease: inOutQuart });
      const cardsP = fadeWheelCards(true, [710, 810, 880]);

      if (withLandingSpin) {
        cancelLandingSpin();
        const token = { cancelled: false };
        landingSpinToken = token;
        tween(3200, (_, raw) => {
          if (token.cancelled) return;
          const sec = raw * 3.2;
          const ang =
            sec < 0.3
              ? (95 * sec * sec) / 0.6
              : 14.25 + 95 * (sec - 0.3) - (95 * (sec - 0.3) * (sec - 0.3)) / 5.8;
          setSlotRimAngle(-ang);
        }, { delay: 1580, onDone: () => { if (landingSpinToken === token) landingSpinToken = null; } });
      }

      await Promise.all([pillP, tickerP, zoomP, cardsP]);
      activeTrack.style.opacity = '1';
      state.step = 2;
      setCardInteractivity(2);
    }

    async function wheelsToTicker(targetStep = 1) {
      cancelLandingSpin();
      setCardInteractivity(-1);
      updateHeaderTabs(targetStep);
      trackModel.style.opacity = targetStep === 0 ? '1' : '0';
      trackColour.style.opacity = targetStep === 1 ? '1' : '0';
      const pillP = animatePill(darkPill, darkHdr, STEP_TO_TAB[targetStep], 600, 0);
      const cardsP = fadeWheelCards(false, [200, 130, 0]);
      const startZ = state.zoom;
      const zoomP = tween(1250, (t) => {
        state.zoom = lerp(startZ, 0, t);
        applyCamera();
      }, { delay: 250, ease: inOutQuart });
      await Promise.all([pillP, cardsP, zoomP]);
      await tween(600, (t) => {
        ticker.style.opacity = String(t);
      });
      state.step = targetStep;
      setCardInteractivity(targetStep);
    }

    async function wheelsToInterior() {
      cancelLandingSpin();
      setCardInteractivity(-1);
      updateHeaderTabs(3);
      state.framingIdx = 0;
      shotEls.forEach((sh, i) => {
        applyFraming(sh, 0);
        sh.classList.toggle('vis', i === state.mat);
        sh.style.zIndex = i === state.mat ? 2 : 1;
        sh.style.clipPath = '';
      });

      const cardsP = fadeWheelCards(false, [0, 130, 200]);
      const pillP = animatePill(darkPill, darkHdr, 4, 600, 100);
      const pushP = tween(1300, (t) => {
        state.push = lerp(0, 0.22, t);
        applyCamera();
      }, { ease: outCubic });

      const discP = (async () => {
        await waitMs(420);
        const maxDiag = 1.2 * Math.hypot(geo.vw, geo.vh);
        await tween(650, (_, raw) => {
          const sec = raw * 0.65;
          const val = logTableInterp(INTERIOR_RAD_TABLE, sec);
          const { x, y, rimScreenR } = liveHubScreen();
          const r = Math.min(maxDiag, (val / 25) * rimScreenR);
          const fScale = Math.pow(Math.max(1, 330 / val), 0.45);
          interiorEl.style.clipPath = `circle(${r}px at ${x}px ${y}px)`;
          frameEl.style.transform = `translate(${x}px, ${y}px) scale(${fScale}) translate(${-x}px, ${-y}px)`;
        });
        interiorEl.style.clipPath = 'none';
        await tween(200, (t) => {
          const fScale = lerp(1.02, 1, t);
          const { x, y } = liveHubScreen();
          frameEl.style.transform = `translate(${x}px, ${y}px) scale(${fScale}) translate(${-x}px, ${-y}px)`;
        }, { ease: outCubic, onDone: () => { frameEl.style.transform = ''; } });
      })();

      const matP = fadeMatCards(true, false);
      await Promise.all([cardsP, pillP, pushP, discP, matP]);
      state.step = 3;
      setCardInteractivity(3);
    }

    async function interiorToWheels(showCards = true) {
      setCardInteractivity(-1);
      updateHeaderTabs(2);
      const pillP = animatePill(darkPill, darkHdr, 3, 600, 0);
      const matP = fadeMatCards(false, true);

      const discP = (async () => {
        const maxDiag = 1.2 * Math.hypot(geo.vw, geo.vh);
        await tween(650, (_, raw) => {
          const inv = 1 - raw;
          const sec = inv * 0.65;
          const val = logTableInterp(INTERIOR_RAD_TABLE, sec);
          const { x, y, rimScreenR } = liveHubScreen();
          let r = Math.min(maxDiag, (val / 25) * rimScreenR);
          if (raw > 0.85) r *= 1 - (raw - 0.85) / 0.15;
          const fScale = Math.pow(Math.max(1, 330 / val), 0.45);
          interiorEl.style.clipPath = `circle(${Math.max(0, r)}px at ${x}px ${y}px)`;
          frameEl.style.transform = `translate(${x}px, ${y}px) scale(${fScale}) translate(${-x}px, ${-y}px)`;
        });
        interiorEl.style.clipPath = 'circle(0px at 50% 50%)';
        frameEl.style.transform = '';
      })();

      const startPush = state.push;
      const pushP = tween(1100, (t) => {
        state.push = lerp(startPush, 0, t);
        applyCamera();
      }, { delay: 300, ease: inOutCubic });

      const cardsP = showCards ? fadeWheelCards(true, [350, 450, 520]) : Promise.resolve();
      await Promise.all([pillP, matP, discP, pushP, cardsP]);
      state.step = 2;
      if (showCards) setCardInteractivity(2);
    }

    async function darkToFinish() {
      setCardInteractivity(-1);
      renderSummary(true);
      updateHeaderTabs(4);

      state.pillLightPos = STEP_TO_TAB[state.step];
      positionPill(lightPill, lightHdr, state.pillLightPos);
      lightEl.classList.add('active');

      const pillDarkP = animatePill(darkPill, darkHdr, 5, 600, 50);
      const pillLightP = animatePill(lightPill, lightHdr, 5, 600, 50);

      const wipeP = tween(1400, (t) => {
        const pct = lerp(100, 0, t);
        lightEl.style.clipPath = `inset(0 0 0 ${pct}%)`;
      }, { ease: wipeEase });

      const slideP = tween(1800, (t) => {
        state.slideTop = lerp(-geo.slideDist, 0, t);
        applySlides();
      }, { ease: outCubic });

      const fadeP = tween(300, (t) => {
        specsEl.querySelectorAll('.sum-fade').forEach((el) => {
          el.style.opacity = String(t);
        });
      }, { delay: 450 });

      await Promise.all([pillDarkP, pillLightP, wipeP, slideP, fadeP]);
      lightEl.style.clipPath = 'inset(0 0 0 0)';
      await waitMs(400);
      state.step = 4;
    }

    function snapDarkToStep(target) {
      state.zoom = target >= 2 ? 1 : 0;
      state.push = target === 3 ? 0.22 : 0;
      applyCamera();

      ticker.style.opacity = target <= 1 ? '1' : '0';
      trackModel.style.opacity = target === 0 ? '1' : '0';
      trackColour.style.opacity = target === 1 ? '1' : '0';
      wcEls.forEach((el) => { el.style.opacity = target === 2 ? '1' : '0'; });
      mcEls.forEach((el) => { el.style.opacity = target === 3 ? '1' : '0'; });

      if (target === 3) {
        interiorEl.style.clipPath = 'none';
        frameEl.style.transform = '';
        state.framingIdx = 0;
        shotEls.forEach((sh, i) => {
          applyFraming(sh, 0);
          sh.classList.toggle('vis', i === state.mat);
          sh.style.zIndex = i === state.mat ? 2 : 1;
          sh.style.clipPath = '';
        });
      } else {
        interiorEl.style.clipPath = 'circle(0px at 50% 50%)';
        frameEl.style.transform = '';
      }

      state.pillDarkPos = STEP_TO_TAB[target];
      positionPill(darkPill, darkHdr, state.pillDarkPos);
    }

    async function finishToDark(target) {
      snapDarkToStep(target);
      updateHeaderTabs(target);

      const pillLightP = animatePill(lightPill, lightHdr, STEP_TO_TAB[target], 600, 50);
      const wipeP = tween(1400, (t) => {
        const pct = lerp(0, 100, t);
        lightEl.style.clipPath = `inset(0 ${pct}% 0 0)`;
      }, { ease: wipeEase });
      const slideP = tween(1800, (t) => {
        state.slideDark = lerp(geo.slideDist, 0, t);
        applySlides();
      }, { ease: outCubic });

      await Promise.all([pillLightP, wipeP, slideP]);
      lightEl.classList.remove('active');
      lightEl.style.clipPath = 'inset(0 0 0 100%)';
      state.slideDark = 0;
      applySlides();
      state.step = target;
      setCardInteractivity(target);
    }

    // Bind header tabs & buttons
    const tabClickHandlers = [];
    [darkHdr, lightHdr].forEach((hdr) => {
      hdr.querySelectorAll('.tab[data-step]').forEach((btn) => {
        const fn = (e) => {
          e.stopPropagation();
          enqueue({ type: 'step', step: Number(btn.dataset.step) });
        };
        btn.addEventListener('click', fn);
        tabClickHandlers.push([btn, fn]);
      });
    });

    const onNextClick = (e) => {
      e.stopPropagation();
      const next = Math.min(4, state.step + 1);
      if (next !== state.step) enqueue({ type: 'step', step: next });
    };
    nextBtn.addEventListener('click', onNextClick);

    const onCheckoutClick = (e) => {
      e.stopPropagation();
      setCheckoutState({
        model: MODELS[state.model],
        paintIndex: state.paint,
        wheelIndex: state.wheel,
        interiorIndex: state.mat,
      });
    };
    checkoutBtn.addEventListener('click', onCheckoutClick);

    const onDarkClick = (e) => {
      if (state.step !== 0 && state.step !== 1) return;
      if (e.target.closest('header, #ticker, button')) return;
      const dir = e.clientX < geo.vw / 2 ? -1 : 1;
      if (state.step === 0) {
        const idx = clamp(state.model + dir, 0, MODELS.length - 1);
        if (idx !== state.model) enqueue({ type: 'model', index: idx });
      } else {
        const idx = clamp(state.paint + dir, 0, MODELS[state.model].paints.length - 1);
        if (idx !== state.paint) enqueue({ type: 'colour', index: idx });
      }
    };
    darkEl.addEventListener('click', onDarkClick);

    // Wheel gesture detection
    let lastWheelTs = 0;
    let gestureStartTs = 0;
    let lastWheelDir = 0;
    let lastWheelAbs = 0;
    let gestureFired = false;

    const onWheel = (e) => {
      if (document.querySelector('.modal-backdrop')) return;
      if (state.step === 4 && geo.tab) return;
      e.preventDefault();
      if (state.step === 4) return;

      const now = performance.now();
      const delta = Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
      const abs = Math.abs(delta);
      if (abs < 1) return;
      const dir = delta > 0 ? 1 : -1;

      const quiet = now - lastWheelTs > 180;
      const dirChanged = dir !== lastWheelDir;
      const strongPush = abs >= 12 && abs >= lastWheelAbs * 1.6 && now - gestureStartTs >= 250;

      if (quiet || dirChanged || strongPush) {
        gestureStartTs = now;
        gestureFired = false;
      }
      lastWheelTs = now;
      lastWheelDir = dir;
      lastWheelAbs = abs;

      if (!gestureFired) {
        gestureFired = true;
        const sinceLast = now - lastScrollTime;
        if (!running && sinceLast >= 1100) {
          enqueue({ type: 'scroll', dir });
        } else if (running) {
          queued = { type: 'scroll', dir };
        } else {
          const wait = 1100 - sinceLast;
          queued = { type: 'scroll', dir };
          if (!running) {
            running = true;
            setTimeout(() => {
              running = false;
              const n = queued;
              queued = null;
              if (!destroyed && n) enqueue(n);
            }, wait);
          }
        }
      }
    };
    window.addEventListener('wheel', onWheel, { passive: false });

    // Touch swipe detection
    let touchStartX = 0;
    let touchStartY = 0;
    let touchTracking = false;

    const onTouchStart = (e) => {
      if (document.querySelector('.modal-backdrop')) return;
      if (state.step === 4 && geo.tab) return;
      if (e.touches.length !== 1) return;
      if (e.target.closest('#matCards')) return;
      touchStartX = e.touches[0].clientX;
      touchStartY = e.touches[0].clientY;
      touchTracking = true;
    };
    const onTouchEnd = (e) => {
      if (!touchTracking) return;
      touchTracking = false;
      if (state.step === 4) return;
      const t = e.changedTouches[0];
      const dx = t.clientX - touchStartX;
      const dy = t.clientY - touchStartY;
      if (Math.abs(dy) >= 50 && Math.abs(dy) > 1.2 * Math.abs(dx)) {
        enqueue({ type: 'scroll', dir: dy < 0 ? 1 : -1 });
      } else if ((state.step === 0 || state.step === 1) && Math.abs(dx) >= 50 && Math.abs(dx) > 1.2 * Math.abs(dy)) {
        enqueue({ type: 'scroll', dir: dx < 0 ? 1 : -1 });
      }
    };
    window.addEventListener('touchstart', onTouchStart, { passive: true });
    window.addEventListener('touchend', onTouchEnd, { passive: true });

    const onKeyDown = (e) => {
      if (document.querySelector('.modal-backdrop')) return;
      if (e.key === 'ArrowDown' || e.key === 'PageDown' || e.key === ' ') {
        if (state.step < 4) {
          e.preventDefault();
          enqueue({ type: 'scroll', dir: 1 });
        }
      } else if (e.key === 'ArrowUp' || e.key === 'PageUp') {
        if (state.step < 4) {
          e.preventDefault();
          enqueue({ type: 'scroll', dir: -1 });
        }
      } else if (e.key === 'ArrowLeft' && (state.step === 0 || state.step === 1)) {
        e.preventDefault();
        enqueue({ type: 'scroll', dir: -1 });
      } else if (e.key === 'ArrowRight' && (state.step === 0 || state.step === 1)) {
        e.preventDefault();
        enqueue({ type: 'scroll', dir: 1 });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('resize', computeLayout);

    engineRef.current = { state };

    async function boot() {
      document.title = `${MODELS[initModelIdx].shortName} \u2014 Configurator`;
      buildShellDom();
      computeLayout();
      setCardInteractivity(0);

      await Promise.all([
        ensureModelReady(initModelIdx),
        document.fonts.ready,
      ]);
      if (destroyed) return;

      syncActiveModelDom(initModelIdx);
      animateTotalPrice();
      computeLayout();
      app.classList.add('ready');

      scheduleBackgroundBuilds();
    }

    boot();

    return () => {
      destroyed = true;
      cancelAnimationFrame(arrowRaf);
      cancelLandingSpin();
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('wheel', onWheel);
      window.removeEventListener('touchstart', onTouchStart);
      window.removeEventListener('touchend', onTouchEnd);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('resize', computeLayout);
      nextBtn.removeEventListener('click', onNextClick);
      checkoutBtn.removeEventListener('click', onCheckoutClick);
      darkEl.removeEventListener('click', onDarkClick);
      tabClickHandlers.forEach(([btn, fn]) => btn.removeEventListener('click', fn));
    };
  }, [models, initialConfig]);

  const initialModel = models.find((m) => m.id === initialConfig?.modelId) || models[0];

  return (
    <div ref={rootRef}>
      <div id="app">
        <div id="dark">
          <header className="hdr dark" id="darkHdr">
            {onBackHome && (
              <button
                type="button"
                className="hdr-home-btn"
                title="Back to Showroom"
                aria-label="Back to Showroom"
                onClick={(e) => {
                  e.stopPropagation();
                  onBackHome();
                }}
              >
                <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M13 8H3M7 4L3 8l4 4" />
                </svg>
              </button>
            )}
            <div className="brand" id="darkBrand">
              <span className="cur">{initialModel.shortName}</span>
            </div>
            <nav className="tabs" aria-label="Configuration steps">
              <div className="pill" id="darkPill" />
              <button className="tab active" data-step="0" type="button">Model</button>
              <div className="tab inert">Aero</div>
              <button className="tab" data-step="1" type="button">Colours</button>
              <button className="tab" data-step="2" type="button">Wheels</button>
              <button className="tab" data-step="3" type="button">Interior</button>
              <button className="tab" data-step="4" type="button">Finish</button>
            </nav>
            <div className="price" id="darkPrice">{initialModel.price}</div>
            <button className="next-btn" id="nextBtn" type="button">
              <span>Next step</span>
              <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
                <path d="M3 8h10M9 4l4 4-4 4" />
              </svg>
            </button>
          </header>

          <div id="world">
            <div id="modelStages" />
          </div>

          <div id="interior">
            <div id="frame" />
          </div>

          <div id="ticker">
            <div id="trackModel" className="track" />
            <div id="trackColour" className="track" style={{ opacity: 0, pointerEvents: 'none' }} />
            <div id="modelProgress" />
          </div>

          <div id="wheelCards" />
          <div id="matCards" />
          <div id="disclaimer">
            Unofficial concept configurator, not affiliated with Porsche, BMW or Mercedes-Benz
          </div>

          <div id="arrow">
            <svg viewBox="0 0 28 28" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
              <path d="M5 14h18M17 8l6 6-6 6" />
            </svg>
          </div>
        </div>

        <div id="light">
          <header className="hdr light" id="lightHdr">
            {onBackHome && (
              <button
                type="button"
                className="hdr-home-btn"
                title="Back to Showroom"
                aria-label="Back to Showroom"
                onClick={(e) => {
                  e.stopPropagation();
                  onBackHome();
                }}
              >
                <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M13 8H3M7 4L3 8l4 4" />
                </svg>
              </button>
            )}
            <div className="brand" id="lightBrand">
              <span className="cur">{initialModel.shortName}</span>
            </div>
            <nav className="tabs" aria-label="Configuration steps">
              <div className="pill" id="lightPill" />
              <button className="tab" data-step="0" type="button">Model</button>
              <div className="tab inert">Aero</div>
              <button className="tab" data-step="1" type="button">Colours</button>
              <button className="tab" data-step="2" type="button">Wheels</button>
              <button className="tab" data-step="3" type="button">Interior</button>
              <button className="tab active" data-step="4" type="button">Finish</button>
            </nav>
            <div className="price" id="lightPrice">{initialModel.price}</div>
            <button className="next-btn" id="checkoutBtn" type="button">
              <span>Checkout</span>
              <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
                <path d="M3 8h10M9 4l4 4-4 4" />
              </svg>
            </button>
          </header>
          <div id="summaryBody">
            <div id="topbox" />
            <div id="specs" />
          </div>
        </div>
      </div>

      {checkoutState && (
        <CheckoutModal
          model={checkoutState.model}
          paintIndex={checkoutState.paintIndex}
          wheelIndex={checkoutState.wheelIndex}
          interiorIndex={checkoutState.interiorIndex}
          onClose={() => setCheckoutState(null)}
        />
      )}
    </div>
  );
}

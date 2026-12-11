# MAVERICKS — Bespoke Automotive Atelier

Full-stack luxury automotive showroom and real-time 3-model vehicle configurator built with **React (Vite)**, **Node.js (Express)**, and **PostgreSQL**, deployed on **Vercel**.

- **Live Production App:** https://mavericks-beta.vercel.app
- **Repository:** https://github.com/muhamedgad444-netizen/MAVERICKS

---

## Featured Fleet

1. **Porsche 911 Carrera S** — Guards Red, Gentian Blue, GT Silver, Chalk · 3 Forged Wheel Sets · 5 Cabin Trims
2. **BMW M4 Competition** — Isle of Man Green, São Paulo Yellow, Brooklyn Grey, Black Sapphire · 3 M Forged Wheel Sets · 2 Merino / Carbon Bucket Trims
3. **Mercedes-AMG GT 63** — Patagonia Red, Hyper Blue, Obsidian Black, Polar White · 3 AMG Forged Wheel Sets · 4 Nappa / Microcut Trims

## Key Features

- **Editorial Showroom Home Page**: Full-bleed 3-car dark architectural showroom hero, adaptive dark-to-alabaster sticky navigation, interactive factory paint preview cards, overhead spec comparison band, and one-click Alabaster Light / Obsidian Dark gallery toggle.
- **60fps Canvas & Motion Studio**:
  - Real-time canvas black-level clipping, wheel rim/caliper separation (rotating forged rims over static brake calipers), circular thumbnails, and seat material swatches.
  - Background `requestIdleCallback` asset pipeline so Model 0 opens immediately while secondary models build during idle frames.
  - Per-model calibrated studio geometry (`carX0–carX1`, hubs, rim radii, top-view spans) driving zoom, circular reveals, and hub-origin interior transitions.
- **Dynamic Option Pricing & Finance Estimator**:
  - Live 0.4 s price count-up on every model, paint, wheel, and interior selection.
  - Interactive **Cash / 36-Month Lease / 60-Month Finance** estimator on Finish & Checkout.
  - **Print Spec Sheet** (`@media print`) for clean single-page specification sheets.
- **Full-Stack Persistence**:
  - **Save & Share Build** (`POST /api/configurations`, `?build=CFG-XXXXXX`)
  - **Build Reservation Checkout** (`POST /api/orders`, `ORD-XXXXXX`)
  - **My Garage Drawer** (`GET /api/orders`) with one-click **Open in Studio** reload.

---

## Tech Stack & Structure

```text
mavericks/
├── api/index.js                 # Vercel Serverless Function entry point
├── client/                      # React 19 + Vite 6 frontend
│   ├── public/                  # Hero showroom backdrop & luxury monogram favicon
│   └── src/
│       ├── components/          # HomePage, Configurator, CheckoutModal
│       ├── styles/              # Editorial showroom & configurator styles (+ @media print)
│       └── utils/               # Canvas pipeline, easing/pricing math, API client
├── server/                      # Express API + PostgreSQL data layer
│   └── src/
│       ├── db/                  # schema.sql, seedData.js, pool.js, seed.js
│       └── routes/              # /api/models, /api/configurations, /api/orders
├── scripts/copy-assets.mjs      # Copies 911/, bmwm4/, ams/ to client/dist/assets for CDN
├── docker-compose.yml           # Local PostgreSQL 16 container
└── vercel.json                  # Edge CDN + Serverless routing configuration
```

---

## Local Development

```bash
# 1. Install root, server, and client dependencies
npm run install:all

# 2. (Optional) Start local PostgreSQL 16 via Docker & seed
npm run db:up
npm run db:seed

# 3. Start Express API (http://localhost:4000) + Vite React (http://localhost:5173)
npm run dev
```

> If PostgreSQL is not running locally, the API automatically falls back to an in-memory store seeded with the full catalog so `npm run dev` works out of the box.

---

*Unofficial concept configurator, not affiliated with Porsche, BMW or Mercedes-Benz.*

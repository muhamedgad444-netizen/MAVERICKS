import React, { useEffect, useRef, useState } from 'react';
import { fetchConfiguration, fetchOrders } from '../utils/api.js';
import { buildModelAssets, isLowMemoryDevice } from '../utils/imagePipeline.js';
import { formatFullModelName } from '../utils/math.js';

// Renders only the active image (+ previous image briefly during crossfade) to keep GPU/RAM usage minimal
function CrossfadeImage({ src, alt, className }) {
  const [layers, setLayers] = useState([{ src, active: true }]);

  useEffect(() => {
    setLayers((prev) => {
      const current = prev[prev.length - 1];
      if (current && current.src === src) return prev;
      return [{ src: current.src, active: false }, { src, active: false }];
    });
  }, [src]);

  useEffect(() => {
    if (layers.length === 2 && !layers[1].active) {
      let raf2 = 0;
      const raf1 = requestAnimationFrame(() => {
        raf2 = requestAnimationFrame(() => {
          setLayers((prev) =>
            prev.length === 2 ? [prev[0], { ...prev[1], active: true }] : prev
          );
        });
      });
      const timer = setTimeout(() => {
        setLayers((prev) => (prev.length === 2 ? [{ src: prev[1].src, active: true }] : prev));
      }, 460);
      return () => {
        cancelAnimationFrame(raf1);
        cancelAnimationFrame(raf2);
        clearTimeout(timer);
      };
    }
  }, [layers]);

  return (
    <>
      {layers.map((layer, idx) => (
        <img
          key={`${layer.src}-${idx}`}
          src={layer.src}
          alt={alt}
          decoding="async"
          loading="lazy"
          className={`${className}${layer.active ? ' active' : ''}`}
        />
      ))}
    </>
  );
}

const HERO_SLIDES = [
  {
    kicker: 'THE PINNACLE OF PERFORMANCE',
    title: 'THE ULTIMATE COLLECTION',
    subtitle: 'Experience three icons of precision engineering, curated for the modern driver.',
    modelIdx: 0,
  },
  {
    kicker: 'BESPOKE AUTOMOTIVE ATELIER',
    title: 'TAILORED TO THE MILLIMETRE',
    subtitle: 'Commission factory finishes, forged alloy wheels, and hand-stitched interiors in real time.',
    modelIdx: 1,
  },
  {
    kicker: 'PRIVATE SHOWROOM ACCESS',
    title: 'RESERVE YOUR SPECIFICATION',
    subtitle: 'Save shareable build codes and submit direct studio reservations from any device.',
    modelIdx: 2,
  },
];

export default function HomePage({ models, onEnterConfigurator, onLoadBuild }) {
  const [heroIdx, setHeroIdx] = useState(0);
  const [craftIdx, setCraftIdx] = useState(0);
  const [cardPaints, setCardPaints] = useState(() => models.map(() => 0));
  const [garageOpen, setGarageOpen] = useState(false);
  const [orders, setOrders] = useState([]);
  const [resumeCode, setResumeCode] = useState('');
  const [resumeError, setResumeError] = useState('');
  const [resuming, setResuming] = useState(false);
  const [scrolledPastHero, setScrolledPastHero] = useState(false);
  const [theme, setTheme] = useState('light'); // 'light' (warm alabaster gallery) | 'dark' (obsidian)
  const heroRef = useRef(null);

  const heroSlide = HERO_SLIDES[heroIdx];
  const craftModel = models[craftIdx];

  // Adaptive nav via IntersectionObserver (zero forced layout/reflow on scroll)
  useEffect(() => {
    const heroEl = heroRef.current;
    if (!heroEl || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        setScrolledPastHero(!entry.isIntersecting);
      },
      { rootMargin: '-88px 0px 0px 0px', threshold: 0 }
    );
    observer.observe(heroEl);
    return () => observer.disconnect();
  }, []);

  // Pre-warm primary studio model during idle time (skipped on low-RAM devices to avoid memory pressure)
  useEffect(() => {
    if (!models.length || isLowMemoryDevice()) return;
    let cancelled = false;
    const warm = () => {
      if (!cancelled) buildModelAssets(models[0], null, true).catch(() => {});
    };
    const timer = setTimeout(() => {
      if ('requestIdleCallback' in window) {
        requestIdleCallback(warm, { timeout: 1200 });
      } else {
        warm();
      }
    }, 800);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [models]);

  // Refresh saved orders when landing on home or opening Garage
  useEffect(() => {
    fetchOrders().then(setOrders).catch(() => {});
  }, [garageOpen]);

  // Subtle auto-cycle on hero every 6.5s unless user clicked Garage
  useEffect(() => {
    if (garageOpen) return;
    const id = setInterval(() => {
      setHeroIdx((prev) => (prev + 1) % models.length);
    }, 6500);
    return () => clearInterval(id);
  }, [models.length, garageOpen]);

  async function handleResumeSubmit(e) {
    e.preventDefault();
    setResumeError('');
    const code = resumeCode.trim().toUpperCase();
    if (!code) return;
    setResuming(true);
    try {
      const cfg = await fetchConfiguration(code);
      if (!cfg) {
        setResumeError(`No saved build found for "${code}".`);
      } else {
        setGarageOpen(false);
        onLoadBuild(cfg);
      }
    } catch {
      setResumeError('Could not load build code.');
    } finally {
      setResuming(false);
    }
  }

  function scrollToSection(id) {
    const el = document.getElementById(id);
    if (el) el.scrollIntoView({ behavior: 'smooth' });
  }

  return (
    <div className={`home-root theme-${theme}`}>
      {/* Top Editorial Navigation (adapts to alabaster light when scrolled past dark hero) */}
      <nav className={`home-nav${theme === 'light' && scrolledPastHero ? ' nav-light' : ''}`}>
        <div className="home-nav-links">
          <button type="button" className="home-nav-link active" onClick={() => scrollToSection('showroom')}>
            Showroom
          </button>
          <button type="button" className="home-nav-link" onClick={() => scrollToSection('lineup')}>
            The Lineup
          </button>
          <button type="button" className="home-nav-link" onClick={() => scrollToSection('atelier')}>
            Atelier &amp; Specs
          </button>
        </div>

        <div className="home-wordmark" onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}>
          <span className="home-wordmark-main">MAVERICKS</span>
          <span className="home-wordmark-sub">Bespoke Atelier</span>
        </div>

        <div className="home-nav-actions">
          <button
            type="button"
            className="home-theme-btn"
            title={theme === 'light' ? 'Switch to Obsidian Dark' : 'Switch to Alabaster Light'}
            aria-label="Toggle gallery theme"
            onClick={() => setTheme((t) => (t === 'light' ? 'dark' : 'light'))}
          >
            {theme === 'light' ? (
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
                <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
              </svg>
            ) : (
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="12" cy="12" r="4" />
                <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
              </svg>
            )}
          </button>
          <button type="button" className="home-ghost-btn" onClick={() => setGarageOpen(true)}>
            <span>My Garage</span>
            {orders.length > 0 && <span className="home-badge">{orders.length}</span>}
          </button>
          <button
            type="button"
            className="home-cta-btn"
            onClick={() => onEnterConfigurator(heroSlide.modelIdx, 0)}
          >
            <span>Enter Studio</span>
            <svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
              <path d="M3 8h10M9 4l4 4-4 4" />
            </svg>
          </button>
        </div>
      </nav>

      {/* Section 1: Architectural 3-Car Showroom Hero */}
      <section id="showroom" ref={heroRef} className="hero-showroom">
        <div
          className="hero-showroom-bg"
          style={{ backgroundImage: `url('/hero-showroom.jpg')` }}
        />
        <div className="hero-showroom-scrim" />

        <div className="hero-showroom-content">
          <div key={heroIdx} className="hero-slide-copy">
            <div className="hero-showroom-kicker">{heroSlide.kicker}</div>
            <h1 className="hero-showroom-title">{heroSlide.title}</h1>
            <p className="hero-showroom-sub">{heroSlide.subtitle}</p>
          </div>
          <div className="hero-showroom-btns">
            <button
              type="button"
              className="hero-glass-btn primary"
              onClick={() => scrollToSection('lineup')}
            >
              Explore Fleet
            </button>
            <button
              type="button"
              className="hero-glass-btn"
              onClick={() => scrollToSection('atelier')}
            >
              View Specifications
            </button>
          </div>
        </div>

        <div className="hero-showroom-footer">
          <div className="hero-pager" role="tablist" aria-label="Showroom slides">
            {HERO_SLIDES.map((s, idx) => (
              <React.Fragment key={s.title}>
                <button
                  type="button"
                  role="tab"
                  aria-selected={idx === heroIdx}
                  className={`hero-pager-num${idx === heroIdx ? ' active' : ''}`}
                  onClick={() => setHeroIdx(idx)}
                >
                  0{idx + 1}
                </button>
                {idx < HERO_SLIDES.length - 1 && <span className="hero-pager-slash">/</span>}
              </React.Fragment>
            ))}
          </div>

          <div className="hero-quick-fleet" aria-label="Quick configure showroom cars">
            {[
              { id: 'amg', label: 'AMG GT 63' },
              { id: 'm4', label: 'M4 Competition' },
              { id: '911', label: '911 Carrera S' },
            ].map((item) => {
              const mIdx = models.findIndex((m) => m.id === item.id);
              if (mIdx < 0) return null;
              const mod = models[mIdx];
              return (
                <button
                  key={item.id}
                  type="button"
                  className="hero-fleet-chip"
                  onMouseEnter={() => {
                    if (!isLowMemoryDevice()) buildModelAssets(mod, null, true).catch(() => {});
                  }}
                  onClick={() => onEnterConfigurator(mIdx, 0)}
                >
                  <span className="hfc-dot" style={{ background: mod.paints[0].dot }} />
                  <span>{item.label}</span>
                  <span className="hfc-arrow">→</span>
                </button>
              );
            })}
          </div>

          <div className="hero-arrows">
            <button
              type="button"
              className="hero-arrow-btn"
              aria-label="Previous slide"
              onClick={() => setHeroIdx((prev) => (prev - 1 + HERO_SLIDES.length) % HERO_SLIDES.length)}
            >
              <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round">
                <path d="M10 3L5 8l5 5" />
              </svg>
            </button>
            <button
              type="button"
              className="hero-arrow-btn"
              aria-label="Next slide"
              onClick={() => setHeroIdx((prev) => (prev + 1) % HERO_SLIDES.length)}
            >
              <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round">
                <path d="M6 3l5 5-5 5" />
              </svg>
            </button>
          </div>
        </div>
      </section>

      {/* Section 2: Three-Car Interactive Lineup */}
      <section id="lineup" className="lineup-sec">
        <div className="sec-hdr">
          <div>
            <div className="sec-eyebrow">The Collection</div>
            <h2 className="sec-title">Three icons. Tailored to the millimetre.</h2>
          </div>
          <p className="sec-desc">
            Preview signature factory finishes directly on each silhouette, then enter the live studio to
            configure forged wheels, cabin trims, and reserve your bespoke specification.
          </p>
        </div>

        <div className="lineup-grid">
          {models.map((m, mIdx) => {
            const pIdx = cardPaints[mIdx] || 0;
            const activePaint = m.paints[pIdx];
            return (
              <article
                key={m.id}
                className="car-card"
                onMouseEnter={() => {
                  if (!isLowMemoryDevice()) buildModelAssets(m, null, true).catch(() => {});
                }}
              >
                <div className="car-card-media" style={{ background: activePaint.stage }}>
                  <span className="car-card-idx">0{mIdx + 1}</span>
                  <CrossfadeImage
                    src={encodeURI(activePaint.side)}
                    alt={`${formatFullModelName(m)} in ${activePaint.name}`}
                    className="car-card-img"
                  />
                </div>

                <div className="car-card-body">
                  <div className="car-card-head">
                    <div>
                      <div className="car-card-brand">{m.brand}</div>
                      <h3 className="car-card-name">{m.name}</h3>
                    </div>
                    <div className="car-card-price">{m.price}</div>
                  </div>

                  <div className="car-card-swatches">
                    <div className="swatch-dots">
                      {m.paints.map((p, pi) => (
                        <button
                          key={p.name}
                          type="button"
                          aria-label={`${m.name} ${p.name}`}
                          className={`swatch-dot-btn${pi === pIdx ? ' active' : ''}`}
                          style={{ background: p.dot }}
                          onClick={() =>
                            setCardPaints((prev) => prev.map((v, idx) => (idx === mIdx ? pi : v)))
                          }
                        />
                      ))}
                    </div>
                    <span className="swatch-active-name">{activePaint.name}</span>
                  </div>

                  <div className="car-card-specs">
                    <div>
                      <div className="ccs-lbl">{m.specs.a[0]}</div>
                      <div className="ccs-val">{m.specs.a[1]}</div>
                    </div>
                    <div>
                      <div className="ccs-lbl">{m.specs.b[0]}</div>
                      <div className="ccs-val">{m.specs.b[1]}</div>
                    </div>
                  </div>

                  <button
                    type="button"
                    className="car-card-btn"
                    onClick={() => onEnterConfigurator(mIdx, pIdx)}
                  >
                    <span>Configure {m.shortName}</span>
                    <svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M3 8h10M9 4l4 4-4 4" />
                    </svg>
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      {/* Section 3: Warm Alabaster Atelier & Spec Comparison */}
      <section id="atelier" className="craft-sec">
        <div className="sec-hdr">
          <div>
            <div className="sec-eyebrow">Bespoke Process</div>
            <h2 className="sec-title">Four studio stages, one seamless build.</h2>
          </div>
          <p className="sec-desc">
            Every paint reveal, forged alloy wheel rotation, and cabin material cut is calibrated to each
            vehicle&apos;s exact studio geometry and persisted to your build code.
          </p>
        </div>

        <div className="craft-grid">
          <div className="craft-visual">
            <div className="craft-top-stage">
              <CrossfadeImage
                src={encodeURI(craftModel.paints[0].top)}
                alt={`${formatFullModelName(craftModel)} overhead view`}
                className="craft-top-img"
              />
            </div>
            <div className="craft-tabs">
              {models.map((m, idx) => (
                <button
                  key={m.id}
                  type="button"
                  className={`craft-tab${idx === craftIdx ? ' active' : ''}`}
                  onClick={() => setCraftIdx(idx)}
                >
                  {m.shortName}
                </button>
              ))}
            </div>
          </div>

          <div>
            <div className="craft-steps">
              <div className="craft-step-card">
                <div className="csc-num">01 · MODEL</div>
                <div className="csc-title">Select Chassis</div>
                <p className="csc-desc">Switch live between 911 Carrera S, M4 Competition, and AMG GT 63.</p>
              </div>
              <div className="craft-step-card">
                <div className="csc-num">02 · COLOURS</div>
                <div className="csc-title">Factory Finishes</div>
                <p className="csc-desc">Four curated paints per model with synchronized studio stage lighting.</p>
              </div>
              <div className="craft-step-card">
                <div className="csc-num">03 · WHEELS</div>
                <div className="csc-title">Forged Alloys</div>
                <p className="csc-desc">Hub-aligned rotating rims with isolated static performance calipers.</p>
              </div>
              <div className="craft-step-card">
                <div className="csc-num">04 · INTERIOR</div>
                <div className="csc-title">Cabin &amp; Checkout</div>
                <p className="csc-desc">Inspect leather, Race-Tex, and carbon buckets, then save or reserve.</p>
              </div>
            </div>

            <table className="compare-table">
              <thead>
                <tr>
                  <th>Model</th>
                  <th>Power</th>
                  <th>0–100 km/h</th>
                  <th>Base Price</th>
                </tr>
              </thead>
              <tbody>
                {models.map((m, idx) => (
                  <tr
                    key={m.id}
                    className={idx === craftIdx ? 'hl' : ''}
                    style={{ cursor: 'pointer' }}
                    onClick={() => setCraftIdx(idx)}
                  >
                    <td>{formatFullModelName(m)}</td>
                    <td>{m.specs.a[1]}</td>
                    <td>{m.specs.b[1]}</td>
                    <td>{m.price}</td>
                  </tr>
                ))}
              </tbody>
            </table>

            <button
              type="button"
              className="home-cta-btn"
              onClick={() => onEnterConfigurator(craftIdx, 0)}
            >
              <span>Launch {craftModel.shortName} Configurator</span>
              <svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
                <path d="M3 8h10M9 4l4 4-4 4" />
              </svg>
            </button>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="home-footer">
        <div className="home-disclaimer">
          Unofficial concept configurator, not affiliated with Porsche, BMW or Mercedes-Benz
        </div>
        <div className="home-stack-pill">Mavericks Studio · React · Node.js · PostgreSQL</div>
      </footer>

      {/* My Garage Drawer */}
      {garageOpen && (
        <div className="drawer-backdrop" onClick={() => setGarageOpen(false)}>
          <div className="drawer-panel" onClick={(e) => e.stopPropagation()}>
            <div className="drawer-hdr">
              <div>
                <div className="sc-lbl">Saved Studio Builds</div>
                <div className="drawer-title">My Garage</div>
              </div>
              <button
                type="button"
                className="modal-close"
                aria-label="Close Garage"
                onClick={() => setGarageOpen(false)}
              >
                ×
              </button>
            </div>

            <div>
              <div className="drawer-section-lbl">Resume by Build Code</div>
              <form className="resume-form" onSubmit={handleResumeSubmit}>
                <input
                  type="text"
                  className="resume-input"
                  placeholder="CFG-XXXXXX"
                  value={resumeCode}
                  onChange={(e) => setResumeCode(e.target.value)}
                />
                <button type="submit" className="home-cta-btn" disabled={resuming}>
                  {resuming ? '...' : 'Load'}
                </button>
              </form>
              {resumeError && <div className="modal-err" style={{ marginTop: '8px' }}>{resumeError}</div>}
            </div>

            <div>
              <div className="drawer-section-lbl">Recent Reservations ({orders.length})</div>
              {orders.length === 0 ? (
                <div className="order-empty">
                  No reservations yet. Configure any model and click Checkout on the Finish step to save a build.
                </div>
              ) : (
                <div className="order-list">
                  {orders.map((ord) => {
                    const mod = models.find((m) => m.id === ord.modelId);
                    const p = mod?.paints[ord.paintIndex];
                    const w = mod?.wheels[ord.wheelIndex];
                    const intItem = mod?.interiors[ord.interiorIndex];
                    return (
                      <div key={ord.orderCode} className="order-item">
                        <div className="order-item-top">
                          <span className="order-item-code">{ord.orderCode}</span>
                          <span className="order-item-price">
                            $ {Number(ord.totalPrice).toLocaleString('en-US')}
                          </span>
                        </div>
                        <div className="order-item-name">
                          {mod ? formatFullModelName(mod) : ord.modelId}
                        </div>
                        <div className="order-item-meta">
                          {[p?.name, w, intItem?.name].filter(Boolean).join(' · ')}
                          {ord.notes ? <><br />{ord.notes}</> : null}
                          <br />
                          Reserved by {ord.customerName} ({ord.customerEmail})
                        </div>
                        {mod && (
                          <button
                            type="button"
                            className="order-reopen-btn"
                            onClick={() => {
                              setGarageOpen(false);
                              onLoadBuild({
                                modelId: ord.modelId,
                                paintIndex: ord.paintIndex,
                                wheelIndex: ord.wheelIndex,
                                interiorIndex: ord.interiorIndex,
                              });
                            }}
                          >
                            Open in Studio →
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

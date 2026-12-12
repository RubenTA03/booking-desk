// Public front page: what Northwind Studio rents (photos, data sheet per space) and how booking works.
// It needs no session and no API call: the texts come from the catalogue in data/spaces.js and the
// opening rules from shared/rules.js, the same ones the booking engine enforces.
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useApp } from '../context/AppContext.jsx';
import { useI18n } from '../i18n/index.jsx';
import { DemoBanner, Logo, Preferences } from '../components/Layout.jsx';
import Gallery from '../components/Gallery.jsx';
import SpacePhoto from '../components/SpacePhoto.jsx';
import { useScrollFx } from '../lib/useScrollFx.js';
import { HERO_PHOTO, SPACES, creditedPhotos } from '../data/spaces.js';
import { OFFICE } from '../../../shared/rules.js';
import { SEED_RESOURCES } from '../../../shared/seed.js';
import '../landing.css';

const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/** Number that counts up the first time it scrolls into view (shown at once with reduced motion). */
function CountUp({ value }) {
  const ref = useRef(null);
  const [shown, setShown] = useState(value);
  useEffect(() => {
    const node = ref.current;
    if (!node || reducedMotion() || !('IntersectionObserver' in window)) return undefined;
    let frame = 0;
    setShown(0);
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      observer.disconnect();
      const started = performance.now();
      const tick = (now) => {
        const k = Math.min(1, (now - started) / 900);
        setShown(Math.round(value * (1 - (1 - k) ** 3)));
        if (k < 1) frame = requestAnimationFrame(tick);
      };
      frame = requestAnimationFrame(tick);
    }, { threshold: 0.6 });
    observer.observe(node);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [value]);
  return <span ref={ref} className="count">{shown}</span>;
}

const EQUIPMENT = SEED_RESOURCES.filter((r) => r.type === 'equipment' && r.active);
const hour = (h) => `${String(h).padStart(2, '0')}:00`;

export default function LandingPage() {
  const { user } = useApp();
  const { t, lang } = useI18n();
  const root = useRef(null);
  useScrollFx(root, []);

  const goTo = (id) => (e) => {
    e.preventDefault(); // the router owns the URL hash, so sections are reached by scrolling, not by #anchor
    const target = document.getElementById(id);
    target?.scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth', block: 'start' });
    target?.focus({ preventScroll: true });
  };
  const appLink = user ? '/' : '/login';
  const appLabel = user ? t('landing.openApp') : t('landing.signIn');
  const totalArea = SPACES.reduce((sum, s) => sum + s.area, 0);
  const credits = creditedPhotos();
  const ruleVars = { open: hour(OFFICE.openHour), close: hour(OFFICE.closeHour), days: OFFICE.maxAdvanceDays, weeks: OFFICE.maxRepeatWeeks };

  return (
    <div className="landing" ref={root}>
      <a className="skip-link" href="#spaces" onClick={goTo('spaces')}>{t('app.skip')}</a>
      <div className="scroll-progress" aria-hidden="true" />
      <DemoBanner />

      <header className="l-header">
        <Link to="/welcome" className="brand l-brand"><Logo /><span>Northwind Studio</span></Link>
        <nav className="l-nav" aria-label={t('landing.navLabel')}>
          <a href="#spaces" onClick={goTo('spaces')}>{t('landing.navSpaces')}</a>
          <a href="#how" onClick={goTo('how')}>{t('landing.navHow')}</a>
          <a href="#extras" onClick={goTo('extras')}>{t('landing.navExtras')}</a>
          <a href="#hours" onClick={goTo('hours')}>{t('landing.navHours')}</a>
        </nav>
        <div className="l-header-right">
          <Preferences />
          <Link className="button button-primary" to={appLink}>{appLabel}</Link>
        </div>
      </header>

      <main>
        <section className="hero">
          <div className="hero-media" data-parallax aria-hidden={HERO_PHOTO.file ? undefined : 'true'}>
            <SpacePhoto photo={HERO_PHOTO} hue={222} sizes="100vw" eager label="" className="hero-image" />
          </div>
          <div className="hero-shade" aria-hidden="true" />
          <div className="hero-inner">
            <p className="eyebrow hero-in hero-in-1">{t('landing.eyebrow')}</p>
            <h1 className="hero-in hero-in-2">{t('landing.heroTitle')}</h1>
            <p className="hero-text hero-in hero-in-3">{t('landing.heroText')}</p>
            <div className="hero-actions hero-in hero-in-4">
              <a className="button button-primary button-large" href="#spaces" onClick={goTo('spaces')}>{t('landing.heroCta')}</a>
              <Link className="button button-on-dark button-large" to={appLink}>{user ? t('landing.openApp') : t('landing.heroSecondary')}</Link>
            </div>
          </div>
          <ul className="hero-index hero-in hero-in-4" aria-label={t('landing.navSpaces')}>
            {SPACES.map((s) => (
              <li key={s.slug}><a href={`#${s.slug}`} onClick={goTo(s.slug)}><strong>{s.name}</strong><span>{s.capacity === 1 ? t('common.person') : t('common.people', { n: s.capacity })}</span></a></li>
            ))}
          </ul>
        </section>

        <section className="facts" aria-label={t('landing.factsLabel')}>
          <dl>
            <div data-reveal style={{ '--d': 0 }}><dd><CountUp value={SPACES.length} /></dd><dt>{t('landing.facts.spaces')}</dt></div>
            <div data-reveal style={{ '--d': 1 }}><dd><CountUp value={totalArea} /> m²</dd><dt>{t('landing.facts.area')}</dt></div>
            <div data-reveal style={{ '--d': 2 }}><dd><CountUp value={OFFICE.closeHour - OFFICE.openHour} /> h</dd><dt>{t('landing.facts.hours', ruleVars)}</dt></div>
            <div data-reveal style={{ '--d': 3 }}><dd><CountUp value={OFFICE.maxAdvanceDays} /></dd><dt>{t('landing.facts.advance')}</dt></div>
          </dl>
        </section>

        <section className="l-section" id="spaces" tabIndex={-1}>
          <header className="l-section-head" data-reveal>
            <p className="eyebrow">{t('landing.spacesEyebrow')}</p>
            <h2>{t('landing.spacesTitle')}</h2>
            <p>{t('landing.spacesIntro')}</p>
          </header>

          {SPACES.map((space, i) => (
            <article key={space.slug} id={space.slug} tabIndex={-1} className={`space${i % 2 ? ' space-flip' : ''}`}>
              <div className="space-media" data-reveal="side">
                <Gallery space={space} />
              </div>
              <div className="space-info" data-reveal style={{ '--d': 1 }}>
                <p className="space-number" aria-hidden="true">{String(i + 1).padStart(2, '0')}</p>
                <h3>{space.name}</h3>
                <p className="space-tagline">{space.tagline[lang] ?? space.tagline.en}</p>
                <p className="space-description">{space.description[lang] ?? space.description.en}</p>
                <dl className="sheet">
                  <div><dt>{t('landing.sheet.capacity')}</dt><dd>{space.capacity === 1 ? t('common.person') : t('common.people', { n: space.capacity })}</dd></div>
                  <div><dt>{t('landing.sheet.area')}</dt><dd>{space.area} m²</dd></div>
                  <div><dt>{t('landing.sheet.floor')}</dt><dd>{t('landing.sheet.floorValue', { n: space.floor })}</dd></div>
                  <div><dt>{t('landing.sheet.price')}</dt><dd>{space.pricePerHour} € <small>{t('landing.sheet.perHour')}</small></dd></div>
                </dl>
                <ul className="feature-list" aria-label={t('resources.features')}>
                  {space.features.map((f) => <li key={f}>{t(`landing.features.${f}`)}</li>)}
                </ul>
                <Link className="button button-primary" to={`/resources?q=${encodeURIComponent(space.name)}`}>
                  {t('landing.seeAvailability')}<span className="visually-hidden"> — {space.name}</span>
                </Link>
              </div>
            </article>
          ))}
        </section>

        <section className="l-section l-band" id="how" tabIndex={-1}>
          <header className="l-section-head" data-reveal>
            <p className="eyebrow">{t('landing.howEyebrow')}</p>
            <h2>{t('landing.howTitle')}</h2>
          </header>
          <ol className="steps">
            {[1, 2, 3].map((n) => (
              <li key={n} data-reveal style={{ '--d': n - 1 }}>
                <span className="step-number" aria-hidden="true">{n}</span>
                <h3>{t(`landing.steps.${n}.title`)}</h3>
                <p>{t(`landing.steps.${n}.text`)}</p>
              </li>
            ))}
          </ol>
        </section>

        <section className="l-section l-split" id="extras" tabIndex={-1}>
          <div data-reveal>
            <p className="eyebrow">{t('landing.extrasEyebrow')}</p>
            <h2>{t('landing.extrasTitle')}</h2>
            <p>{t('landing.extrasIntro')}</p>
            <ul className="extras">
              {EQUIPMENT.map((r) => <li key={r.name}>{r.name}</li>)}
            </ul>
          </div>
          <div id="hours" tabIndex={-1} className="hours-card" data-reveal style={{ '--d': 1 }}>
            <p className="eyebrow">{t('landing.hoursEyebrow')}</p>
            <h2>{t('landing.hoursTitle')}</h2>
            <ul className="rule-list">
              <li>{t('dashboard.rules.hours', ruleVars)}</li>
              <li>{t('dashboard.rules.slots')}</li>
              <li>{t('dashboard.rules.advance', ruleVars)}</li>
              <li>{t('dashboard.rules.repeat', ruleVars)}</li>
              <li>{t('landing.noOverlap')}</li>
            </ul>
          </div>
        </section>

        <section className="cta" data-reveal>
          <h2>{t('landing.ctaTitle')}</h2>
          <p>{t('landing.ctaText')}</p>
          <Link className="button button-primary button-large" to={user ? '/find' : '/login'}>{user ? t('dashboard.bookSomething') : t('landing.ctaButton')}</Link>
        </section>
      </main>

      <footer className="l-footer">
        <div>
          <span className="brand"><Logo /><span>Northwind Studio</span></span>
          <p>{t('landing.footerNote')}</p>
        </div>
        <div>
          <h2>{t('landing.creditsTitle')}</h2>
          {credits.length === 0 ? <p>{t('landing.creditsNone')}</p> : (
            <ul className="credits">
              {credits.map((p) => (
                <li key={p.file}>
                  {p.where}: <a href={p.source} target="_blank" rel="noopener noreferrer">{p.title ?? p.alt[lang] ?? p.alt.en}</a>, {p.author}, <a href={p.licenseUrl} target="_blank" rel="noopener noreferrer">{p.license}</a>{p.modified ? ` (${t('landing.photoResized')})` : ''}
                </li>
              ))}
            </ul>
          )}
        </div>
      </footer>
    </div>
  );
}

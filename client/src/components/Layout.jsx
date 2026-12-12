// App shell: sidebar navigation, top bar (language, theme, user), demo banner and the page outlet.
import { useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useApp } from '../context/AppContext.jsx';
import { useI18n } from '../i18n/index.jsx';
import { useToast } from './Toasts.jsx';
import { useConfirm } from './Modal.jsx';

const THEME_KEY = 'bookingdesk.theme';

export function useTheme() {
  const [theme, setTheme] = useState(() => localStorage.getItem(THEME_KEY)
    || (window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'));
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem(THEME_KEY, theme);
  }, [theme]);
  return [theme, () => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))];
}

export function Logo() {
  return (
    <svg className="logo" viewBox="0 0 32 32" width="30" height="30" aria-hidden="true">
      <rect width="32" height="32" rx="8" fill="var(--accent)" />
      <rect x="7" y="9" width="18" height="16" rx="3" fill="none" stroke="#fff" strokeWidth="2.2" />
      <path d="M7 14h18M12 6v5M20 6v5" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" />
      <rect x="11" y="17" width="5" height="4" rx="1" fill="#fff" />
    </svg>
  );
}

export function Preferences() {
  const { t, lang, setLang } = useI18n();
  const [theme, toggleTheme] = useTheme();
  return (
    <div className="prefs">
      <div className="segmented" role="group" aria-label={t('app.language')}>
        {['en', 'es'].map((l) => (
          <button key={l} type="button" aria-pressed={lang === l} onClick={() => setLang(l)}>{l.toUpperCase()}</button>
        ))}
      </div>
      <button type="button" className="icon-button" onClick={toggleTheme} aria-label={theme === 'dark' ? t('app.themeLight') : t('app.themeDark')} title={theme === 'dark' ? t('app.themeLight') : t('app.themeDark')}>
        {theme === 'dark' ? '☀' : '☾'}
      </button>
    </div>
  );
}

export function DemoBanner() {
  const { demo, api } = useApp();
  const { t } = useI18n();
  const confirm = useConfirm();
  if (!demo) return null;
  const reset = async () => {
    const ok = await confirm({ title: t('app.demoReset'), message: t('app.demoBanner'), confirmLabel: t('app.demoReset'), cancelLabel: t('common.cancel'), danger: true });
    if (!ok) return;
    await api.resetDemo();
    sessionStorage.setItem('bookingdesk.flash', 'demoReset');
    window.location.reload();
  };
  return (
    <div className="demo-banner" role="note">
      <span>{t('app.demoBanner')}</span>
      <button type="button" className="link-button" onClick={reset}>{t('app.demoReset')}</button>
    </div>
  );
}

const icon = (d) => <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d={d} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>;
const ICONS = {
  dashboard: icon('M3 12l9-8 9 8M5 10v10h5v-6h4v6h5V10'),
  find: icon('M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM21 21l-5-5'),
  resources: icon('M4 20V5h10v15M14 9h6v11M2 20h20'),
  myBookings: icon('M4 6h16v14H4zM4 10h16M9 3v5M15 3v5'),
  overview: icon('M4 20V10M10 20V4M16 20v-7M22 20H2'),
  users: icon('M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM2 21a7 7 0 0 1 14 0M17 11a3 3 0 1 0 0-6M22 21a6 6 0 0 0-4-5.6'),
  allBookings: icon('M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01'),
  manageResources: icon('M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-2.9 1.2V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-2.9-1.2l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1A1.7 1.7 0 0 0 3 15H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.2-2.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1A1.7 1.7 0 0 0 10 4V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 2.9 1.2l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1A1.7 1.7 0 0 0 21 10h.1a2 2 0 1 1 0 4H21a1.7 1.7 0 0 0-1.6 1z'),
  audit: icon('M14 3H6v18h12V7zM14 3v4h4M9 12h6M9 16h6'),
};

export default function Layout() {
  const { user, isAdmin, logout } = useApp();
  const { t } = useI18n();
  const toast = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => setMenuOpen(false), [location.pathname]);

  const doLogout = async () => {
    await logout();
    toast.info(t('auth.loggedOut'));
    navigate('/login');
  };

  const link = (to, key, end = false) => (
    <li>
      <NavLink to={to} end={end} className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}>
        {ICONS[key]}<span>{t(`nav.${key}`)}</span>
      </NavLink>
    </li>
  );

  return (
    <div className="shell">
      <a className="skip-link" href="#main" onClick={(e) => { e.preventDefault(); document.getElementById('main')?.focus(); }}>{t('app.skip')}</a>
      <DemoBanner />
      <header className="topbar">
        <button type="button" className="icon-button menu-button" aria-expanded={menuOpen} aria-controls="sidebar" onClick={() => setMenuOpen((o) => !o)} aria-label={t('app.menu')}>☰</button>
        <NavLink to="/" className="brand"><Logo /><span>{t('app.name')}</span></NavLink>
        <div className="topbar-right">
          <Preferences />
          <NavLink to="/profile" className="user-chip" title={t('nav.profile')}>
            <span className="avatar" aria-hidden="true">{user.name.split(' ').map((p) => p[0]).slice(0, 2).join('')}</span>
            <span className="user-chip-text">
              <strong>{user.name}</strong>
              <small>{t(`roles.${user.role}`)}</small>
            </span>
          </NavLink>
          <button type="button" className="button button-ghost button-small" onClick={doLogout}>{t('nav.logout')}</button>
        </div>
      </header>
      <div className="body">
        <nav id="sidebar" className={`sidebar${menuOpen ? ' open' : ''}`} aria-label="Main">
          <ul>
            {link('/', 'dashboard', true)}
            {link('/find', 'find')}
            {link('/resources', 'resources')}
            {link('/bookings', 'myBookings')}
          </ul>
          {isAdmin && (
            <>
              <p className="nav-section">{t('nav.admin')}</p>
              <ul>
                {link('/admin', 'overview', true)}
                {link('/admin/users', 'users')}
                {link('/admin/bookings', 'allBookings')}
                {link('/admin/resources', 'manageResources')}
                {link('/admin/audit', 'audit')}
              </ul>
            </>
          )}
          <p className="sidebar-foot muted">{t('app.tagline')}<br /><NavLink to="/welcome">{t('landing.backToSite')} →</NavLink></p>
        </nav>
        {menuOpen && <div className="sidebar-scrim" onClick={() => setMenuOpen(false)} aria-hidden="true" />}
        <main id="main" tabIndex={-1}>
          <Outlet />
        </main>
      </div>
    </div>
  );
}

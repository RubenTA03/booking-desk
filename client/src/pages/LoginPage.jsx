import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useApp } from '../context/AppContext.jsx';
import { useI18n } from '../i18n/index.jsx';
import { useToast } from '../components/Toasts.jsx';
import { Field } from '../components/ui.jsx';
import { DemoBanner, Logo, Preferences } from '../components/Layout.jsx';
import { fieldErrors } from '../api/index.js';
import { DEMO_ACCOUNTS } from '../../../shared/seed.js';
import SpacePhoto from '../components/SpacePhoto.jsx';
import { AUTH_PHOTO, SPACES } from '../data/spaces.js';

export function AuthFrame({ title, intro, children }) {
  const { t } = useI18n();
  const { demo } = useApp();
  return (
    <div className="auth-page">
      <DemoBanner />
      <div className="auth-top">
        <Link to="/welcome" className="brand"><Logo /><span>{t('app.name')}</span></Link>
        <Preferences />
      </div>
      <main className="auth-main" id="main">
        <section className="auth-card">
          <h1>{title}</h1>
          {intro && <p className="muted">{intro}</p>}
          {demo && <div className="alert alert-warning" role="note">{t('auth.demoWarning')}</div>}
          {children}
        </section>
        <aside className="auth-aside">
          <SpacePhoto photo={AUTH_PHOTO} hue={222} sizes="420px" eager label="" className="auth-photo" />
          <div className="auth-aside-text">
            <h2>{t('landing.authPanelTitle')}</h2>
            <p className="muted">{SPACES.map((s) => s.name).join(' · ')}</p>
            <Link to="/welcome">{t('landing.backToSite')} →</Link>
          </div>
        </aside>
      </main>
    </div>
  );
}

export default function LoginPage() {
  const { api, setUser, demo } = useApp();
  const { t, errorText } = useI18n();
  const toast = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const [form, setForm] = useState({ email: '', password: '' });
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (credentials) => {
    setBusy(true);
    setErrors({});
    setFormError('');
    try {
      const user = await api.login(credentials);
      setUser(user);
      toast.success(t('auth.welcome', { name: user.name.split(' ')[0] }));
      navigate(location.state?.from || '/', { replace: true });
    } catch (err) {
      setErrors(fieldErrors(err));
      if (err.code !== 'VALIDATION_ERROR') setFormError(errorText(err));
      setBusy(false);
    }
  };

  const onSubmit = (e) => {
    e.preventDefault();
    submit(form);
  };

  return (
    <AuthFrame title={t('auth.loginTitle')} intro={t('auth.loginIntro')}>
      <form onSubmit={onSubmit} noValidate className="form">
        {formError && <div className="alert alert-error" role="alert">{formError}</div>}
        <Field label={t('auth.email')} error={errors.email}>
          <input type="email" autoComplete="username" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} autoFocus />
        </Field>
        <Field label={t('auth.password')} error={errors.password}>
          <input type="password" autoComplete="current-password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
        </Field>
        <button type="submit" className="button button-primary button-block" disabled={busy}>{busy ? t('auth.loggingIn') : t('auth.login')}</button>
      </form>
      <p className="auth-switch">{t('auth.noAccount')} <Link to="/register">{t('auth.createAccount')}</Link></p>
      {demo && (
        <div className="demo-box">
          <h2>{t('auth.demoTitle')}</h2>
          <div className="demo-buttons">
            <button type="button" className="button" disabled={busy} onClick={() => submit(DEMO_ACCOUNTS.admin)}>{t('auth.demoAdmin')}</button>
            <button type="button" className="button" disabled={busy} onClick={() => submit(DEMO_ACCOUNTS.member)}>{t('auth.demoMember')}</button>
          </div>
          <p className="muted small">{t('auth.demoNote', {
            admin: DEMO_ACCOUNTS.admin.email, adminPassword: DEMO_ACCOUNTS.admin.password,
            member: DEMO_ACCOUNTS.member.email, memberPassword: DEMO_ACCOUNTS.member.password,
          })}</p>
        </div>
      )}
    </AuthFrame>
  );
}

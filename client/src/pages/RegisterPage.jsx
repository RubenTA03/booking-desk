import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useApp } from '../context/AppContext.jsx';
import { useI18n } from '../i18n/index.jsx';
import { useToast } from '../components/Toasts.jsx';
import { Field } from '../components/ui.jsx';
import { fieldErrors } from '../api/index.js';
import * as v from '../../../shared/validate.js';
import { AuthFrame } from './LoginPage.jsx';

export default function RegisterPage() {
  const { api, setUser } = useApp();
  const { t, errorText } = useI18n();
  const toast = useToast();
  const navigate = useNavigate();
  const [form, setForm] = useState({ name: '', email: '', password: '' });
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  const onSubmit = async (e) => {
    e.preventDefault();
    setFormError('');
    // Same validators as the server, so most mistakes are shown without a round trip.
    const local = v.collect({
      name: () => v.text(form.name, { required: true, min: 2, max: 60 }),
      email: () => v.email(form.email),
      password: () => v.password(form.password),
    });
    setErrors(local.errors);
    if (!local.ok) return;
    setBusy(true);
    try {
      const user = await api.register(form);
      setUser(user);
      toast.success(t('auth.welcomeNew', { name: user.name.split(' ')[0] }));
      navigate('/', { replace: true });
    } catch (err) {
      setErrors(fieldErrors(err));
      if (err.code !== 'VALIDATION_ERROR') setFormError(errorText(err));
      setBusy(false);
    }
  };

  return (
    <AuthFrame title={t('auth.registerTitle')} intro={t('auth.loginIntro')}>
      <form onSubmit={onSubmit} noValidate className="form">
        {formError && <div className="alert alert-error" role="alert">{formError}</div>}
        <Field label={t('auth.name')} error={errors.name}>
          <input autoComplete="name" value={form.name} onChange={set('name')} autoFocus />
        </Field>
        <Field label={t('auth.email')} error={errors.email}>
          <input type="email" autoComplete="email" value={form.email} onChange={set('email')} />
        </Field>
        <Field label={t('auth.password')} error={errors.password} hint={t('auth.passwordHint')}>
          <input type="password" autoComplete="new-password" value={form.password} onChange={set('password')} />
        </Field>
        <button type="submit" className="button button-primary button-block" disabled={busy}>{busy ? t('auth.registering') : t('auth.register')}</button>
      </form>
      <p className="auth-switch">{t('auth.haveAccount')} <Link to="/login">{t('auth.login')}</Link></p>
    </AuthFrame>
  );
}

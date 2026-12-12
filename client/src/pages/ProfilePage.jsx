// Profile: change display name, and change password (the server logs out the other sessions).
import { useState } from 'react';
import { useApp } from '../context/AppContext.jsx';
import { useI18n } from '../i18n/index.jsx';
import { useToast } from '../components/Toasts.jsx';
import { Field, PageHeader, Badge } from '../components/ui.jsx';
import { fieldErrors } from '../api/index.js';
import * as v from '../../../shared/validate.js';
import { formatDateTime } from '../lib/format.js';

export default function ProfilePage() {
  const { api, user, setUser } = useApp();
  const { t, locale, errorText } = useI18n();
  const toast = useToast();

  const [name, setName] = useState(user.name);
  const [nameError, setNameError] = useState();
  const [savingName, setSavingName] = useState(false);

  const [pw, setPw] = useState({ currentPassword: '', newPassword: '', confirm: '' });
  const [pwErrors, setPwErrors] = useState({});
  const [savingPw, setSavingPw] = useState(false);

  const saveName = async (e) => {
    e.preventDefault();
    const check = v.text(name, { required: true, min: 2, max: 60 });
    setNameError(check.error);
    if (check.error) return;
    setSavingName(true);
    try {
      setUser(await api.updateProfile({ name }));
      toast.success(t('profile.saved'));
    } catch (err) {
      const f = fieldErrors(err);
      if (f.name) setNameError(f.name);
      else toast.error(errorText(err));
    } finally {
      setSavingName(false);
    }
  };

  const savePassword = async (e) => {
    e.preventDefault();
    const errors = {};
    if (!pw.currentPassword) errors.currentPassword = 'REQUIRED';
    const strength = v.password(pw.newPassword);
    if (strength.error) errors.newPassword = strength.error;
    if (pw.confirm !== pw.newPassword) errors.confirm = 'MISMATCH';
    setPwErrors(errors);
    if (Object.keys(errors).length) return;
    setSavingPw(true);
    try {
      await api.changePassword({ currentPassword: pw.currentPassword, newPassword: pw.newPassword });
      setPw({ currentPassword: '', newPassword: '', confirm: '' });
      toast.success(t('profile.passwordChanged'));
    } catch (err) {
      const f = fieldErrors(err);
      if (Object.keys(f).length) setPwErrors(f);
      else toast.error(errorText(err));
    } finally {
      setSavingPw(false);
    }
  };
  const setField = (key) => (e) => setPw((p) => ({ ...p, [key]: e.target.value }));
  // The "repeat password" mismatch is a client-only check, so its message lives in the profile section.
  const confirmError = pwErrors.confirm === 'MISMATCH' ? undefined : pwErrors.confirm;

  return (
    <>
      <PageHeader title={t('profile.title')} subtitle={t('profile.subtitle')} />
      <div className="grid grid-2">
        <section className="card" aria-labelledby="account-title">
          <h2 id="account-title">{t('profile.details')}</h2>
          <dl className="meta meta-wide">
            <dt>{t('auth.email')}</dt><dd>{user.email}</dd>
            <dt>{t('profile.role')}</dt><dd><Badge tone={user.role === 'admin' ? 'accent' : 'neutral'}>{t(`roles.${user.role}`)}</Badge></dd>
            {user.createdAt && (<><dt>{t('profile.memberSince')}</dt><dd>{formatDateTime(user.createdAt, locale)}</dd></>)}
          </dl>
          <form className="form" onSubmit={saveName} noValidate>
            <Field label={t('auth.name')} error={nameError}>
              <input value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" maxLength={60} />
            </Field>
            <div className="form-actions">
              <button type="submit" className="button button-primary" disabled={savingName || name === user.name}>
                {savingName ? t('common.saving') : t('common.save')}
              </button>
            </div>
          </form>
        </section>

        <section className="card" aria-labelledby="password-title">
          <h2 id="password-title">{t('profile.passwordTitle')}</h2>
          <form className="form" onSubmit={savePassword} noValidate>
            <input type="text" name="username" value={user.email} autoComplete="username" readOnly hidden aria-hidden="true" tabIndex={-1} />
            <Field label={t('profile.currentPassword')} error={pwErrors.currentPassword}>
              <input type="password" value={pw.currentPassword} onChange={setField('currentPassword')} autoComplete="current-password" />
            </Field>
            <Field label={t('profile.newPassword')} error={pwErrors.newPassword} hint={t('auth.passwordHint')}>
              <input type="password" value={pw.newPassword} onChange={setField('newPassword')} autoComplete="new-password" />
            </Field>
            <Field label={t('profile.confirmPassword')} error={confirmError}>
              <input type="password" value={pw.confirm} onChange={setField('confirm')} autoComplete="new-password" aria-invalid={pwErrors.confirm ? true : undefined} />
            </Field>
            {pwErrors.confirm === 'MISMATCH' && <p className="field-error" role="alert">{t('profile.mismatch')}</p>}
            <div className="form-actions">
              <button type="submit" className="button button-primary" disabled={savingPw}>
                {savingPw ? t('common.saving') : t('profile.changePassword')}
              </button>
            </div>
          </form>
        </section>
      </div>
    </>
  );
}

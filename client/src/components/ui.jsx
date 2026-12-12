// Small presentational building blocks used across pages.
import { cloneElement, useEffect, useId, useState } from 'react';
import { useI18n } from '../i18n/index.jsx';

export function Spinner({ label }) {
  return <span className="spinner" role="status" aria-label={label} />;
}

export function LoadingState() {
  const { t } = useI18n();
  return (
    <div className="state state-loading" role="status" aria-live="polite">
      <span className="skeleton" aria-hidden="true"><i /><i /><i /></span>
      <span className="visually-hidden">{t('app.loading')}</span>
    </div>
  );
}

/** Number that counts up when it appears (shown at once with prefers-reduced-motion). */
export function AnimatedNumber({ value }) {
  const target = Number(value);
  const [shown, setShown] = useState(target);
  useEffect(() => {
    if (!Number.isFinite(target) || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) { setShown(target); return undefined; }
    const decimals = (String(value).split('.')[1] || '').length;
    const started = performance.now();
    let frame = 0;
    const tick = (now) => {
      const k = Math.min(1, (now - started) / 700);
      setShown(Number((target * (1 - (1 - k) ** 3)).toFixed(decimals)));
      if (k < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [target]);
  return <>{Number.isFinite(target) ? shown : value}</>;
}

export function EmptyState({ title, children, icon = '◌' }) {
  return (
    <div className="state state-empty">
      <span className="state-icon" aria-hidden="true">{icon}</span>
      <p className="state-title">{title}</p>
      {children}
    </div>
  );
}

export function ErrorState({ error, onRetry }) {
  const { t, errorText } = useI18n();
  return (
    <div className="state state-error" role="alert">
      <span className="state-icon" aria-hidden="true">!</span>
      <p className="state-title">{t('errors.loadFailed')}</p>
      <p className="muted">{errorText(error)}</p>
      {onRetry && <button type="button" className="button" onClick={onRetry}>{t('common.retry')}</button>}
    </div>
  );
}

export function PageHeader({ title, subtitle, actions }) {
  return (
    <div className="page-header">
      <div>
        <h1>{title}</h1>
        {subtitle && <p className="muted">{subtitle}</p>}
      </div>
      {actions && <div className="page-actions">{actions}</div>}
    </div>
  );
}

/**
 * Label + control + hint + error message, wired with aria attributes.
 * Usage: <Field label="Email" error={code}><input ... /></Field>
 */
export function Field({ label, error, hint, children, className = '' }) {
  const { fieldError } = useI18n();
  const id = useId();
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  const describedBy = [hint && hintId, error && errorId].filter(Boolean).join(' ') || undefined;
  return (
    <div className={`field ${error ? 'field-invalid' : ''} ${className}`}>
      <label htmlFor={id}>{label}</label>
      {cloneElement(children, { id, 'aria-invalid': error ? true : undefined, 'aria-describedby': describedBy })}
      {hint && !error && <small id={hintId} className="field-hint">{hint}</small>}
      {error && <small id={errorId} className="field-error">{fieldError(error) || error}</small>}
    </div>
  );
}

export function Badge({ tone = 'neutral', children }) {
  return <span className={`badge badge-${tone}`}>{children}</span>;
}

export function TypeIcon({ type }) {
  return (
    <span className={`type-icon type-${type}`} aria-hidden="true">
      {type === 'room' ? (
        <svg viewBox="0 0 24 24" width="18" height="18"><path d="M4 20V5a1 1 0 0 1 1-1h9a1 1 0 0 1 1 1v15M15 8h4a1 1 0 0 1 1 1v11M2 20h20M11 12h1" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" /></svg>
      ) : (
        <svg viewBox="0 0 24 24" width="18" height="18"><rect x="3" y="5" width="18" height="11" rx="1.5" fill="none" stroke="currentColor" strokeWidth="1.8" /><path d="M8 20h8M12 16v4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" /></svg>
      )}
    </span>
  );
}

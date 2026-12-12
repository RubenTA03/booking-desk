// Admin: audit log with paging, newest first. Details are shown as plain text (React escapes them).
import { useState } from 'react';
import { useApp } from '../../context/AppContext.jsx';
import { useI18n } from '../../i18n/index.jsx';
import { useAsync } from '../../lib/useAsync.js';
import { PageHeader, LoadingState, ErrorState, EmptyState, Badge } from '../../components/ui.jsx';
import { formatDateTime } from '../../lib/format.js';

const PAGE_SIZE = 25;
const TONES = { 'auth.login_failed': 'danger', 'booking.cancelled': 'warning', 'resource.deleted': 'danger', 'user.updated': 'accent' };

// Detail keys and values are shown in the interface language; unknown keys fall back to the raw name.
export function describe(details, t, tx = (x) => x) {
  if (!details || typeof details !== 'object') return '';
  const shown = (key, value) => {
    if (typeof value === 'boolean') return value ? t('common.yes') : t('common.no');
    if (Array.isArray(value)) return value.join(', ');
    if (key === 'role' && (value === 'admin' || value === 'member')) return t(`roles.${value}`);
    return tx(String(value));
  };
  return Object.entries(details)
    .filter(([, value]) => value !== null && value !== undefined && value !== '')
    .map(([key, value]) => {
      const label = t(`admin.detailKeys.${key}`);
      return `${label.startsWith('admin.detailKeys.') ? key : label}: ${shown(key, value)}`;
    })
    .join(' · ');
}

/** Translated label of an audit action; an action without a translation shows its plain code, never an i18n key. */
export function actionLabel(action, t) {
  const key = `admin.actions.${action}`;
  const text = t(key);
  return text === key ? action : text;
}

export default function AdminAuditPage() {
  const { api } = useApp();
  const { t, locale, tx } = useI18n();
  const [page, setPage] = useState(0);
  const { loading, error, data, reload } = useAsync(() => api.audit({ limit: PAGE_SIZE, offset: page * PAGE_SIZE }), [api, page]);
  const pages = data ? Math.max(1, Math.ceil(data.total / PAGE_SIZE)) : 1;

  return (
    <>
      <PageHeader title={t('admin.auditTitle')} subtitle={t('admin.auditSubtitle')} />
      <section className="card card-flush">
        {loading && <LoadingState />}
        {error && <ErrorState error={error} onRetry={reload} />}
        {data && data.items.length === 0 && <EmptyState title={t('admin.noData')} />}
        {data && data.items.length > 0 && (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th scope="col">{t('admin.when')}</th>
                  <th scope="col">{t('admin.who')}</th>
                  <th scope="col">{t('admin.action')}</th>
                  <th scope="col">{t('admin.details')}</th>
                </tr>
              </thead>
              <tbody>
                {data.items.map((e) => (
                  <tr key={e.id}>
                    <td data-label={t('admin.when')} className="nowrap">{formatDateTime(e.at, locale)}</td>
                    <td data-label={t('admin.who')}>{e.actorName && e.actorName !== 'system' ? e.actorName : t('admin.system')}</td>
                    <td data-label={t('admin.action')}><Badge tone={TONES[e.action] ?? 'neutral'}>{actionLabel(e.action, t)}</Badge></td>
                    <td data-label={t('admin.details')} className="small muted break">{describe(e.details, t, tx)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      {data && (
        <nav className="pager" aria-label={t('admin.auditTitle')}>
          <button type="button" className="button button-small" disabled={page === 0} onClick={() => setPage((p) => p - 1)}>{t('common.previous')}</button>
          <span>{t('admin.page', { page: page + 1, pages })}</span>
          <button type="button" className="button button-small" disabled={page + 1 >= pages} onClick={() => setPage((p) => p + 1)}>{t('common.next')}</button>
        </nav>
      )}
    </>
  );
}

// Admin: every booking in a period, filtered by resource and status. Admins can cancel any future booking.
import { useState } from 'react';
import { useApp } from '../../context/AppContext.jsx';
import { useI18n } from '../../i18n/index.jsx';
import { useAsync } from '../../lib/useAsync.js';
import { useToast } from '../../components/Toasts.jsx';
import { useConfirm } from '../../components/Modal.jsx';
import { Field, PageHeader, LoadingState, ErrorState, EmptyState, Badge } from '../../components/ui.jsx';
import { fieldErrors } from '../../api/index.js';
import { formatSlot } from '../../lib/format.js';
import { addDays, datePart, toLocal } from '../../../../shared/rules.js';

export default function AdminBookingsPage() {
  const { api } = useApp();
  const { t, locale, errorText, tx } = useI18n();
  const toast = useToast();
  const confirm = useConfirm();
  const today = datePart(toLocal(new Date()));
  const [filters, setFilters] = useState({ from: addDays(today, -7), to: addDays(today, 30), resourceId: '', status: '' });
  const set = (key) => (e) => setFilters((f) => ({ ...f, [key]: e.target.value }));
  const resources = useAsync(() => api.listResources({ includeInactive: true }), [api]);
  const { loading, error, data, reload } = useAsync(() => api.adminBookings(filters), [api, filters.from, filters.to, filters.resourceId, filters.status]);
  const fields = fieldErrors(error);
  const nowLocal = toLocal(new Date());

  const cancel = async (b) => {
    const ok = await confirm({
      title: t('admin.cancelFor', { name: b.userName }),
      message: t('myBookings.confirmCancelText', { title: tx(b.title), resource: tx(b.resourceName), when: formatSlot(b.start, b.end, locale) }),
      confirmLabel: t('myBookings.cancel'),
      cancelLabel: t('myBookings.keep'),
      danger: true,
    });
    if (!ok) return;
    try {
      await api.cancelBooking(b.id);
      toast.success(t('booking.cancelled'));
      reload({ quiet: true });
    } catch (err) {
      toast.error(errorText(err));
    }
  };

  return (
    <>
      <PageHeader title={t('admin.bookingsTitle')} subtitle={t('admin.bookingsSubtitle')} />
      <div className="card filter-bar">
        <Field label={t('find.from')} error={fields.from}><input type="date" value={filters.from} onChange={set('from')} /></Field>
        <Field label={t('find.to')} error={fields.to}><input type="date" value={filters.to} onChange={set('to')} /></Field>
        <Field label={t('booking.resource')}>
          <select value={filters.resourceId} onChange={set('resourceId')}>
            <option value="">{t('admin.anyResource')}</option>
            {(resources.data ?? []).map((r) => <option key={r.id} value={r.id}>{tx(r.name)}</option>)}
          </select>
        </Field>
        <Field label={t('admin.status')}>
          <select value={filters.status} onChange={set('status')}>
            <option value="">{t('admin.anyStatus')}</option>
            <option value="confirmed">{t('admin.statusConfirmed')}</option>
            <option value="cancelled">{t('admin.statusCancelled')}</option>
          </select>
        </Field>
      </div>
      <section className="card card-flush" aria-live="polite">
        {loading && <LoadingState />}
        {error && !Object.keys(fields).length && <ErrorState error={error} onRetry={reload} />}
        {data && data.length === 0 && <EmptyState title={t('admin.noData')} />}
        {data && data.length > 0 && (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th scope="col">{t('myBookings.when')}</th>
                  <th scope="col">{t('myBookings.what')}</th>
                  <th scope="col">{t('myBookings.where')}</th>
                  <th scope="col">{t('admin.user')}</th>
                  <th scope="col">{t('admin.status')}</th>
                  <th scope="col"><span className="visually-hidden">{t('common.actions')}</span></th>
                </tr>
              </thead>
              <tbody>
                {data.map((b) => (
                  <tr key={b.id} className={b.status === 'cancelled' ? 'is-muted' : ''}>
                    <td data-label={t('myBookings.when')}>{formatSlot(b.start, b.end, locale)}</td>
                    <td data-label={t('myBookings.what')}>{tx(b.title)} {b.seriesId && <Badge tone="info">{t('booking.series')}</Badge>}</td>
                    <td data-label={t('myBookings.where')}>{tx(b.resourceName)}</td>
                    <td data-label={t('admin.user')}>{b.userName}</td>
                    <td data-label={t('admin.status')}>
                      <Badge tone={b.status === 'confirmed' ? 'success' : 'neutral'}>{b.status === 'confirmed' ? t('admin.statusConfirmed') : t('admin.statusCancelled')}</Badge>
                    </td>
                    <td className="row-actions">
                      {b.status === 'confirmed' && b.end > nowLocal && (
                        <button type="button" className="button button-small button-danger-ghost" onClick={() => cancel(b)}>{t('myBookings.cancel')}</button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}

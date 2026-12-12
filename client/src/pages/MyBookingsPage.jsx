// The user's bookings in three tabs. Upcoming ones can be edited or cancelled (one or the rest of a series).
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useApp } from '../context/AppContext.jsx';
import { useI18n } from '../i18n/index.jsx';
import { useAsync } from '../lib/useAsync.js';
import { useToast } from '../components/Toasts.jsx';
import { useConfirm } from '../components/Modal.jsx';
import { PageHeader, LoadingState, ErrorState, EmptyState, TypeIcon, Badge } from '../components/ui.jsx';
import BookingDialog from '../components/BookingDialog.jsx';
import { formatSlot, slotDuration } from '../lib/format.js';
import { datePart, toLocal } from '../../../shared/rules.js';

const TABS = ['upcoming', 'past', 'cancelled'];

export default function MyBookingsPage() {
  const { api } = useApp();
  const { t, locale, errorText, tx } = useI18n();
  const toast = useToast();
  const confirm = useConfirm();
  const [tab, setTab] = useState('upcoming');
  const [editing, setEditing] = useState(null);
  const { loading, error, data, reload } = useAsync(() => api.myBookings(tab), [api, tab]);
  const resources = useAsync(() => api.listResources(), [api]);
  const nowLocal = toLocal(new Date());

  const cancel = async (b) => {
    const base = { title: t('myBookings.confirmCancelTitle'), cancelLabel: t('myBookings.keep') };
    const choice = b.seriesId
      ? await confirm({
        ...base,
        message: t('myBookings.confirmSeriesText'),
        actions: [
          { value: 'one', label: t('myBookings.cancelOne'), danger: true },
          { value: 'series', label: t('myBookings.cancelSeries'), danger: true },
        ],
      })
      : await confirm({
        ...base,
        message: t('myBookings.confirmCancelText', { title: tx(b.title), resource: tx(b.resourceName), when: formatSlot(b.start, b.end, locale) }),
        confirmLabel: t('myBookings.cancel'),
        danger: true,
      });
    if (!choice) return;
    try {
      const res = await api.cancelBooking(b.id, { series: choice === 'series' });
      const n = res?.cancelled?.length ?? 1;
      toast.success(n > 1 ? t('booking.cancelledMany', { n }) : t('booking.cancelled'));
      reload({ quiet: true });
    } catch (err) {
      toast.error(errorText(err));
    }
  };

  const onKeyTabs = (e) => {
    const i = TABS.indexOf(tab);
    if (e.key === 'ArrowRight') setTab(TABS[(i + 1) % TABS.length]);
    if (e.key === 'ArrowLeft') setTab(TABS[(i + TABS.length - 1) % TABS.length]);
  };

  return (
    <>
      <PageHeader title={t('myBookings.title')} subtitle={t('myBookings.subtitle')} actions={<Link className="button button-primary" to="/find">{t('dashboard.bookSomething')}</Link>} />
      <div className="tabs" role="tablist" aria-label={t('myBookings.title')} onKeyDown={onKeyTabs}>
        {TABS.map((key) => (
          <button
            key={key}
            type="button"
            role="tab"
            id={`tab-${key}`}
            aria-selected={tab === key}
            aria-controls="bookings-panel"
            tabIndex={tab === key ? 0 : -1}
            onClick={() => setTab(key)}
          >
            {t(`myBookings.${key}`)}
          </button>
        ))}
      </div>
      <section id="bookings-panel" role="tabpanel" aria-labelledby={`tab-${tab}`} className="card card-flush">
        {loading && <LoadingState />}
        {error && <ErrorState error={error} onRetry={reload} />}
        {data && data.length === 0 && <EmptyState title={t(`myBookings.empty.${tab}`)} />}
        {data && data.length > 0 && (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th scope="col">{t('myBookings.when')}</th>
                  <th scope="col">{t('myBookings.what')}</th>
                  <th scope="col">{t('myBookings.where')}</th>
                  {tab === 'upcoming' && <th scope="col"><span className="visually-hidden">{t('common.actions')}</span></th>}
                </tr>
              </thead>
              <tbody>
                {data.map((b) => (
                  <tr key={b.id}>
                    <td data-label={t('myBookings.when')}>
                      <strong>{formatSlot(b.start, b.end, locale)}</strong>
                      <span className="muted small block">{slotDuration(b.start, b.end)}</span>
                    </td>
                    <td data-label={t('myBookings.what')}>
                      {tx(b.title)} {b.seriesId && <Badge tone="info">{t('booking.series')}</Badge>}
                      {b.notes && <span className="muted small block">{tx(b.notes)}</span>}
                    </td>
                    <td data-label={t('myBookings.where')}>
                      <span className="inline-icon"><TypeIcon type={b.resourceType} /><Link to={`/resources/${b.resourceId}?date=${datePart(b.start)}`}>{tx(b.resourceName)}</Link></span>
                    </td>
                    {tab === 'upcoming' && (
                      <td className="row-actions">
                        {b.start > nowLocal && (
                          <button type="button" className="button button-small" onClick={() => setEditing(b)}>{t('common.edit')}</button>
                        )}
                        <button type="button" className="button button-small button-danger-ghost" onClick={() => cancel(b)}>{t('myBookings.cancel')}</button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      {editing && resources.data && (
        <BookingDialog
          resources={resources.data}
          booking={editing}
          onClose={() => setEditing(null)}
          onSaved={() => { setEditing(null); reload({ quiet: true }); }}
        />
      )}
    </>
  );
}

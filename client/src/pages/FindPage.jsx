// Availability search: pick a date and time range, filter by type, size or feature, then book a free resource.
import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useApp } from '../context/AppContext.jsx';
import { useI18n } from '../i18n/index.jsx';
import { Field, PageHeader, LoadingState, ErrorState, EmptyState, TypeIcon, Badge } from '../components/ui.jsx';
import SpacePhoto, { PhotoCredit } from '../components/SpacePhoto.jsx';
import { spaceFor, devicePhotoFor } from '../data/spaces.js';
import BookingDialog from '../components/BookingDialog.jsx';
import { fieldErrors } from '../api/index.js';
import { OFFICE, datePart, toLocal, addDays, parseLocal, validateSlot } from '../../../shared/rules.js';
import { timeOptions, formatSlot } from '../lib/format.js';
import { useAsync } from '../lib/useAsync.js';

/** Next working day, and the next quarter-hour-aligned hour if today is still open. */
function defaultSlot() {
  const now = new Date();
  let date = datePart(toLocal(now));
  let hour = now.getHours() + 1;
  if (hour < OFFICE.openHour) hour = OFFICE.openHour;
  if (hour >= OFFICE.closeHour - 1) {
    date = addDays(date, 1);
    hour = 9;
  }
  while (!OFFICE.workDays.includes(parseLocal(`${date}T12:00`).getDay())) date = addDays(date, 1);
  const hh = String(hour).padStart(2, '0');
  return { date, from: `${hh}:00`, to: `${String(hour + 1).padStart(2, '0')}:00` };
}

export default function FindPage() {
  const { api } = useApp();
  const { t, locale, errorText, tx, tag } = useI18n();
  const [params] = useSearchParams();
  const [form, setForm] = useState(() => ({ ...defaultSlot(), type: params.get('type') ?? '', minCapacity: '', tag: '' }));
  const [errors, setErrors] = useState({});
  const [state, setState] = useState({ loading: false, error: null, items: null, query: null });
  const [booking, setBooking] = useState(null);
  const resources = useAsync(() => api.listResources(), [api]);
  const tags = useMemo(() => [...new Set((resources.data ?? []).flatMap((r) => r.tags))].sort(), [resources.data]);
  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));

  const search = async (e) => {
    e?.preventDefault();
    const start = `${form.date}T${form.from}`;
    const end = `${form.date}T${form.to}`;
    const local = validateSlot({ start, end }, { maxDurationMinutes: 600 }, new Date());
    const mapped = {};
    if (local.start) mapped[['CLOSED_DAY', 'IN_PAST', 'TOO_FAR', 'INVALID_TIME'].includes(local.start) ? 'date' : 'from'] = local.start;
    if (local.end) mapped.to = local.end;
    setErrors(mapped);
    if (Object.keys(mapped).length) return;
    setState((s) => ({ ...s, loading: true, error: null }));
    try {
      const items = await api.availability({ start, end, type: form.type, minCapacity: form.minCapacity, tag: form.tag });
      setState({ loading: false, error: null, items, query: { start, end } });
    } catch (err) {
      const fields = fieldErrors(err);
      setErrors({ date: fields.start, from: fields.start, to: fields.end, minCapacity: fields.minCapacity });
      setState({ loading: false, error: Object.keys(fields).length ? null : err, items: null, query: null });
    }
  };

  const free = state.items?.filter((r) => r.available) ?? [];
  const startTimes = timeOptions(OFFICE.openHour, OFFICE.closeHour);
  const endTimes = timeOptions(OFFICE.openHour, OFFICE.closeHour, { includeEnd: true }).slice(1);

  return (
    <>
      <PageHeader title={t('find.title')} subtitle={t('find.subtitle')} />
      <form className="card filter-bar" onSubmit={search} noValidate>
        <Field label={t('find.date')} error={errors.date}>
          <input type="date" value={form.date} onChange={set('date')} />
        </Field>
        <Field label={t('find.from')} error={errors.from}>
          <select value={form.from} onChange={set('from')}>{startTimes.map((x) => <option key={x}>{x}</option>)}</select>
        </Field>
        <Field label={t('find.to')} error={errors.to}>
          <select value={form.to} onChange={set('to')}>{endTimes.map((x) => <option key={x}>{x}</option>)}</select>
        </Field>
        <Field label={t('find.type')}>
          <select value={form.type} onChange={set('type')}>
            <option value="">{t('common.all')}</option>
            <option value="room">{t('common.rooms')}</option>
            <option value="equipment">{t('common.equipmentPlural')}</option>
          </select>
        </Field>
        <Field label={t('find.minCapacity')} error={errors.minCapacity}>
          <input type="number" min="1" max="500" inputMode="numeric" value={form.minCapacity} onChange={set('minCapacity')} disabled={form.type === 'equipment'} />
        </Field>
        <Field label={t('find.tag')}>
          <select value={form.tag} onChange={set('tag')}>
            <option value="">{t('find.anyTag')}</option>
            {tags.map((tg) => <option key={tg} value={tg}>{tag(tg)}</option>)}
          </select>
        </Field>
        <div className="filter-submit">
          <button type="submit" className="button button-primary" disabled={state.loading}>{t('find.submit')}</button>
        </div>
      </form>

      <section aria-live="polite" className="results">
        {state.loading && <LoadingState />}
        {state.error && <ErrorState error={state.error} onRetry={search} />}
        {!state.loading && !state.items && !state.error && <EmptyState title={t('find.start')} icon="⌕" />}
        {state.items && !state.loading && (
          <>
            <p className="results-summary">
              <strong>{t('find.results', { n: free.length, total: state.items.length })}</strong>
              <span className="muted"> · {formatSlot(state.query.start, state.query.end, locale)}</span>
            </p>
            {state.items.length === 0 ? (
              <EmptyState title={t('find.none')} />
            ) : (
              <ul className="resource-grid">
                {state.items.map((r) => {
                  const space = r.type === 'room' ? spaceFor(r.name) : null;
                  const devicePhoto = r.type === 'equipment' ? devicePhotoFor(r.name) : null;
                  const cardPhoto = space ? space.photos[0] : devicePhoto;
                  return (
                  <li key={r.id} className={`card resource-card${cardPhoto ? ' has-photo' : ''} ${r.available ? '' : 'is-unavailable'}`}>
                    {cardPhoto && <SpacePhoto photo={cardPhoto} hue={space?.hue} sizes="(max-width: 600px) 100vw, 360px" label="" className="resource-photo" />}
                    {devicePhoto && <PhotoCredit photo={devicePhoto} />}
                    <div className="resource-card-head">
                      <TypeIcon type={r.type} />
                      <div>
                        <h3><Link to={`/resources/${r.id}?date=${form.date}`}>{tx(r.name)}</Link></h3>
                        <p className="muted small">{tx(r.location)}{r.type === 'room' && ` · ${t('common.people', { n: r.capacity })}`}</p>
                      </div>
                      {r.available
                        ? <Badge tone="success">{t('find.available')}</Badge>
                        : <Badge tone="danger">{r.reason === 'TOO_LONG' ? t('find.tooLong') : t('find.booked')}</Badge>}
                    </div>
                    {r.tags.length > 0 && <ul className="tag-list">{r.tags.map((tg) => <li key={tg}>{tag(tg)}</li>)}</ul>}
                    <div className="resource-card-actions">
                      <Link className="button" to={`/resources/${r.id}?date=${form.date}`}>{t('resources.openCalendar')}</Link>
                      {r.available && (
                        <button type="button" className="button button-primary" onClick={() => setBooking({ resourceId: r.id, ...state.query })}>
                          {t('find.book')}
                        </button>
                      )}
                    </div>
                  </li>
                  );
                })}
              </ul>
            )}
          </>
        )}
      </section>
      {resources.error && <p className="field-error">{errorText(resources.error)}</p>}

      {booking && resources.data && (
        <BookingDialog
          resources={resources.data}
          initial={booking}
          onClose={() => setBooking(null)}
          onSaved={() => { setBooking(null); search(); }}
        />
      )}
    </>
  );
}

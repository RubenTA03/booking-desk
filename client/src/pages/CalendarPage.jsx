// Day / week calendar for one resource. Free hours are buttons (click to book), the user's own
// bookings open the edit dialog, other people's bookings are shown as busy blocks.
import { useEffect, useMemo, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { useApp } from '../context/AppContext.jsx';
import { useI18n } from '../i18n/index.jsx';
import { useAsync } from '../lib/useAsync.js';
import { PageHeader, LoadingState, ErrorState, TypeIcon } from '../components/ui.jsx';
import BookingDialog from '../components/BookingDialog.jsx';
import { OFFICE, addDays, datePart, isValidDate, minutesOfDay, parseLocal, startOfWorkWeek, toLocal } from '../../../shared/rules.js';
import { formatDate, formatLongDate, formatTime, formatDuration } from '../lib/format.js';

const HOURS = Array.from({ length: OFFICE.closeHour - OFFICE.openHour }, (_, i) => OFFICE.openHour + i);
const pad = (n) => String(n).padStart(2, '0');
const isWorkDay = (date) => OFFICE.workDays.includes(parseLocal(`${date}T12:00`).getDay());

function useNow() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(id);
  }, []);
  return now;
}

export default function CalendarPage() {
  const { id } = useParams();
  const { api } = useApp();
  const { t, locale, tx } = useI18n();
  const [params, setParams] = useSearchParams();
  const now = useNow();
  const nowLocal = toLocal(now);
  const today = datePart(nowLocal);

  const view = params.get('view') === 'day' ? 'day' : 'week';
  const date = isValidDate(params.get('date')) ? params.get('date') : today;
  const days = useMemo(() => {
    if (view === 'day') return [date];
    const monday = startOfWorkWeek(date);
    return OFFICE.workDays.map((_, i) => addDays(monday, i));
  }, [view, date]);
  const from = days[0];
  const to = days[days.length - 1];

  const update = (patch) => setParams((p) => {
    const next = new URLSearchParams(p);
    for (const [k, v] of Object.entries(patch)) next.set(k, v);
    return next;
  }, { replace: true });
  const step = (dir) => update({ date: addDays(date, dir * (view === 'day' ? 1 : 7)) });

  const resources = useAsync(() => api.listResources(), [api]);
  const resource = useAsync(() => api.getResource(id), [api, id]);
  const bookings = useAsync(() => api.calendar({ resourceId: id, from, to }), [api, id, from, to]);
  const [dialog, setDialog] = useState(null);

  // Keyboard shortcuts: ← → previous/next, T today, D day view, W week view.
  useEffect(() => {
    const onKey = (e) => {
      if (dialog || e.ctrlKey || e.metaKey || e.altKey) return;
      const tag = e.target?.tagName;
      if (['INPUT', 'SELECT', 'TEXTAREA'].includes(tag) || e.target?.isContentEditable) return;
      const k = e.key.toLowerCase();
      if (e.key === 'ArrowLeft') step(-1);
      else if (e.key === 'ArrowRight') step(1);
      else if (k === 't') update({ date: today });
      else if (k === 'd') update({ view: 'day' });
      else if (k === 'w') update({ view: 'week' });
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  if (resource.loading) return <LoadingState />;
  if (resource.error) return <ErrorState error={resource.error} onRetry={resource.reload} />;
  const r = resource.data;
  const bookable = r.active;

  const openNew = (day, hour) => {
    const endHour = Math.min(hour + 1, OFFICE.closeHour);
    setDialog({ initial: { resourceId: r.id, start: `${day}T${pad(hour)}:00`, end: `${day}T${pad(endHour)}:00` } });
  };
  const saved = () => {
    setDialog(null);
    bookings.reload({ quiet: true });
  };

  const span = OFFICE.closeHour * 60 - OFFICE.openHour * 60;
  const pct = (local) => ((minutesOfDay(local) - OFFICE.openHour * 60) / span) * 100;
  const title = view === 'day'
    ? formatLongDate(date, locale)
    : `${formatDate(from, locale, { day: 'numeric', month: 'short' })} – ${formatDate(to, locale, { day: 'numeric', month: 'short', year: 'numeric' })}`;

  return (
    <>
      <p className="breadcrumb"><Link to="/resources">{t('resources.title')}</Link> / {r.name}</p>
      <PageHeader
        title={<span className="title-with-icon"><TypeIcon type={r.type} />{tx(r.name)}</span>}
        subtitle={[tx(r.location), r.type === 'room' ? t('common.people', { n: r.capacity }) : t('common.equipment'), `${t('resources.maxDuration')} ${formatDuration(r.maxDurationMinutes)}`].filter(Boolean).join(' · ')}
        actions={bookable && (
          <button type="button" className="button button-primary" onClick={() => setDialog({ initial: { resourceId: r.id, start: `${isWorkDay(date) && date >= today ? date : today}T09:00`, end: `${isWorkDay(date) && date >= today ? date : today}T10:00` } })}>
            {t('calendar.newBooking')}
          </button>
        )}
      />
      {!bookable && <div className="alert alert-warning" role="note">{t('calendar.inactive')}</div>}

      <div className="calendar-toolbar">
        <div className="calendar-nav">
          <button type="button" className="icon-button" onClick={() => step(-1)} aria-label={view === 'day' ? t('calendar.previousDay') : t('calendar.previousWeek')}>‹</button>
          <button type="button" className="button button-ghost" onClick={() => update({ date: today })}>{t('common.today')}</button>
          <button type="button" className="icon-button" onClick={() => step(1)} aria-label={view === 'day' ? t('calendar.nextDay') : t('calendar.nextWeek')}>›</button>
          <h2 className="calendar-title" aria-live="polite">{title}</h2>
        </div>
        <div className="calendar-controls">
          <label className="visually-hidden" htmlFor="cal-date">{t('calendar.goTo')}</label>
          <input id="cal-date" type="date" value={date} onChange={(e) => isValidDate(e.target.value) && update({ date: e.target.value })} />
          <div className="segmented" role="group" aria-label={t('calendar.viewLabel')}>
            <button type="button" aria-pressed={view === 'day'} onClick={() => update({ view: 'day' })}>{t('calendar.day')}</button>
            <button type="button" aria-pressed={view === 'week'} onClick={() => update({ view: 'week' })}>{t('calendar.week')}</button>
          </div>
        </div>
      </div>

      <div className="legend" aria-hidden="true">
        <span><i className="swatch swatch-mine" />{t('calendar.legendMine')}</span>
        <span><i className="swatch swatch-other" />{t('calendar.legendOthers')}</span>
        <span><i className="swatch swatch-closed" />{t('calendar.legendClosed')}</span>
        <span className="muted">{t('calendar.hint')} {t('calendar.shortcuts')}</span>
      </div>

      {bookings.error && <ErrorState error={bookings.error} onRetry={bookings.reload} />}
      <div className={`calendar calendar-${view}`} style={{ '--days': days.length, '--hours': HOURS.length }} aria-busy={bookings.loading}>
        <div className="calendar-corner" />
        {days.map((day) => (
          <div key={day} className={`calendar-dayhead ${day === today ? 'is-today' : ''}`}>
            <span>{formatDate(day, locale, { weekday: 'short' })}</span>
            <strong>{formatDate(day, locale, { day: 'numeric' })}</strong>
          </div>
        ))}
        <div className="calendar-hours" aria-hidden="true">
          {HOURS.map((h) => <span key={h}>{pad(h)}:00</span>)}
        </div>
        {days.map((day) => {
          const open = isWorkDay(day);
          const dayBookings = (bookings.data ?? []).filter((b) => datePart(b.start) === day);
          return (
            <div key={day} className={`calendar-col ${open ? '' : 'is-closed'}`}>
              {HOURS.map((h) => {
                const slotEnd = `${day}T${pad(h + 1)}:00`;
                const past = slotEnd <= nowLocal;
                const disabled = !open || past || !bookable;
                return (
                  <button
                    key={h}
                    type="button"
                    className="calendar-slot"
                    disabled={disabled}
                    onClick={() => openNew(day, h)}
                    aria-label={t('calendar.bookAt', { resource: r.name, date: formatDate(day, locale, { weekday: 'long', day: 'numeric', month: 'long' }), time: `${pad(h)}:00` })}
                  />
                );
              })}
              {!open && <span className="calendar-closed-label">{t('calendar.closed')}</span>}
              {dayBookings.map((b) => {
                const style = { top: `${pct(b.start)}%`, height: `${pct(b.end) - pct(b.start)}%` };
                const label = t('calendar.busy', { title: tx(b.title), user: b.mine ? t('common.you') : b.userName, from: formatTime(b.start), to: formatTime(b.end) });
                const content = (
                  <>
                    <strong>{tx(b.title)}</strong>
                    <span>{formatTime(b.start)}–{formatTime(b.end)}</span>
                    {!b.mine && <span className="calendar-who">{b.userName}</span>}
                  </>
                );
                const editable = b.mine && b.start > nowLocal;
                return editable ? (
                  <button key={b.id} type="button" className="calendar-event is-mine" style={style} aria-label={`${t('common.edit')}: ${label}`} title={label} onClick={() => setDialog({ booking: b })}>
                    {content}
                  </button>
                ) : (
                  <div key={b.id} className={`calendar-event ${b.mine ? 'is-mine is-locked' : ''}`} style={style} title={label} role="note" aria-label={label}>
                    {content}
                  </div>
                );
              })}
              {day === today && nowLocal.slice(11) >= `${pad(OFFICE.openHour)}:00` && nowLocal.slice(11) < `${OFFICE.closeHour}:00` && (
                <div className="calendar-now" style={{ top: `${pct(nowLocal)}%` }} aria-hidden="true" />
              )}
            </div>
          );
        })}
      </div>
      {dialog && resources.data && (
        <BookingDialog
          resources={resources.data.filter((x) => x.active || x.id === r.id)}
          booking={dialog.booking}
          initial={dialog.initial}
          onClose={() => setDialog(null)}
          onSaved={saved}
        />
      )}
    </>
  );
}

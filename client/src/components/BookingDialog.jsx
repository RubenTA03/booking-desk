// Create or edit a booking. Validates with the shared rules before sending, then shows server errors
// (field errors, or the list of conflicting times when the slot is taken).
import { useMemo, useState } from 'react';
import { Modal } from './Modal.jsx';
import { Field } from './ui.jsx';
import { useApp } from '../context/AppContext.jsx';
import { useI18n } from '../i18n/index.jsx';
import { useToast } from './Toasts.jsx';
import { fieldErrors } from '../api/index.js';
import { OFFICE, validateSlot, expandWeekly, parseLocal, datePart, toLocal, durationMinutes } from '../../../shared/rules.js';
import { formatDate, formatSlot, formatDuration, timeOptions } from '../lib/format.js';

const START_TIMES = timeOptions(OFFICE.openHour, OFFICE.closeHour);
const END_TIMES = timeOptions(OFFICE.openHour, OFFICE.closeHour, { includeEnd: true }).slice(1);

/**
 * props.booking  -> edit mode (existing booking)
 * props.initial  -> create mode defaults: { resourceId, start, end }
 */
export default function BookingDialog({ resources, booking, initial = {}, onClose, onSaved }) {
  const { api } = useApp();
  const { t, locale, fieldError, errorText, tx } = useI18n();
  const toast = useToast();
  const editing = Boolean(booking);
  const source = booking ?? initial;
  const fallbackStart = source.start ?? `${datePart(toLocal(new Date()))}T09:00`;

  const [form, setForm] = useState({
    resourceId: String(source.resourceId ?? resources[0]?.id ?? ''),
    date: datePart(fallbackStart),
    start: fallbackStart.slice(11, 16),
    end: (source.end ?? `${datePart(fallbackStart)}T10:00`).slice(11, 16),
    title: booking?.title ?? '',
    notes: booking?.notes ?? '',
    repeat: false,
    repeatWeeks: 4,
  });
  const [errors, setErrors] = useState({});
  const [conflicts, setConflicts] = useState([]);
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }));

  const resource = resources.find((r) => String(r.id) === form.resourceId);
  const startLocal = `${form.date}T${form.start}`;
  const endLocal = `${form.date}T${form.end}`;
  const minutes = parseLocal(startLocal) && parseLocal(endLocal) ? durationMinutes(startLocal, endLocal) : 0;
  const series = useMemo(
    () => (form.repeat && parseLocal(startLocal) ? expandWeekly(startLocal, endLocal, Number(form.repeatWeeks)) : []),
    [form.repeat, form.repeatWeeks, startLocal, endLocal],
  );

  const submit = async (e) => {
    e.preventDefault();
    setFormError('');
    setConflicts([]);
    const local = validateSlot({ start: startLocal, end: endLocal }, resource ?? {}, new Date());
    if (!form.title.trim()) local.title = 'REQUIRED';
    else if (form.title.trim().length < 2) local.title = 'TOO_SHORT';
    if (!resource) local.resourceId = 'REQUIRED';
    setErrors(local);
    if (Object.keys(local).length) return;

    setBusy(true);
    try {
      const payload = { resourceId: Number(form.resourceId), start: startLocal, end: endLocal, title: form.title, notes: form.notes };
      if (editing) {
        const saved = await api.updateBooking(booking.id, payload);
        toast.success(t('booking.updated'));
        onSaved(saved);
      } else {
        if (form.repeat) payload.repeatWeeks = Number(form.repeatWeeks);
        const created = await api.createBooking(payload);
        toast.success(created.length > 1
          ? t('booking.createdSeries', { n: created.length, resource: tx(resource.name) })
          : t('booking.created', { resource: tx(resource.name), when: formatSlot(startLocal, endLocal, locale) }));
        onSaved(created);
      }
    } catch (err) {
      setBusy(false);
      if (err.code === 'BOOKING_CONFLICT') {
        setConflicts(err.details?.conflicts ?? []);
        setFormError(errorText(err));
        return;
      }
      const fields = fieldErrors(err);
      setErrors(fields);
      if (!Object.keys(fields).length) setFormError(errorText(err));
    }
  };

  const footer = (
    <>
      <button type="button" className="button button-ghost" onClick={onClose}>{t('common.cancel')}</button>
      <button type="submit" form="booking-form" className="button button-primary" disabled={busy}>
        {busy ? (editing ? t('common.saving') : t('booking.creating')) : editing ? t('common.save') : t('booking.create')}
      </button>
    </>
  );

  return (
    <Modal title={editing ? t('booking.editTitle') : t('booking.newTitle')} onClose={onClose} footer={footer}>
      <form id="booking-form" className="form" onSubmit={submit} noValidate>
        {formError && (
          <div className="alert alert-error" role="alert">
            <p>{formError}</p>
            {conflicts.length > 0 && (
              <>
                <p className="small">{t('booking.conflictTitle')}</p>
                <ul className="conflict-list">
                  {conflicts.map((c) => (
                    <li key={`${c.start}-${c.reason}`}>{formatSlot(c.start, c.end, locale)} — {fieldError(c.reason)}</li>
                  ))}
                </ul>
              </>
            )}
          </div>
        )}
        <Field label={t('booking.title')} error={errors.title}>
          <input value={form.title} onChange={set('title')} maxLength={80} placeholder={t('booking.titlePlaceholder')} data-autofocus />
        </Field>
        <Field label={t('booking.resource')} error={errors.resourceId}>
          <select value={form.resourceId} onChange={set('resourceId')}>
            {resources.map((r) => (
              <option key={r.id} value={r.id}>
                {tx(r.name)} · {r.type === 'room' ? t('common.people', { n: r.capacity }) : t('common.equipment')}
              </option>
            ))}
          </select>
        </Field>
        <div className="form-row form-row-3">
          <Field label={t('booking.date')} error={errors.start === 'CLOSED_DAY' || errors.start === 'IN_PAST' || errors.start === 'TOO_FAR' ? errors.start : undefined}>
            <input type="date" value={form.date} onChange={set('date')} required />
          </Field>
          <Field label={t('booking.start')} error={['CLOSED_DAY', 'IN_PAST', 'TOO_FAR'].includes(errors.start) ? undefined : errors.start}>
            <select value={form.start} onChange={set('start')}>
              {START_TIMES.map((time) => <option key={time}>{time}</option>)}
            </select>
          </Field>
          <Field label={t('booking.end')} error={errors.end}>
            <select value={form.end} onChange={set('end')}>
              {END_TIMES.map((time) => <option key={time}>{time}</option>)}
            </select>
          </Field>
        </div>
        {minutes > 0 && (
          <p className="small muted">
            {t('booking.duration', { d: formatDuration(minutes) })}
            {resource && ` · ${t('resources.maxDuration')} ${formatDuration(resource.maxDurationMinutes)}`}
          </p>
        )}
        <Field label={t('booking.notes')} error={errors.notes}>
          <textarea rows={2} value={form.notes} onChange={set('notes')} maxLength={500} />
        </Field>
        {!editing && (
          <fieldset className="repeat-box">
            <label className="checkbox">
              <input type="checkbox" checked={form.repeat} onChange={set('repeat')} />
              <span>{t('booking.repeat')}</span>
            </label>
            {form.repeat && (
              <>
                <Field label={t('booking.repeatWeeks')} error={errors.repeatWeeks}>
                  <select value={form.repeatWeeks} onChange={set('repeatWeeks')}>
                    {Array.from({ length: OFFICE.maxRepeatWeeks - 1 }, (_, i) => i + 2).map((n) => <option key={n} value={n}>{n}</option>)}
                  </select>
                </Field>
                {series.length > 1 && (
                  <p className="small muted">
                    {t('booking.repeatSummary', {
                      n: series.length,
                      weekday: t(`weekdays.${parseLocal(startLocal).getDay()}`),
                      last: formatDate(series[series.length - 1].start, locale, { day: 'numeric', month: 'long' }),
                    })}
                  </p>
                )}
              </>
            )}
          </fieldset>
        )}
      </form>
    </Modal>
  );
}

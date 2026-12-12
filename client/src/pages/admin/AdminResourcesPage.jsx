// Admin: create, edit, activate/deactivate and delete rooms and equipment.
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useApp } from '../../context/AppContext.jsx';
import { useI18n } from '../../i18n/index.jsx';
import { useAsync } from '../../lib/useAsync.js';
import { useToast } from '../../components/Toasts.jsx';
import { Modal, useConfirm } from '../../components/Modal.jsx';
import { Field, PageHeader, LoadingState, ErrorState, EmptyState, Badge, TypeIcon } from '../../components/ui.jsx';
import { fieldErrors } from '../../api/index.js';
import { formatDuration } from '../../lib/format.js';
import { OFFICE } from '../../../../shared/rules.js';

const EMPTY = { name: '', type: 'room', capacity: '6', location: '', description: '', tags: '', maxDurationMinutes: String(OFFICE.defaultMaxDurationMinutes), active: true };

function ResourceForm({ resource, onClose, onSaved }) {
  const { api } = useApp();
  const { t, errorText } = useI18n();
  const toast = useToast();
  const [form, setForm] = useState(() => (resource
    ? { ...resource, capacity: String(resource.capacity), maxDurationMinutes: String(resource.maxDurationMinutes), tags: resource.tags.join(', ') }
    : EMPTY));
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }));

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setFormError('');
    const payload = {
      name: form.name,
      type: form.type,
      capacity: form.type === 'room' ? form.capacity : 1,
      location: form.location,
      description: form.description,
      tags: form.tags.split(',').map((x) => x.trim()).filter(Boolean),
      maxDurationMinutes: form.maxDurationMinutes,
      active: form.active,
    };
    try {
      const saved = resource ? await api.updateResource(resource.id, payload) : await api.createResource(payload);
      toast.success(resource ? t('admin.resourceSaved') : t('admin.resourceCreated'));
      onSaved(saved);
    } catch (err) {
      const f = fieldErrors(err);
      setErrors(f);
      if (!Object.keys(f).length) setFormError(errorText(err));
      setBusy(false);
    }
  };

  return (
    <Modal
      title={resource ? t('admin.editResource') : t('admin.newResource')}
      onClose={onClose}
      footer={(
        <>
          <button type="button" className="button button-ghost" onClick={onClose}>{t('common.cancel')}</button>
          <button type="submit" form="resource-form" className="button button-primary" disabled={busy}>{busy ? t('common.saving') : t('common.save')}</button>
        </>
      )}
    >
      <form id="resource-form" className="form" onSubmit={submit} noValidate>
        {formError && <div className="alert alert-error" role="alert">{formError}</div>}
        <div className="form-row">
          <Field label={t('admin.fields.name')} error={errors.name}><input value={form.name} onChange={set('name')} maxLength={60} data-autofocus /></Field>
          <Field label={t('admin.fields.type')} error={errors.type}>
            <select value={form.type} onChange={set('type')}>
              <option value="room">{t('common.room')}</option>
              <option value="equipment">{t('common.equipment')}</option>
            </select>
          </Field>
        </div>
        <div className="form-row">
          {form.type === 'room' && (
            <Field label={t('admin.fields.capacity')} error={errors.capacity}><input type="number" min="1" max="500" value={form.capacity} onChange={set('capacity')} /></Field>
          )}
          <Field label={t('admin.fields.maxDurationMinutes')} error={errors.maxDurationMinutes}>
            <input type="number" min="15" max="720" step="15" value={form.maxDurationMinutes} onChange={set('maxDurationMinutes')} />
          </Field>
        </div>
        <Field label={t('admin.fields.location')} error={errors.location}><input value={form.location} onChange={set('location')} maxLength={80} /></Field>
        <Field label={t('admin.fields.description')} error={errors.description}><textarea rows={2} value={form.description} onChange={set('description')} maxLength={300} /></Field>
        <Field label={t('admin.fields.tags')} error={errors.tags} hint={t('admin.fields.tagsHint')}><input value={form.tags} onChange={set('tags')} /></Field>
        <label className="checkbox">
          <input type="checkbox" checked={form.active} onChange={set('active')} />
          <span>{t('admin.fields.active')}</span>
        </label>
      </form>
    </Modal>
  );
}

export default function AdminResourcesPage() {
  const { api } = useApp();
  const { t, errorText, tx, tag } = useI18n();
  const toast = useToast();
  const confirm = useConfirm();
  const [editing, setEditing] = useState(null); // null | 'new' | resource
  const { loading, error, data, reload } = useAsync(() => api.listResources({ includeInactive: true }), [api]);

  const toggle = async (r) => {
    try {
      await api.updateResource(r.id, { active: !r.active });
      toast.success(t('admin.resourceSaved'));
      reload({ quiet: true });
    } catch (err) {
      toast.error(errorText(err));
    }
  };

  const remove = async (r) => {
    const ok = await confirm({
      title: t('admin.deleteResourceTitle', { name: r.name }),
      message: t('admin.deleteResourceText'),
      confirmLabel: t('common.delete'),
      cancelLabel: t('common.cancel'),
      danger: true,
    });
    if (!ok) return;
    try {
      await api.deleteResource(r.id);
      toast.success(t('admin.resourceDeleted'));
      reload({ quiet: true });
    } catch (err) {
      toast.error(errorText(err));
    }
  };

  return (
    <>
      <PageHeader
        title={t('admin.resourcesTitle')}
        subtitle={t('admin.resourcesSubtitle')}
        actions={<button type="button" className="button button-primary" onClick={() => setEditing('new')}>{t('admin.newResource')}</button>}
      />
      <section className="card card-flush">
        {loading && <LoadingState />}
        {error && <ErrorState error={error} onRetry={reload} />}
        {data && data.length === 0 && <EmptyState title={t('resources.none')} />}
        {data && data.length > 0 && (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th scope="col">{t('admin.fields.name')}</th>
                  <th scope="col">{t('admin.fields.location')}</th>
                  <th scope="col" className="num">{t('resources.capacity')}</th>
                  <th scope="col">{t('resources.maxDuration')}</th>
                  <th scope="col">{t('admin.status')}</th>
                  <th scope="col"><span className="visually-hidden">{t('common.actions')}</span></th>
                </tr>
              </thead>
              <tbody>
                {data.map((r) => (
                  <tr key={r.id} className={r.active ? '' : 'is-muted'}>
                    <td data-label={t('admin.fields.name')}>
                      <span className="inline-icon"><TypeIcon type={r.type} /><Link to={`/resources/${r.id}`}>{tx(r.name)}</Link></span>
                      {r.tags.length > 0 && <span className="muted small block">{r.tags.map(tag).join(', ')}</span>}
                    </td>
                    <td data-label={t('admin.fields.location')}>{tx(r.location)}</td>
                    <td data-label={t('resources.capacity')} className="num">{r.type === 'room' ? r.capacity : '—'}</td>
                    <td data-label={t('resources.maxDuration')}>{formatDuration(r.maxDurationMinutes)}</td>
                    <td data-label={t('admin.status')}><Badge tone={r.active ? 'success' : 'neutral'}>{r.active ? t('common.active') : t('common.inactive')}</Badge></td>
                    <td className="row-actions">
                      <button type="button" className="button button-small" onClick={() => setEditing(r)}>{t('common.edit')}</button>
                      <button type="button" className="button button-small" onClick={() => toggle(r)}>{r.active ? t('admin.deactivate') : t('admin.activate')}</button>
                      <button type="button" className="button button-small button-danger-ghost" onClick={() => remove(r)}>{t('common.delete')}</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      {editing && (
        <ResourceForm
          resource={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={() => { setEditing(null); reload({ quiet: true }); }}
        />
      )}
    </>
  );
}

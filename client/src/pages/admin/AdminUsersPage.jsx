// Admin: list of users, change role, activate or deactivate (with confirmation).
import { useMemo, useState } from 'react';
import { useApp } from '../../context/AppContext.jsx';
import { useI18n } from '../../i18n/index.jsx';
import { useAsync } from '../../lib/useAsync.js';
import { useToast } from '../../components/Toasts.jsx';
import { useConfirm } from '../../components/Modal.jsx';
import { PageHeader, LoadingState, ErrorState, EmptyState, Badge } from '../../components/ui.jsx';

export default function AdminUsersPage() {
  const { api, user: me } = useApp();
  const { t, errorText } = useI18n();
  const toast = useToast();
  const confirm = useConfirm();
  const [q, setQ] = useState('');
  const { loading, error, data, reload, setData } = useAsync(() => api.adminUsers(), [api]);

  const list = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return (data ?? []).filter((u) => !needle || `${u.name} ${u.email}`.toLowerCase().includes(needle));
  }, [data, q]);

  const apply = async (u, patch, message) => {
    try {
      const updated = await api.updateUser(u.id, patch);
      setData((list) => list.map((x) => (x.id === u.id ? { ...x, ...updated, upcomingBookings: patch.active === false ? 0 : x.upcomingBookings } : x)));
      toast.success(message(updated));
    } catch (err) {
      toast.error(errorText(err));
      reload({ quiet: true });
    }
  };

  const changeRole = async (u, role) => {
    const ok = await confirm({
      title: t('admin.roleChangeTitle', { name: u.name }),
      message: t('admin.roleChangeText', { role: t(`roles.${role}`) }),
      confirmLabel: t('common.confirm'),
      cancelLabel: t('common.cancel'),
    });
    if (ok) await apply(u, { role }, () => t('admin.userUpdated'));
  };

  const toggleActive = async (u) => {
    if (u.active) {
      const ok = await confirm({
        title: t('admin.deactivateTitle', { name: u.name }),
        message: t('admin.deactivateText', { n: u.upcomingBookings }),
        confirmLabel: t('admin.deactivate'),
        cancelLabel: t('common.cancel'),
        danger: true,
      });
      if (ok) await apply(u, { active: false }, (r) => t('admin.userDeactivated', { n: r.cancelledBookings ?? 0 }));
    } else {
      await apply(u, { active: true }, () => t('admin.userUpdated'));
    }
  };

  return (
    <>
      <PageHeader title={t('admin.usersTitle')} subtitle={t('admin.usersSubtitle')} />
      <div className="toolbar">
        <input type="search" className="search-input" placeholder={t('admin.searchUsers')} aria-label={t('admin.searchUsers')} value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      <section className="card card-flush">
        {loading && <LoadingState />}
        {error && <ErrorState error={error} onRetry={reload} />}
        {data && list.length === 0 && <EmptyState title={t('resources.none')} />}
        {list.length > 0 && (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th scope="col">{t('auth.name')}</th>
                  <th scope="col">{t('admin.role')}</th>
                  <th scope="col">{t('admin.status')}</th>
                  <th scope="col" className="num">{t('admin.upcoming')}</th>
                  <th scope="col"><span className="visually-hidden">{t('common.actions')}</span></th>
                </tr>
              </thead>
              <tbody>
                {list.map((u) => {
                  const self = u.id === me.id;
                  return (
                    <tr key={u.id} className={u.active ? '' : 'is-muted'}>
                      <td data-label={t('auth.name')}>
                        <strong>{u.name}</strong> {self && <Badge tone="accent">{t('common.you')}</Badge>}
                        <span className="muted small block">{u.email}</span>
                      </td>
                      <td data-label={t('admin.role')}>
                        <select
                          className="select-compact"
                          value={u.role}
                          disabled={self}
                          aria-label={`${t('admin.role')}: ${u.name}`}
                          onChange={(e) => changeRole(u, e.target.value)}
                        >
                          <option value="member">{t('roles.member')}</option>
                          <option value="admin">{t('roles.admin')}</option>
                        </select>
                      </td>
                      <td data-label={t('admin.status')}>
                        <Badge tone={u.active ? 'success' : 'neutral'}>{u.active ? t('common.active') : t('common.inactive')}</Badge>
                      </td>
                      <td data-label={t('admin.upcoming')} className="num">{u.upcomingBookings}</td>
                      <td className="row-actions">
                        {!self && (
                          <button type="button" className={`button button-small ${u.active ? 'button-danger-ghost' : ''}`} onClick={() => toggleActive(u)}>
                            {u.active ? t('admin.deactivate') : t('admin.activate')}
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}

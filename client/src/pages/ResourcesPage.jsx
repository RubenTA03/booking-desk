// Catalogue of bookable rooms and equipment, with a type filter and a text search.
import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useApp } from '../context/AppContext.jsx';
import { useI18n } from '../i18n/index.jsx';
import { useAsync } from '../lib/useAsync.js';
import { PageHeader, LoadingState, ErrorState, EmptyState, TypeIcon } from '../components/ui.jsx';
import { formatDuration } from '../lib/format.js';
import SpacePhoto, { PhotoCredit } from '../components/SpacePhoto.jsx';
import { spaceFor, devicePhotoFor } from '../data/spaces.js';

export default function ResourcesPage() {
  const { api } = useApp();
  const { t, tx, tag } = useI18n();
  const [type, setType] = useState('');
  const [params] = useSearchParams();
  const [q, setQ] = useState(() => (params.get('q') ?? '').slice(0, 60)); // the front page links here with ?q=<room>
  const { loading, error, data, reload } = useAsync(() => api.listResources(), [api]);

  const list = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return (data ?? [])
      .filter((r) => !type || r.type === type)
      .filter((r) => !needle || [tx(r.name), tx(r.location), tx(r.description), ...r.tags.map(tag)].join(' ').toLowerCase().includes(needle))
      .sort((a, b) => (a.type === b.type ? 0 : a.type === 'room' ? -1 : 1)); // rooms (with their photo) first
  }, [data, type, q]);

  // "/" jumps to the search box (unless you are already typing somewhere).
  useEffect(() => {
    const onKey = (e) => {
      if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey) return;
      if (['INPUT', 'SELECT', 'TEXTAREA'].includes(e.target?.tagName)) return;
      e.preventDefault();
      document.getElementById('resource-search')?.focus();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return (
    <>
      <PageHeader title={t('resources.title')} subtitle={t('resources.subtitle')} />
      <div className="toolbar">
        <div className="segmented" role="group" aria-label={t('find.type')}>
          {[['', t('common.all')], ['room', t('common.rooms')], ['equipment', t('common.equipmentPlural')]].map(([value, label]) => (
            <button key={value || 'all'} type="button" aria-pressed={type === value} onClick={() => setType(value)}>{label}</button>
          ))}
        </div>
        <input
          type="search"
          className="search-input"
          id="resource-search"
          placeholder={t('resources.filter')}
          aria-label={t('resources.filter')}
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
      </div>
      {loading && <LoadingState />}
      {error && <ErrorState error={error} onRetry={reload} />}
      {data && list.length === 0 && <EmptyState title={t('resources.none')} />}
      {list.length > 0 && (
        <ul className="resource-grid">
          {list.map((r) => {
            const space = r.type === 'room' ? spaceFor(r.name) : null;
            const devicePhoto = r.type === 'equipment' ? devicePhotoFor(r.name) : null;
            const cardPhoto = space ? space.photos[0] : devicePhoto;
            return (
            <li key={r.id} className={`card resource-card${cardPhoto ? ' has-photo' : ''}`}>
              {cardPhoto && <SpacePhoto photo={cardPhoto} hue={space?.hue} sizes="(max-width: 600px) 100vw, 360px" label="" className="resource-photo" />}
              {devicePhoto && <PhotoCredit photo={devicePhoto} />}
              <div className="resource-card-head">
                <TypeIcon type={r.type} />
                <div>
                  <h3><Link to={`/resources/${r.id}`}>{tx(r.name)}</Link></h3>
                  <p className="muted small">{tx(r.location)}</p>
                </div>
              </div>
              {r.description && <p className="small">{tx(r.description)}</p>}
              <dl className="meta">
                {r.type === 'room' && (<><dt>{t('resources.capacity')}</dt><dd>{t('common.people', { n: r.capacity })}</dd></>)}
                <dt>{t('resources.maxDuration')}</dt><dd>{formatDuration(r.maxDurationMinutes)}</dd>
              </dl>
              {r.tags.length > 0 && <ul className="tag-list" aria-label={t('resources.features')}>{r.tags.map((tg) => <li key={tg}>{tag(tg)}</li>)}</ul>}
              <div className="resource-card-actions">
                <Link className="button" to={`/resources/${r.id}`}>{t('resources.openCalendar')}</Link>
              </div>
            </li>
            );
          })}
        </ul>
      )}
    </>
  );
}

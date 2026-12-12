// Admin usage dashboard: KPI tiles and three small charts (plain SVG and CSS, no chart library).
import { useState } from 'react';
import { useApp } from '../../context/AppContext.jsx';
import { useI18n } from '../../i18n/index.jsx';
import { useAsync } from '../../lib/useAsync.js';
import { PageHeader, LoadingState, ErrorState, EmptyState, TypeIcon, AnimatedNumber } from '../../components/ui.jsx';
import { addDays, datePart, toLocal } from '../../../../shared/rules.js';

const RANGES = {
  past30: (today) => ({ from: addDays(today, -30), to: today }),
  next30: (today) => ({ from: today, to: addDays(today, 30) }),
  both: (today) => ({ from: addDays(today, -30), to: addDays(today, 30) }),
};

function Kpi({ label, value }) {
  return (
    <div className="card kpi">
      <span className="kpi-value"><AnimatedNumber value={value} /></span>
      <span className="kpi-label">{label}</span>
    </div>
  );
}

/** Column chart of bookings per office hour, drawn in SVG with an accessible table fallback. */
function HourChart({ data, label }) {
  const max = Math.max(1, ...data.map((d) => d.count));
  const w = 36;
  const h = 160;
  return (
    <figure className="chart">
      <svg viewBox={`0 0 ${data.length * w} ${h + 24}`} role="img" aria-label={label} preserveAspectRatio="none" className="chart-svg">
        {[0.25, 0.5, 0.75, 1].map((f) => <line key={f} x1="0" x2={data.length * w} y1={h - h * f} y2={h - h * f} className="chart-grid" />)}
        {data.map((d, i) => {
          const bh = (d.count / max) * (h - 8);
          return (
            <g key={d.hour}>
              <rect x={i * w + 6} y={h - bh} width={w - 12} height={bh} rx="3" className="chart-bar">
                <title>{`${String(d.hour).padStart(2, '0')}:00 · ${d.count}`}</title>
              </rect>
              <text x={i * w + w / 2} y={h + 16} textAnchor="middle" className="chart-label">{d.hour}</text>
            </g>
          );
        })}
      </svg>
      <table className="visually-hidden">
        <tbody>{data.map((d) => <tr key={d.hour}><th>{d.hour}:00</th><td>{d.count}</td></tr>)}</tbody>
      </table>
    </figure>
  );
}

export default function AdminOverviewPage() {
  const { api } = useApp();
  const { t, tx } = useI18n();
  const [range, setRange] = useState('both');
  const today = datePart(toLocal(new Date()));
  const { from, to } = RANGES[range](today);
  const { loading, error, data, reload } = useAsync(() => api.stats({ from, to }), [api, from, to]);

  const maxHours = Math.max(1, ...(data?.perResource ?? []).map((r) => r.hours));
  const maxDay = Math.max(1, ...(data?.byWeekday ?? []).map((d) => d.count));

  return (
    <>
      <PageHeader
        title={t('admin.overviewTitle')}
        subtitle={t('admin.overviewSubtitle')}
        actions={(
          <div className="segmented" role="group" aria-label={t('admin.range')}>
            {Object.keys(RANGES).map((key) => (
              <button key={key} type="button" aria-pressed={range === key} onClick={() => setRange(key)}>{t(`admin.ranges.${key}`)}</button>
            ))}
          </div>
        )}
      />
      {loading && !data && <LoadingState />}
      {error && <ErrorState error={error} onRetry={reload} />}
      {data && (
        <>
          <div className="kpi-row">
            <Kpi label={t('admin.totalBookings')} value={data.totals.bookings} />
            <Kpi label={t('admin.totalHours')} value={data.totals.hours} />
            <Kpi label={t('admin.totalCancelled')} value={data.totals.cancelled} />
            <Kpi label={t('admin.activeUsers')} value={data.totals.activeUsers} />
          </div>
          {data.totals.bookings === 0 ? (
            <EmptyState title={t('admin.noData')} />
          ) : (
            <div className="grid grid-2">
              <section className="card card-span-2" aria-labelledby="per-resource">
                <h2 id="per-resource">{t('admin.perResource')}</h2>
                <ul className="hbar-list">
                  {data.perResource.filter((r) => r.bookings > 0).map((r) => (
                    <li key={r.resourceId} className="hbar">
                      <span className="hbar-name"><TypeIcon type={r.type} />{tx(r.name)}</span>
                      <span className="hbar-track" aria-hidden="true"><span className="hbar-fill" style={{ width: `${(r.hours / maxHours) * 100}%` }} /></span>
                      <span className="hbar-value">{t('common.hours', { n: r.hours })} · {t('admin.chartBookings', { n: r.bookings })}</span>
                    </li>
                  ))}
                </ul>
              </section>
              <section className="card" aria-labelledby="busiest">
                <h2 id="busiest">{t('admin.busiestHours')}</h2>
                <p className="muted small">{t('admin.busiestHoursHint')}</p>
                <HourChart data={data.byHour} label={t('admin.busiestHours')} />
              </section>
              <section className="card" aria-labelledby="weekday">
                <h2 id="weekday">{t('admin.byWeekday')}</h2>
                <div className="vbar-chart">
                  {data.byWeekday.map((d) => (
                    <div key={d.day} className="vbar">
                      <span className="vbar-value">{d.count}</span>
                      <span className="vbar-track"><span className="vbar-fill" style={{ height: `${(d.count / maxDay) * 100}%` }} /></span>
                      <span className="vbar-label">{t(`weekdays.${d.day}`).slice(0, 3)}</span>
                    </div>
                  ))}
                </div>
              </section>
            </div>
          )}
        </>
      )}
    </>
  );
}

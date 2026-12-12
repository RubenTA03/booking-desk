// Home page: the user's next bookings, two counters and the office rules.
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useApp } from '../context/AppContext.jsx';
import { useI18n } from '../i18n/index.jsx';
import { useAsync } from '../lib/useAsync.js';
import { LoadingState, ErrorState, EmptyState, PageHeader, TypeIcon, Badge, AnimatedNumber } from '../components/ui.jsx';
import { formatDate, formatTime, slotDuration } from '../lib/format.js';
import { addDays, datePart, startOfWeek, toLocal } from '../../../shared/rules.js';

const GUIDE_KEY = 'bookingdesk.guide.hidden';

/** Short "what can I try here" card, only in the online demo; it can be dismissed. */
function DemoGuide() {
  const { demo, isAdmin } = useApp();
  const { t } = useI18n();
  const [hidden, setHidden] = useState(() => localStorage.getItem(GUIDE_KEY) === '1');
  if (!demo || hidden) return null;
  const close = () => { localStorage.setItem(GUIDE_KEY, '1'); setHidden(true); };
  return (
    <section className="card demo-guide" aria-labelledby="guide-title">
      <div className="demo-guide-head">
        <div>
          <h2 id="guide-title">{t('guide.title')}</h2>
          <p className="small">{t(isAdmin ? 'guide.introAdmin' : 'guide.introMember')}</p>
        </div>
        <button type="button" className="button button-small demo-guide-close" onClick={close}>{t('guide.dismiss')}</button>
      </div>
      <ol>
        <li>{t('guide.step1')}</li>
        <li>{t('guide.step2')}</li>
        <li>{t('guide.step3')}</li>
        <li>{t(isAdmin ? 'guide.step4Admin' : 'guide.step4Member')}</li>
      </ol>
    </section>
  );
}

export default function DashboardPage() {
  const { api, user } = useApp();
  const { t, locale, ruleVars, tx } = useI18n();
  const { loading, error, data, reload } = useAsync(() => api.myBookings('upcoming'), [api]);

  const today = datePart(toLocal(new Date()));
  const weekEnd = addDays(startOfWeek(today), 7);
  const thisWeek = data?.filter((b) => b.start < `${weekEnd}T00:00`).length ?? 0;

  return (
    <>
      <PageHeader
        title={t('dashboard.hello', { name: user.name.split(' ')[0] })}
        subtitle={t('dashboard.subtitle')}
        actions={<Link className="button button-primary" to="/find">{t('dashboard.bookSomething')}</Link>}
      />
      <DemoGuide />
      <div className="grid grid-dashboard">
        <section className="card card-span-2" aria-labelledby="next-title">
          <div className="card-header">
            <h2 id="next-title">{t('dashboard.nextBookings')}</h2>
            <Link to="/bookings" className="link">{t('dashboard.seeAll')}</Link>
          </div>
          {loading && <LoadingState />}
          {error && <ErrorState error={error} onRetry={reload} />}
          {data && data.length === 0 && (
            <EmptyState title={t('dashboard.noUpcoming')}>
              <Link className="button" to="/find">{t('dashboard.bookSomething')}</Link>
            </EmptyState>
          )}
          {data && data.length > 0 && (
            <ul className="booking-list">
              {data.slice(0, 6).map((b) => (
                <li key={b.id} className="booking-item">
                  <div className="date-chip" aria-hidden="true">
                    <span>{formatDate(b.start, locale, { month: 'short' })}</span>
                    <strong>{formatDate(b.start, locale, { day: 'numeric' })}</strong>
                  </div>
                  <div className="booking-main">
                    <p className="booking-title">{tx(b.title)} {b.seriesId && <Badge tone="info">{t('booking.series')}</Badge>}</p>
                    <p className="muted small">
                      <TypeIcon type={b.resourceType} /> <Link to={`/resources/${b.resourceId}?date=${datePart(b.start)}`}>{tx(b.resourceName)}</Link>
                      {' · '}{formatDate(b.start, locale, { weekday: 'long' })} {formatTime(b.start)}–{formatTime(b.end)} ({slotDuration(b.start, b.end)})
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="card stat-card" aria-label={t('dashboard.upcomingCount')}>
          <div className="stat-pair">
            <div className="stat">
              <span className="stat-value">{data ? <AnimatedNumber value={data.length} /> : '–'}</span>
              <span className="stat-label">{t('dashboard.upcomingCount')}</span>
            </div>
            <div className="stat">
              <span className="stat-value">{data ? <AnimatedNumber value={thisWeek} /> : '–'}</span>
              <span className="stat-label">{t('dashboard.thisWeek')}</span>
            </div>
          </div>
          <div className="quick-find">
            <h2>{t('dashboard.quickFind')}</h2>
            <p className="muted small">{t('dashboard.quickFindText')}</p>
            <Link className="button" to="/find">{t('find.submit')}</Link>
          </div>
        </section>

        <section className="card" aria-labelledby="rules-title">
          <h2 id="rules-title">{t('dashboard.officeHours')}</h2>
          <ul className="rule-list">
            <li>{t('dashboard.rules.hours', ruleVars)}</li>
            <li>{t('dashboard.rules.slots')}</li>
            <li>{t('dashboard.rules.advance', ruleVars)}</li>
            <li>{t('dashboard.rules.repeat', ruleVars)}</li>
          </ul>
        </section>
      </div>
    </>
  );
}

import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { AVAILABILITY_INFO, CONTACT_CATEGORIES, CONTACT_CATEGORY_INFO, fmtDuration } from '@callmate/shared';
import { LanguageBars, StackedBarChart } from '../components/Charts';
import { Icon, type IconName } from '../components/Icon';
import { PageHead } from '../components/Layout';
import { MetricTile } from '../components/MetricTile';
import { Empty, ErrorState, Loading } from '../components/States';
import { api } from '../lib/api';
import { fmtInt, fmtPct } from '../lib/format';

const QUICK: { to: string; icon: IconName; label: string; sub: string }[] = [
  { to: '/callbacks', icon: 'cal', label: 'Callbacks queue', sub: 'Suggested, scheduled & pre-confirmed callbacks' },
  { to: '/businesses', icon: 'briefcase', label: 'Moderate business briefs', sub: 'Review Callmate Briefs & prevent spam' },
  { to: '/playbooks', icon: 'bolt', label: 'Manage playbooks', sub: 'Solopreneur starter call templates' },
  { to: '/spam?tab=reports', icon: 'flag', label: 'Moderate spam reports', sub: 'Approve or reject what users reported' },
  { to: '/users', icon: 'users', label: 'Find a user', sub: 'Search, suspend, simulate a call' },
  { to: '/templates', icon: 'doc', label: 'Edit disclosure templates', sub: 'The AI opening, per language' },
];

export function Dashboard() {
  const q = useQuery({ queryKey: ['metrics'], queryFn: api.metrics, staleTime: 60_000 });

  return (
    <>
      <PageHead title="Dashboard" lead="Today in India time. Numbers refresh every minute." />
      {q.isPending ? <Loading /> : q.isError ? <ErrorState error={q.error} onRetry={() => q.refetch()} /> : (() => {
        const m = q.data;
        const last14 = m.daily.reduce((t, d) => ({ out: t.out + d.out, in: t.in + d.in, spam: t.spam + d.spam }), { out: 0, in: 0, spam: 0 });
        const avail = m.availability ?? [];
        const solo = m.solopreneur;
        return (
          <>
            <section aria-labelledby="h-users">
              <h2 id="h-users" className="sec-label">Users</h2>
              <div className="tiles">
                <MetricTile label="Total users" value={fmtInt(m.users.total)} accent="brand" />
                <MetricTile label="Onboarded" value={fmtInt(m.users.onboarded)} accent="them"
                  sub={m.users.total ? `${Math.round((m.users.onboarded / m.users.total) * 100)}% of users` : undefined} />
                <MetricTile label="Active today" value={fmtInt(m.users.activeToday)} accent="ai" />
                <MetricTile label="New in 7 days" value={fmtInt(m.users.new7d)} accent="muted" />
              </div>
            </section>
            <section aria-labelledby="h-calls">
              <h2 id="h-calls" className="sec-label">Calls today</h2>
              <div className="tiles">
                <MetricTile label="All calls" value={fmtInt(m.calls.today)} accent="brand" sub={`Avg ${fmtDuration(m.calls.avgDurationSec)} long`} />
                <MetricTile label="Outbound (Kavya called)" value={fmtInt(m.calls.out)} accent="ai" sub={`${fmtInt(last14.out)} in 14 days`} />
                <MetricTile label="Screened incoming" value={fmtInt(m.calls.in)} accent="brand" sub={`${fmtInt(last14.in)} in 14 days`} />
                <MetricTile label="Spam handled" value={fmtInt(m.calls.spam)} accent="danger" sub={`${fmtInt(last14.spam)} in 14 days`} />
              </div>
            </section>
            <section aria-labelledby="h-safety">
              <h2 id="h-safety" className="sec-label">Outbound tasks and spam</h2>
              <div className="tiles">
                <MetricTile label="Task success rate" value={fmtPct(m.tasks.successRate)} accent="them"
                  sub={`${fmtInt(m.tasks.completed)} completed · ${fmtInt(m.tasks.cancelled)} cancelled of ${fmtInt(m.tasks.confirmed)} confirmed`} />
                <MetricTile label="Spam numbers" value={fmtInt(m.spam.numbers)} accent="danger" />
                <MetricTile label="Pending reports" value={fmtInt(m.spam.pendingReports)} accent="ai"
                  sub={m.spam.pendingReports ? <Link to="/spam?tab=reports">Review now</Link> : 'Queue is clear'} />
                <MetricTile label="Numbers blocked by users" value={fmtInt(m.spam.blocks)} accent="muted" />
              </div>
            </section>

            {avail.length > 0 && (
              <section aria-labelledby="h-avail">
                <h2 id="h-avail" className="sec-label">Live availability modes</h2>
                <div className="avail-grid">
                  {avail.map(a => (
                    <div key={a.mode} className="avail-card">
                      <div>
                        <span className={`spill t-${a.mode === 'AVAILABLE' ? 'ok' : 'warn'}`}>
                          {AVAILABILITY_INFO[a.mode].label}
                        </span>
                      </div>
                      <b>{fmtInt(a.count)}</b>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {solo && (
              <section aria-labelledby="h-solo">
                <h2 id="h-solo" className="sec-label">
                  <span>Solopreneur &amp; contact memory aggregates</span>
                  <small style={{ textTransform: 'none', letterSpacing: 0 }}>Counts only — raw user notes stay private</small>
                </h2>
                <div className="tiles">
                  <MetricTile
                    label="Contacts & VIP bypass"
                    value={fmtInt(solo.totalContacts)}
                    accent="brand"
                    sub={`${fmtInt(solo.vipContacts)} VIP ring-through · ${CONTACT_CATEGORIES.map(k => `${CONTACT_CATEGORY_INFO[k].label} ${solo.contactsByCategory[k]}`).slice(0, 3).join(' · ')}`}
                  />
                  <MetricTile
                    label="Contact memories"
                    value={fmtInt(solo.memoriesSaved)}
                    accent="them"
                    sub={`${fmtInt(solo.memoriesSuggested)} AI-suggested pending · ${fmtInt(solo.memoriesDismissed)} dismissed`}
                  />
                  <MetricTile
                    label="Smart callbacks"
                    value={fmtInt(solo.callbacksScheduled + solo.callbacksSuggested)}
                    accent="ai"
                    sub={`${fmtInt(solo.callbacksSuggested)} suggested · ${fmtInt(solo.callbacksScheduled)} scheduled · ${fmtInt(solo.callbacksCompleted)} done · ${fmtInt(solo.callbacksMissed)} missed`}
                  />
                  <MetricTile
                    label="Business briefs & playbooks"
                    value={fmtInt(solo.businessProfilesActive)}
                    accent="muted"
                    sub={`${fmtInt(solo.businessProfilesFlagged)} flagged briefs · ${fmtInt(solo.playbooksActive)} active playbooks`}
                  />
                </div>
              </section>
            )}

            <div className="dash-grid">
              <section className="card" aria-labelledby="h-daily">
                <h2 id="h-daily" className="card-title">Calls per day <small>last 14 days</small></h2>
                {m.daily.length ? <StackedBarChart data={m.daily} /> : <Empty icon="calls" title="No calls yet" />}
              </section>
              <section className="card" aria-labelledby="h-lang">
                <h2 id="h-lang" className="card-title">Calls by language</h2>
                {m.languages.length ? <LanguageBars data={m.languages} /> : <Empty icon="globe" title="No calls yet" />}
              </section>
            </div>
            <section aria-labelledby="h-quick">
              <h2 id="h-quick" className="sec-label">Quick links</h2>
              <div className="quick">
                {QUICK.map(l => (
                  <Link key={l.to} to={l.to} className="quick-link">
                    <span className="p-ic"><Icon name={l.icon} /></span>
                    <span><b>{l.label}</b><small>{l.sub}</small></span>
                    <Icon name="chev" size={18} />
                  </Link>
                ))}
              </div>
            </section>
          </>
        );
      })()}
    </>
  );
}

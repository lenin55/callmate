import { useEffect, useState, type ReactNode } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { initialsOf } from '@callmate/shared';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { ChangePasswordModal } from './ChangePasswordModal';
import { Icon, Logo, Wordmark, type IconName } from './Icon';

const NAV: { to: string; label: string; icon: IconName; end?: boolean }[] = [
  { to: '/', label: 'Dashboard', icon: 'grid', end: true },
  { to: '/users', label: 'Users', icon: 'users' },
  { to: '/calls', label: 'Calls', icon: 'calls' },
  { to: '/callbacks', label: 'Callbacks', icon: 'cal' },
  { to: '/businesses', label: 'Business briefs', icon: 'briefcase' },
  { to: '/playbooks', label: 'Playbooks', icon: 'bolt' },
  { to: '/spam', label: 'Spam', icon: 'shield' },
  { to: '/templates', label: 'Templates', icon: 'doc' },
  { to: '/voices', label: 'Voices & languages', icon: 'globe' },
  { to: '/audit', label: 'Audit log', icon: 'list' },
];

export function Layout() {
  const { admin, signOut } = useAuth();
  const [changingPassword, setChangingPassword] = useState(false);
  // Shares the dashboard's cache entry; used for the pending-reports badge.
  const metrics = useQuery({ queryKey: ['metrics'], queryFn: api.metrics, staleTime: 60_000 });
  const pending = metrics.data?.spam.pendingReports ?? 0;
  const { pathname } = useLocation();
  useEffect(() => { window.scrollTo(0, 0); }, [pathname]);

  return (
    <div className="shell">
      <a className="skip" href="#main">Skip to content</a>
      <aside className="sidebar">
        <div className="brand"><Logo size={30} /> <Wordmark /> <span className="tag">Admin</span></div>
        <nav aria-label="Main">
          <ul>
            {NAV.map(n => (
              <li key={n.to}>
                <NavLink to={n.to} end={n.end} className="nav-link">
                  <Icon name={n.icon} size={19} /><span>{n.label}</span>
                  {n.to === '/spam' && pending > 0 && <span className="badge" aria-label={`${pending} pending reports`}>{pending}</span>}
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>
        <p className="side-foot">Internal ops console. Contacts, transcripts and audio are sensitive personal data.</p>
      </aside>
      <div className="main-col">
        <header className="topbar">
          <span className="env"><i aria-hidden="true" />{import.meta.env.MODE === 'production' ? 'Production' : 'Local dev'}</span>
          <div className="who">
            <span className="who-av" aria-hidden="true">{admin ? initialsOf(admin.name) : '…'}</span>
            <span className="who-t"><b>{admin?.name ?? 'Signed in'}</b><small>{admin ? `${admin.email} · ${admin.role}` : ''}</small></span>
            <button type="button" className="btn soft sm" onClick={() => setChangingPassword(true)}><Icon name="lock" size={17} />Change password</button>
            <button type="button" className="btn soft sm" onClick={signOut}><Icon name="logout" size={17} />Sign out</button>
          </div>
        </header>
        <main id="main" className="content" tabIndex={-1}>
          {admin && admin.role !== 'ADMIN' && (
            <p className="notice role-note"><Icon name="lock" size={16} /> Your {admin.role} role is read-only here: you can look things up and open transcripts with a reason, but changes need an ADMIN.</p>
          )}
          <Outlet />
        </main>
        {changingPassword && <ChangePasswordModal onClose={() => setChangingPassword(false)} />}
      </div>
    </div>
  );
}

/** Page title row with optional actions on the right. */
export function PageHead({ title, lead, actions }: { title: string; lead?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="page-head">
      <div>
        <h1 className="title">{title}</h1>
        {lead && <p className="lead">{lead}</p>}
      </div>
      {actions && <div className="page-actions">{actions}</div>}
    </div>
  );
}

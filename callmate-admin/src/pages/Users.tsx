import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { formatPhone, PLAN_BY_ID } from '@callmate/shared';
import { SearchBox } from '../components/Controls';
import { PageHead } from '../components/Layout';
import { Pager } from '../components/Pager';
import { StatusPill } from '../components/Pills';
import { Empty, ErrorState, Loading } from '../components/States';
import { UserDrawer } from '../components/UserDrawer';
import { api } from '../lib/api';
import { fmtDate, fmtInt, fmtRelative } from '../lib/format';
import { useCursorPages } from '../lib/useCursorPages';
import { useDebounced } from '../lib/useDebounced';

export function Users() {
  const [params, setParams] = useSearchParams();
  const [search, setSearch] = useState('');
  const q = useDebounced(search.trim());
  const pages = useCursorPages();
  const { reset } = pages;
  useEffect(() => { reset(); }, [q, reset]);
  const list = useQuery({
    queryKey: ['users', q, pages.cursor],
    queryFn: () => api.users({ q, cursor: pages.cursor }),
    placeholderData: keepPreviousData,
  });
  const openId = params.get('user');
  const open = (id: string | null) => setParams(p => { if (id) p.set('user', id); else p.delete('user'); return p; });

  return (
    <>
      <PageHead title="Users" lead="Open a user to see their settings, change their plan or take an action. Numbers are visible to admins only and are never shown to support staff." />
      <div className="toolbar"><SearchBox value={search} onChange={setSearch} placeholder="Search by name, email or digits" /></div>
      {list.isPending ? <Loading /> : list.isError ? <ErrorState error={list.error} onRetry={() => list.refetch()} /> : list.data.items.length === 0 ? (
        <Empty icon="users" title={q ? 'No users match' : 'No users yet'}>{q ? 'Try a different name or the last 3 digits.' : undefined}</Empty>
      ) : (
        <div className="card table-card">
          <div className="table-scroll"><table className="table">
            <thead>
              <tr><th>Phone</th><th>Name</th><th>Sign-in</th><th>Plan</th><th>Onboarded</th><th className="num">Calls</th><th>Created</th><th>Last active</th><th>Status</th></tr>
            </thead>
            <tbody>
              {list.data.items.map(u => (
                <tr key={u.id} className="row-link" aria-selected={openId === u.id}>
                  <td className="mono">{u.phone ? formatPhone(u.phone) : u.phoneMasked}</td>
                  <td><button type="button" className="cell-btn" onClick={() => open(u.id)}>{u.displayName || 'Unnamed'}</button></td>
                  <td>{u.email ? <span title={u.email}>{u.email}</span> : u.authProvider === 'google' ? 'Google' : 'Phone'}</td>
                  <td>{PLAN_BY_ID[u.planId].name}{u.billingCycle === 'annual' ? ' · annual' : ''}</td>
                  <td>{u.onboarded ? <StatusPill tone="ok">Yes</StatusPill> : <StatusPill tone="muted">Not yet</StatusPill>}</td>
                  <td className="num mono">{fmtInt(u.calls)}</td>
                  <td>{fmtDate(u.createdAt)}</td>
                  <td>{fmtRelative(u.lastActiveAt)}</td>
                  <td>{u.suspended ? <StatusPill tone="bad">Suspended</StatusPill> : <StatusPill tone="brand">Active</StatusPill>}</td>
                </tr>
              ))}
            </tbody>
          </table></div>
          <Pager page={pages.page} total={list.data.total} shown={list.data.items.length} canPrev={pages.canPrev} canNext={!!list.data.nextCursor}
            onPrev={pages.prev} onNext={() => pages.next(list.data.nextCursor)} />
        </div>
      )}
      {openId && <UserDrawer id={openId} onClose={() => open(null)} />}
    </>
  );
}

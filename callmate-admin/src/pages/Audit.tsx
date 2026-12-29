import { useEffect, useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { FilterPills } from '../components/Controls';
import { Icon } from '../components/Icon';
import { PageHead } from '../components/Layout';
import { Pager } from '../components/Pager';
import { StatusPill } from '../components/Pills';
import { Empty, ErrorState, Loading } from '../components/States';
import { api, type AuditEntry } from '../lib/api';
import { fmtDateTime } from '../lib/format';
import { useCursorPages } from '../lib/useCursorPages';
import { useDebounced } from '../lib/useDebounced';

type Quick = 'all' | 'transcript.viewed' | 'custom';
const QUICK: { value: Quick; label: string }[] = [
  { value: 'all', label: 'Everything' }, { value: 'transcript.viewed', label: 'Transcript views' }, { value: 'custom', label: 'By action' },
];

const shortId = (id: string | null) => (id ? (id.length > 10 ? `…${id.slice(-6)}` : id) : '');

export function Audit() {
  const [quick, setQuick] = useState<Quick>('all');
  const [custom, setCustom] = useState('');
  const debounced = useDebounced(custom.trim());
  const action = quick === 'all' ? undefined : quick === 'custom' ? debounced || undefined : quick;
  const pages = useCursorPages();
  const { reset } = pages;
  useEffect(() => { reset(); }, [action, reset]);
  const list = useQuery({
    queryKey: ['audit', action, pages.cursor],
    queryFn: () => api.audit({ action, cursor: pages.cursor }),
    placeholderData: keepPreviousData,
  });
  const [seen, setSeen] = useState<string[]>([]);
  useEffect(() => {
    if (list.data) setSeen(s => [...new Set([...s, ...list.data.items.map(e => e.action)])].sort());
  }, [list.data]);

  return (
    <>
      <PageHead title="Audit log" lead="Every admin action and every sensitive access, newest first. Entries can’t be edited or deleted." />
      <div className="toolbar">
        <FilterPills<Quick> label="Audit filter" options={QUICK} value={quick} onChange={setQuick} />
        {quick === 'custom' && (
          <label className="search">
            <Icon name="search" size={18} />
            <input list="audit-actions" value={custom} onChange={e => setCustom(e.target.value)} placeholder="Action or prefix, e.g. spam." aria-label="Action or prefix" autoFocus />
            <datalist id="audit-actions">{seen.map(a => <option key={a} value={a} />)}</datalist>
          </label>
        )}
      </div>
      {list.isPending ? <Loading /> : list.isError ? <ErrorState error={list.error} onRetry={() => list.refetch()} /> : list.data.items.length === 0 ? (
        <Empty icon="list" title="No entries" />
      ) : (
        <div className="card table-card">
          <div className="table-scroll"><table className="table">
            <thead><tr><th>Time</th><th>Actor</th><th>Action</th><th>Target</th><th>Reason</th></tr></thead>
            <tbody>{list.data.items.map(e => <AuditRow key={e.id} e={e} />)}</tbody>
          </table></div>
          <Pager page={pages.page} total={list.data.total} shown={list.data.items.length} canPrev={pages.canPrev} canNext={!!list.data.nextCursor}
            onPrev={pages.prev} onNext={() => pages.next(list.data.nextCursor)} />
        </div>
      )}
    </>
  );
}

function AuditRow({ e }: { e: AuditEntry }) {
  const sensitive = e.action === 'transcript.viewed';
  return (
    <tr className={sensitive ? 'row-sensitive' : undefined}>
      <td className="nowrap">{fmtDateTime(e.createdAt)}</td>
      <td><span className="actor">{e.actorLabel}</span> <small className="muted">{e.actorType}</small></td>
      <td>{sensitive ? <StatusPill tone="warn"><Icon name="eye" size={13} /> {e.action}</StatusPill> : <code className="action">{e.action}</code>}</td>
      <td>{e.targetType ? <span className="muted">{e.targetType} <span className="mono" title={e.targetId ?? ''}>{shortId(e.targetId)}</span></span> : '—'}</td>
      <td className="note">{e.reason ?? <span className="muted">—</span>}</td>
    </tr>
  );
}

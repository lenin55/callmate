import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { formatPhone } from '@callmate/shared';
import { api, errorMessage, type ReportStatus } from '../lib/api';
import { useCanEdit } from '../lib/auth';
import { fmtDateTime } from '../lib/format';
import { useCursorPages } from '../lib/useCursorPages';
import { FilterPills } from './Controls';
import { Icon } from './Icon';
import { Pager } from './Pager';
import { StatusPill } from './Pills';
import { categoryLabel } from './SpamNumberForm';
import { Empty, ErrorState, Loading } from './States';
import { useToast } from './Toast';

const TABS: { value: ReportStatus; label: string }[] = [
  { value: 'PENDING', label: 'Pending' }, { value: 'APPROVED', label: 'Approved' }, { value: 'REJECTED', label: 'Rejected' },
];

export function SpamReports() {
  const qc = useQueryClient();
  const toast = useToast();
  const canEdit = useCanEdit();
  const [status, setStatus] = useState<ReportStatus>('PENDING');
  const pages = useCursorPages();
  const list = useQuery({
    queryKey: ['spam-reports', status, pages.cursor],
    queryFn: () => api.spamReports({ status, cursor: pages.cursor }),
    placeholderData: keepPreviousData,
  });
  const moderate = useMutation({
    mutationFn: (v: { id: string; status: 'APPROVED' | 'REJECTED' }) => api.moderateReport(v.id, v.status),
    onSuccess: (r) => {
      toast(r.status === 'APPROVED' ? `${formatPhone(r.number)} added to the registry` : 'Report rejected', { icon: r.status === 'APPROVED' ? 'shield' : 'x' });
      for (const k of ['spam-reports', 'spam-numbers', 'metrics', 'audit']) qc.invalidateQueries({ queryKey: [k] });
    },
    onError: e => toast(errorMessage(e), { icon: 'alert', tone: 'danger' }),
  });

  return (
    <>
      <div className="toolbar">
        <FilterPills label="Report status" options={TABS} value={status} onChange={v => { setStatus(v); pages.reset(); }} />
      </div>
      {list.isPending ? <Loading /> : list.isError ? <ErrorState error={list.error} onRetry={() => list.refetch()} /> : list.data.items.length === 0 ? (
        <Empty icon="flag" title={status === 'PENDING' ? 'Nothing to moderate' : `No ${status.toLowerCase()} reports`}>
          {status === 'PENDING' ? 'New reports from users appear here.' : undefined}
        </Empty>
      ) : (
        <div className="card table-card">
          <div className="table-scroll"><table className="table">
            <thead><tr><th>Number</th><th>Category</th><th>Note from user</th><th>Reported</th><th>Status</th><th><span className="sr-only">Actions</span></th></tr></thead>
            <tbody>
              {list.data.items.map(r => {
                const busy = moderate.isPending && moderate.variables?.id === r.id;
                return (
                  <tr key={r.id}>
                    <td className="mono">{formatPhone(r.number)}</td>
                    <td>{categoryLabel(r.category)}</td>
                    <td className="note">{r.note ?? <span className="muted">No note</span>}</td>
                    <td>{fmtDateTime(r.createdAt)}</td>
                    <td><StatusPill tone={r.status === 'PENDING' ? 'warn' : r.status === 'APPROVED' ? 'bad' : 'muted'}>{r.status[0] + r.status.slice(1).toLowerCase()}</StatusPill></td>
                    <td className="actions">
                      {r.status === 'PENDING' && canEdit && <>
                        <button type="button" className="btn primary sm" disabled={busy} onClick={() => moderate.mutate({ id: r.id, status: 'APPROVED' })}>
                          <Icon name="check" size={16} />Approve
                        </button>
                        <button type="button" className="btn soft sm" disabled={busy} onClick={() => moderate.mutate({ id: r.id, status: 'REJECTED' })}>
                          <Icon name="x" size={16} />Reject
                        </button>
                      </>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table></div>
          <Pager page={pages.page} total={list.data.total} shown={list.data.items.length} canPrev={pages.canPrev} canNext={!!list.data.nextCursor}
            onPrev={pages.prev} onNext={() => pages.next(list.data.nextCursor)} />
        </div>
      )}
    </>
  );
}

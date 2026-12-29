import { useEffect, useState } from 'react';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { formatPhone } from '@callmate/shared';
import { api, type SpamNumber } from '../lib/api';
import { useCanEdit } from '../lib/auth';
import { fmtDateTime, fmtInt } from '../lib/format';
import { useCursorPages } from '../lib/useCursorPages';
import { useDebounced } from '../lib/useDebounced';
import { ConfirmDialog } from './ConfirmDialog';
import { SearchBox } from './Controls';
import { Icon } from './Icon';
import { Pager } from './Pager';
import { StatusPill, type Tone } from './Pills';
import { SpamNumberForm, categoryLabel } from './SpamNumberForm';
import { Empty, ErrorState, Loading } from './States';
import { useToast } from './Toast';

const SPAM_STATUS_TONE: Record<SpamNumber['status'], Tone> = { ACTIVE: 'bad', DISPUTED: 'warn', CLEARED: 'muted' };
const STATUS_LABEL: Record<SpamNumber['status'], string> = { ACTIVE: 'Active', DISPUTED: 'Disputed', CLEARED: 'Cleared' };

export function SpamRegistry() {
  const qc = useQueryClient();
  const toast = useToast();
  const canEdit = useCanEdit();
  const [search, setSearch] = useState('');
  const q = useDebounced(search.trim());
  const pages = useCursorPages();
  const { reset } = pages;
  useEffect(() => { reset(); }, [q, reset]);
  const [editing, setEditing] = useState<SpamNumber | 'new' | null>(null);
  const [deleting, setDeleting] = useState<SpamNumber | null>(null);
  const list = useQuery({
    queryKey: ['spam-numbers', q, pages.cursor],
    queryFn: () => api.spamNumbers({ q, cursor: pages.cursor }),
    placeholderData: keepPreviousData,
  });
  const changed = () => {
    qc.invalidateQueries({ queryKey: ['spam-numbers'] });
    qc.invalidateQueries({ queryKey: ['metrics'] });
    qc.invalidateQueries({ queryKey: ['audit'] });
  };

  return (
    <>
      <div className="toolbar">
        <SearchBox value={search} onChange={setSearch} placeholder="Search number or label" />
        <button type="button" className="btn primary" onClick={() => setEditing('new')} disabled={!canEdit}><Icon name="plus" size={18} />Add number</button>
      </div>
      {list.isPending ? <Loading /> : list.isError ? <ErrorState error={list.error} onRetry={() => list.refetch()} /> : list.data.items.length === 0 ? (
        <Empty icon="shield" title={q ? 'No numbers match' : 'The registry is empty'} />
      ) : (
        <div className="card table-card">
          <div className="table-scroll"><table className="table">
            <thead><tr><th>Number</th><th>Category</th><th>Label</th><th className="num">Reports</th><th>Status</th><th>Updated</th><th><span className="sr-only">Actions</span></th></tr></thead>
            <tbody>
              {list.data.items.map(n => (
                <tr key={n.id}>
                  <td className="mono">{formatPhone(n.number)}</td>
                  <td>{categoryLabel(n.category)}</td>
                  <td>{n.label}</td>
                  <td className="num mono">{fmtInt(n.reports)}</td>
                  <td><StatusPill tone={SPAM_STATUS_TONE[n.status]}>{STATUS_LABEL[n.status]}</StatusPill></td>
                  <td>{fmtDateTime(n.updatedAt)}</td>
                  <td className="actions">
                    {canEdit && <>
                      <button type="button" className="icon-btn" onClick={() => setEditing(n)} aria-label={`Edit ${formatPhone(n.number)}`}><Icon name="edit" size={18} /></button>
                      <button type="button" className="icon-btn danger-text" onClick={() => setDeleting(n)} aria-label={`Delete ${formatPhone(n.number)}`}><Icon name="trash" size={18} /></button>
                    </>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table></div>
          <Pager page={pages.page} total={list.data.total} shown={list.data.items.length} canPrev={pages.canPrev} canNext={!!list.data.nextCursor}
            onPrev={pages.prev} onNext={() => pages.next(list.data.nextCursor)} />
        </div>
      )}
      {editing && (
        <SpamNumberForm initial={editing === 'new' ? null : editing} onClose={() => setEditing(null)}
          onSaved={n => { toast(editing === 'new' ? `${formatPhone(n.number)} added` : 'Saved'); changed(); setEditing(null); }} />
      )}
      {deleting && (
        <ConfirmDialog title="Delete this number?" danger confirmLabel="Delete"
          body={<>Remove <b className="mono">{formatPhone(deleting.number)}</b> from the registry? Kavya will stop treating it as spam for every user. To keep a record, set its status to Cleared instead.</>}
          onConfirm={async () => { await api.deleteSpamNumber(deleting.id); toast('Number deleted', { icon: 'trash' }); changed(); }}
          onClose={() => setDeleting(null)} />
      )}
    </>
  );
}

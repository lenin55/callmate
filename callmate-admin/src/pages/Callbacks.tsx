import { useEffect, useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { FilterPills } from '../components/Controls';
import { Icon } from '../components/Icon';
import { PageHead } from '../components/Layout';
import { Pager } from '../components/Pager';
import { StatusPill, type Tone } from '../components/Pills';
import { Empty, ErrorState, Loading } from '../components/States';
import { api, type CallbackStatus } from '../lib/api';
import { fmtDateTime, langName } from '../lib/format';
import { useCursorPages } from '../lib/useCursorPages';

type StatusFilter = '' | CallbackStatus;

const FILTERS: { value: StatusFilter; label: string }[] = [
  { value: '', label: 'All' },
  { value: 'SUGGESTED', label: 'Suggested' },
  { value: 'SCHEDULED', label: 'Scheduled' },
  { value: 'DIALLING', label: 'Dialling' },
  { value: 'COMPLETED', label: 'Completed' },
  { value: 'MISSED', label: 'Missed' },
  { value: 'CANCELLED', label: 'Cancelled' },
];

const STATUS_TONE: Record<CallbackStatus, { tone: Tone; label: string }> = {
  SUGGESTED: { tone: 'warn', label: 'Suggested' },
  SCHEDULED: { tone: 'brand', label: 'Scheduled' },
  DIALLING: { tone: 'warn', label: 'Dialling' },
  COMPLETED: { tone: 'ok', label: 'Completed' },
  CANCELLED: { tone: 'muted', label: 'Cancelled' },
  MISSED: { tone: 'bad', label: 'Missed' },
};

export function Callbacks() {
  const [status, setStatus] = useState<StatusFilter>('');
  const pages = useCursorPages();
  const { reset } = pages;
  useEffect(() => { reset(); }, [status, reset]);

  const q = useQuery({
    queryKey: ['admin-callbacks', status, pages.cursor],
    queryFn: () => api.callbacks({ status, cursor: pages.cursor }),
    placeholderData: keepPreviousData,
  });

  return (
    <>
      <PageHead
        title="Callbacks"
        lead="Voice-detected suggestions and scheduled callbacks across users. Phone numbers stay masked."
      />
      <p className="notice">
        <Icon name="lock" size={16} />
        <span>
          <b>Non-Negotiable #2 enforced</b>
          <span style={{ display: 'block', marginTop: 2 }}>
            REMIND callbacks always wait for live hold-to-confirm when due; AUTO_PRECONFIRMED callbacks capture hold-to-confirm + planHash at scheduling time and remain 1-tap cancellable until dial.
          </span>
        </span>
      </p>
      <div className="toolbar" style={{ marginTop: 16 }}>
        <FilterPills<StatusFilter> label="Callback status" options={FILTERS} value={status} onChange={setStatus} />
      </div>

      {q.isPending ? <Loading /> : q.isError ? <ErrorState error={q.error} onRetry={() => q.refetch()} /> : q.data.items.length === 0 ? (
        <Empty icon="cal" title="No callbacks in this view">Suggested and scheduled user callbacks appear here.</Empty>
      ) : (
        <div className="card table-card">
          <div className="table-scroll table-wrapper" tabIndex={0}>
            <table className="table">
              <thead>
                <tr>
                  <th>Target</th>
                  <th>User</th>
                  <th>Reason</th>
                  <th>Scheduled</th>
                  <th>Mode</th>
                  <th>Confirmation</th>
                  <th>Lang</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {q.data.items.map(cb => {
                  const st = STATUS_TONE[cb.status];
                  return (
                    <tr key={cb.id}>
                      <td>
                        <b>{cb.targetName}</b>
                        <div className="mono" style={{ fontSize: 12, color: 'var(--muted)' }}>{cb.targetPhoneMasked}</div>
                      </td>
                      <td>
                        <span>{cb.userName}</span>
                        <div className="mono" style={{ fontSize: 12, color: 'var(--muted)' }}>{cb.userPhoneMasked}</div>
                      </td>
                      <td className="note">{cb.reason}</td>
                      <td>{fmtDateTime(cb.scheduledFor)}</td>
                      <td>
                        {cb.mode === 'AUTO_PRECONFIRMED'
                          ? <StatusPill tone="ok">Auto pre-confirmed</StatusPill>
                          : <StatusPill tone="muted">Remind &amp; hold</StatusPill>}
                      </td>
                      <td>
                        {cb.confirmedAt
                          ? <span style={{ fontSize: 13 }}>Confirmed {fmtDateTime(cb.confirmedAt)}</span>
                          : <span style={{ fontSize: 13, color: 'var(--muted)' }}>Awaiting hold</span>}
                      </td>
                      <td>{langName(cb.language)}</td>
                      <td><StatusPill tone={st.tone}>{st.label}</StatusPill></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <Pager
            page={pages.page}
            total={q.data.total}
            shown={q.data.items.length}
            canPrev={pages.canPrev}
            canNext={!!q.data.nextCursor}
            onPrev={pages.prev}
            onNext={() => pages.next(q.data.nextCursor)}
          />
        </div>
      )}
    </>
  );
}

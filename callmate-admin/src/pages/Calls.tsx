import { useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { fmtDuration } from '@callmate/shared';
import { FilterPills } from '../components/Controls';
import { Icon } from '../components/Icon';
import { PageHead } from '../components/Layout';
import { Pager } from '../components/Pager';
import { KindPill } from '../components/Pills';
import { Empty, ErrorState, Loading } from '../components/States';
import { TranscriptAccessModal } from '../components/TranscriptAccessModal';
import { api, type AdminCall, type CallKindFilter } from '../lib/api';
import { fmtDateTime, langName } from '../lib/format';
import { useCursorPages } from '../lib/useCursorPages';

const KINDS: { value: CallKindFilter; label: string }[] = [
  { value: 'all', label: 'All' }, { value: 'out', label: 'Outbound' }, { value: 'in', label: 'Screened' }, { value: 'spam', label: 'Spam' },
];

/** Call metadata only. Transcript text is never part of this list; see TranscriptAccessModal. */
export function Calls() {
  const [kind, setKind] = useState<CallKindFilter>('all');
  const pages = useCursorPages();
  const [viewing, setViewing] = useState<AdminCall | null>(null);
  const list = useQuery({
    queryKey: ['calls', kind, pages.cursor],
    queryFn: () => api.calls({ kind, cursor: pages.cursor }),
    placeholderData: keepPreviousData,
  });

  return (
    <>
      <PageHead title="Calls" lead="Metadata only. Reading a transcript needs a reason and is recorded in the audit log." />
      <div className="toolbar">
        <FilterPills label="Call kind" options={KINDS} value={kind} onChange={v => { setKind(v); pages.reset(); }} />
      </div>
      {list.isPending ? <Loading /> : list.isError ? <ErrorState error={list.error} onRetry={() => list.refetch()} /> : list.data.items.length === 0 ? (
        <Empty icon="calls" title="No calls here yet" />
      ) : (
        <div className="card table-card">
          <div className="table-scroll"><table className="table">
            <thead>
              <tr><th>User</th><th>Kind</th><th>Number</th><th>Language</th><th>Started</th><th className="num">Duration</th><th>Feedback</th><th>Held</th><th><span className="sr-only">Actions</span></th></tr>
            </thead>
            <tbody>
              {list.data.items.map(c => (
                <tr key={c.id}>
                  <td>{c.userName}</td>
                  <td><KindPill kind={c.kind} /></td>
                  <td className="mono">{c.numberMasked}</td>
                  <td>{langName(c.language)}</td>
                  <td>{fmtDateTime(c.startedAt)}</td>
                  <td className="num mono">{fmtDuration(c.durationSec)}</td>
                  <td>{c.feedback === 'up' ? <span className="fb-ic up" title="Thumbs up"><Icon name="thumb" size={16} /><span className="sr-only">Thumbs up</span></span>
                    : c.feedback === 'down' ? <span className="fb-ic down" title="Thumbs down"><Icon name="thumb" size={16} /><span className="sr-only">Thumbs down</span></span>
                    : <span className="muted">—</span>}</td>
                  <td>
                    <div className="held">
                      <span className={c.hasTranscript ? 'on' : ''} title={c.hasTranscript ? 'Transcript held' : 'No transcript'}><Icon name="msg" size={16} /><span className="sr-only">{c.hasTranscript ? 'Transcript held' : 'No transcript'}</span></span>
                      <span className={c.hasAudio ? 'on' : ''} title={c.hasAudio ? 'Audio held' : 'No audio'}><Icon name="wave" size={16} /><span className="sr-only">{c.hasAudio ? 'Audio held' : 'No audio'}</span></span>
                    </div>
                  </td>
                  <td className="actions">
                    {c.hasTranscript && (
                      <button type="button" className="btn soft sm" onClick={() => setViewing(c)} aria-label={`View transcript of ${c.userName}’s call`}>
                        <Icon name="eye" size={16} />Transcript
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table></div>
          <Pager page={pages.page} total={list.data.total} shown={list.data.items.length} canPrev={pages.canPrev} canNext={!!list.data.nextCursor}
            onPrev={pages.prev} onNext={() => pages.next(list.data.nextCursor)} />
        </div>
      )}
      {viewing && <TranscriptAccessModal call={viewing} onClose={() => setViewing(null)} />}
    </>
  );
}

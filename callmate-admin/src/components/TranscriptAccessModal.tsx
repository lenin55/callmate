import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { TranscriptAccessZ } from '@callmate/shared';
import { api, errorMessage, type AdminCall } from '../lib/api';
import { fmtDateTime, langName } from '../lib/format';
import { Icon } from './Icon';
import { Modal } from './Modal';
import { KindPill } from './Pills';
import { Transcript } from './Transcript';

const MIN = 10;

/**
 * Transcripts are sensitive personal data. They're only fetched from here, after the admin states a reason;
 * the server records the view (and the reason) in the audit log as `transcript.viewed`.
 */
export function TranscriptAccessModal({ call, onClose }: { call: AdminCall; onClose(): void }) {
  const [reason, setReason] = useState('');
  const access = useMutation({ mutationFn: (r: string) => api.transcriptAccess(call.id, r) });
  const valid = TranscriptAccessZ.safeParse({ reason }).success;

  return (
    <Modal title={access.data ? 'Transcript' : 'View transcript'} onClose={onClose} size="lg" initialFocus={access.data ? undefined : 'textarea'}
      footer={access.data
        ? <button type="button" className="btn soft" onClick={onClose}>Done</button>
        : <>
          <button type="button" className="btn soft" onClick={onClose}>Cancel</button>
          <button type="submit" form="tx-access" className="btn primary" disabled={!valid || access.isPending}>
            <Icon name="eye" size={18} />{access.isPending ? 'Opening…' : 'View transcript'}
          </button>
        </>}>
      <div className="tx-meta">
        <KindPill kind={call.kind} />
        <span>{call.userName}</span><span className="mono">{call.numberMasked}</span>
        <span>{langName(call.language)}</span><span>{fmtDateTime(call.startedAt)}</span>
      </div>

      {access.data ? (
        <>
          <p className="notice"><Icon name="eye" size={16} /> This view was recorded in the audit log with your reason.</p>
          <Transcript data={access.data} />
        </>
      ) : (
        <form id="tx-access" onSubmit={e => { e.preventDefault(); if (valid) access.mutate(reason.trim()); }}>
          <div className="notice notice-ai">
            <Icon name="lock" size={16} />
            <div>
              <b>Access is logged</b>
              <p>Transcripts are private conversations between {call.userName}’s assistant and the other person. Only open one when you need it for support, safety or a quality review. Your name, the time and your reason are saved to the audit log.</p>
            </div>
          </div>
          <label className="field">
            <span className="field-label">Why do you need to read this transcript?</span>
            <textarea className="input" rows={3} maxLength={300} value={reason} onChange={e => setReason(e.target.value)}
              placeholder="e.g. User reported the assistant misunderstood the caller (ticket #1234)" aria-describedby="tx-hint" />
            <span id="tx-hint" className="field-hint">{reason.trim().length < MIN ? `At least ${MIN} characters (${reason.trim().length}/${MIN})` : `${reason.trim().length}/300`}</span>
          </label>
          {access.error && <p className="form-error" role="alert">{errorMessage(access.error)}</p>}
        </form>
      )}
    </Modal>
  );
}

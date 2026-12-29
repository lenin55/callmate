import { useState, type ReactNode } from 'react';
import { Modal } from './Modal';
import { errorMessage } from '../lib/api';

interface Props {
  title: string;
  body: ReactNode;
  confirmLabel: string;
  danger?: boolean;
  /** When set, the admin must type a reason of at least this many characters; it's passed to onConfirm. */
  reasonMin?: number;
  reasonLabel?: string;
  onConfirm(reason: string): Promise<unknown>;
  onClose(): void;
}

/** Confirmation for destructive or audited actions. Stays open and shows the error if the call fails. */
export function ConfirmDialog({ title, body, confirmLabel, danger, reasonMin, reasonLabel = 'Reason (saved to the audit log)', onConfirm, onClose }: Props) {
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const needsReason = reasonMin !== undefined;
  const ok = !needsReason || reason.trim().length >= reasonMin;

  const submit = async () => {
    if (!ok || busy) return;
    setBusy(true); setError(null);
    try { await onConfirm(reason.trim()); onClose(); }
    catch (e) { setError(errorMessage(e)); setBusy(false); }
  };

  return (
    <Modal title={title} onClose={onClose} size="sm" initialFocus={needsReason ? 'textarea' : undefined}
      footer={<>
        <button type="button" className="btn soft" onClick={onClose}>Cancel</button>
        <button type="button" className={`btn ${danger ? 'danger' : 'primary'}`} disabled={!ok || busy} onClick={submit}>
          {busy ? 'Working…' : confirmLabel}
        </button>
      </>}>
      <div className="confirm-body">{body}</div>
      {needsReason && (
        <label className="field">
          <span className="field-label">{reasonLabel}</span>
          <textarea className="input" rows={3} value={reason} onChange={e => setReason(e.target.value)} maxLength={300} />
          <span className="field-hint">{reason.trim().length < reasonMin ? `At least ${reasonMin} characters` : `${reason.trim().length}/300`}</span>
        </label>
      )}
      {error && <p className="form-error" role="alert">{error}</p>}
    </Modal>
  );
}

import { useState, type FormEvent } from 'react';
import { SPAM_CATEGORY_LABEL, SpamCategoryZ, SpamNumberUpsertZ, formatPhone } from '@callmate/shared';
import { api, errorMessage, type SpamCategory, type SpamNumber, type SpamStatus } from '../lib/api';
import { Modal } from './Modal';

export const categoryLabel = (c: SpamCategory) => SPAM_CATEGORY_LABEL[c] ?? c;
const STATUSES: SpamStatus[] = ['ACTIVE', 'DISPUTED', 'CLEARED'];

export function SpamNumberForm({ initial, onClose, onSaved }: { initial: SpamNumber | null; onClose(): void; onSaved(n: SpamNumber): void }) {
  const [number, setNumber] = useState(initial?.number ?? '+91');
  const [category, setCategory] = useState<SpamCategory>(initial?.category ?? 'telemarketing');
  const [label, setLabel] = useState(initial?.label ?? '');
  const [status, setStatus] = useState<SpamStatus>(initial?.status ?? 'ACTIVE');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const parsed = SpamNumberUpsertZ.safeParse({ number: number.replace(/[\s-]/g, ''), category, label: label.trim() || categoryLabel(category), status });
    if (!parsed.success) {
      setErrors(Object.fromEntries(parsed.error.issues.map(i => [String(i.path[0]), i.message])));
      return;
    }
    setErrors({}); setError(null); setBusy(true);
    try {
      onSaved(initial ? await api.updateSpamNumber(initial.id, parsed.data) : await api.createSpamNumber(parsed.data));
    } catch (err) {
      setError(errorMessage(err)); setBusy(false);
    }
  };

  return (
    <Modal title={initial ? `Edit ${formatPhone(initial.number)}` : 'Add a spam number'} onClose={onClose} size="sm"
      footer={<>
        <button type="button" className="btn soft" onClick={onClose}>Cancel</button>
        <button type="submit" form="spam-form" className="btn primary" disabled={busy}>{busy ? 'Saving…' : initial ? 'Save' : 'Add number'}</button>
      </>}>
      <form id="spam-form" onSubmit={submit} noValidate className="form">
        <label className="field">
          <span className="field-label">Number (E.164)</span>
          <input className="input mono" value={number} onChange={e => setNumber(e.target.value)} placeholder="+919876543210" inputMode="tel"
            aria-invalid={!!errors.number} />
          {errors.number && <span className="field-error">{errors.number}</span>}
        </label>
        <label className="field">
          <span className="field-label">Category</span>
          <select className="input" value={category} onChange={e => setCategory(e.target.value as SpamCategory)}>
            {SpamCategoryZ.options.map(c => <option key={c} value={c}>{categoryLabel(c)}</option>)}
          </select>
        </label>
        <label className="field">
          <span className="field-label">Label shown to users</span>
          <input className="input" value={label} onChange={e => setLabel(e.target.value)} maxLength={80} placeholder={categoryLabel(category)}
            aria-invalid={!!errors.label} />
          {errors.label && <span className="field-error">{errors.label}</span>}
        </label>
        <label className="field">
          <span className="field-label">Status</span>
          <select className="input" value={status} onChange={e => setStatus(e.target.value as SpamStatus)}>
            {STATUSES.map(s => <option key={s} value={s}>{s[0] + s.slice(1).toLowerCase()}</option>)}
          </select>
          <span className="field-hint">Only Active numbers are blocked. Disputed numbers are flagged but ring through.</span>
        </label>
        {error && <p className="form-error" role="alert">{error}</p>}
      </form>
    </Modal>
  );
}

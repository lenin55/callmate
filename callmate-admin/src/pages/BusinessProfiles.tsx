import { useEffect, useId, useState } from 'react';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { FilterPills, SearchBox } from '../components/Controls';
import { Icon } from '../components/Icon';
import { PageHead } from '../components/Layout';
import { Modal } from '../components/Modal';
import { Pager } from '../components/Pager';
import { StatusPill, type Tone } from '../components/Pills';
import { Empty, ErrorState, Loading } from '../components/States';
import { useToast } from '../components/Toast';
import { api, errorMessage, type AdminBusinessProfile, type BusinessModerationStatus } from '../lib/api';
import { useCanEdit } from '../lib/auth';
import { fmtRelative } from '../lib/format';
import { useCursorPages } from '../lib/useCursorPages';
import { useDebounced } from '../lib/useDebounced';

type StatusFilter = '' | BusinessModerationStatus;

const FILTERS: { value: StatusFilter; label: string }[] = [
  { value: '', label: 'All' },
  { value: 'APPROVED', label: 'Approved' },
  { value: 'FLAGGED', label: 'Flagged' },
  { value: 'DISABLED', label: 'Disabled' },
];

const MOD_TONE: Record<BusinessModerationStatus, { tone: Tone; label: string; desc: string }> = {
  APPROVED: { tone: 'ok', label: 'Approved', desc: 'Allowed in assistant context when enabled by owner.' },
  FLAGGED: { tone: 'warn', label: 'Flagged', desc: 'Under review for potential spam or cold-sales copy.' },
  DISABLED: { tone: 'bad', label: 'Disabled', desc: 'Suspended from Callmate Brief context in calls.' },
};

export function BusinessProfiles() {
  const canEdit = useCanEdit();
  const [status, setStatus] = useState<StatusFilter>('');
  const [search, setSearch] = useState('');
  const qText = useDebounced(search.trim());
  const pages = useCursorPages();
  const { reset } = pages;
  const [editing, setEditing] = useState<AdminBusinessProfile | null>(null);

  useEffect(() => { reset(); }, [status, qText, reset]);

  const list = useQuery({
    queryKey: ['admin-businesses', status, qText, pages.cursor],
    queryFn: () => api.businessProfiles({ status, q: qText, cursor: pages.cursor }),
    placeholderData: keepPreviousData,
  });

  return (
    <>
      <PageHead
        title="Business Briefs"
        lead="Directory of user Callmate Briefs used during screening and outbound calls. Moderate cold-sales or spam abuse."
      />
      <p className="notice notice-ai">
        <Icon name="alert" size={16} />
        <span>
          <b>Non-Negotiable #1 &amp; anti-spam compliance</b>
          <span style={{ display: 'block', marginTop: 2 }}>
            Callmate Brief facts can only answer caller questions or support legitimate business follow-ups after the mandatory AI identity disclosure. Disabling a profile immediately stops it from being injected into calls.
          </span>
        </span>
      </p>

      <div className="toolbar" style={{ marginTop: 16 }}>
        <FilterPills<StatusFilter> label="Moderation status" options={FILTERS} value={status} onChange={setStatus} />
        <SearchBox value={search} onChange={setSearch} placeholder="Search business, category or city" />
      </div>

      {list.isPending ? <Loading /> : list.isError ? <ErrorState error={list.error} onRetry={() => list.refetch()} /> : list.data.items.length === 0 ? (
        <Empty icon="briefcase" title={qText ? 'No matching business briefs' : 'No business briefs yet'}>
          Solopreneurs who set up My Business Feed will appear here.
        </Empty>
      ) : (
        <div className="card table-card">
          <div className="table-scroll table-wrapper" tabIndex={0}>
            <table className="table">
              <thead>
                <tr>
                  <th>Business</th>
                  <th>Owner</th>
                  <th>Feed preview</th>
                  <th>Active</th>
                  <th>Moderation</th>
                  <th>Updated</th>
                  <th className="actions">Action</th>
                </tr>
              </thead>
              <tbody>
                {list.data.items.map(bp => {
                  const mod = MOD_TONE[bp.moderationStatus];
                  return (
                    <tr key={bp.userId}>
                      <td>
                        <b>{bp.businessName}</b>
                        <div style={{ fontSize: 12, color: 'var(--muted)' }}>
                          {bp.category} · {bp.city}{bp.workingHours ? ` · ${bp.workingHours}` : ''}
                        </div>
                      </td>
                      <td>
                        <span>{bp.userName}</span>
                        <div className="mono" style={{ fontSize: 12, color: 'var(--muted)' }}>{bp.userPhoneMasked}</div>
                      </td>
                      <td className="note">
                        <span>{bp.feedCount} items</span>
                        {bp.feedPreview.length > 0 && (
                          <div className="feed-chips">
                            {bp.feedPreview.map((item, idx) => (
                              <span key={`${bp.userId}-${idx}`} className="pill">
                                <small>{item.type}</small> {item.title}
                              </span>
                            ))}
                          </div>
                        )}
                      </td>
                      <td>
                        {bp.enabled
                          ? <StatusPill tone="ok">Enabled</StatusPill>
                          : <StatusPill tone="muted">Paused</StatusPill>}
                      </td>
                      <td className="note">
                        <StatusPill tone={mod.tone}>{mod.label}</StatusPill>
                        {bp.moderationNote && (
                          <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 4 }}>{bp.moderationNote}</div>
                        )}
                      </td>
                      <td>{fmtRelative(bp.updatedAt)}</td>
                      <td className="actions">
                        <button
                          type="button"
                          className="btn soft sm"
                          disabled={!canEdit}
                          onClick={() => setEditing(bp)}
                        >
                          <Icon name="flag" size={14} /> Moderate
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <Pager
            page={pages.page}
            total={list.data.total}
            shown={list.data.items.length}
            canPrev={pages.canPrev}
            canNext={!!list.data.nextCursor}
            onPrev={pages.prev}
            onNext={() => pages.next(list.data.nextCursor)}
          />
        </div>
      )}

      {editing && (
        <ModerateBusinessModal profile={editing} onClose={() => setEditing(null)} />
      )}
    </>
  );
}

function ModerateBusinessModal({ profile, onClose }: { profile: AdminBusinessProfile; onClose(): void }) {
  const qc = useQueryClient();
  const toast = useToast();
  const noteId = useId();
  const [status, setStatus] = useState<BusinessModerationStatus>(profile.moderationStatus);
  const [note, setNote] = useState(profile.moderationNote ?? '');
  const [error, setError] = useState<string | null>(null);

  const mut = useMutation({
    mutationFn: () => api.moderateBusinessProfile(profile.userId, { status, note: note.trim() }),
    onSuccess: updated => {
      qc.invalidateQueries({ queryKey: ['admin-businesses'] });
      qc.invalidateQueries({ queryKey: ['metrics'] });
      toast(`${updated.businessName} marked ${MOD_TONE[updated.moderationStatus].label}`);
      onClose();
    },
    onError: e => setError(errorMessage(e)),
  });

  const valid = note.trim().length >= 3;

  return (
    <Modal
      title={`Moderate ${profile.businessName}`}
      onClose={onClose}
      size="sm"
      footer={(
        <>
          <button type="button" className="btn soft" onClick={onClose}>Cancel</button>
          <button
            type="button"
            className={`btn ${status === 'DISABLED' ? 'danger' : 'primary'}`}
            disabled={!valid || mut.isPending}
            onClick={() => { setError(null); mut.mutate(); }}
          >
            {mut.isPending ? 'Saving…' : 'Save decision'}
          </button>
        </>
      )}
    >
      <p style={{ fontSize: 13, color: 'var(--muted)' }}>
        Owner: <b>{profile.userName}</b> ({profile.userPhoneMasked}) · {profile.city}
      </p>
      <fieldset className="field" style={{ border: 0, padding: 0 }}>
        <legend className="field-label">Moderation decision</legend>
        <div className="radio-group">
          {(['APPROVED', 'FLAGGED', 'DISABLED'] as BusinessModerationStatus[]).map(choice => (
            <label key={choice} className="radio-opt">
              <input
                type="radio"
                name="moderation-status"
                value={choice}
                checked={status === choice}
                onChange={() => setStatus(choice)}
              />
              <span>{MOD_TONE[choice].label}</span>
            </label>
          ))}
        </div>
        <span className="field-hint">{MOD_TONE[status].desc}</span>
      </fieldset>

      <div className="field">
        <label htmlFor={noteId} className="field-label">Compliance note (saved to audit log)</label>
        <textarea
          id={noteId}
          className="input"
          rows={3}
          maxLength={300}
          placeholder="e.g. Verified studio address and service copy, or flagged promotional cold-call phrasing"
          value={note}
          onChange={e => setNote(e.target.value)}
        />
        <span className="field-hint">{note.trim().length < 3 ? 'At least 3 characters required' : `${note.trim().length}/300`}</span>
      </div>
      {error && <p className="form-error" role="alert">{error}</p>}
    </Modal>
  );
}

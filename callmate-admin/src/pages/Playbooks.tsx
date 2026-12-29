import { useId, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CONTACT_CATEGORIES, CONTACT_CATEGORY_INFO } from '@callmate/shared';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { Switch } from '../components/Controls';
import { Icon } from '../components/Icon';
import { PageHead } from '../components/Layout';
import { Modal } from '../components/Modal';
import { StatusPill } from '../components/Pills';
import { Empty, ErrorState, Loading } from '../components/States';
import { useToast } from '../components/Toast';
import { api, errorMessage, type ContactCategory, type Playbook, type PlaybookInput } from '../lib/api';
import { useCanEdit } from '../lib/auth';
import { fmtInt } from '../lib/format';

export function Playbooks() {
  const canEdit = useCanEdit();
  const qc = useQueryClient();
  const toast = useToast();
  const [modal, setModal] = useState<'create' | Playbook | null>(null);
  const [deleting, setDeleting] = useState<Playbook | null>(null);

  const q = useQuery({ queryKey: ['admin-playbooks'], queryFn: api.playbooks });

  const toggle = useMutation({
    mutationFn: ({ id, active }: { id: string; active: boolean }) => api.updatePlaybook(id, { active }),
    onSuccess: updated => {
      qc.invalidateQueries({ queryKey: ['admin-playbooks'] });
      qc.invalidateQueries({ queryKey: ['metrics'] });
      toast(`${updated.title} ${updated.active ? 'activated' : 'paused'}`);
    },
    onError: e => toast(errorMessage(e), { tone: 'danger', icon: 'alert' }),
  });

  return (
    <>
      <PageHead
        title="Playbooks"
        lead="Curated solopreneur outbound call starters shown on Home. Users still confirm every call."
        actions={(
          <button
            type="button"
            className="btn primary"
            disabled={!canEdit}
            onClick={() => setModal('create')}
          >
            <Icon name="plus" size={16} /> New playbook
          </button>
        )}
      />

      {q.isPending ? <Loading /> : q.isError ? <ErrorState error={q.error} onRetry={() => q.refetch()} /> : q.data.items.length === 0 ? (
        <Empty icon="bolt" title="No playbooks configured">Add a reusable solopreneur playbook template.</Empty>
      ) : (
        <div className="card table-card">
          <div className="table-scroll table-wrapper" tabIndex={0}>
            <table className="table">
              <thead>
                <tr>
                  <th>Order</th>
                  <th>Playbook</th>
                  <th>Category</th>
                  <th>Best contact</th>
                  <th className="num">Uses</th>
                  <th>Active</th>
                  <th className="actions">Actions</th>
                </tr>
              </thead>
              <tbody>
                {q.data.items.map(pb => (
                  <tr key={pb.id}>
                    <td className="mono">{pb.sortOrder}</td>
                    <td className="note">
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                        <b>{pb.title}</b>
                        {pb.badge && <StatusPill tone="brand">{pb.badge}</StatusPill>}
                      </div>
                      <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 2 }}>{pb.description}</div>
                    </td>
                    <td>{pb.category}</td>
                    <td>
                      {pb.suggestedCategory
                        ? <StatusPill tone="muted">{CONTACT_CATEGORY_INFO[pb.suggestedCategory].label}</StatusPill>
                        : <span style={{ color: 'var(--muted)' }}>Any</span>}
                    </td>
                    <td className="num mono">{fmtInt(pb.usageCount)}</td>
                    <td>
                      <Switch
                        checked={pb.active}
                        disabled={!canEdit || toggle.isPending}
                        label={`Toggle ${pb.title} active`}
                        onChange={active => toggle.mutate({ id: pb.id, active })}
                      />
                    </td>
                    <td className="actions">
                      <button
                        type="button"
                        className="btn soft sm"
                        disabled={!canEdit}
                        onClick={() => setModal(pb)}
                      >
                        <Icon name="edit" size={14} /> Edit
                      </button>
                      <button
                        type="button"
                        className="btn soft sm danger-text"
                        disabled={!canEdit}
                        onClick={() => setDeleting(pb)}
                      >
                        <Icon name="trash" size={14} /> Delete
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {modal && (
        <PlaybookModal
          existing={modal === 'create' ? null : modal}
          onClose={() => setModal(null)}
        />
      )}

      {deleting && (
        <ConfirmDialog
          title="Delete playbook"
          danger
          confirmLabel="Delete playbook"
          body={<>Delete <b>{deleting.title}</b> ({deleting.slug})? It will no longer appear in the mobile app.</>}
          onConfirm={async () => {
            await api.deletePlaybook(deleting.id);
            qc.invalidateQueries({ queryKey: ['admin-playbooks'] });
            qc.invalidateQueries({ queryKey: ['metrics'] });
            toast(`Deleted ${deleting.title}`, { icon: 'trash' });
          }}
          onClose={() => setDeleting(null)}
        />
      )}
    </>
  );
}

function PlaybookModal({ existing, onClose }: { existing: Playbook | null; onClose(): void }) {
  const qc = useQueryClient();
  const toast = useToast();
  const baseId = useId();

  const [title, setTitle] = useState(existing?.title ?? '');
  const [slug, setSlug] = useState(existing?.slug ?? '');
  const [category, setCategory] = useState(existing?.category ?? 'Client Ops');
  const [badge, setBadge] = useState(existing?.badge ?? '');
  const [description, setDescription] = useState(existing?.description ?? '');
  const [goalTemplate, setGoalTemplate] = useState(existing?.goalTemplate ?? '');
  const [planLines, setPlanLines] = useState(existing?.defaultPlan.join('\n') ?? 'Introduce purpose politely\nConfirm next action or slot');
  const [suggestedCategory, setSuggestedCategory] = useState<ContactCategory | ''>(existing?.suggestedCategory ?? 'CLIENT');
  const [sortOrder, setSortOrder] = useState(String(existing?.sortOrder ?? 10));
  const [active, setActive] = useState(existing?.active ?? true);
  const [error, setError] = useState<string | null>(null);

  const mut = useMutation({
    mutationFn: () => {
      const defaultPlan = planLines.split('\n').map(s => s.trim()).filter(s => s.length >= 2).slice(0, 5);
      const body: PlaybookInput = {
        ...(slug.trim() ? { slug: slug.trim().toLowerCase() } : {}),
        title: title.trim(),
        category: category.trim(),
        description: description.trim(),
        goalTemplate: goalTemplate.trim(),
        defaultPlan: defaultPlan.length ? defaultPlan : [goalTemplate.trim().slice(0, 120)],
        suggestedCategory: suggestedCategory || null,
        badge: badge.trim() || null,
        active,
        sortOrder: Math.max(0, Math.min(1000, Number.parseInt(sortOrder, 10) || 0)),
      };
      return existing ? api.updatePlaybook(existing.id, body) : api.createPlaybook(body);
    },
    onSuccess: saved => {
      qc.invalidateQueries({ queryKey: ['admin-playbooks'] });
      qc.invalidateQueries({ queryKey: ['metrics'] });
      toast(existing ? `Updated ${saved.title}` : `Created ${saved.title}`);
      onClose();
    },
    onError: e => setError(errorMessage(e)),
  });

  const valid = title.trim().length >= 2 && category.trim().length >= 2 && description.trim().length >= 4 && goalTemplate.trim().length >= 6;

  return (
    <Modal
      title={existing ? `Edit ${existing.title}` : 'New playbook'}
      onClose={onClose}
      size="md"
      footer={(
        <>
          <button type="button" className="btn soft" onClick={onClose}>Cancel</button>
          <button
            type="button"
            className="btn primary"
            disabled={!valid || mut.isPending}
            onClick={() => { setError(null); mut.mutate(); }}
          >
            {mut.isPending ? 'Saving…' : existing ? 'Save changes' : 'Create playbook'}
          </button>
        </>
      )}
    >
      <div className="form">
        <div className="grid-2">
          <div className="field" style={{ marginTop: 0 }}>
            <label htmlFor={`${baseId}-title`} className="field-label">Title</label>
            <input id={`${baseId}-title`} className="input" value={title} onChange={e => setTitle(e.target.value)} placeholder="Payment Follow-Up" />
          </div>
          <div className="field" style={{ marginTop: 0 }}>
            <label htmlFor={`${baseId}-cat`} className="field-label">Category</label>
            <input id={`${baseId}-cat`} className="input" value={category} onChange={e => setCategory(e.target.value)} placeholder="Finance" />
          </div>
        </div>

        <div className="grid-2">
          <div className="field">
            <label htmlFor={`${baseId}-slug`} className="field-label">Slug (optional)</label>
            <input id={`${baseId}-slug`} className="input" value={slug} onChange={e => setSlug(e.target.value)} placeholder="payment-follow-up" />
          </div>
          <div className="field">
            <label htmlFor={`${baseId}-badge`} className="field-label">Badge (optional)</label>
            <input id={`${baseId}-badge`} className="input" value={badge} onChange={e => setBadge(e.target.value)} placeholder="Popular" />
          </div>
        </div>

        <div className="field">
          <label htmlFor={`${baseId}-desc`} className="field-label">Short description</label>
          <input id={`${baseId}-desc`} className="input" value={description} onChange={e => setDescription(e.target.value)} placeholder="Politely check invoice settlement dates." />
        </div>

        <div className="field">
          <label htmlFor={`${baseId}-goal`} className="field-label">Starter call goal</label>
          <textarea id={`${baseId}-goal`} className="input" rows={2} value={goalTemplate} onChange={e => setGoalTemplate(e.target.value)} placeholder="Check on pending invoice date and confirm email receipt" />
        </div>

        <div className="field">
          <label htmlFor={`${baseId}-plan`} className="field-label">Default plan steps (1 per line)</label>
          <textarea id={`${baseId}-plan`} className="input" rows={3} value={planLines} onChange={e => setPlanLines(e.target.value)} />
        </div>

        <div className="grid-2">
          <div className="field">
            <label htmlFor={`${baseId}-contact-cat`} className="field-label">Suggested contact type</label>
            <select
              id={`${baseId}-contact-cat`}
              className="input"
              value={suggestedCategory}
              onChange={e => setSuggestedCategory(e.target.value as ContactCategory | '')}
            >
              <option value="">Any contact</option>
              {CONTACT_CATEGORIES.map(k => (
                <option key={k} value={k}>{CONTACT_CATEGORY_INFO[k].label}</option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor={`${baseId}-sort`} className="field-label">Sort order</label>
            <input id={`${baseId}-sort`} type="number" className="input" value={sortOrder} onChange={e => setSortOrder(e.target.value)} min={0} max={1000} />
          </div>
        </div>

        <div className="srow" style={{ paddingInline: 0, marginTop: 8 }}>
          <span className="sr-t"><b>Active in mobile app</b><small>Only active playbooks appear on Home</small></span>
          <Switch checked={active} onChange={setActive} label="Active in mobile app" />
        </div>
        {error && <p className="form-error" role="alert">{error}</p>}
      </div>
    </Modal>
  );
}

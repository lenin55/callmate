import { useState, type ReactNode } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  assistantNameOf, BILLING_CYCLES, formatPhone, LANG, PLANS, PLAN_BY_ID, TOPUP_PACKS, voiceName,
  type BillingCycle, type PlanId, type Settings,
} from '@callmate/shared';
import { api, errorMessage, type AdminUserDetail } from '../lib/api';
import { useCanEdit } from '../lib/auth';
import { fmtDateTime, fmtInt, fmtRelative } from '../lib/format';
import { ConfirmDialog } from './ConfirmDialog';
import { LockBadge } from './Controls';
import { Icon } from './Icon';
import { Modal } from './Modal';
import { StatusPill } from './Pills';
import { ErrorState, Loading } from './States';
import { useToast } from './Toast';

const RULE_LABEL = {
  unknown: { answer: 'Assistant answers', message: 'Take a message', ring: 'Ring me' },
  contacts: { ring: 'Ring me', answer: 'Assistant answers' },
  spam: { block: 'Block silently', answer: 'Assistant answers', ring: 'Ring me' },
} as const;

export function UserDrawer({ id, onClose }: { id: string; onClose(): void }) {
  const q = useQuery({ queryKey: ['user', id], queryFn: () => api.user(id) });
  return (
    <Modal variant="drawer" title={q.data?.displayName || 'User'} onClose={onClose}>
      {q.isPending ? <Loading /> : q.isError ? <ErrorState error={q.error} onRetry={() => q.refetch()} /> : <UserDetail user={q.data} />}
    </Modal>
  );
}

function UserDetail({ user }: { user: AdminUserDetail }) {
  const qc = useQueryClient();
  const toast = useToast();
  const [confirm, setConfirm] = useState(false);
  const canEdit = useCanEdit();
  const s = user.settings;

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ['user', user.id] });
    qc.invalidateQueries({ queryKey: ['users'] });
    qc.invalidateQueries({ queryKey: ['audit'] });
  };
  const simulate = useMutation({
    mutationFn: (kind: 'unknown' | 'spam') => api.simulateIncoming(user.id, kind),
    onSuccess: (_screening, kind) => {
      toast(kind === 'spam' ? `Spam call sent to ${user.displayName}’s phone` : `Unknown caller ringing ${user.displayName}`, { icon: kind === 'spam' ? 'ban' : 'phone' });
      qc.invalidateQueries({ queryKey: ['audit'] });
    },
    onError: e => toast(errorMessage(e), { icon: 'alert', tone: 'danger' }),
  });

  return (
    <div className="user-detail">
      <div className="ud-head">
        <span className="pf-av" aria-hidden="true">{(user.displayName || '?').slice(0, 1).toUpperCase()}</span>
        <div>
          <p className="mono">{user.phone ? formatPhone(user.phone) : user.phoneMasked}</p>
          <p className="muted">Region {user.region} · joined {fmtDateTime(user.createdAt)}</p>
        </div>
        {user.suspended ? <StatusPill tone="bad">Suspended</StatusPill> : <StatusPill tone="brand">Active</StatusPill>}
      </div>

      <dl className="kv">
        <div><dt>Mobile</dt><dd className="mono">{user.phone ? formatPhone(user.phone) : 'Not linked yet'}</dd></div>
        <div><dt>Google email</dt><dd>{user.email ?? '—'}</dd></div>
        <div><dt>Signs in with</dt><dd>{user.authProvider === 'google' ? 'Google' : 'Phone + OTP'}</dd></div>
        <div><dt>Plan</dt><dd>{PLAN_BY_ID[user.planId].name} · {user.billingCycle}</dd></div>
        <div><dt>Onboarded</dt><dd>{user.onboarded ? 'Yes' : 'Not yet'}</dd></div>
        <div><dt>Callmate number</dt><dd className="mono">{user.screeningNumber ? formatPhone(user.screeningNumber) : 'None yet'}</dd></div>
        <div><dt>Calls</dt><dd className="mono">{fmtInt(user.calls)}</dd></div>
        <div><dt>Last active</dt><dd>{fmtRelative(user.lastActiveAt)}</dd></div>
      </dl>

      <h3 className="sec-label">Callmate number</h3>
      <ScreeningNumberControls user={user} canEdit={canEdit} onDone={refresh} />

      <h3 className="sec-label">Plan</h3>
      <PlanControls user={user} canEdit={canEdit} onDone={refresh} />

      <h3 className="sec-label">Settings</h3>
      <SettingsSummary s={s} />

      <h3 className="sec-label">Demo helpers</h3>
      <div className="group pad-group">
        <p className="muted small">Rings this user’s app with a mocked incoming call so you can demo screening. Audited.</p>
        <div className="btn-row">
          <button type="button" className="btn soft" disabled={simulate.isPending || user.suspended} onClick={() => simulate.mutate('unknown')}>
            <Icon name="phone" size={18} />Simulate unknown caller
          </button>
          <button type="button" className="btn soft danger-text" disabled={simulate.isPending || user.suspended} onClick={() => simulate.mutate('spam')}>
            <Icon name="ban" size={18} />Simulate spam call
          </button>
        </div>
      </div>

      <h3 className="sec-label">Account</h3>
      <div className="group pad-group">
        <p className="muted small">{user.suspended
          ? 'Suspended users can’t use the app (every request gets 403 SUSPENDED). Their data is kept.'
          : 'Suspending blocks the app for this user immediately. Their data is kept and they can be restored.'}</p>
        <button type="button" className={`btn ${user.suspended ? 'primary' : 'danger'}`} onClick={() => setConfirm(true)} disabled={!canEdit}>
          {user.suspended ? 'Unsuspend user' : 'Suspend user'}
        </button>
      </div>

      {confirm && (
        <ConfirmDialog
          title={user.suspended ? `Unsuspend ${user.displayName}?` : `Suspend ${user.displayName}?`}
          body={user.suspended ? 'They’ll be able to sign in and use Callmate again.' : 'They’ll be signed out of every request until an admin unsuspends them.'}
          confirmLabel={user.suspended ? 'Unsuspend' : 'Suspend'}
          danger={!user.suspended}
          reasonMin={5}
          onConfirm={async reason => {
            await (user.suspended ? api.unsuspendUser(user.id, reason) : api.suspendUser(user.id, reason));
            toast(user.suspended ? 'User unsuspended' : 'User suspended', { icon: user.suspended ? 'check' : 'ban' });
            refresh();
          }}
          onClose={() => setConfirm(false)} />
      )}
    </div>
  );
}

/**
 * Manual tier override for testing and support: no payment is taken, and every change is audited with a
 * reason. The app picks the new tier up over the live `settings.changed` event.
 */
/**
 * The number callers dial to reach this user through Callmate. Incoming screening only works once a
 * user has one; the API reads it on every incoming call, so a change takes effect on the next call.
 */
function ScreeningNumberControls({ user, canEdit, onDone }: { user: AdminUserDetail; canEdit: boolean; onDone(): void }) {
  const toast = useToast();
  const [number, setNumber] = useState(user.screeningNumber ?? '');
  const [agentId, setAgentId] = useState(user.screeningAgentId ?? '');
  const [confirm, setConfirm] = useState(false);
  const trimmed = number.replace(/[\s()-]/g, '');
  const valid = trimmed === '' || /^\+?[1-9]\d{7,14}$/.test(trimmed);
  const next = trimmed ? (trimmed.startsWith('+') ? trimmed : `+${trimmed}`) : null;
  const dirty = (next ?? '') !== (user.screeningNumber ?? '') || agentId.trim() !== (user.screeningAgentId ?? '');

  return (
    <div className="group pad-group">
      <p className="muted small">
        {user.screeningNumber
          ? `Calls to ${formatPhone(user.screeningNumber)} are answered for this user.`
          : 'No number yet, so nobody can reach this user through Callmate. Give them one of the numbers bought for Callmate.'}
      </p>
      <div className="form">
        <label className="field">
          <span className="field-label">Number callers dial</span>
          <input className="input mono" value={number} disabled={!canEdit} placeholder="+918000000001" onChange={e => setNumber(e.target.value)} />
          <span className="field-hint">{valid ? 'Leave empty to take the number back.' : 'Use the international format, e.g. +918000000001.'}</span>
        </label>
        <label className="field">
          <span className="field-label">Own screening agent (optional)</span>
          <input className="input mono" value={agentId} disabled={!canEdit || !trimmed} placeholder="Bolna agent id" onChange={e => setAgentId(e.target.value)} />
          <span className="field-hint">Only when this user has a Bolna agent of their own instead of the shared one.</span>
        </label>
      </div>
      <button type="button" className="btn primary" disabled={!canEdit || !dirty || !valid} onClick={() => setConfirm(true)}>
        {next ? 'Save number' : 'Take the number back'}
      </button>
      {!canEdit && <p className="muted small">Support accounts can see the number but not change it.</p>}
      {confirm && (
        <ConfirmDialog
          title={next ? 'Give this number to the user?' : 'Take the number back?'}
          body={next ? `Calls to ${formatPhone(next)} will be answered for ${user.displayName}.` : `${user.displayName} will stop receiving screened calls.`}
          confirmLabel={next ? 'Save number' : 'Take it back'}
          danger={!next}
          reasonMin={5}
          onClose={() => setConfirm(false)}
          onConfirm={async reason => {
            await api.setScreeningNumber(user.id, { number: next, agentId: agentId.trim() || null, reason });
            toast(next ? 'Number saved' : 'Number taken back', { icon: 'check' });
            onDone();
          }}
        />
      )}
    </div>
  );
}

function PlanControls({ user, canEdit, onDone }: { user: AdminUserDetail; canEdit: boolean; onDone(): void }) {
  const toast = useToast();
  const [planId, setPlanId] = useState<PlanId>(user.planId);
  const [billingCycle, setBillingCycle] = useState<BillingCycle>(user.billingCycle);
  const [topUpMinutes, setTopUpMinutes] = useState(String(user.topUpMinutes));
  const [confirm, setConfirm] = useState(false);
  const minutes = Number(topUpMinutes);
  const minutesValid = Number.isInteger(minutes) && minutes >= 0 && minutes <= 100_000;
  const def = PLAN_BY_ID[planId];
  const dirty = planId !== user.planId || billingCycle !== user.billingCycle || minutes !== user.topUpMinutes;

  return (
    <div className="group pad-group">
      <p className="muted small">
        {`Now on ${PLAN_BY_ID[user.planId].name} (${user.billingCycle}) with ${fmtInt(user.topUpMinutes)} booster minutes · changed ${fmtRelative(user.planUpdatedAt)}.`}
      </p>
      <div className="form">
        <label className="field">
          <span className="field-label">Tier</span>
          <select className="input" value={planId} disabled={!canEdit} onChange={e => setPlanId(e.target.value as PlanId)}>
            {PLANS.map(p => (
              <option key={p.id} value={p.id}>{`${p.name} · ${p.aiMinutesPerMonth} AI min/mo · ₹${p.monthlyInr}/mo`}</option>
            ))}
          </select>
          <span className="field-hint">{`${def.tagline} · transcripts up to ${def.maxRetentionDays} days`}</span>
        </label>
        <label className="field">
          <span className="field-label">Billing cycle</span>
          <select className="input" value={billingCycle} disabled={!canEdit} onChange={e => setBillingCycle(e.target.value as BillingCycle)}>
            {BILLING_CYCLES.map(cyc => <option key={cyc} value={cyc}>{cyc[0].toUpperCase() + cyc.slice(1)}</option>)}
          </select>
        </label>
        <label className="field">
          <span className="field-label">Booster minutes (never expire)</span>
          <input className="input mono" value={topUpMinutes} disabled={!canEdit} inputMode="numeric"
            onChange={e => setTopUpMinutes(e.target.value.replace(/\D/g, '').slice(0, 6))} aria-invalid={!minutesValid} />
          <span className="field-hint">
            {`Packs sold in the app: ${TOPUP_PACKS.map(p => `+${p.minutes}`).join(', ')} minutes.`}
          </span>
        </label>
      </div>
      <button type="button" className="btn primary" disabled={!canEdit || !dirty || !minutesValid} onClick={() => setConfirm(true)}>
        Apply plan change
      </button>
      {!canEdit && <p className="muted small">Support accounts can view plans but not change them.</p>}
      {confirm && (
        <ConfirmDialog
          title={`Move ${user.displayName} to ${def.name}?`}
          body={`No payment is taken. ${user.displayName} gets ${def.name} (${billingCycle}) with ${fmtInt(minutes)} booster minutes${def.maxRetentionDays === 90 ? ', and transcript retention goes to 90 days with call audio on' : ''}.`}
          confirmLabel="Change plan"
          reasonMin={3}
          onConfirm={async reason => {
            await api.setUserPlan(user.id, { planId, billingCycle, topUpMinutes: minutes, reason });
            toast(`Plan set to ${def.name}`, { icon: 'check' });
            onDone();
          }}
          onClose={() => setConfirm(false)} />
      )}
    </div>
  );
}

function SettingsSummary({ s }: { s: Settings }) {
  const perms = Object.entries(s.permissions).filter(([, v]) => v).map(([k]) => k);
  return (
    <div className="group">
      <Row label="Languages" value={<span className="lang-list">{s.languages.map(l => (
        <span key={l} className={`pill script-${l}`} lang={l}>{LANG[l].native}{l === s.defaultLanguage && <small> · default</small>}</span>
      ))}</span>} />
      <Row label="Voice" value={voiceName(s.voice)} />
      <Row label="Assistant name" value={s.assistantName ? `${s.assistantName} (custom)` : assistantNameOf(s)} />
      <Row label="Call screening" value={s.screeningEnabled ? 'On' : 'Paused'} />
      <Row label="Unknown callers" value={RULE_LABEL.unknown[s.rules.unknown]} />
      <Row label="Contacts" value={RULE_LABEL.contacts[s.rules.contacts]} />
      <Row label="Spam" value={RULE_LABEL.spam[s.rules.spam]} />
      <Row label="Quiet hours" value={s.quietHours.enabled ? `${s.quietHours.start}–${s.quietHours.end}` : 'Off'} />
      <Row label="Follow live / hand over" value={`${s.listenLive ? 'On' : 'Off'} / ${s.handover ? 'On' : 'Off'}`} />
      <Row label="Keep audio" value={s.keepAudio ? 'Yes (7 days)' : 'No'} />
      <Row label="Transcript retention" value={`${s.retentionDays} days`} />
      <Row label="Permissions" value={perms.length ? perms.join(', ') : 'None granted'} />
      <Row label="AI disclosure first" value={<LockBadge />} />
      <Row label="Recording notice" value={<LockBadge />} />
      <Row label="Confirm before calling" value={<LockBadge />} />
    </div>
  );
}

function Row({ label, value }: { label: string; value: ReactNode }) {
  return <div className="srow"><span className="sr-t"><b>{label}</b></span><span className="sr-v">{value}</span></div>;
}

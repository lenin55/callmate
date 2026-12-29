import { useId, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { ADMIN_PASSWORD_MIN } from '@callmate/shared';
import { errorMessage } from '../lib/api';
import { useAuth } from '../lib/auth';
import { Icon } from './Icon';
import { Modal } from './Modal';
import { useToast } from './Toast';

/**
 * Change your own admin password. The server checks the current password, and every session signed in with
 * the old password (other tabs, other machines) is signed out; this one gets a fresh token and carries on.
 */
export function ChangePasswordModal({ onClose }: { onClose(): void }) {
  const { admin, changePassword } = useAuth();
  const toast = useToast();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [repeat, setRepeat] = useState('');
  const [touched, setTouched] = useState(false);
  const id = useId();

  const save = useMutation({
    mutationFn: () => changePassword(current, next),
    onSuccess: () => {
      toast('Password changed. Other sessions are signed out.', { icon: 'lock' });
      onClose();
    },
  });

  const problems = {
    next: next.length < ADMIN_PASSWORD_MIN ? `Use at least ${ADMIN_PASSWORD_MIN} characters (${next.length}/${ADMIN_PASSWORD_MIN})`
      : next === current ? 'Must be different from your current password'
      : admin && next.toLowerCase() === admin.email.toLowerCase() ? 'Don’t use your email as your password'
      : null,
    repeat: repeat && repeat !== next ? 'Passwords don’t match' : null,
  };
  const valid = !!current && !problems.next && !!repeat && !problems.repeat;

  return (
    <Modal title="Change password" onClose={onClose} size="sm"
      footer={<>
        <button type="button" className="btn soft" onClick={onClose}>Cancel</button>
        <button type="submit" form="pw-change" className="btn primary" disabled={!valid || save.isPending}>
          <Icon name="lock" size={18} />{save.isPending ? 'Saving…' : 'Change password'}
        </button>
      </>}>
      <form id="pw-change" noValidate onSubmit={e => { e.preventDefault(); setTouched(true); if (valid) save.mutate(); }}>
        <input type="email" autoComplete="username" value={admin?.email ?? ''} readOnly hidden />
        <div className="field">
          <label className="field-label" htmlFor={`${id}-current`}>Current password</label>
          <input id={`${id}-current`} className="input" type="password" autoComplete="current-password" value={current}
            onChange={e => { setCurrent(e.target.value); save.reset(); }} />
        </div>
        <div className="field">
          <label className="field-label" htmlFor={`${id}-next`}>New password</label>
          <input id={`${id}-next`} className="input" type="password" autoComplete="new-password" value={next} maxLength={128}
            onChange={e => setNext(e.target.value)} aria-describedby={`${id}-next-hint`} aria-invalid={touched && !!problems.next} />
          <span id={`${id}-next-hint`} className={touched && problems.next ? 'field-error' : 'field-hint'}>
            {problems.next ?? 'Looks good'}
          </span>
        </div>
        <div className="field">
          <label className="field-label" htmlFor={`${id}-repeat`}>Repeat new password</label>
          <input id={`${id}-repeat`} className="input" type="password" autoComplete="new-password" value={repeat} maxLength={128}
            onChange={e => setRepeat(e.target.value)} aria-describedby={`${id}-repeat-err`} aria-invalid={!!problems.repeat} />
          {problems.repeat && <span id={`${id}-repeat-err`} className="field-error">{problems.repeat}</span>}
        </div>
        <p className="field-hint">Every other session signed in with your old password is signed out.</p>
        {save.error && <p className="form-error" role="alert">{errorMessage(save.error)}</p>}
      </form>
    </Modal>
  );
}

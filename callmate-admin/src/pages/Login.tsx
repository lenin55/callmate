import { useState, type FormEvent } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { AdminLoginZ } from '@callmate/shared';
import { Logo, Wordmark } from '../components/Icon';
import { ApiError, errorMessage } from '../lib/api';
import { useAuth } from '../lib/auth';

export function Login() {
  const { token, expired, signIn } = useAuth();
  const location = useLocation();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fieldErrors, setFieldErrors] = useState<{ email?: string; password?: string }>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (token) return <Navigate to={(location.state as { from?: string } | null)?.from ?? '/'} replace />;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    const parsed = AdminLoginZ.safeParse({ email: email.trim(), password });
    if (!parsed.success) {
      const f: typeof fieldErrors = {};
      for (const issue of parsed.error.issues) {
        if (issue.path[0] === 'email') f.email = 'Enter a username';
        if (issue.path[0] === 'password') f.password = 'Password must be at least 8 characters';
      }
      setFieldErrors(f);
      return;
    }
    setFieldErrors({});
    setBusy(true);
    try {
      await signIn(parsed.data.email, parsed.data.password);
    } catch (err) {
      setError(err instanceof ApiError && (err.status === 401 || err.status === 403)
        ? 'That username and password don’t match an admin account.'
        : errorMessage(err));
      setBusy(false);
    }
  };

  return (
    <div className="login">
      <form className="login-card" onSubmit={submit} noValidate aria-labelledby="login-title">
        <div className="brand"><Logo size={36} /> <Wordmark /> <span className="tag">Admin</span></div>
        <h1 id="login-title" className="title">Sign in</h1>
        <p className="lead">The ops console for Callmate. Access is logged.</p>
        {expired && !error && <p className="notice" role="status">Your session ended. Sign in again to continue.</p>}

        <label className="field">
          <span className="field-label">Username</span>
          <input className="input" type="text" autoComplete="username" placeholder="admin" value={email} onChange={e => setEmail(e.target.value)}
            aria-invalid={!!fieldErrors.email} aria-describedby={fieldErrors.email ? 'email-err' : undefined} autoFocus />
          {fieldErrors.email && <span id="email-err" className="field-error">{fieldErrors.email}</span>}
        </label>
        <label className="field">
          <span className="field-label">Password</span>
          <input className="input" type="password" autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)}
            aria-invalid={!!fieldErrors.password} aria-describedby={fieldErrors.password ? 'pw-err' : undefined} />
          {fieldErrors.password && <span id="pw-err" className="field-error">{fieldErrors.password}</span>}
        </label>
        {error && <p className="form-error" role="alert">{error}</p>}
        <button type="submit" className="btn primary lg" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
      </form>
    </div>
  );
}

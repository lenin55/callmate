import type { ReactNode } from 'react';
import { Icon, type IconName } from './Icon';
import { ApiError, errorMessage } from '../lib/api';

export function Loading({ label = 'Loading…' }: { label?: string }) {
  return <div className="state" role="status"><span className="spinner" aria-hidden="true" /> {label}</div>;
}

export function ErrorState({ error, onRetry }: { error: unknown; onRetry?(): void }) {
  const missing = error instanceof ApiError && error.status === 404;
  return (
    <div className="state state-error" role="alert">
      <Icon name="alert" />
      <div>
        <b>{missing ? 'This endpoint isn’t available yet' : 'Couldn’t load this'}</b>
        <p>{errorMessage(error)}</p>
      </div>
      {onRetry && <button type="button" className="btn soft" onClick={onRetry}>Try again</button>}
    </div>
  );
}

export function Empty({ icon = 'search', title, children }: { icon?: IconName; title: string; children?: ReactNode }) {
  return (
    <div className="empty">
      <span className="empty-ic"><Icon name={icon} /></span>
      <b>{title}</b>
      {children && <p>{children}</p>}
    </div>
  );
}

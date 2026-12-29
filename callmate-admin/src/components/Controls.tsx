import type { ReactNode } from 'react';
import { Icon } from './Icon';

export function Switch({ checked, onChange, label, disabled }: { checked: boolean; onChange(v: boolean): void; label: string; disabled?: boolean }) {
  return (
    <button type="button" role="switch" className="switch" aria-checked={checked} aria-label={label} disabled={disabled}
      onClick={() => onChange(!checked)} />
  );
}

interface Option<V extends string> { value: V; label: ReactNode }

/** Pill filter row (`.filters` in the prototype). Behaves as a tab list. */
export function FilterPills<V extends string>({ options, value, onChange, label }: { options: Option<V>[]; value: V; onChange(v: V): void; label: string }) {
  return (
    <div className="filters" role="tablist" aria-label={label}>
      {options.map(o => (
        <button key={o.value} type="button" role="tab" aria-selected={o.value === value} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** Segmented control (`.segc`). */
export function Segmented<V extends string>({ options, value, onChange, label }: { options: Option<V>[]; value: V; onChange(v: V): void; label: string }) {
  return (
    <div className="segc" role="group" aria-label={label}>
      {options.map(o => (
        <button key={o.value} type="button" aria-pressed={o.value === value} onClick={() => onChange(o.value)}>{o.label}</button>
      ))}
    </div>
  );
}

export function LockBadge({ children = 'Always on' }: { children?: ReactNode }) {
  return <span className="lockv"><Icon name="lock" size={12} /> {children}</span>;
}

export function SearchBox({ value, onChange, placeholder }: { value: string; onChange(v: string): void; placeholder: string }) {
  return (
    <label className="search">
      <Icon name="search" size={18} />
      <input type="search" value={value} onChange={e => onChange(e.target.value)} placeholder={placeholder} aria-label={placeholder} />
    </label>
  );
}

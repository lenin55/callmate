import type { ReactNode } from 'react';

export type Accent = 'brand' | 'ai' | 'them' | 'danger' | 'muted';

/** Stat tile in the prototype's `.stat` style: coloured dot, big Sora number, muted label. */
export function MetricTile({ label, value, accent = 'brand', sub }: { label: string; value: ReactNode; accent?: Accent; sub?: ReactNode }) {
  return (
    <div className="stat">
      <span className={`dot a-${accent}`} aria-hidden="true" />
      <b>{value}</b>
      <span className="stat-label">{label}</span>
      {sub && <span className="stat-sub">{sub}</span>}
    </div>
  );
}

import type { ReactNode } from 'react';
import type { CallKind } from '@callmate/shared';
import { Icon } from './Icon';

const KIND = { out: { label: 'Outbound', icon: 'out' }, in: { label: 'Screened', icon: 'in' }, spam: { label: 'Spam', icon: 'ban' } } as const;

/** Call kind pill: marigold = Arjun called out, teal = screened incoming, danger = spam (prototype `.kpill`). */
export function KindPill({ kind }: { kind: CallKind }) {
  const k = KIND[kind];
  return <span className={`kpill k-${kind}`}><Icon name={k.icon} size={13} />{k.label}</span>;
}

export type Tone = 'ok' | 'warn' | 'bad' | 'muted' | 'brand';
export function StatusPill({ tone, children }: { tone: Tone; children: ReactNode }) {
  return <span className={`spill t-${tone}`}>{children}</span>;
}

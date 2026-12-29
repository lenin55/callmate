import { createContext, useContext, type ReactNode } from 'react';
import type { IconName } from '@/components/Icon';

export interface SheetOpts {
  /** Centered dialog (scale .9 → 1) instead of a bottom sheet. */
  dialog?: boolean;
  /** Night palette (call screens). */
  dark?: boolean;
  onClose?: () => void;
}

export interface Layer {
  openSheet: (render: (close: () => void) => ReactNode, opts?: SheetOpts) => () => void;
  closeSheets: () => void;
  toast: (msg: string, icon?: IconName) => void;
  hasSheet: () => boolean;
}

export const LayerContext = createContext<Layer | null>(null);
export function useLayer(): Layer {
  const l = useContext(LayerContext);
  if (!l) throw new Error('useLayer outside LayerProvider');
  return l;
}

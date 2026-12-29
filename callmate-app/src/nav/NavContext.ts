import { createContext, useContext, type RefObject } from 'react';
import type { Nav, Origin } from './types';
import type { ViewRef } from '@/lib/refs';

export const NavContext = createContext<Nav | null>(null);

export function useNav(): Nav {
  const n = useContext(NavContext);
  if (!n) throw new Error('useNav outside the stage');
  return n;
}

/** The prototype's `local(el)`: an element's centre and edges in stage coordinates. */
export function measureOrigin(ref: RefObject<ViewRef | null>): Promise<Origin | null> {
  return new Promise(resolve => {
    const el = ref.current;
    if (!el) return resolve(null);
    el.measureInWindow((x, y, w, h) => {
      if (!w && !h) return resolve(null);
      resolve({ x: x + w / 2, y: y + h / 2, left: x, top: y, right: x + w, bottom: y + h });
    });
  });
}

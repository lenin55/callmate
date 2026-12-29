import type { OrbMode } from '@callmate/shared';

export interface OrbProps {
  size: number;
  mode?: OrbMode;
  /** Resting energy the orb eases toward (`o.target` in the prototype). */
  target?: number;
  /** Adds the speech wobble on top of `target`. */
  speaking?: boolean;
  /** Three expanding rings (ringing / incoming). */
  rings?: boolean;
  reducedMotion?: boolean;
}

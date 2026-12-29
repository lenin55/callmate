import { lazy, Suspense } from 'react';
import { View } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import type { OrbProps } from './types';

// Skia's web build binds to global CanvasKit when the module is evaluated, so the canvas module is
// only imported after the root layout has awaited LoadSkiaWeb().
const OrbCanvas = lazy(() => import('./OrbCanvas'));

export function Orb(props: OrbProps) {
  const rm = useReducedMotion();
  return (
    <Suspense fallback={<View style={{ width: props.size, height: props.size }} />}>
      <OrbCanvas reducedMotion={rm} {...props} />
    </Suspense>
  );
}

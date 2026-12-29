import { useReducedMotion } from 'react-native-reanimated';
import OrbCanvas from './OrbCanvas';
import type { OrbProps } from './types';

export function Orb(props: OrbProps) {
  const rm = useReducedMotion();
  return <OrbCanvas reducedMotion={rm} {...props} />;
}

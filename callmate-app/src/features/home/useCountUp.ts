import { useEffect, useState } from 'react';
import { useMotionK } from '@/theme/motion';

/** Stat tiles count up from 0 over 700 ms with an ease-out cubic, once the number arrives. */
export function useCountUp(to: number | undefined, duration = 700): number {
  const K = useMotionK();
  const [n, setN] = useState(0);
  useEffect(() => {
    if (to == null) return;
    if (K < 1 || !to) { setN(to); return; }
    const t0 = Date.now();
    let raf = 0;
    const step = () => {
      const k = Math.min(1, (Date.now() - t0) / duration);
      setN(Math.round(to * (1 - Math.pow(1 - k, 3))));
      if (k < 1) raf = requestAnimationFrame(step);
    };
    setN(0);
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [to, duration, K]);
  return n;
}

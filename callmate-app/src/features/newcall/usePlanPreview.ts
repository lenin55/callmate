import { useEffect, useRef, useState } from 'react';
import { planPreview } from '@/lib/api/queries';

/**
 * "Arjun will ask": re-plans 550 ms after typing stops (the prototype's debounce), showing a thinking
 * state in between. Stale responses are dropped.
 */
export function usePlanPreview(goal: string, contactId: string | null, delay = 550) {
  const [plan, setPlan] = useState<string[]>([]);
  const [thinking, setThinking] = useState(false);
  const seq = useRef(0);
  useEffect(() => {
    const g = goal.trim();
    const my = ++seq.current;
    if (!g) { setPlan([]); setThinking(false); return; }
    setThinking(true);
    const ac = new AbortController();
    const t = setTimeout(async () => {
      try {
        const r = await planPreview(g, contactId ?? undefined, ac.signal);
        if (my === seq.current) setPlan(r.plan);
      } catch {
        if (my === seq.current) setPlan([]);
      } finally {
        if (my === seq.current) setThinking(false);
      }
    }, delay);
    return () => { clearTimeout(t); ac.abort(); };
  }, [goal, contactId, delay]);
  return { plan, thinking };
}

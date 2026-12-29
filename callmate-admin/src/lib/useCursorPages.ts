import { useCallback, useState } from 'react';

/**
 * Cursor pagination state: a stack of cursors so "Previous" works with an API that only returns `nextCursor`.
 * Call `reset()` whenever a filter changes.
 */
export function useCursorPages() {
  const [stack, setStack] = useState<(string | null)[]>([null]);
  const cursor = stack[stack.length - 1];
  const next = useCallback((c: string | null) => { if (c) setStack(s => [...s, c]); }, []);
  const prev = useCallback(() => setStack(s => (s.length > 1 ? s.slice(0, -1) : s)), []);
  const reset = useCallback(() => setStack([null]), []);
  return { cursor, page: stack.length, canPrev: stack.length > 1, next, prev, reset };
}

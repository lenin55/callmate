/**
 * Admin JWT: held in memory and mirrored to sessionStorage (survives a reload, dies with the tab).
 * Never localStorage: an admin token unlocks sensitive personal data.
 */
const KEY = 'callmate.admin.token';

type Listener = (reason: 'expired' | 'signout' | 'signin') => void;
const listeners = new Set<Listener>();
let token: string | null = readStored();

function readStored(): string | null {
  try { return sessionStorage.getItem(KEY); } catch { return null; }
}
function write(v: string | null) {
  try {
    if (v) sessionStorage.setItem(KEY, v);
    else sessionStorage.removeItem(KEY);
  } catch { /* storage blocked: memory copy still works for this page */ }
}

export const session = {
  get: () => token,
  set(v: string) { token = v; write(v); listeners.forEach(l => l('signin')); },
  clear() { token = null; write(null); listeners.forEach(l => l('signout')); },
  /** Called by the API client on a 401 for an authenticated request. */
  expire() { token = null; write(null); listeners.forEach(l => l('expired')); },
  subscribe(l: Listener) { listeners.add(l); return () => { listeners.delete(l); }; },
  /** Re-read storage (tests reset it between cases). */
  reload() { token = readStored(); },
};

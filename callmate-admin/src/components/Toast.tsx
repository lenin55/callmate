import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { Icon, type IconName } from './Icon';

interface ToastItem { id: number; msg: string; icon: IconName; tone: 'default' | 'danger' }
type ToastFn = (msg: string, opts?: { icon?: IconName; tone?: 'default' | 'danger' }) => void;

const ToastContext = createContext<ToastFn>(() => {});

/** One toast at a time, like the prototype: a new one replaces the old. */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [item, setItem] = useState<ToastItem | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const show = useCallback<ToastFn>((msg, opts) => {
    window.clearTimeout(timer.current);
    setItem({ id: Date.now(), msg, icon: opts?.icon ?? 'check', tone: opts?.tone ?? 'default' });
    timer.current = window.setTimeout(() => setItem(null), 2600);
  }, []);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  return (
    <ToastContext.Provider value={show}>
      {children}
      <div className="toast-region" role="status" aria-live="polite">
        {item && (
          <div key={item.id} className={`toast ${item.tone === 'danger' ? 'danger' : ''}`}>
            <Icon name={item.icon} size={16} /><span>{item.msg}</span>
          </div>
        )}
      </div>
    </ToastContext.Provider>
  );
}

export const useToast = () => useContext(ToastContext);

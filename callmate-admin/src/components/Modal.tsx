import { useEffect, useId, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from './Icon';

const FOCUSABLE = 'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';

interface Props {
  title: ReactNode;
  onClose(): void;
  children: ReactNode;
  footer?: ReactNode;
  /** 'dialog' centres a card; 'drawer' slides in from the right. */
  variant?: 'dialog' | 'drawer';
  size?: 'sm' | 'md' | 'lg';
  /** Selector of the element to focus first; defaults to the first control in the body (dialog) or the panel (drawer). */
  initialFocus?: string;
}

/** Accessible modal: focus is trapped inside, Escape closes, focus returns to the opener. */
export function Modal({ title, onClose, children, footer, variant = 'dialog', size = 'md', initialFocus }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    const root = ref.current!;
    // Dialogs start in their content (never on the close button, so Enter can't dismiss them by accident).
    // Drawers start on the panel itself: their first control may be an action, which Enter must not fire.
    const first = (initialFocus && root.querySelector<HTMLElement>(initialFocus))
      || (variant === 'dialog' && (root.querySelector<HTMLElement>(`.modal-body :is(${FOCUSABLE})`) || root.querySelector<HTMLElement>(`.modal-foot :is(${FOCUSABLE})`)))
      || root;
    first.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.stopPropagation(); closeRef.current(); return; }
      if (e.key !== 'Tab') return;
      const els = [...root.querySelectorAll<HTMLElement>(FOCUSABLE)];
      if (!els.length) return;
      const a = els[0], z = els[els.length - 1];
      if (e.shiftKey && document.activeElement === a) { e.preventDefault(); z.focus(); }
      else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a.focus(); }
    };
    root.addEventListener('keydown', onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      root.removeEventListener('keydown', onKey);
      document.body.style.overflow = prevOverflow;
      opener?.focus?.();
    };
    // Mount-only: re-running would steal focus on every render.
  }, []);

  return createPortal(
    <div className={`layer layer-${variant}`}>
      <div className="scrim" onClick={onClose} aria-hidden="true" />
      <div ref={ref} role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1} className={`${variant} ${variant}-${size}`}>
        <header className="modal-head">
          <h2 id={titleId}>{title}</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close"><Icon name="x" /></button>
        </header>
        <div className="modal-body">{children}</div>
        {footer && <footer className="modal-foot">{footer}</footer>}
      </div>
    </div>,
    document.body,
  );
}

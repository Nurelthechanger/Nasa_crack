import { useEffect, useRef, type ReactNode } from 'react';
import { useT } from '../content/i18n';
import { pushDialog } from '../lib/history';
import { Icon } from './Icon';

/** Accessible modal dialog: focus trap-lite, Escape or browser Back to close, restores focus. */
export function Modal({ title, onClose, children, wide = false }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  const t = useT();
  const ref = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const dismiss = useRef(onClose);
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    const entry = pushDialog(() => closeRef.current());
    dismiss.current = entry.dismiss;
    ref.current?.querySelector<HTMLElement>('button, [href], input, select, [tabindex]:not([tabindex="-1"])')?.focus({ preventScroll: true });
    ref.current?.parentElement?.scrollTo({ top: 0 });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') entry.dismiss();
      if (e.key === 'Tab' && ref.current) {
        const f = [...ref.current.querySelectorAll<HTMLElement>('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])')].filter((el) => !el.hasAttribute('disabled'));
        if (!f.length) return;
        if (e.shiftKey && document.activeElement === f[0]) {
          e.preventDefault();
          f[f.length - 1].focus();
        } else if (!e.shiftKey && document.activeElement === f[f.length - 1]) {
          e.preventDefault();
          f[0].focus();
        }
      }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      entry.release();
      prev?.focus();
    };
  }, []);
  return (
    <div className="fixed inset-0 z-[60] flex items-start justify-center overflow-y-auto fade-in overscroll-contain bg-[rgba(4,12,24,0.62)] p-3 sm:p-6" onMouseDown={(e) => e.target === e.currentTarget && dismiss.current()}>
      <div ref={ref} role="dialog" aria-modal="true" aria-label={title} className={`sheet my-auto w-full ${wide ? 'max-w-5xl' : 'max-w-2xl'} p-5 sm:p-8`}>
        <div className="mb-5 flex items-start justify-between gap-4">
          <h2 className="text-[28px] leading-tight sm:text-[34px]">{title}</h2>
          <button type="button" onClick={() => dismiss.current()} className="icon-btn -mr-1 -mt-1" aria-label={t.common.close}>
            <Icon name="close" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

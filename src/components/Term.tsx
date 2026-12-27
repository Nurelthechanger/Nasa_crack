import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { useT, type GlossaryId } from '../content/i18n';

/** A scientific term with its explanation: on hover, on keyboard focus, or on a tap. */
export function Term({ id, children }: { id: GlossaryId; children?: ReactNode }) {
  const t = useT();
  const entry = t.glossary[id];
  const tipId = useId();
  const [open, setOpen] = useState(false);
  const tip = useRef<HTMLSpanElement>(null);
  const box = useRef<HTMLSpanElement>(null);
  const byTouch = useRef(false);
  // a finger has no "leave", and Safari does not focus a tapped button: a tap elsewhere closes the bubble
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener('pointerdown', away);
    return () => document.removeEventListener('pointerdown', away);
  }, [open]);
  // keep the bubble on screen: a term near the edge used to push the page sideways
  useLayoutEffect(() => {
    const el = tip.current;
    if (!el || !open) return;
    el.style.marginLeft = '0px';
    const r = el.getBoundingClientRect();
    const over = Math.max(0, r.right - (document.documentElement.clientWidth - 8)) || Math.min(0, r.left - 8);
    el.style.marginLeft = `${-over}px`;
  }, [open]);
  return (
    <span ref={box} className="relative inline-block">
      <button
        type="button"
        // a finger needs more room than one line of small text
        className="relative cursor-help border-b-[1.5px] text-left border-dotted border-ink-3 text-inherit leading-tight hover:border-ink-1 focus-visible:border-ink-1 pointer-coarse:after:absolute pointer-coarse:after:-inset-x-1.5 pointer-coarse:after:-inset-y-2.5 pointer-coarse:after:content-['']"
        aria-describedby={tipId}
        onPointerEnter={(e) => e.pointerType === 'mouse' && setOpen(true)}
        onPointerLeave={(e) => e.pointerType === 'mouse' && setOpen(false)}
        onPointerDown={(e) => {
          byTouch.current = e.pointerType !== 'mouse';
        }}
        onFocus={(e) => e.currentTarget.matches(':focus-visible') && setOpen(true)}
        onBlur={() => setOpen(false)}
        onClick={() => setOpen((o) => (byTouch.current ? !o : true))}
        onKeyDown={(e) => e.key === 'Escape' && setOpen(false)}
      >
        {children ?? entry.term}
      </button>
      <span
        ref={tip}
        role="tooltip"
        id={tipId}
        className={`pointer-events-none absolute left-0 top-full z-50 sheet mt-2 w-72 !rounded-2xl max-w-[80vw] whitespace-normal p-4 text-left text-[13px] font-normal leading-snug tracking-normal text-ink-1 sm:left-1/2 sm:-translate-x-1/2 ${
          open ? 'fade-in block' : 'hidden'
        }`}
      >
        <strong className="mb-1 block font-semibold">{entry.term}</strong>
        <span className="text-ink-2">{entry.def}</span>
      </span>
    </span>
  );
}

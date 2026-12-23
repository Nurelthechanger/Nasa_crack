import { useEffect, useState, type RefObject } from 'react';

/**
 * True once the element has come within `margin` of the viewport, and the
 * browser has had an idle moment since. Stays true afterwards: used to defer
 * heavy modules (map, chart, magnifier) until they are actually needed.
 */
export function useSeen(ref: RefObject<Element | null>, margin = '200px'): boolean {
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || seen) return;
    let idle = 0;
    let timer = 0;
    const go = () => {
      // Safari has no requestIdleCallback
      if (window.requestIdleCallback) idle = window.requestIdleCallback(() => setSeen(true), { timeout: 1200 });
      else timer = window.setTimeout(() => setSeen(true), 200);
    };
    if (!('IntersectionObserver' in window)) {
      go();
    }
    const io =
      'IntersectionObserver' in window
        ? new IntersectionObserver(
            (entries) => {
              if (entries.some((e) => e.isIntersecting)) {
                io?.disconnect();
                go();
              }
            },
            { rootMargin: margin },
          )
        : null;
    io?.observe(el);
    return () => {
      io?.disconnect();
      if (idle) window.cancelIdleCallback?.(idle);
      window.clearTimeout(timer);
    };
  }, [ref, margin, seen]);
  return seen;
}

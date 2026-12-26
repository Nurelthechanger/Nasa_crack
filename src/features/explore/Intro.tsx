import { useState } from 'react';
import { useT } from '../../content/i18n';

const KEY = 'etd-intro';

function wasClosed(): boolean {
  try {
    return localStorage.getItem(KEY) === 'closed';
  } catch {
    return false; // storage blocked: the introduction is shown again
  }
}

/** What this page is, for someone who has never seen it. Stays until it is closed, then for good. */
export function Intro({ onFind, onExample }: { onFind: () => void; onExample: () => void }) {
  const t = useT().explore.intro;
  const [closed, setClosed] = useState(wasClosed);
  if (closed) return null;
  return (
    <section aria-label={t.question} className="mb-5 border-b border-line pb-4" data-testid="intro">
      <div className="flex items-start justify-between gap-4">
        <p className="max-w-[60ch] text-[16px] leading-snug text-ink-2 sm:text-[18px]">
          <span className="text-ink-1">{t.question}</span> {t.text}
        </p>
        <button
          type="button"
          aria-label={t.close}
          className="-mr-2 -mt-1.5 grid h-9 w-9 shrink-0 place-items-center text-ink-3 hover:text-ink-1 pointer-coarse:h-11 pointer-coarse:w-11"
          onClick={() => {
            try {
              localStorage.setItem(KEY, 'closed');
            } catch {
              /* storage blocked */
            }
            setClosed(true);
          }}
        >
          <svg width="14" height="14" viewBox="0 0 14 14" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true">
            <path d="M2 2l10 10M12 2 2 12" />
          </svg>
        </button>
      </div>
      <p className="mt-2.5 flex flex-wrap gap-x-5 gap-y-1 text-[14px]">
        <button type="button" className="link" onClick={onFind}>
          {t.find}
        </button>
        <button type="button" className="link" onClick={onExample}>
          {t.example}
        </button>
      </p>
    </section>
  );
}

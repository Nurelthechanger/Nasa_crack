import { useState } from 'react';
import { useT } from '../../content/i18n';
import { Icon } from '../../components/Icon';
import { useStore } from '../../state/store';
import { AskField } from '../sherlock/AskField';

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
  const askSherlock = useStore((s) => s.askSherlock);
  const [closed, setClosed] = useState(wasClosed);
  if (closed) return null;
  return (
    <section aria-label={t.question} className="explore-intro on-page min-w-0 px-1 pb-1 pt-1 sm:pt-2" data-testid="intro">
      <div className="flex items-start justify-between gap-4">
        <p className="display text-[30px] leading-[1.1] sm:text-[40px]">{t.question}</p>
        <button
          type="button"
          aria-label={t.close}
          className="icon-btn !bg-surface-1 hover:!bg-surface-3"
          onClick={() => {
            try {
              localStorage.setItem(KEY, 'closed');
            } catch {
              /* storage blocked */
            }
            setClosed(true);
          }}
        >
          <Icon name="close" />
        </button>
      </div>
      <p className="mt-2 max-w-[58ch] text-[16px] leading-normal text-ink-2 sm:text-[17px]">{t.text}</p>
      <AskField onAsk={askSherlock} className="mt-4 max-w-[640px]" />
      <p className="mt-4 flex flex-wrap gap-2">
        <button type="button" className="btn max-lg:hidden" onClick={onFind}>
          <Icon name="search" size={17} />
          {t.find}
        </button>
        <button type="button" className="btn" onClick={onExample}>
          <Icon name="report" size={17} />
          {t.example}
        </button>
      </p>
    </section>
  );
}

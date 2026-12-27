import { useId, useState } from 'react';
import { useT } from '../../content/i18n';

/** A question in someone's own words. Used on the first page and in Sherlock's window. */
export function AskField({ asked = '', onAsk, className = '' }: { asked?: string; onAsk: (question: string) => void; className?: string }) {
  const t = useT().ask;
  const [text, setText] = useState(asked);
  const id = useId();
  return (
    <form
      className={className}
      onSubmit={(e) => {
        e.preventDefault();
        if (/\p{L}/u.test(text)) onAsk(text.trim());
      }}
    >
      <label htmlFor={id} className="mb-2 block font-semibold">
        {t.label}
      </label>
      <div className="flex gap-2">
        <input id={id} type="text" value={text} onChange={(e) => setText(e.target.value)} maxLength={200} placeholder={t.placeholder} enterKeyHint="search" autoComplete="off" aria-describedby={`${id}-help`} className="field h-12 min-w-0 flex-1 text-[16px]" data-testid="ask-input" />
        <button type="submit" className="btn-primary h-12 shrink-0">
          {t.button}
        </button>
      </div>
      <p id={`${id}-help`} className="mt-1.5 text-[14px] text-ink-3">
        {t.help}
      </p>
    </form>
  );
}

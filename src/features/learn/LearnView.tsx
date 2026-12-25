import { useState, type ReactNode } from 'react';
import { useT, type GlossaryId } from '../../content/i18n';
import { useStore } from '../../state/store';

/** A chapter: its name on the left, the text on the right (stacked on phones). */
function Chapter({ id, title, aside, children }: { id: string; title: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="grid gap-x-10 gap-y-5 border-t border-line py-8 lg:grid-cols-[16rem_minmax(0,1fr)]">
      <div className="space-y-4">
        <h2 id={id} className="scroll-mt-24 text-[24px] leading-tight">
          {title}
        </h2>
        {aside}
      </div>
      <div className="min-w-0">{children}</div>
    </section>
  );
}

export default function LearnView() {
  const t = useT();
  const L = t.learnContent;
  const [q, setQ] = useState('');
  const openCase = useStore((s) => s.openCase);
  const terms = (Object.keys(t.glossary) as GlossaryId[]).filter((id) => {
    const e = t.glossary[id];
    return !q || `${e.term} ${e.def}`.toLowerCase().includes(q.toLowerCase());
  });
  return (
    <div className="mx-auto max-w-[1160px] px-3 pb-12 pt-1 sm:px-5">
      <header className="pb-8">
        <h1 className="text-[34px] leading-[1.08] sm:text-[46px]">{t.learn.title}</h1>
        <p className="mt-2 text-ink-2">{t.learn.intro}</p>
      </header>

      <Chapter
        id="how"
        title={t.learn.howTitle}
        aside={
          <button type="button" onClick={() => openCase('snow', 0)} className="link text-[14px]">
            {t.learn.tryCase}
          </button>
        }
      >
        <ol className="grid gap-x-10 gap-y-6 sm:grid-cols-2">
          {L.how.map((s) => (
            <li key={s.title}>
              <h3 className="font-semibold">{s.title}</h3>
              <p className="mt-1 text-ink-2">{s.body}</p>
            </li>
          ))}
        </ol>
      </Chapter>

      <Chapter
        id="glossary"
        title={t.learn.glossary}
        aside={
          <label className="block max-w-[16rem]">
            <span className="sr-only">{t.learn.searchGlossary}</span>
            <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t.learn.searchGlossary} className="field w-full text-[15px]" />
          </label>
        }
      >
        <dl className="grid gap-x-10 gap-y-5 sm:grid-cols-2">
          {terms.map((id) => (
            <div key={id} id={`term-${id}`}>
              <dt className="font-semibold">{t.glossary[id].term}</dt>
              <dd className="mt-0.5 text-[14px] text-ink-2">{t.glossary[id].def}</dd>
            </div>
          ))}
        </dl>
        {!terms.length && <p className="text-ink-3">{t.learn.noTerm}</p>}
      </Chapter>

      <Chapter id="methods" title={t.learn.methodsTitle}>
        <p className="max-w-[75ch] text-ink-2">{L.verification}</p>
        <div className="mt-5">
          {L.methods.map((m) => (
            <details key={m.title} className="group border-t border-line last:border-b">
              <summary className="cursor-pointer list-none py-2.5">
                <span className="link link-group font-semibold">{m.title}</span>
              </summary>
              <div className="pb-5">
                <p className="overflow-x-auto py-1.5 text-[17px]">{m.formula}</p>
                <p className="mt-1.5 max-w-[80ch] text-[14px] text-ink-2">{m.body}</p>
              </div>
            </details>
          ))}
        </div>
        <h3 className="mb-2 mt-8 font-semibold">{t.learn.assumptionsTitle}</h3>
        <ul className="max-w-[80ch] list-disc space-y-1.5 pl-5 text-[14px] text-ink-2 marker:text-ink-3">
          {L.assumptions.map((a) => (
            <li key={a}>{a}</li>
          ))}
        </ul>
      </Chapter>

      <Chapter id="giovanni" title={t.learn.giovanniTitle}>
        <ol className="max-w-[80ch] list-decimal space-y-1.5 pl-5 text-ink-2 marker:text-ink-3">
          {L.giovanni.map((g) => (
            <li key={g}>{g}</li>
          ))}
        </ol>
      </Chapter>

      <Chapter id="refs" title={t.learn.referencesTitle}>
        <ul className="max-w-[85ch] space-y-2 text-[14px] text-ink-2">
          {L.references.map((r) => (
            <li key={r}>{r}</li>
          ))}
        </ul>
      </Chapter>
    </div>
  );
}

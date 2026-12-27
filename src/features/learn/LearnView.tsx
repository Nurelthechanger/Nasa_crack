import { useState, type ReactNode } from 'react';
import { useT, type GlossaryId } from '../../content/i18n';
import { Icon } from '../../components/Icon';
import { useStore } from '../../state/store';
import model from '../../ai/model.meta.json';

const percent = (x: number) => `${Math.round(x * 100)}%`;
const thousands = (n: number) => `${Math.round(n / 1000)},000`;
const { test } = model;
const score = {
  weights: thousands(Object.values(model.tensors).reduce((n, t) => n + t.shape.reduce((a, b) => a * b, 1), 0)),
  trainedOn: thousands(model.trainedOn),
  questions: test.questions,
  topic: percent(test.topic),
  words: percent(test.topicBySharedWords),
  towns: `${(test.unknownTowns * 100).toFixed(1)}%`,
  en: percent(test.topicByLanguage.en),
  ru: percent(test.topicByLanguage.ru),
  ky: percent(test.topicByLanguage.ky),
};

/** A chapter: its name on the left, the text on the right (stacked on phones). */
function Chapter({ id, title, aside, children }: { id: string; title: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="section grid gap-x-10 gap-y-5 lg:grid-cols-[16rem_minmax(0,1fr)]">
      <div className="space-y-4">
        <h2 id={id} className="scroll-mt-24 text-[28px] leading-tight">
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
  const { setMode, setSherlockOpen } = useStore();
  const terms = (Object.keys(t.glossary) as GlossaryId[]).filter((id) => {
    const e = t.glossary[id];
    return !q || `${e.term} ${e.def}`.toLowerCase().includes(q.toLowerCase());
  });
  return (
    <div className="stack mx-auto max-w-[1240px] px-3 pb-12 pt-4 sm:px-5">
      <header className="px-1 pb-3">
        <h1 className="display text-[38px] leading-[1.05] sm:text-[56px]">{t.learn.title}</h1>
        <p className="mt-3 max-w-[70ch] text-[17px] text-ink-2">{t.learn.intro}</p>
      </header>

      <Chapter
        id="how"
        title={t.learn.howTitle}
        aside={
          <button type="button" onClick={() => openCase('snow', 0)} className="btn">
            {t.learn.tryCase}
            <Icon name="right" size={17} />
          </button>
        }
      >
        <ol className="grid gap-x-10 gap-y-6 sm:grid-cols-2">
          {L.how.map((s) => (
            <li key={s.title}>
              <h3 className="text-[18px] font-semibold">{s.title}</h3>
              <p className="mt-1 text-ink-2">{s.body}</p>
            </li>
          ))}
        </ol>
      </Chapter>

      <Chapter
        id="ai"
        title={t.learn.aiTitle}
        aside={
          <button
            type="button"
            onClick={() => {
              setMode('explore');
              setSherlockOpen(true);
            }}
            className="btn"
          >
            {t.learn.aiTry}
            <Icon name="right" size={17} />
          </button>
        }
      >
        <dl className="grid gap-x-10 gap-y-6 sm:grid-cols-2">
          {L.ai(score).map((s) => (
            <div key={s.title}>
              <dt className="text-[18px] font-semibold">{s.title}</dt>
              <dd className="mt-1 text-ink-2">{s.body}</dd>
            </div>
          ))}
        </dl>
      </Chapter>

      <Chapter
        id="glossary"
        title={t.learn.glossary}
        aside={
          <label className="block max-w-[16rem]">
            <span className="sr-only">{t.learn.searchGlossary}</span>
            <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t.learn.searchGlossary} className="field h-12 w-full text-[16px]" />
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
        <div className="mt-5 space-y-2">
          {L.methods.map((m) => (
            <details key={m.title} className="group/d">
              <summary className="tile flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3">
                <span className="font-semibold">{m.title}</span>
                <Icon name="down" size={18} className="text-ink-3 group-open/d:rotate-180" />
              </summary>
              <div className="px-4 pb-4 pt-2">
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

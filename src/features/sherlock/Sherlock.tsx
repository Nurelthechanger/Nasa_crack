import { useEffect, useMemo, useState } from 'react';
import { CATALOG, THEMES, type Theme, type VarCode } from '../../data/catalog';
import { ASK } from '../../content/i18n/ask';
import { loadNetwork, type Lang } from '../../ai/model';
import { useT } from '../../content/i18n';
import { Modal } from '../../components/Modal';
import { Icon, type IconName } from '../../components/Icon';
import { VerdictLabel } from '../../components/VerdictLabel';
import { downloadBlob } from '../../lib/download';
import { END_YEAR, usePlaceData, usePointEntry, useStore } from '../../state/store';
import { buildHash, type PlaceRef } from '../../state/url';
import { PlaceSearch, QuickPicks } from '../explore/PlacePicker';
import { placeLabel } from '../explore/ExploreView';
import { THEME_ICON } from '../analysis/themeIcons';
import { AskAnswer } from './AskAnswer';
import { AskField } from './AskField';
import { buildReport } from './report';
import { ReportView } from './ReportView';
import type { PdfFonts } from './pdf';

const PERIODS = ['full', 'recent30', 'satellite'] as const;
type PeriodKey = (typeof PERIODS)[number];
/** `end` = last year of the data; null = the full record of each variable. */
const yearsOf = (k: PeriodKey, end: number): [number, number] | null => (k === 'recent30' ? [end - 29, end] : k === 'satellite' ? [2001, end] : null);

/** Fetch the two Inter files that ship with the app and hand them to jsPDF as base64. */
async function loadFonts(): Promise<PdfFonts> {
  const get = async (file: string) => {
    const r = await fetch(`${import.meta.env.BASE_URL}fonts/${file}`);
    if (!r.ok) throw new Error(`font ${file}: HTTP ${r.status}`);
    const bytes = new Uint8Array(await r.arrayBuffer());
    let bin = '';
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return btoa(bin);
  };
  const [regular, bold] = await Promise.all([get('Inter-Regular.ttf'), get('Inter-SemiBold.ttf')]);
  return { regular, bold };
}

/** One example in each language that can be asked in; their data come with the site. */
const EXAMPLES: [Lang, string][] = [
  ['ru', ASK.ru.examples[0]],
  ['ky', ASK.ky.examples[1]],
  ['en', ASK.en.examples[2]],
];

/**
 * Sherlock answers a question asked in someone's own words. Or three questions
 * (what, where, when), then every variable at that place is tested and the case
 * is written up — on screen and as a PDF.
 */
export default function Sherlock({ onClose }: { onClose: () => void }) {
  const t = useT();
  const S = t.sherlock;
  const store = useStore();
  const [step, setStep] = useState(0);
  const [question, setQuestion] = useState(store.sherlockQuestion);
  const [theme, setTheme] = useState<Theme | null>(null);
  const [place, setPlace] = useState<PlaceRef>(store.place);
  const [period, setPeriodKey] = useState<PeriodKey>('full');
  const [madeAt] = useState(() => new Date());
  const [pdf, setPdf] = useState<{ state: 'idle' | 'writing' | 'done' | 'error'; pages?: number }>({ state: 'idle' });
  const entry = usePointEntry(place);
  const name = placeLabel(place);
  usePlaceData(place);
  // it is needed as soon as someone asks; a failure is reported then
  useEffect(() => void loadNetwork().catch(() => {}), []);

  const report = useMemo(() => {
    if (step < 3 || !entry?.loaded || !theme) return null;
    const { data, provenance } = entry.loaded;
    const input = { data, provenance, placeName: name, theme, period: yearsOf(period, data.end), now: madeAt };
    // the link in the report reopens this place with the first lead and the chosen period
    const lead = buildReport({ ...input, appUrl: '' }, t).leads[0]?.code;
    const appUrl = `${location.origin}${location.pathname}${buildHash({ mode: 'explore', place, varCode: lead, period: input.period ?? undefined })}`;
    return buildReport({ ...input, appUrl }, t);
  }, [step, entry, theme, name, period, madeAt, place, t]);

  const open = (at: PlaceRef, code: VarCode, years: [number, number] | null) => {
    store.openAt(at, code, years);
    onClose();
    requestAnimationFrame(() => document.getElementById('analysis')?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  };

  const investigate = (code: VarCode) => open(place, code, yearsOf(period, entry?.loaded?.data.end ?? END_YEAR));

  const download = async () => {
    if (!report) return;
    setPdf({ state: 'writing' });
    try {
      const [{ renderPdf }, fonts] = await Promise.all([import('./pdf'), loadFonts()]);
      const R = S.report;
      const { bytes, pages } = await renderPdf(report, fonts, { why: R.why, what: R.what, caution: R.caution, weaker: R.weaker, jump: R.jump, page: R.page });
      downloadBlob(report.fileName, new Blob([bytes], { type: 'application/pdf' }));
      setPdf({ state: 'done', pages });
    } catch {
      setPdf({ state: 'error' });
    }
  };

  const n = 3;
  /** One answer to a question: a row you can press, the chosen one marked. */
  const answer = (o: { key: string; label: string; help: string; on: boolean; icon?: IconName; pick: () => void }) => (
    <li key={o.key}>
      <button type="button" aria-pressed={o.on} onClick={o.pick} className={`tile group flex w-full items-center gap-4 p-4 ${o.on ? 'outline-2 -outline-offset-2 outline-ink-1' : ''}`}>
        {o.icon && <Icon name={o.icon} size={26} />}
        <span className="grid min-w-0 flex-1 gap-x-6 sm:grid-cols-[12rem_1fr] sm:items-baseline">
          <span className="text-[18px] font-semibold leading-snug">{o.label}</span>
          <span className="text-ink-2">{o.help}</span>
        </span>
        <Icon name={o.on ? 'check' : 'right'} size={20} className="text-ink-3 group-hover:text-ink-1" />
      </button>
    </li>
  );
  return (
    <Modal title={report ? S.resultTitle(name) : S.title} onClose={onClose} wide>
      {step === 0 && (
        <div className="mb-8">
          <AskField key={question} asked={question} onAsk={setQuestion} />
          {!question && (
            <p className="mt-3 flex flex-wrap items-center gap-2">
              <span className="mr-1 text-[15px] text-ink-2">{t.ask.examples}</span>
              {EXAMPLES.map(([lang, q]) => (
                <button key={q} type="button" lang={lang} className="choice" onClick={() => setQuestion(q)}>
                  {q}
                </button>
              ))}
            </p>
          )}
        </div>
      )}
      {step === 0 && question && (
        <div aria-live="polite">
          <AskAnswer
            key={question}
            question={question}
            here={store.place}
            onAsk={setQuestion}
            onOpen={open}
            onReport={(at, code) => {
              setPlace(at);
              setTheme(CATALOG[code].themes[0]);
              setPeriodKey('full');
              setPdf({ state: 'idle' });
              setStep(3);
            }}
          />
          <button type="button" onClick={() => setQuestion('')} className="btn mt-8">
            {t.ask.another}
          </button>
        </div>
      )}

      {step === 0 && !question && <h3 className="mb-1 border-t border-line pt-6 text-[20px] font-semibold">{S.orReport}</h3>}
      {step < n && !(step === 0 && question) && (
        <p className="mb-7 max-w-[65ch] text-ink-2">
          {step === 0 && `${S.intro} `}
          <span className="text-ink-3">{S.step(step + 1, n)}</span>
        </p>
      )}

      {step === 0 && !question && (
        <fieldset>
          <legend className="mb-3 text-[17px] font-semibold">{S.q1}</legend>
          <ul className="space-y-2">
            {THEMES.map((th) =>
              answer({
                key: th,
                label: t.themes[th].label,
                help: t.themes[th].blurb,
                icon: THEME_ICON[th],
                on: theme === th,
                pick: () => {
                  setTheme(th);
                  setStep(1);
                },
              }),
            )}
          </ul>
        </fieldset>
      )}

      {step === 1 && (
        <div>
          <h3 className="text-[20px] font-semibold">{S.q2}</h3>
          <p className="mb-4 text-[14px] text-ink-3">{S.q2help}</p>
          <p className="display mb-4 text-[28px] leading-tight">{name}</p>
          <div className="space-y-3">
            <PlaceSearch key={`${place.lat},${place.lon}`} onPick={setPlace} />
            <QuickPicks value={place} onPick={setPlace} />
          </div>
        </div>
      )}

      {step === 2 && (
        <fieldset>
          <legend className="mb-3 text-[20px] font-semibold">{S.q3}</legend>
          <ul className="space-y-2">
            {PERIODS.map((k) =>
              answer({
                key: k,
                label: S.periods[k].label,
                help: S.periods[k].help,
                on: period === k,
                pick: () => {
                  setPeriodKey(k);
                  setPdf({ state: 'idle' });
                  setStep(3);
                },
              }),
            )}
          </ul>
        </fieldset>
      )}

      {step === 3 && (
        <div aria-live="polite" data-testid="sherlock-result">
          {!report && entry?.status === 'error' && (
            <p role="alert" className="flex max-w-[65ch] gap-2.5 text-ink-2">
              <Icon name="warning" className="mt-0.5 shrink-0 text-warn" /> {S.loadError}
            </p>
          )}
          {!report && entry?.status !== 'error' && (
            <div aria-busy="true">
              <p className="mb-3 text-ink-2">{S.working}</p>
              <div className="skeleton h-48" />
            </div>
          )}
          {report && (
            <div className="space-y-8">
              <div>
                <p className="max-w-[75ch] text-[17px] leading-relaxed text-ink-2">{report.summary}</p>
                <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-2">
                  <button type="button" onClick={() => void download()} disabled={pdf.state === 'writing'} className="btn-primary" data-testid="sherlock-download">
                    <Icon name="download" size={19} />
                    {pdf.state === 'writing' ? S.writing : S.download}
                  </button>
                  <p role="status" className="text-[14px] text-ink-2">
                    {pdf.state === 'done' && `${S.downloaded}${pdf.pages ? ` (${S.pages(pdf.pages)})` : ''}`}
                    {pdf.state === 'error' && <span className="text-warn">{S.pdfError}</span>}
                  </p>
                </div>
              </div>

              <div>
                <h4 className="mb-3 font-semibold">{S.leadsTitle}</h4>
                <ol className="space-y-2">
                  {report.leads.map((l) => (
                    <li key={l.code} className="flex flex-wrap items-center gap-x-6 gap-y-1 rounded-2xl border border-line py-2 pl-4 pr-2">
                      <span className="min-w-[14rem] font-semibold">{l.name}</span>
                      <VerdictLabel verdict={l.verdict} live={false} className="text-[14px] text-ink-2" />
                      {l.caution && (
                        <span className="text-[14px] text-ink-2">
                          <Icon name="warning" size={15} className="mr-1.5 inline -translate-y-px text-warn" />
                          {S.report.caution}
                        </span>
                      )}
                      <button type="button" onClick={() => investigate(l.code)} className="choice ml-auto inline-flex items-center gap-1.5">
                        {S.open}
                        <span className="sr-only">: {l.name}</span>
                        <Icon name="right" size={15} />
                      </button>
                    </li>
                  ))}
                </ol>
              </div>

              <ReportView doc={report} />
            </div>
          )}
        </div>
      )}

      {step > 0 && (
        <div className="mt-8 flex justify-between">
          <button type="button" onClick={() => setStep((s) => Math.max(0, s - 1))} className="btn">
            {t.common.back}
          </button>
          {step === 1 && (
            <button type="button" onClick={() => setStep(2)} className="btn-primary">
              {t.common.next}
            </button>
          )}
        </div>
      )}
    </Modal>
  );
}

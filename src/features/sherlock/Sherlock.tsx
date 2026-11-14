import { useEffect, useMemo, useState } from 'react';
import { THEMES, type Theme, type VarCode } from '../../data/catalog';
import { useT } from '../../content/i18n';
import { Modal } from '../../components/Modal';
import { Icon } from '../../components/Icon';
import { Stamp } from '../../components/Stamp';
import { downloadBlob } from '../../lib/download';
import { END_YEAR, usePointEntry, useStore } from '../../state/store';
import { buildHash, type PlaceRef } from '../../state/url';
import { PlacePicker } from '../explore/PlacePicker';
import { placeLabel } from '../explore/ExploreView';
import { buildReport } from './report';
import { ReportView } from './ReportView';
import type { PdfFonts } from './pdf';

type PeriodKey = 'full' | 'recent30' | 'satellite';
const PERIODS: Record<PeriodKey, [number, number] | null> = {
  full: null,
  recent30: [END_YEAR - 29, END_YEAR],
  satellite: [2001, END_YEAR],
};

const THEME_ICON: Record<Theme, string> = { heat: '🌡', water: '💧', snow: '❄', sun: '☀', wind: '🌬' };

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

/**
 * Sherlock: three questions (what, where, when), then every variable at that
 * place is tested and the case is written up — on screen and as a PDF.
 */
export default function Sherlock({ onClose }: { onClose: () => void }) {
  const t = useT();
  const S = t.sherlock;
  const store = useStore();
  const [step, setStep] = useState(0);
  const [theme, setTheme] = useState<Theme | null>(null);
  const [place, setPlace] = useState<PlaceRef>(store.place);
  const [period, setPeriodKey] = useState<PeriodKey>('full');
  const [madeAt] = useState(() => new Date());
  const [pdf, setPdf] = useState<{ state: 'idle' | 'writing' | 'done' | 'error'; pages?: number }>({ state: 'idle' });
  const entry = usePointEntry(place);
  const { ensurePoint } = store;
  const name = placeLabel(place);

  useEffect(() => {
    if (step >= 1) void ensurePoint(place);
  }, [step, place, ensurePoint]);

  const report = useMemo(() => {
    if (step < 3 || !entry?.loaded || !theme) return null;
    const draft = buildReport({ data: entry.loaded.data, provenance: entry.loaded.provenance, placeName: name, theme, period: PERIODS[period], now: madeAt, appUrl: '' }, t);
    // the link in the report reopens this place with the first lead and the chosen period
    const appUrl = `${location.origin}${location.pathname}${buildHash({ mode: 'explore', place, varCode: draft.leads[0]?.code, period: PERIODS[period] ?? undefined })}`;
    return buildReport({ data: entry.loaded.data, provenance: entry.loaded.provenance, placeName: name, theme, period: PERIODS[period], now: madeAt, appUrl }, t);
  }, [step, entry, theme, name, period, madeAt, place, t]);

  const investigate = (code: VarCode) => {
    store.setRegionBox(null);
    store.setPlace(place);
    store.setVar(code);
    store.setPeriod(PERIODS[period]);
    onClose();
    requestAnimationFrame(() => document.getElementById('analysis')?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  };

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
  const card = (on: boolean) => `rounded-xl border p-3 text-left transition-colors ${on ? 'border-accent bg-surface-3' : 'border-line hover:border-line-strong'}`;
  return (
    <Modal title={S.title} onClose={onClose} wide>
      {step < n && (
        <>
          <p className="mb-4 max-w-2xl text-ink-2">{S.intro}</p>
          <p className="eyebrow mb-3">{S.step(step + 1, n)}</p>
        </>
      )}

      {step === 0 && (
        <fieldset>
          <legend className="mb-3 text-lg">{S.q1}</legend>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
            {THEMES.map((th) => (
              <button
                key={th}
                type="button"
                aria-pressed={theme === th}
                onClick={() => {
                  setTheme(th);
                  setStep(1);
                }}
                className={card(theme === th)}
              >
                <span className="text-2xl" aria-hidden="true">
                  {THEME_ICON[th]}
                </span>
                <span className="mt-1 block font-semibold">{t.themes[th].label}</span>
                <span className="block text-[12px] text-ink-3">{t.themes[th].blurb}</span>
              </button>
            ))}
          </div>
        </fieldset>
      )}

      {step === 1 && (
        <div>
          <h3 className="mb-1 text-lg">{S.q2}</h3>
          <p className="mb-3 text-[13px] text-ink-3">{S.q2help}</p>
          <p className="mb-3">
            <Icon name="pin" className="mr-1 inline" size={16} />
            <strong>{name}</strong>
          </p>
          <PlacePicker key={`${place.lat},${place.lon}`} value={place} onPick={setPlace} />
        </div>
      )}

      {step === 2 && (
        <fieldset>
          <legend className="mb-3 text-lg">{S.q3}</legend>
          <div className="grid gap-2 sm:grid-cols-3">
            {(Object.keys(PERIODS) as PeriodKey[]).map((k) => (
              <button
                key={k}
                type="button"
                aria-pressed={period === k}
                onClick={() => {
                  setPeriodKey(k);
                  setPdf({ state: 'idle' });
                  setStep(3);
                }}
                className={card(period === k)}
              >
                <span className="block font-semibold">{S.periods[k].label}</span>
                <span className="block text-[12px] text-ink-3">{S.periods[k].help}</span>
              </button>
            ))}
          </div>
        </fieldset>
      )}

      {step === 3 && (
        <div aria-live="polite" data-testid="sherlock-result">
          {!report && entry?.status === 'error' && (
            <p role="alert" className="flex gap-2 rounded-lg border border-[color-mix(in_srgb,var(--stamp-sug)_50%,transparent)] p-3 text-ink-2">
              <Icon name="warning" className="mt-0.5 shrink-0 text-stamp-sug" /> {S.loadError}
            </p>
          )}
          {!report && entry?.status !== 'error' && (
            <div aria-busy="true">
              <p className="mb-3 text-ink-2">{S.working}</p>
              <div className="skeleton h-48" />
            </div>
          )}
          {report && (
            <div className="space-y-5">
              <div>
                <h3 className="text-xl font-semibold">{S.resultTitle(name)}</h3>
                <p className="mt-2 max-w-3xl text-ink-1">{report.summary}</p>
              </div>

              <div className="flex flex-wrap items-center gap-3 rounded-xl border border-[color-mix(in_srgb,var(--accent)_35%,var(--line))] bg-surface-2 p-3.5">
                <button type="button" onClick={() => void download()} disabled={pdf.state === 'writing'} className="inline-flex items-center gap-2 rounded-lg bg-accent px-4 py-2.5 font-medium text-accent-ink shadow-glow disabled:opacity-60" data-testid="sherlock-download">
                  <Icon name="download" /> {pdf.state === 'writing' ? S.writing : S.download}
                </button>
                <p role="status" className="text-[13px] text-ink-2">
                  {pdf.state === 'done' && `${S.downloaded}${pdf.pages ? ` · ${S.pages(pdf.pages)}` : ''}`}
                  {pdf.state === 'error' && <span className="text-stamp-sug">{S.pdfError}</span>}
                </p>
              </div>

              <div>
                <h4 className="eyebrow mb-2">{S.leadsTitle}</h4>
                <ol className="grid gap-2 sm:grid-cols-2">
                  {report.leads.map((l) => (
                    <li key={l.code} className="flex items-center justify-between gap-3 rounded-xl border border-line p-3">
                      <div className="min-w-0">
                        <div className="font-semibold">{l.name}</div>
                        <div className="flex flex-wrap items-center gap-2">
                          <Stamp verdict={l.verdict} size="sm" animate={false} live={false} />
                          {l.caution && (
                            <span className="inline-flex items-center gap-1 text-[12px] text-ink-2">
                              <Icon name="warning" size={14} className="text-stamp-sug" /> {S.report.caution}
                            </span>
                          )}
                        </div>
                      </div>
                      <button type="button" onClick={() => investigate(l.code)} className="btn-tool shrink-0">
                        {S.open}
                      </button>
                    </li>
                  ))}
                </ol>
              </div>

              <div>
                <h4 className="eyebrow mb-2">{S.preview}</h4>
                <ReportView doc={report} />
              </div>
            </div>
          )}
        </div>
      )}

      <div className="mt-5 flex justify-between">
        <button type="button" disabled={step === 0} onClick={() => setStep((s) => Math.max(0, s - 1))} className="rounded-md px-3 py-1.5 text-ink-2 hover:text-ink-1 disabled:opacity-30">
          ← {t.common.back}
        </button>
        {step === 1 && (
          <button type="button" onClick={() => setStep(2)} className="rounded-md bg-accent px-4 py-1.5 text-accent-ink">
            {t.common.next} →
          </button>
        )}
      </div>
    </Modal>
  );
}

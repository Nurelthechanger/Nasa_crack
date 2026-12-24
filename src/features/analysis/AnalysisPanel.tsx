import { lazy, Suspense, useCallback, useMemo, useRef, useState } from 'react';
import type { ChartApi, LoupeHandle } from '../loupe/Loupe';
import { useSeen } from '../../lib/useInView';
import { CATALOG, type VarCode } from '../../data/catalog';
import { pointRecords } from '../../data/adapters';
import type { Loaded, PointDataset } from '../../data/types';
import { FIRST_YEAR } from '../../data/power';
import { useT } from '../../content/i18n';
import { ErrorBoundary } from '../../components/ErrorBoundary';
import { LoadFailed } from '../../components/LoadFailed';
import { Term } from '../../components/Term';
import { Icon } from '../../components/Icon';
import { Menu } from '../../components/Menu';
import { effectivePeriod, shareUrl, useStore, type ChartToggles } from '../../state/store';
import { downloadDataUrl, downloadText, slug } from '../../lib/download';
import { fmt } from '../../lib/format';
import { buildModel, type ModelResult } from './model';
import { periodWith } from './period';
import { StatsPanel } from './StatsPanel';
import { seriesCsv, statsCsv } from './exportCsv';

const TrendChart = lazy(() => import('./TrendChart'));
const Loupe = lazy(() => import('../loupe/Loupe'));
const CHART_HEIGHT = 360;

const SWATCH: Record<keyof ChartToggles, string> = {
  raw: 'var(--series-raw)',
  ma: 'var(--series-ma)',
  annual: 'var(--series-annual)',
  trend: 'var(--series-trend)',
};

export function useModel(loaded: Loaded<PointDataset> | undefined, code: VarCode, period: [number, number] | null, basis: 'annual' | 'monthly-anomalies', anomalies: boolean): ModelResult | null {
  return useMemo(() => {
    if (!loaded) return null;
    const recs = pointRecords(loaded.data, code);
    const p = effectivePeriod(code, period, recs.at(-1)?.year ?? loaded.data.end);
    return buildModel(recs, CATALOG[code], p, basis, anomalies);
  }, [loaded, code, period, basis, anomalies]);
}

/**
 * One end of the period. A year of the record applies as soon as it is
 * complete, typed or stepped with the arrows. Half a year number waits for its
 * next digit; a year outside the record moves to the edge on Enter or on
 * leaving the box.
 */
function YearInput({ id, label, value, years: [first, last], onYear }: { id: string; label: string; value: number; years: [number, number]; onYear: (year: number) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  const complete = (text: string) => /^\d{4}$/.test(text);
  const finish = () => {
    if (draft && complete(draft)) onYear(Number(draft));
    setDraft(null);
  };
  return (
    <>
      <label className="sr-only" htmlFor={id}>
        {label}
      </label>
      <input
        id={id}
        type="number"
        inputMode="numeric"
        className="num w-[4.5rem] rounded-md border border-line bg-surface-2 px-2 py-1"
        min={first}
        max={last}
        value={draft ?? value}
        onChange={(e) => {
          const text = e.target.value.slice(0, 4);
          if (complete(text) && Number(text) >= first && Number(text) <= last) {
            setDraft(null);
            onYear(Number(text));
          } else setDraft(text);
        }}
        onBlur={finish}
        onKeyDown={(e) => e.key === 'Enter' && finish()}
      />
    </>
  );
}

function ChartToolbar({ m, code }: { m: ModelResult; code: VarCode }) {
  const t = useT();
  const { show, toggleSeries, anomalies, setAnomalies, basis, setBasis, setPeriod, period } = useStore();
  // rarely changed settings stay folded, unless one of them is not at its default
  const [options, setOptions] = useState(basis !== 'annual' || !anomalies);
  const years: [number, number] = [Math.max(FIRST_YEAR, CATALOG[code].firstYear), m.chart.extent[1]];
  const label: Record<keyof ChartToggles, string> = {
    raw: t.chart.raw,
    ma: t.chart.ma,
    annual: t.chart.annual,
    trend: t.chart.trendBand,
  };
  return (
    <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-[13px]" data-tour="chart-toolbar">
      <div className="flex flex-wrap gap-1.5" role="group" aria-label={t.explore.show}>
        {(Object.keys(label) as (keyof ChartToggles)[]).map((k) => (
          <button
            key={k}
            type="button"
            aria-pressed={show[k]}
            onClick={() => toggleSeries(k)}
            className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-1 text-[12px] ${show[k] ? 'border-line-strong text-ink-1' : 'border-line text-ink-3 line-through'}`}
          >
            <span className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: SWATCH[k] }} aria-hidden="true" />
            {label[k]}
          </button>
        ))}
      </div>
      <div className="inline-flex items-center gap-2" data-tour="period">
        <span className="text-ink-3">{t.stats.period}</span>
        <YearInput id="from-year" label={t.stats.from} value={m.period[0]} years={years} onYear={(y) => setPeriod(periodWith('from', y, m.period, years))} />
        <span aria-hidden="true">–</span>
        <YearInput id="to-year" label={t.stats.to} value={m.period[1]} years={years} onYear={(y) => setPeriod(periodWith('to', y, m.period, years))} />
        {period && (
          <button type="button" className="text-accent hover:underline" onClick={() => setPeriod(null)}>
            {t.stats.resetPeriod}
          </button>
        )}
      </div>
      <button type="button" className="inline-flex items-center gap-1 text-accent hover:underline" aria-expanded={options} aria-controls="chart-options" onClick={() => setOptions((o) => !o)}>
        {t.explore.chartOptions}
        <span aria-hidden="true" className={`inline-block text-[10px] transition-transform ${options ? 'rotate-180' : ''}`}>
          ▾
        </span>
      </button>
      <div id="chart-options" hidden={!options} className="flex w-full flex-wrap items-center gap-x-5 gap-y-2 rounded-lg bg-surface-2 px-3 py-2">
      <label className="inline-flex cursor-pointer items-center gap-2 text-ink-2">
          <input type="checkbox" checked={anomalies} onChange={(e) => setAnomalies(e.target.checked)} className="accent-[var(--accent)]" />
          <span>
            <Term id="anomaly">{t.chart.anomaliesShort}</Term> (<Term id="seasonal-cycle">{t.glossary['seasonal-cycle'].term.toLowerCase()}</Term> {t.chart.anomaliesSuffix})
          </span>
        </label>
        <div className="inline-flex items-center gap-2">
          <span className="text-ink-3">{t.stats.basis}</span>
          <div className="inline-flex overflow-hidden rounded-md border border-line" role="radiogroup" aria-label={t.stats.basis} title={t.stats.basisHelp}>
            {(['annual', 'monthly-anomalies'] as const).map((b) => (
              <button key={b} type="button" role="radio" aria-checked={basis === b} onClick={() => setBasis(b)} className={`px-2 py-1 ${basis === b ? 'bg-surface-3 text-ink-1' : 'text-ink-3'}`}>
                {b === 'annual' ? t.stats.basisAnnual : t.stats.basisMonthly}
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

function AnnualTable({ m, code }: { m: ModelResult; code: VarCode }) {
  const t = useT();
  const meta = CATALOG[code];
  return (
    <div className="max-h-64 overflow-auto rounded-lg border border-line">
      <table className="num w-full text-[12px]">
        <caption className="sr-only">
          {t.vars[code].name} — {t.chart.annual}
        </caption>
        <thead className="sticky top-0 bg-surface-2 text-ink-3">
          <tr>
            <th className="px-3 py-1 text-left font-normal">{t.chart.yearCol}</th>
            <th className="px-3 py-1 text-right font-normal">
              {t.chart.valueCol} ({meta.annualUnits})
            </th>
          </tr>
        </thead>
        <tbody>
          {m.annualRecords.map((a) => (
            <tr key={a.year} className="border-t border-line">
              <td className="px-3 py-0.5">{a.year}</td>
              <td className="px-3 py-0.5 text-right">{fmt(a.value, meta.decimals)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function ExportButtons({ m, code, placeName, loaded, getPng }: { m: ModelResult; code: VarCode; placeName: string; loaded: Loaded<PointDataset>; getPng?: () => string }) {
  const t = useT();
  const [copied, setCopied] = useState(false);
  const base = `etd-${slug(placeName)}-${code.toLowerCase()}-${m.period[0]}-${m.period[1]}`;
  return (
    <div className="flex flex-wrap gap-2" data-tour="export">
      <Menu
        label={t.export.download}
        icon="download"
        items={[
          { key: 'series', label: t.export.csvSeries, icon: 'table', testId: 'export-series', onSelect: () => downloadText(`${base}-series.csv`, seriesCsv(m, code, placeName, loaded.data)) },
          { key: 'stats', label: t.export.csvStats, icon: 'table', testId: 'export-stats', onSelect: () => downloadText(`${base}-stats.csv`, statsCsv(m, code, placeName, loaded.data)) },
          ...(getPng ? [{ key: 'png', label: t.export.png, icon: 'image' as const, testId: 'export-png', onSelect: () => downloadDataUrl(`${base}.png`, getPng()) }] : []),
        ]}
      />
      <button
        type="button"
        className="btn-tool"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(shareUrl());
            setCopied(true);
            setTimeout(() => setCopied(false), 2500);
          } catch {
            window.prompt(t.export.share, shareUrl());
          }
        }}
      >
        <Icon name="link" size={15} /> {copied ? t.common.copied : t.export.share}
      </button>
      <span role="status" className="sr-only">
        {copied ? t.export.shareDone : ''}
      </span>
    </div>
  );
}

/** Chart + stats for the current place/variable. */
export function AnalysisPanel({ loaded, placeName, exportPlace }: { loaded: Loaded<PointDataset>; placeName: string; exportPlace?: string }) {
  const t = useT();
  const { varCode, period, basis, anomalies, show, theme, setPeriod } = useStore();
  const m = useModel(loaded, varCode, period, basis, anomalies);
  const pngRef = useRef<(() => string) | undefined>(undefined);
  const [showTable, setShowTable] = useState(false);
  const [chartReady, setChartReady] = useState(false);
  const onReady = useCallback((f: () => string) => {
    pngRef.current = f;
    setChartReady(true);
  }, []);
  // the chart library and the magnifier load when the card is near the screen
  const card = useRef<HTMLElement>(null);
  const seen = useSeen(card);
  const chartBox = useRef<HTMLDivElement>(null);
  const slot = useRef<HTMLSpanElement>(null);
  const api = useRef<ChartApi | null>(null);
  const loupe = useRef<LoupeHandle>(null);
  const [out, setOut] = useState(false);
  const [drawn, setDrawn] = useState(false);
  const dragged = useRef(false);
  const putAway = useCallback(() => setOut(false), []);
  const onDrawn = useCallback(() => setDrawn(true), []);
  if (!m) return null;
  const meta = CATALOG[varCode];
  const unitsNote = meta.units !== meta.annualUnits ? t.chart.unitsNote(meta.units, meta.annualUnits) : null;
  return (
    <div className="space-y-4">
      <section ref={card} className="panel relative p-3 sm:p-4" aria-label={t.chart.title} data-tour="chart">
        <div className="mb-2.5 flex items-center justify-between gap-3">
          <h3 className="display flex min-w-0 flex-wrap items-baseline gap-x-2 text-[18px] font-semibold">
            {t.vars[varCode].name}
            <span className="font-sans text-[13px] font-normal tracking-normal text-ink-3">
              {placeName} · {m.period[0]}–{m.period[1]} · {meta.units}
            </span>
          </h3>
          <button
            type="button"
            className="press flex shrink-0 touch-none items-center gap-2 rounded-xl px-1 text-[12px] text-ink-2 hover:text-ink-1"
            aria-pressed={out}
            title={t.loupe.hint}
            data-testid="loupe-toggle"
            onClick={(e) => {
              // a drag that started here has already taken it out
              if (e.detail !== 0 && dragged.current) return;
              setOut((o) => !o);
            }}
            onPointerDown={(e) => {
              dragged.current = false;
              if (out) return;
              loupe.current?.grab(e);
              const x = e.clientX;
              const y = e.clientY;
              const move = (ev: PointerEvent) => {
                if (Math.hypot(ev.clientX - x, ev.clientY - y) < 6) return;
                dragged.current = true;
                setOut(true);
                stop();
              };
              const stop = () => {
                window.removeEventListener('pointermove', move);
                window.removeEventListener('pointerup', stop);
              };
              window.addEventListener('pointermove', move);
              window.addEventListener('pointerup', stop);
            }}
            onPointerEnter={() => loupe.current?.peek(true)}
            onPointerLeave={() => loupe.current?.peek(false)}
            onFocus={(e) => e.currentTarget.matches(':focus-visible') && loupe.current?.peek(true)}
            onBlur={() => loupe.current?.peek(false)}
          >
            <span className="hidden sm:inline">{out ? t.loupe.putAway : t.loupe.take}</span>
            <span className="sr-only sm:hidden">{out ? t.loupe.putAway : t.loupe.take}</span>
            <span ref={slot} className="grid h-14 w-14 place-items-center rounded-full border border-dashed border-line-strong">
              {(!drawn || out) && <Icon name="search" size={22} />}
            </span>
          </button>
        </div>
        <ChartToolbar m={m} code={varCode} />
        <div ref={chartBox} className="mt-2" style={{ height: CHART_HEIGHT }}>
          {seen ? (
            <ErrorBoundary fallback={() => <LoadFailed className="h-full" />}>
              <Suspense fallback={<div className="skeleton h-full" />}>
                <TrendChart
                  model={m.chart}
                  show={show}
                  units={meta.units}
                  decimals={meta.decimals}
                  theme={theme}
                  height={CHART_HEIGHT}
                  api={api}
                  onPeriodChange={setPeriod}
                  onReady={onReady}
                  ariaLabel={`${t.vars[varCode].name} at ${placeName}, ${m.chart.extent[0]}–${m.chart.extent[1]}`}
                />
              </Suspense>
            </ErrorBoundary>
          ) : (
            <div className="skeleton h-full" />
          )}
        </div>
        {chartReady && (
          <ErrorBoundary fallback={() => null}>
            <Suspense fallback={null}>
              <Loupe
                ref={loupe}
                out={out}
                onPutAway={putAway}
                onDrawn={onDrawn}
                model={m.chart}
                show={show}
                units={meta.units}
                decimals={meta.decimals}
                theme={theme}
                api={api}
                host={card}
                chartBox={chartBox}
                slot={slot}
              />
            </Suspense>
          </ErrorBoundary>
        )}
        <div className="mt-1 flex flex-wrap items-center justify-between gap-2 text-[12px] text-ink-3">
          <span>
            {t.chart.zoomHint} {unitsNote}
          </span>
          <button type="button" className="inline-flex items-center gap-1 text-accent hover:underline" aria-expanded={showTable} onClick={() => setShowTable((s) => !s)}>
            <Icon name="table" size={14} /> {showTable ? t.chart.hideTable : t.chart.table}
          </button>
        </div>
        {showTable && (
          <div className="mt-2">
            <AnnualTable m={m} code={varCode} />
          </div>
        )}
      </section>
      <StatsPanel m={m} code={varCode} />
      <ExportButtons m={m} code={varCode} placeName={exportPlace ?? placeName} loaded={loaded} getPng={chartReady ? () => pngRef.current?.() ?? '' : undefined} />
    </div>
  );
}

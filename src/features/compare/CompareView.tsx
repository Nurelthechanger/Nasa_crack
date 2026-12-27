import { lazy, Suspense, useMemo } from 'react';
import { CATALOG } from '../../data/catalog';
import { lastYearOf } from '../../data/adapters';
import { useT } from '../../content/i18n';
import { VerdictLabel } from '../../components/VerdictLabel';
import { Icon } from '../../components/Icon';
import { ProvenanceChip } from '../../components/ProvenanceChip';
import { fmt, fmtLatLon, fmtPEq, fmtSigned, withUnits } from '../../lib/format';
import { normTwoSidedP } from '../../stats';
import { effectivePeriod, END_YEAR, usePlaceData, usePointEntry, useStore } from '../../state/store';
import type { PlaceRef } from '../../state/url';
import { useModel } from '../analysis/AnalysisPanel';
import { Headline } from '../analysis/StatsPanel';
import { reportNumbers, type ModelResult } from '../analysis/model';
import { VariablePicker } from '../analysis/VariablePicker';
import { PlaceSearch } from '../explore/PlacePicker';
import { placeLabel } from '../explore/ExploreView';

const TrendChart = lazy(() => import('../analysis/TrendChart'));

function yRangeOf(models: (ModelResult | null)[], show: { raw: boolean }): [number, number] | undefined {
  const vals: number[] = [];
  for (const m of models) {
    if (!m) continue;
    const series = [...(show.raw ? m.chart.monthly : []), ...m.chart.ma, ...m.chart.annual, ...m.chart.bandLow, ...m.chart.bandHigh];
    for (const [, v] of series) if (v !== null && Number.isFinite(v)) vals.push(v);
  }
  if (!vals.length) return undefined;
  const lo = Math.min(...vals);
  const hi = Math.max(...vals);
  // "nice" step so both charts get round, identical axis labels
  const raw = (hi - lo) / 5 || 1;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((k) => k * mag).find((s) => s >= raw) ?? 10 * mag;
  return [Math.floor(lo / step) * step, Math.ceil(hi / step) * step];
}

function Side({ mark, label, place, onPick, m }: { mark: 'A' | 'B'; label: string; place: PlaceRef; onPick: (p: PlaceRef) => void; m: ModelResult | null }) {
  const t = useT();
  const entry = usePointEntry(place);
  const { varCode } = useStore();
  return (
    <div className="space-y-4" data-tour={`compare-${mark.toLowerCase()}`}>
      <div>
          <h2 className="display flex items-center gap-3 text-[28px] leading-tight sm:text-[32px]">
            <span className="sr-only">{label}: </span>
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-surface-3 text-[17px] font-semibold tracking-normal" aria-hidden="true">
              {mark}
            </span>
            {placeLabel(place)}
          </h2>
          <p className="mt-2 flex flex-wrap gap-x-4 text-[14px] text-ink-3">
            <span>
              {fmtLatLon(place.lat, place.lon)}
              {entry?.loaded?.data.elevation != null && `, ${Math.round(entry.loaded.data.elevation)} m`}
            </span>
            {entry?.loaded && <ProvenanceChip loaded={entry.loaded} />}
          </p>
      </div>
      <details>
        <summary className="btn w-fit cursor-pointer list-none">
          <Icon name="search" size={17} />
          {t.compare.pick}
        </summary>
        <div className="mt-3">
          <PlaceSearch key={`${place.lat},${place.lon}`} onPick={onPick} />
        </div>
      </details>
      {entry?.status === 'error' && !entry.loaded && <p className="text-warn">{entry.error}</p>}
      {!m && entry?.status !== 'error' && <div className="skeleton h-24" />}
      {m && (
        <div className="space-y-3">
          <VerdictLabel verdict={m.analysis.trend.verdict} className="rounded-full bg-surface-2 px-4 py-2 text-[15px] font-semibold" />
          <Headline m={m} code={varCode} small />
        </div>
      )}
    </div>
  );
}

export default function CompareView() {
  const t = useT();
  const { compareA, compareB, setCompare, swapCompare, varCode, setVar, period, basis, anomalies, show, theme } = useStore();
  const ea = usePointEntry(compareA);
  const eb = usePointEntry(compareB);
  usePlaceData(compareA);
  usePlaceData(compareB);
  // the same years on both sides, also when one record stops earlier than the other
  const end = Math.min(...[ea, eb].map((e) => (e?.loaded ? lastYearOf(e.loaded.data, varCode) : END_YEAR)));
  const span = useMemo(() => effectivePeriod(varCode, period, end), [varCode, period, end]);
  const ma = useModel(ea?.loaded, varCode, span, basis, anomalies);
  const mb = useModel(eb?.loaded, varCode, span, basis, anomalies);
  const yRange = useMemo(() => yRangeOf([ma, mb], show), [ma, mb, show]);
  const meta = CATALOG[varCode];

  const diff = useMemo(() => {
    if (!ma || !mb) return null;
    const a = ma.analysis.trend;
    const b = mb.analysis.trend;
    if (a.adj.degenerate || b.adj.degenerate || a.verdict === 'insufficient' || b.verdict === 'insufficient') return null;
    const ra = reportNumbers(ma);
    const rb = reportNumbers(mb);
    const seA = a.adj.se * 10 * ma.displayScale;
    const seB = b.adj.se * 10 * mb.displayScale;
    const d = rb.perDecade - ra.perDecade;
    const z = d / Math.sqrt(seA * seA + seB * seB);
    return { d, z, p: normTwoSidedP(z), ra, rb };
  }, [ma, mb]);

  return (
    <div className="stack mx-auto max-w-[1560px] px-3 pb-10 pt-4 sm:px-5">
      <header className="flex flex-wrap items-center justify-between gap-3 px-1">
        <h1 className="display text-[38px] leading-[1.05] sm:text-[56px]">{t.compare.title}</h1>
        <button type="button" onClick={swapCompare} className="btn">
          <Icon name="swap" size={19} />
          {t.compare.swap}
        </button>
      </header>
      <section className="section">
        <VariablePicker value={varCode} onChange={setVar} id="compare-var" />
      </section>

      <div className="grid gap-4 sm:gap-5 lg:grid-cols-2">
        {([
          ['A', t.compare.placeA, compareA, 'a', ma],
          ['B', t.compare.placeB, compareB, 'b', mb],
        ] as const).map(([mark, label, place, which, m]) => (
          <section key={mark} className="section flex flex-col justify-between gap-5" aria-label={label}>
            <Side mark={mark} label={label} place={place} onPick={(p) => setCompare(which, p)} m={m} />
            <div role="group" aria-label={`${t.chart.title} ${mark}`}>
              {m ? (
                <Suspense fallback={<div className="skeleton h-[300px]" />}>
                  <TrendChart model={m.chart} show={show} units={meta.units} decimals={meta.decimals} theme={theme} yRange={yRange} height={300} noZoom ariaLabel={`${t.vars[varCode].name} — ${placeLabel(place)}`} />
                </Suspense>
              ) : (
                <div className="skeleton h-[300px]" />
              )}
            </div>
          </section>
        ))}
      </div>
      <p className="px-1 text-[14px] text-ink-3">{t.compare.sameAxes} {anomalies && t.chart.usualNote}</p>

      {diff && (
        <section className="section" aria-labelledby="diff-title" data-tour="compare-diff">
          <h2 id="diff-title" className="text-[16px] font-normal tracking-normal text-ink-2">
            {t.compare.diff}
          </h2>
          <p className="mt-1 flex flex-wrap items-baseline gap-x-2">
            <span className="display text-[46px] leading-tight sm:text-[56px]">{withUnits(fmtSigned(diff.d), meta.annualUnits)}</span>
            <span className="text-[18px] text-ink-2">{t.common.perDecade}</span>
          </p>
          {Math.sign(diff.ra.perDecade) !== Math.sign(diff.rb.perDecade) && ma?.analysis.trend.verdict === 'significant' && mb?.analysis.trend.verdict === 'significant' && (
            <p className="mt-1">{t.compare.opposite}</p>
          )}
          <p className="mt-2 max-w-[90ch] text-[14px] text-ink-3">{t.compare.diffNote(fmt(diff.z, 2), fmtPEq(diff.p))}</p>
        </section>
      )}
    </div>
  );
}

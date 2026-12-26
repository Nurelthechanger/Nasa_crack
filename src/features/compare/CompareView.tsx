import { lazy, Suspense, useMemo } from 'react';
import { CATALOG } from '../../data/catalog';
import { lastYearOf } from '../../data/adapters';
import { useT } from '../../content/i18n';
import { VerdictLabel } from '../../components/VerdictLabel';
import { ProvenanceChip } from '../../components/ProvenanceChip';
import { fmt, fmtLatLon, fmtPEq, fmtSigned, withUnits } from '../../lib/format';
import { normTwoSidedP } from '../../stats';
import { effectivePeriod, END_YEAR, usePlaceData, usePointEntry, useStore } from '../../state/store';
import type { PlaceRef } from '../../state/url';
import { useModel } from '../analysis/AnalysisPanel';
import { Headline } from '../analysis/StatsPanel';
import { reportNumbers, type ModelResult } from '../analysis/model';
import { VariablePicker } from '../analysis/VariablePicker';
import { PlacePicker } from '../explore/PlacePicker';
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
    <div className="section space-y-3" data-tour={`compare-${mark.toLowerCase()}`}>
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2">
        <div>
          <h2 className="text-[24px] leading-tight">
            <span className="sr-only">{label}: </span>
            <span className="mr-2 text-ink-3" aria-hidden="true">
              {mark}
            </span>
            {placeLabel(place)}
          </h2>
          <p className="mt-1 flex flex-wrap gap-x-4 text-[13px] text-ink-3">
            <span>
              {fmtLatLon(place.lat, place.lon)}
              {entry?.loaded?.data.elevation != null && `, ${Math.round(entry.loaded.data.elevation)} m`}
            </span>
            {entry?.loaded && <ProvenanceChip loaded={entry.loaded} />}
          </p>
        </div>
        {m && <VerdictLabel verdict={m.analysis.trend.verdict} className="pt-1 text-[15px] font-semibold" />}
      </div>
      <details className="text-[14px]">
        <summary className="link w-fit cursor-pointer list-none">{t.compare.pick}</summary>
        <div className="mt-3">
          <PlacePicker key={`${place.lat},${place.lon}`} value={place} onPick={onPick} compact />
        </div>
      </details>
      {entry?.status === 'error' && !entry.loaded && <p className="text-warn">{entry.error}</p>}
      {!m && entry?.status !== 'error' && <div className="skeleton h-24" />}
      {m && <Headline m={m} code={varCode} />}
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
    <div className="mx-auto max-w-[1560px] px-3 pb-10 pt-1 sm:px-5">
      <header className="flex flex-wrap items-center justify-between gap-3 pb-5">
        <h1 className="text-[34px] leading-[1.08] sm:text-[46px]">{t.compare.title}</h1>
        <button type="button" onClick={swapCompare} className="btn">
          {t.compare.swap}
        </button>
      </header>
      <section className="section pb-5">
        <VariablePicker value={varCode} onChange={setVar} id="compare-var" />
      </section>

      <div className="grid gap-x-10 lg:grid-cols-2">
        <Side mark="A" label={t.compare.placeA} place={compareA} onPick={(p) => setCompare('a', p)} m={ma} />
        <Side mark="B" label={t.compare.placeB} place={compareB} onPick={(p) => setCompare('b', p)} m={mb} />
      </div>

      <div className="grid gap-x-10 gap-y-4 pb-4 lg:grid-cols-2">
        {[ma, mb].map((m, i) => (
          <section key={i} aria-label={`${t.chart.title} ${i === 0 ? 'A' : 'B'}`}>
            {m ? (
              <Suspense fallback={<div className="skeleton h-[300px]" />}>
                <TrendChart
                  model={m.chart}
                  show={show}
                  units={meta.units}
                  decimals={meta.decimals}
                  theme={theme}
                  yRange={yRange}
                  height={300}
                  noZoom
                  ariaLabel={`${t.vars[varCode].name} — ${placeLabel(i === 0 ? compareA : compareB)}`}
                />
              </Suspense>
            ) : (
              <div className="skeleton h-[300px]" />
            )}
          </section>
        ))}
      </div>
      <p className="pb-6 text-[13px] text-ink-3">{t.compare.sameAxes} {anomalies && t.chart.usualNote}</p>

      {diff && (
        <section className="section" aria-labelledby="diff-title" data-tour="compare-diff">
          <h2 id="diff-title" className="text-[15px] font-semibold tracking-normal">
            {t.compare.diff}
          </h2>
          <p className="mt-1 flex flex-wrap items-baseline gap-x-2">
            <span className="display text-[38px] leading-tight">{withUnits(fmtSigned(diff.d), meta.annualUnits)}</span>
            <span className="text-ink-2">{t.common.perDecade}</span>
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

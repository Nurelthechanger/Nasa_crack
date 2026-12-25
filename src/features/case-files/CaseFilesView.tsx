import { useEffect, useMemo, useState } from 'react';
import { CASES, type CaseDef, type Scene } from '../../content/cases';
import { CASE_IMAGES } from '../../content/caseImages';
import { findPreset } from '../../content/places';
import { useT } from '../../content/i18n';
import { useShallow } from 'zustand/react/shallow';
import { Sparkline } from '../../components/Sparkline';
import { lastYearOf, pointRecords } from '../../data/adapters';
import { CATALOG } from '../../data/catalog';
import { toneColor } from '../../lib/palette';
import { effectivePeriod, pointKey, useStore } from '../../state/store';
import { buildModel } from '../analysis/model';
import type { PointDataset } from '../../data/types';
import type { Verdict } from '../../stats';
import { ExploreView } from '../explore/ExploreView';
import CompareView from '../compare/CompareView';
import { TimeMachine } from '../time-machine/TimeMachine';
import { makeFacts } from './facts';

function placeRef(id: string) {
  const p = findPreset(id)!;
  return { lat: p.lat, lon: p.lon, name: p.name };
}

/** Push a scene into the global store in one update (no intermediate states). */
function applyScene(scene: Scene) {
  if (scene.kind === 'explore') {
    useStore.setState({
      place: placeRef(scene.place),
      varCode: scene.varCode,
      period: scene.period ?? null,
      basis: 'annual',
      anomalies: true,
      mapRegion: scene.mapRegion ?? null,
      scanOpen: !!scene.scan,
      sherlockOpen: false,
      regionBox: null,
    });
  } else if (scene.kind === 'compare') {
    useStore.setState({ compareA: placeRef(scene.a), compareB: placeRef(scene.b), varCode: scene.varCode, period: null, basis: 'annual', anomalies: true, scanOpen: false, mapRegion: null });
  } else {
    useStore.setState({ scanOpen: false, mapRegion: null });
  }
}

function useHighlight(selector: string | undefined, dep: unknown) {
  useEffect(() => {
    if (!selector) return;
    let el: Element | null = null;
    let tries = 0;
    let timer = 0;
    const find = () => {
      el = document.querySelector(`[data-tour="${selector}"]`);
      if (el) {
        el.classList.add('tour-highlight');
        const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
        el.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'center' });
      } else if (tries++ < 40) timer = window.setTimeout(find, 100);
    };
    timer = window.setTimeout(find, 150);
    return () => {
      window.clearTimeout(timer);
      (el as Element | null)?.classList.remove('tour-highlight');
    };
  }, [selector, dep]);
}

function TourCard({ def, step, side }: { def: CaseDef; step: number; side: 'left' | 'right' }) {
  const t = useT();
  const { setCaseStep, openCase, points } = useStore();
  const text = t.tours[def.id];
  const n = def.steps.length;
  const facts = useMemo(() => {
    const data: Record<string, PointDataset | undefined> = {};
    for (const id of def.places) {
      const p = findPreset(id);
      if (p) data[id] = points[pointKey(p)]?.loaded?.data;
    }
    return makeFacts(data);
  }, [def, points]);
  const v = (x: Verdict) => t.verdict.label[x].toLowerCase();
  const last = step === n - 1;
  const [collapsed, setCollapsed] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
      if (e.key === 'ArrowRight' && step < n - 1) setCaseStep(step + 1);
      if (e.key === 'ArrowLeft' && step > 0) setCaseStep(step - 1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [step, n, setCaseStep]);

  return (
    <aside className={`sheet fixed bottom-3 left-3 right-3 z-[70] p-4 sm:w-[420px] sm:p-5 ${side === 'right' ? 'sm:left-auto' : 'sm:right-auto'}`} aria-live="polite" aria-label={text.title}>
      <div className="mb-3 flex items-baseline justify-between gap-4 text-[13px] text-ink-3">
        <span>
          {text.title}, {t.cases.step(step + 1, n).toLowerCase()}
        </span>
        <span className="flex shrink-0 gap-4">
          <button type="button" onClick={() => setCollapsed((c) => !c)} aria-expanded={!collapsed} className="link">
            {collapsed ? t.cases.expand : t.cases.collapse}
          </button>
          <button type="button" onClick={() => openCase(null)} className="link">
            {t.cases.exit}
          </button>
        </span>
      </div>
      <h2 className="text-[20px] leading-tight">{text.steps[step].title}</h2>
      {!collapsed && <p className="mt-2 text-[14px] leading-relaxed text-ink-2">{text.steps[step].body(facts, v)}</p>}
      {last && !collapsed && (
        <p className="mt-3 text-[14px]">
          <span className="font-semibold">{t.cases.lesson}:</span> {text.lesson}
        </p>
      )}
      <div className="mt-4 flex items-center justify-between gap-3">
        <button type="button" disabled={step === 0} onClick={() => setCaseStep(step - 1)} className="btn">
          {t.common.back}
        </button>
        <span className="hidden text-center text-[13px] leading-tight text-ink-3 sm:inline">{t.cases.keys}</span>
        <button type="button" onClick={() => (last ? openCase(null) : setCaseStep(step + 1))} className="btn-primary">
          {last ? t.cases.finish : t.common.next}
        </button>
      </div>
    </aside>
  );
}

/** The record behind a case, drawn from the same bundled data and tests as the case itself. */
function CaseRecord({ record: { varCode, places } }: { record: CaseDef['record'] }) {
  const t = useT();
  const { points, ensurePoint } = useStore(useShallow((s) => ({ points: s.points, ensurePoint: s.ensurePoint })));
  useEffect(() => {
    for (const id of places) void ensurePoint(placeRef(id));
  }, [places, ensurePoint]);
  const series = useMemo(
    () =>
      places.flatMap((id) => {
        const data = points[pointKey(placeRef(id))]?.loaded?.data;
        if (!data) return [];
        const { chart } = buildModel(pointRecords(data, varCode), CATALOG[varCode], effectivePeriod(varCode, null, lastYearOf(data, varCode)), 'annual', true);
        const yearly = chart.annual.filter((p): p is [number, number] => p[1] !== null && p[0] >= chart.window[0]);
        return [{ points: yearly, color: toneColor(chart.tone), verdict: chart.verdict }];
      }),
    [points, places, varCode],
  );
  const name = t.vars[varCode].name;
  const drawn = series.length === places.length;
  return (
    <figure>
      {drawn ? <Sparkline series={series} height={64} label={t.scan.sparkLabel(name)} /> : <div className="h-16" />}
      <figcaption className="mt-1.5 flex flex-wrap gap-x-4 text-[13px] text-ink-3">
        <span>{name}</span>
        {drawn &&
          places.length > 1 &&
          places.map((id, i) => (
            <span key={id} className="inline-flex items-center gap-1.5">
              <span className="h-[2px] w-3.5" style={{ background: series[i].color }} aria-hidden="true" />
              {placeRef(id).name}
            </span>
          ))}
      </figcaption>
    </figure>
  );
}

function CaseList() {
  const t = useT();
  const openCase = useStore((s) => s.openCase);
  const row = 'group relative grid gap-x-10 gap-y-4 border-t border-line py-6 md:grid-cols-[minmax(0,5fr)_minmax(0,4fr)_minmax(0,4fr)]';
  const title = "link link-group text-left after:absolute after:inset-0 after:content-['']";
  return (
    <div className="mx-auto max-w-[1160px] px-3 pb-12 pt-1 sm:px-5">
      <h1 className="text-[34px] leading-[1.08] sm:text-[46px]">{t.cases.title}</h1>
      <p className="mt-2 max-w-[60ch] text-ink-2">{t.cases.intro}</p>
      <ol className="mt-8">
        {CASES.map((c, i) => {
          const tx = t.tours[c.id];
          return (
            <li key={c.id} className={row}>
              <div className="flex gap-4">
                <span className="num pt-1 text-ink-3" aria-hidden="true">
                  {i + 1}
                </span>
                <div>
                  <h2 className="text-[24px] leading-tight">
                    <button type="button" onClick={() => openCase(c.id, 0)} className={title}>
                      <span className="sr-only">{t.cases.caseNo(i + 1)}: </span>
                      {tx.title}
                    </button>
                  </h2>
                  <p className="mt-1.5 text-[14px] text-ink-3">{tx.subtitle}</p>
                </div>
              </div>
              <div className="max-md:pl-6">
                <p className="text-ink-2">{tx.lesson}</p>
                <p className="mt-1.5 text-[14px] text-ink-3">{t.cases.steps(c.steps.length)}</p>
              </div>
              <div className="max-md:pl-6">
                <CaseRecord record={c.record} />
              </div>
            </li>
          );
        })}
        <li className={row}>
          <h2 className="pl-6 text-[24px] leading-tight">
            <button type="button" onClick={() => useStore.getState().setMode('explore')} className={title}>
              {t.cases.ownTitle}
            </button>
          </h2>
          <p className="text-ink-2 max-md:pl-6 md:col-span-2">{t.cases.ownBody}</p>
        </li>
      </ol>
    </div>
  );
}

export default function CaseFilesView() {
  const t = useT();
  const { caseId, caseStep, ensurePoint } = useStore();
  const def = CASES.find((c) => c.id === caseId);
  const step = def ? Math.min(caseStep, def.steps.length - 1) : 0;
  const scene = def?.steps[step];

  useEffect(() => {
    if (!def) return;
    for (const id of def.places) void ensurePoint(placeRef(id));
  }, [def, ensurePoint]);

  useEffect(() => {
    if (scene) applyScene(scene);
  }, [scene]);

  useEffect(
    () => () => {
      useStore.setState({ scanOpen: false, mapRegion: null });
    },
    [],
  );

  useHighlight(scene?.highlight, `${caseId}-${step}`);

  if (!def || !scene) return <CaseList />;
  const imageSet = scene.kind === 'time-machine' ? CASE_IMAGES.find((c) => c.id === scene.imageSet) : undefined;
  return (
    <div className="pb-[48vh] sm:pb-40">
      {scene.kind === 'explore' && <ExploreView />}
      {scene.kind === 'compare' && <CompareView />}
      {scene.kind === 'time-machine' && imageSet && (
        <div className="mx-auto max-w-5xl px-3 pt-1 sm:px-5">
          <h1 className="mb-5 text-[34px] leading-[1.08] sm:text-[46px]">{t.timeMachine.title}</h1>
          <TimeMachine bbox={imageSet.bbox} dates={imageSet.dates} caseId={imageSet.id} />
        </div>
      )}
      <TourCard def={def} step={step} side={scene.highlight === 'map' || scene.highlight === 'time-machine' ? 'right' : 'left'} />
    </div>
  );
}

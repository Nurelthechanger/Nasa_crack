import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSeen } from '../../lib/useInView';
import { coarsePointer, saveData } from '../../lib/device';
import { useT } from '../../content/i18n';
import { PRESETS } from '../../content/places';
import { ErrorBoundary } from '../../components/ErrorBoundary';
import { Icon } from '../../components/Icon';
import { LoadFailed } from '../../components/LoadFailed';
import { Menu } from '../../components/Menu';
import { ProvenanceChip } from '../../components/ProvenanceChip';
import { fmtLatLon } from '../../lib/format';
import { pointKey, usePlaceData, usePointEntry, useStore } from '../../state/store';
import type { PlaceRef } from '../../state/url';
import type { Loaded, PointDataset } from '../../data/types';
import { AnalysisPanel, useModel } from '../analysis/AnalysisPanel';
import { StepsCard, type StepTarget } from '../analysis/StepsCard';
import { CATALOG } from '../../data/catalog';
import { boxAround, boxCentre, boxFromCorners, boxLabel, boxRing, REGION_SIZES } from '../region/regionSeries';
import { useRegion } from '../region/useRegion';
import { VariableCard } from '../analysis/VariableCard';
import { VariablePicker } from '../analysis/VariablePicker';
import { PlacePicker } from './PlacePicker';
import type { BaseLayer, ImageryStatus, MapOverlay } from '../map/GlobeMap';
import { DETAIL_LAYER } from '../../data/gibs';
import { SEARCH_DAYS } from '../map/sharpImagery';

const GlobeMap = lazy(() => import('../map/GlobeMap'));
const Sherlock = lazy(() => import('../sherlock/Sherlock'));
const EvidenceBoard = lazy(() => import('../scan/EvidenceBoard'));
const TrendMapPanel = lazy(() => import('../trend-map/TrendMapPanel'));
const TimeMachineModal = lazy(() => import('../time-machine/TimeMachineModal'));
const SiteScorePanel = lazy(() => import('../site-score/SiteScorePanel'));
const UploadModal = lazy(() => import('../upload/UploadModal'));

export function placeLabel(p: PlaceRef): string {
  if (p.name) return p.name;
  const preset = PRESETS.find((x) => Math.abs(x.lat - p.lat) < 1e-3 && Math.abs(x.lon - p.lon) < 1e-3);
  return preset?.name ?? fmtLatLon(p.lat, p.lon);
}

export function LoadingState({ text }: { text: string }) {
  const t = useT();
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setSlow(true), 8000);
    return () => window.clearTimeout(timer);
  }, []);
  return (
    <div className="space-y-4" aria-busy="true" aria-live="polite">
      <p className="text-ink-2">
        {text} {slow && t.explore.loadingSlow}
      </p>
      <div className="skeleton h-28" />
      <div className="skeleton h-[380px]" />
      <div className="skeleton h-48" />
    </div>
  );
}

export function ErrorState({ message, onRetry }: { message?: string; onRetry: () => void }) {
  const t = useT();
  const setPlace = useStore((s) => s.setPlace);
  return (
    <div role="alert" className="panel border-[color-mix(in_srgb,var(--stamp-sug)_50%,transparent)] p-5">
      <h3 className="flex items-center gap-2 text-lg font-semibold">
        <Icon name="warning" className="text-stamp-sug" /> {t.explore.errorTitle}
      </h3>
      <p className="mt-1 text-ink-2">{t.explore.errorBody}</p>
      {message && <p className="num mt-2 text-[12px] text-ink-3">{message}</p>}
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" onClick={onRetry} className="rounded-md bg-accent px-3 py-1.5 text-accent-ink">
          {t.common.retry}
        </button>
        {PRESETS.slice(0, 4).map((p) => (
          <button key={p.id} type="button" onClick={() => setPlace({ lat: p.lat, lon: p.lon, name: p.name })} className="rounded-md border border-line px-3 py-1.5 text-ink-2 hover:text-ink-1">
            {p.name}
          </button>
        ))}
      </div>
    </div>
  );
}

/** Scroll to a control and flash it, so "Change" in a step visibly lands somewhere. */
function goTo(selector: string, focus?: string) {
  const el = document.querySelector(selector);
  if (!el) return;
  const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  el.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'center' });
  el.classList.add('tour-highlight');
  window.setTimeout(() => el.classList.remove('tour-highlight'), 1600);
  if (focus) window.setTimeout(() => (document.querySelector(focus) as HTMLElement | null)?.focus({ preventScroll: true }), 400);
}

const STEP_TARGET: Record<StepTarget, [string, string?]> = {
  variable: ['#variable-picker'],
  region: ['#region-controls'],
  period: ['[data-tour="period"]', '#from-year'],
  chart: ['[data-tour="chart"]'],
  verdict: ['[data-tour="verdict"]'],
};

/** The five steps for the current variable, region and period, shown before the controls. */
function ExploreSteps({ loaded, where }: { loaded: Loaded<PointDataset>; where: { title: string; sub: string } }) {
  const { varCode, period, basis, anomalies } = useStore();
  const m = useModel(loaded, varCode, period, basis, anomalies);
  if (!m) return null;
  return <StepsCard m={m} code={varCode} where={where} onGo={(target) => goTo(...STEP_TARGET[target])} />;
}

/** Holds the answer card's place while the data are on the way, so nothing jumps. */
function AnswerSkeleton() {
  return <div className="skeleton answer-reserve" aria-hidden="true" />;
}

/**
 * The map library is the heaviest thing on the page: it is requested once the
 * panel is near the screen and the browser is idle. With "save data" on, it
 * waits for a click instead.
 */
function DeferredMap({ children, onFail }: { children: React.ReactNode; onFail: () => void }) {
  const t = useT();
  const box = useRef<HTMLDivElement>(null);
  const seen = useSeen(box, '120px');
  const [asked, setAsked] = useState(false);
  const [frugal] = useState(saveData);
  const poster = <div className="globe-poster" aria-hidden="true" />;
  return (
    <div ref={box} className="absolute inset-0">
      {seen && (!frugal || asked) ? (
        <ErrorBoundary
          onError={onFail}
          fallback={(e) => {
            const noGl = /webgl/i.test(e.message);
            return <LoadFailed className="h-full" message={noGl ? t.errors.globeWebgl : undefined} reload={!noGl} />;
          }}
        >
          <Suspense fallback={poster}>{children}</Suspense>
        </ErrorBoundary>
      ) : (
        <>
          {poster}
          {frugal && (
            <button type="button" className="btn-tool absolute left-1/2 top-1/2 z-10 -translate-x-1/2 -translate-y-1/2" onClick={() => setAsked(true)}>
              {t.explore.showGlobe}
            </button>
          )}
        </>
      )}
    </div>
  );
}

/** Step 2 of the challenge: analyse one grid cell or the area average of a box. */
function RegionControls({ summary, notes, drawing, onDraw }: { summary: string; notes: string[]; drawing: boolean; onDraw: () => void }) {
  const t = useT();
  const { regionBox, setRegionBox, place } = useStore();
  const seg = (on: boolean) => `px-2.5 py-1 ${on ? 'bg-surface-3 text-ink-1' : 'text-ink-3 hover:text-ink-1'}`;
  const isSize = (deg: number) => !!regionBox && Math.abs(regionBox.latMax - regionBox.latMin - deg) < 0.011 && Math.abs(regionBox.lonMax - regionBox.lonMin - deg) < 0.011;
  return (
    <div className="mb-3 scroll-mt-24 border-b border-line pb-3" id="region-controls" data-tour="region">
      <div className="flex flex-wrap items-center gap-2">
        <span className="eyebrow">{t.region.scope}</span>
        <div className="inline-flex overflow-hidden rounded-md border border-line text-[13px]" role="radiogroup" aria-label={t.region.scope}>
          <button type="button" role="radio" aria-checked={!regionBox} title={t.region.pointHelp} className={seg(!regionBox)} onClick={() => setRegionBox(null)}>
            {t.region.point}
          </button>
          <button type="button" role="radio" aria-checked={!!regionBox} title={t.region.areaHelp} className={seg(!!regionBox)} onClick={() => !regionBox && setRegionBox(true)}>
            {t.region.area}
          </button>
        </div>
        {regionBox && (
          <button type="button" onClick={onDraw} aria-pressed={drawing} className="btn-tool ml-auto !py-1">
            <Icon name="pin" size={14} /> {drawing ? t.region.cancelDraw : t.region.draw}
          </button>
        )}
      </div>
      {regionBox && (
        <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[12px]">
          <span className="text-ink-3">{t.region.size}</span>
          {REGION_SIZES.map((deg) => (
            <button
              key={deg}
              type="button"
              aria-pressed={isSize(deg)}
              onClick={() => setRegionBox(boxAround(place.lat, place.lon, deg))}
              className={`num rounded-full border px-2.5 py-0.5 ${isSize(deg) ? 'border-accent text-ink-1' : 'border-line text-ink-2 hover:border-line-strong hover:text-ink-1'}`}
            >
              {t.region.sizeChip(deg)}
            </button>
          ))}
          <p className="w-full pt-0.5 text-ink-2" data-testid="region-summary">
            {summary}
          </p>
          {notes.map((n) => (
            <p key={n} className="flex w-full gap-1.5 text-ink-3">
              <Icon name="info" size={14} className="mt-px shrink-0" /> {n}
            </p>
          ))}
        </div>
      )}
    </div>
  );
}

/** One-line caption saying what imagery the map shows right now (source, date, resolution). */
function ImageryNote({ base, status }: { base: BaseLayer; status: ImageryStatus | null }) {
  const t = useT();
  const im = t.explore.imagery;
  let text = '';
  if (base === 'relief') text = im.relief;
  // before the map has reported, say what it is about to show (painted early, so it does not wait for the library)
  else if (!status || status.state === 'zoom-in') text = base === 'detail' ? im.zoomInDetail : im.zoomIn;
  else if (status?.state === 'detail') text = im.detail(DETAIL_LAYER.year);
  else if (status?.state === 'searching') text = im.searching;
  else if (status?.state === 'none') text = im.none(SEARCH_DAYS);
  else if (status?.state === 'error') text = base === 'detail' ? im.detailError : im.error;
  else if (status?.state === 'ok' && status.picks?.length) {
    const [a, b] = status.picks.map((p) => `${im.sensor[p.sensor] ?? p.sensor} · ${t.common.day(p.date)}`);
    text = im.ok(a, b);
  }
  if (!text) return null;
  return (
    <p className="pointer-events-none max-w-full rounded-md bg-[color-mix(in_srgb,var(--surface-1)_90%,transparent)] px-2 py-1 text-[11px] leading-snug text-ink-2" aria-live="polite" data-testid="imagery-note">
      {status?.state === 'searching' && base === 'recent' && <span className="mr-1.5 inline-block h-2 w-2 animate-pulse rounded-full bg-accent align-middle" aria-hidden="true" />}
      {text}
    </p>
  );
}

export function ExploreView() {
  const t = useT();
  const { place, setPlace, varCode, setVar, sherlockOpen, setSherlockOpen, scanOpen, setScanOpen, mapRegion, setMapRegion, ensurePoint, siteType, setSiteType, siteRing, siteClosed, siteDrawing, setSiteRing, setSiteDrawing, regionBox } = useStore();
  // region drawing: null = not drawing; first = the corner already clicked
  const [regionDraw, setRegionDraw] = useState<{ first?: [number, number] } | null>(null);
  const [regionLimited, setRegionLimited] = useState(false);
  const region = useRegion(regionBox, varCode);
  const drawingRegion = !!regionDraw && !(siteType && siteDrawing);
  const mapShape = useMemo(() => {
    if (siteType) return siteRing.length ? { ring: siteRing, closed: siteClosed } : null;
    if (regionDraw) return regionDraw.first ? { ring: [regionDraw.first], closed: false } : null;
    return regionBox ? { ring: boxRing(regionBox), closed: true } : null;
  }, [siteType, siteRing, siteClosed, regionDraw, regionBox]);
  const entry = usePointEntry(place);
  const [baseLayer, setBaseLayer] = useState<BaseLayer>('detail');
  const [imagery, setImagery] = useState<ImageryStatus | null>(null);
  const [mapFailed, setMapFailed] = useState(false);
  const [tmOpen, setTmOpen] = useState(false);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [overlay, setOverlay] = useState<{ overlay: MapOverlay | null; onCell?: (i: number) => void }>({ overlay: null });
  const name = placeLabel(place);
  const handleOverlay = useCallback((o: MapOverlay | null, onCell?: (i: number) => void) => setOverlay({ overlay: o, onCell }), []);

  usePlaceData(place);
  const markers = useMemo(() => [{ lat: place.lat, lon: place.lon, color: '#ffb547', label: name }], [place.lat, place.lon, name]);
  const loaded = entry?.loaded;
  const d = loaded?.data;
  // what the analysis runs on: the grid cell at the pin, or the area mean of the region
  const active = regionBox ? region.loaded : loaded;
  const regionSummary = regionBox ? (region.mean ? t.region.summary(boxLabel(regionBox), region.mean.cells) : t.region.summaryLoading(boxLabel(regionBox))) : '';
  const regionNotes = regionBox ? [...(regionLimited ? [t.region.limited] : []), ...(region.mean?.nearestOnly ? [t.region.nearestOnly] : [])] : [];
  const where = regionBox
    ? { title: t.region.title(name), sub: regionSummary }
    : { title: name, sub: t.steps.pointSub(fmtLatLon(place.lat, place.lon), CATALOG[varCode].source === 'srb-ceres' ? 110 : 50) };

  return (
    <div className="explore-grid mx-auto w-full max-w-[1560px] px-3 pb-10 sm:px-5">
      <header className="explore-head flex min-w-0 scroll-mt-20 items-center justify-between gap-3" id="analysis" tabIndex={-1}>
        <div className="min-w-0">
          <h1 className="line-clamp-2 break-words text-[28px] font-bold leading-[1.1] sm:text-[36px]">{where.title}</h1>
          <p className="num mt-1 flex min-h-[20px] flex-wrap items-center gap-x-2 gap-y-1 text-[12px] text-ink-3">
            <span>
              {regionBox ? regionSummary : d ? t.explore.gridNote(fmtLatLon(place.lat, place.lon), d.elevation !== null ? `${Math.round(d.elevation)} m` : '—') : fmtLatLon(place.lat, place.lon)}
            </span>
            {active && <ProvenanceChip loaded={active} />}
          </p>
        </div>
        <button type="button" onClick={() => setSherlockOpen(true)} className="btn-primary shrink-0" data-tour="sherlock-button" title={t.sherlock.buttonHint}>
          <Icon name="search" size={20} />
          <span className="text-left leading-tight">
            <span className="block text-[15px] font-semibold">{t.sherlock.button}</span>
            <span className="hidden text-[11px] font-normal opacity-80 sm:block">{t.sherlock.buttonSub}</span>
          </span>
        </button>
      </header>

      <div className="explore-answer min-w-0 space-y-3">
        {active ? <ExploreSteps loaded={active} where={where} /> : (regionBox ? region.status !== 'error' : entry?.status !== 'error') && <AnswerSkeleton />}
        {regionBox && region.status === 'ready' && (
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] text-ink-2">
            <Icon name="info" size={15} className="shrink-0 text-accent" />
            {t.region.spread}
            {!mapRegion && (
              <button type="button" className="text-accent hover:underline" onClick={() => setMapRegion('here')}>
                {t.region.openTrendMap} →
              </button>
            )}
          </p>
        )}
      </div>

      {/* globe + place */}
      <div className="explore-side flex min-w-0 flex-col gap-4">
        <div className="panel relative h-[44vh] min-h-[300px] overflow-hidden sm:h-[50vh] lg:h-auto lg:min-h-[280px] lg:flex-1" data-tour="map">
          <DeferredMap onFail={() => setMapFailed(true)}>
            <GlobeMap
              center={place}
              markers={markers}
              onPick={(lat, lon) => setPlace({ lat: Math.round(lat * 100) / 100, lon: Math.round(lon * 100) / 100 })}
              overlay={overlay.overlay}
              onCellClick={overlay.onCell}
              baseLayer={baseLayer}
              onImagery={setImagery}
              ariaLabel={t.explore.clickMap}
              flyKey={pointKey(place)}
              shape={mapShape}
              drawing={(!!siteType && siteDrawing) || drawingRegion}
              onDrawClick={(lat, lon) => {
                if (!drawingRegion) {
                  setSiteRing([...siteRing, [Math.round(lon * 1e4) / 1e4, Math.round(lat * 1e4) / 1e4]], false);
                } else if (!regionDraw?.first) {
                  setRegionDraw({ first: [lon, lat] });
                } else {
                  const { box, limited } = boxFromCorners({ lat: regionDraw.first[1], lon: regionDraw.first[0] }, { lat, lon });
                  setRegionLimited(limited);
                  setRegionDraw(null);
                  // the pin moves to the middle of the drawn region
                  useStore.setState({ place: boxCentre(box), regionBox: box, scanOpen: false });
                }
              }}
              onDrawFinish={() => {
                setSiteRing(siteRing, true);
                setSiteDrawing(false);
              }}
            />
          </DeferredMap>
          {!mapFailed && (
            <>
              <div className="pointer-events-none absolute left-3 top-3 max-w-[70%] rounded-lg bg-[color-mix(in_srgb,var(--surface-1)_90%,transparent)] px-3 py-1.5 text-[12px] text-ink-2" aria-live="polite">
                {drawingRegion ? t.region.drawHint(regionDraw?.first ? 2 : 1) : coarsePointer() ? t.explore.tapMap : t.explore.clickMap}
              </div>
              <div className="pointer-events-none absolute bottom-3 left-3 right-14 flex flex-col items-start gap-1.5">
                <ImageryNote base={baseLayer} status={imagery} />
                <div className="pointer-events-auto flex overflow-hidden rounded-md border border-line bg-surface-1 text-[11px] sm:text-[12px]" role="radiogroup" aria-label={t.explore.mapLayer}>
                  {(['detail', 'recent', 'relief'] as const).map((l) => (
                    <button
                      key={l}
                      type="button"
                      role="radio"
                      aria-checked={baseLayer === l}
                      onClick={() => setBaseLayer(l)}
                      title={t.explore.layerHelp[l]}
                      className={`whitespace-nowrap px-2 py-1.5 sm:px-2.5 ${baseLayer === l ? 'bg-surface-3 text-ink-1' : 'text-ink-3 hover:text-ink-1'}`}
                    >
                      {t.explore.layerName[l]}
                    </button>
                  ))}
                </div>
              </div>
            </>
          )}
        </div>
        <div className="panel p-3.5">
          <RegionControls
            summary={regionSummary}
            notes={regionNotes}
            drawing={drawingRegion}
            onDraw={() => {
              setSiteDrawing(false);
              setRegionDraw(regionDraw ? null : {});
            }}
          />
          <PlacePicker key={pointKey(place)} value={place} onPick={setPlace} />
        </div>
      </div>

      <div className="explore-main min-w-0 space-y-4">
        <div className="flex flex-wrap gap-2" role="group" aria-label={t.explore.tools}>
          <button type="button" disabled={!loaded || !!regionBox} onClick={() => setScanOpen(true)} className="btn-tool" data-tour="scan-button" title={regionBox ? t.region.scanOff : t.explore.scanHint}>
            <Icon name="scan" size={15} /> {t.explore.scanButton}
          </button>
          <button type="button" onClick={() => setMapRegion(mapRegion ? null : 'here')} aria-pressed={!!mapRegion} className="btn-tool" data-tour="trendmap-button">
            <Icon name="map" size={15} /> {t.trendMap.button}
          </button>
          <Menu
            label={t.explore.moreTools}
            items={[
              { key: 'tm', label: t.timeMachine.button, icon: 'image', onSelect: () => setTmOpen(true) },
              { key: 'site', label: t.site.button, icon: 'pin', active: !!siteType, onSelect: () => setSiteType(siteType ? null : 'hospital') },
              { key: 'upload', label: t.upload.button, icon: 'upload', onSelect: () => setUploadOpen(true) },
            ]}
          />
        </div>
        {siteType && (
          <Suspense fallback={<div className="skeleton h-40" />}>
            <SiteScorePanel />
          </Suspense>
        )}
        {mapRegion && (
          <Suspense fallback={<div className="skeleton h-40" />}>
            <TrendMapPanel onOverlay={handleOverlay} />
          </Suspense>
        )}
      
        <section className="panel scroll-mt-20 p-4" aria-label={t.explore.variableHeading} id="variable-picker">
          <VariablePicker value={varCode} onChange={setVar} />
          <div className="mt-3 border-t border-line pt-3">
            <VariableCard key={varCode} code={varCode} />
          </div>
        </section>

        {!regionBox && entry?.status === 'error' && !loaded && <ErrorState message={entry.error} onRetry={() => void ensurePoint(place, { force: true })} />}
        {!regionBox && (!entry || (entry.status === 'loading' && !loaded)) && <LoadingState text={t.explore.loadingPlace} />}
        {regionBox && region.status === 'error' && (
          <div role="alert" className="panel border-[color-mix(in_srgb,var(--stamp-sug)_50%,transparent)] p-5">
            <h3 className="flex items-center gap-2 text-lg font-semibold">
              <Icon name="warning" className="text-stamp-sug" /> {t.region.errorTitle}
            </h3>
            <p className="mt-1 text-ink-2">{t.region.errorBody}</p>
            {region.error && <p className="num mt-2 text-[12px] text-ink-3">{region.error}</p>}
            <div className="mt-3 flex flex-wrap gap-2">
              <button type="button" onClick={region.retry} className="rounded-md bg-accent px-3 py-1.5 text-accent-ink">
                {t.common.retry}
              </button>
              <button type="button" onClick={() => useStore.getState().setRegionBox(null)} className="rounded-md border border-line px-3 py-1.5 text-ink-2 hover:text-ink-1">
                {t.region.point}
              </button>
            </div>
          </div>
        )}
        {regionBox && !active && region.status !== 'error' && <LoadingState text={t.region.loading} />}
        {active && <AnalysisPanel loaded={active} placeName={where.title} exportPlace={regionBox && region.mean ? t.region.csvPlace(boxLabel(regionBox), region.mean.cells) : undefined} />}
      </div>

      {sherlockOpen && (
        <Suspense fallback={null}>
          <Sherlock onClose={() => setSherlockOpen(false)} />
        </Suspense>
      )}
      {uploadOpen && (
        <Suspense fallback={null}>
          <UploadModal onClose={() => setUploadOpen(false)} />
        </Suspense>
      )}
      {tmOpen && (
        <Suspense fallback={null}>
          <TimeMachineModal place={place} name={name} onClose={() => setTmOpen(false)} />
        </Suspense>
      )}
      {scanOpen && loaded && (
        <Suspense fallback={null}>
          <EvidenceBoard loaded={loaded} placeName={name} onClose={() => setScanOpen(false)} />
        </Suspense>
      )}
    </div>
  );
}

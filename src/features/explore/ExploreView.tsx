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
import { Intro } from './Intro';
import { PlaceSearch, QuickPicks } from './PlacePicker';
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

/** Stands where the answer will be, as tall as the answer, and says what it is waiting for. */
function LoadingAnswer({ text }: { text: string }) {
  const t = useT();
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setSlow(true), 8000);
    return () => window.clearTimeout(timer);
  }, []);
  return (
    <div className="answer-reserve flex flex-col gap-4" aria-busy="true" aria-live="polite">
      <p className="text-ink-2">
        {text} {slow && t.explore.loadingSlow}
      </p>
      <div className="skeleton flex-1" />
    </div>
  );
}

/** No answer, why, and the ways on. */
function Failed({ title, body, reason, children }: { title: string; body: string; reason?: string; children: React.ReactNode }) {
  return (
    <div role="alert">
      <h2 className="flex items-center gap-2.5 text-[22px]">
        <Icon name="warning" className="shrink-0 text-warn" /> {title}
      </h2>
      <p className="mt-1.5 max-w-[65ch] text-ink-2">{body}</p>
      {reason && <p className="mt-1.5 text-[13px] text-ink-3">{reason}</p>}
      <div className="mt-4 flex flex-wrap gap-2">{children}</div>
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
function ExploreSteps({ loaded, where, isRegion }: { loaded: Loaded<PointDataset>; where: { title: string; sub: string }; isRegion: boolean }) {
  const { varCode, period, basis, anomalies } = useStore();
  const m = useModel(loaded, varCode, period, basis, anomalies);
  if (!m) return null;
  return <StepsCard m={m} code={varCode} where={where} isRegion={isRegion} onGo={(target) => goTo(...STEP_TARGET[target])} />;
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
            <button type="button" className="btn on-map absolute left-1/2 top-1/2 z-10 -translate-x-1/2 -translate-y-1/2" onClick={() => setAsked(true)}>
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
  const isSize = (deg: number) => !!regionBox && Math.abs(regionBox.latMax - regionBox.latMin - deg) < 0.011 && Math.abs(regionBox.lonMax - regionBox.lonMin - deg) < 0.011;
  return (
    <div className="scroll-mt-24 space-y-2" id="region-controls" data-tour="region">
      <div className="flex flex-wrap items-center gap-2">
        <div className="segments on-page" role="radiogroup" aria-label={t.region.scope}>
          <button type="button" role="radio" aria-checked={!regionBox} title={t.region.pointHelp} className="segment" onClick={() => setRegionBox(null)}>
            <Icon name="pin" size={17} />
            {t.region.point}
          </button>
          <button type="button" role="radio" aria-checked={!!regionBox} title={t.region.areaHelp} className="segment" onClick={() => !regionBox && setRegionBox(true)}>
            <Icon name="region" size={17} />
            {t.region.area}
          </button>
        </div>
        {regionBox && (
          <>
            <span className="sr-only">{t.region.size}</span>
            {REGION_SIZES.map((deg) => (
              <button key={deg} type="button" aria-pressed={isSize(deg)} onClick={() => setRegionBox(boxAround(place.lat, place.lon, deg))} className="choice">
                {t.region.sizeChip(deg)}
              </button>
            ))}
            <button type="button" onClick={onDraw} aria-pressed={drawing} className="choice">
              {drawing ? t.region.cancelDraw : t.region.draw}
            </button>
          </>
        )}
      </div>
      {regionBox && (
        <>
          <p className="text-[13px] text-ink-2" data-testid="region-summary">
            {summary}
          </p>
          {notes.map((n) => (
            <p key={n} className="text-[13px] text-ink-3">
              {n}
            </p>
          ))}
        </>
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
    const [a, b] = status.picks.map((p) => `${im.sensor[p.sensor] ?? p.sensor}, ${t.common.day(p.date)}`);
    text = im.ok(a, b);
  }
  if (!text) return null;
  return (
    <p className="on-map pointer-events-none max-w-full px-3 py-1.5 text-[12px] leading-snug" aria-live="polite" data-testid="imagery-note">
      {text}
    </p>
  );
}

export function ExploreView() {
  const t = useT();
  const { place, setPlace, varCode, setVar, sherlockOpen, setSherlockOpen, scanOpen, setScanOpen, mapRegion, setMapRegion, ensurePoint, siteType, setSiteType, siteRing, siteClosed, siteDrawing, setSiteRing, setSiteDrawing, regionBox, mode, setMode } = useStore();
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
  const coords = fmtLatLon(place.lat, place.lon);
  const handleOverlay = useCallback((o: MapOverlay | null, onCell?: (i: number) => void) => setOverlay({ overlay: o, onCell }), []);

  usePlaceData(place);
  const markers = useMemo(() => [{ lat: place.lat, lon: place.lon, label: name }], [place.lat, place.lon, name]);
  const loaded = entry?.loaded;
  const d = loaded?.data;
  // what the analysis runs on: the grid cell at the pin, or the area mean of the region
  const active = regionBox ? region.loaded : loaded;
  const regionSummary = regionBox ? (region.mean ? t.region.summary(boxLabel(regionBox), region.mean.cells) : t.region.summaryLoading(boxLabel(regionBox))) : '';
  const regionNotes = regionBox ? [...(regionLimited ? [t.region.limited] : []), ...(region.mean?.nearestOnly ? [t.region.nearestOnly] : [])] : [];
  const where = regionBox
    ? { title: t.region.title(name), sub: region.mean ? t.region.cells(region.mean.cells) : regionSummary }
    : { title: name, sub: t.steps.pointSub(CATALOG[varCode].source === 'srb-ceres' ? 110 : 50) };

  return (
    <div className="explore-grid mx-auto w-full max-w-[1560px] px-3 pb-10 sm:px-5">
      {mode === 'explore' && <Intro onFind={() => goTo('[data-tour="place-picker"]', '[data-tour="place-picker"] input')} onExample={() => setMode('cases')} />}

      {/* globe + place */}
      <div className="explore-side min-w-0">
        <PlaceSearch key={`q-${pointKey(place)}`} onPick={setPlace} className="explore-search" tour />
        <div className="globe" data-tour="map">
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
              <p className="on-map pointer-events-none absolute left-3 top-3 max-w-[calc(100%-5.5rem)] px-3 py-2 text-[14px] leading-snug" aria-live="polite">
                {drawingRegion ? t.region.drawHint(regionDraw?.first ? 2 : 1) : coarsePointer() ? t.explore.tapMap : t.explore.clickMap}
              </p>
              <div className="pointer-events-none absolute bottom-3 left-3 right-14 flex flex-col items-start gap-1.5">
                <ImageryNote base={baseLayer} status={imagery} />
                <div className="on-map segments pointer-events-auto" role="radiogroup" aria-label={t.explore.mapLayer}>
                  {(['detail', 'recent', 'relief'] as const).map((l) => (
                    <button key={l} type="button" role="radio" aria-checked={baseLayer === l} onClick={() => setBaseLayer(l)} title={t.explore.layerHelp[l]} className="segment max-sm:!px-2.5 max-sm:!text-[13px]">
                      {t.explore.layerName[l]}
                    </button>
                  ))}
                </div>
              </div>
            </>
          )}
        </div>
        <div className="explore-places on-page space-y-3">
          <QuickPicks key={pointKey(place)} value={place} onPick={setPlace} />
          <RegionControls
            summary={regionSummary}
            notes={regionNotes}
            drawing={drawingRegion}
            onDraw={() => {
              setSiteDrawing(false);
              setRegionDraw(regionDraw ? null : {});
            }}
          />
        </div>
      </div>

      <div className="explore-head section min-w-0 scroll-mt-20" id="analysis" tabIndex={-1}>
        <header>
        <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-3 sm:flex-nowrap">
          <h1 className="-mb-2 line-clamp-3 min-w-0 break-words pb-2 display text-[38px] leading-[1.05] sm:text-[52px]">{where.title}</h1>
          <button type="button" onClick={() => setSherlockOpen(true)} className="btn-primary shrink-0 sm:mt-2 sm:min-h-12" data-tour="sherlock-button" title={t.sherlock.buttonHint}>
            <Icon name="report" size={20} />
            <span className="flex gap-x-1.5 max-sm:flex-col max-sm:items-start">
              {t.sherlock.button}
              <span className="hidden font-normal opacity-80 sm:inline">{t.sherlock.buttonSub}</span>
              <span className="text-[12px] font-normal leading-tight opacity-80 sm:hidden">{t.sherlock.buttonSubShort}</span>
            </span>
          </button>
        </div>
        <p className="mt-2 flex min-h-[21px] flex-wrap items-center gap-x-4 gap-y-1 text-[14px] text-ink-3">
          <span>{regionBox ? regionSummary : d ? t.explore.gridNote(name === coords ? '' : coords, d.elevation !== null ? `${Math.round(d.elevation)} m` : t.common.unknown) : name === coords ? '' : coords}</span>
          {active && <ProvenanceChip loaded={active} />}
        </p>
      </header>

      <div className="mt-5 min-w-0 space-y-4">
        {active ? (
          <ExploreSteps loaded={active} where={where} isRegion={!!regionBox} />
        ) : regionBox ? (
          region.status === 'error' ? (
            <Failed title={t.region.errorTitle} body={t.region.errorBody} reason={region.error}>
              <button type="button" onClick={region.retry} className="btn-primary">
                {t.common.retry}
              </button>
              <button type="button" onClick={() => useStore.getState().setRegionBox(null)} className="btn">
                {t.region.point}
              </button>
            </Failed>
          ) : (
            <LoadingAnswer key="region" text={t.region.loading} />
          )
        ) : entry?.status === 'error' ? (
          <Failed title={t.explore.errorTitle} body={t.explore.errorBody} reason={entry.error}>
            <button type="button" onClick={() => void ensurePoint(place, { force: true })} className="btn-primary">
              {t.common.retry}
            </button>
            {PRESETS.slice(0, 4).map((p) => (
              <button key={p.id} type="button" onClick={() => setPlace({ lat: p.lat, lon: p.lon, name: p.name })} className="btn">
                {p.name}
              </button>
            ))}
          </Failed>
        ) : (
          <LoadingAnswer key={pointKey(place)} text={t.explore.loadingPlace} />
        )}
        {regionBox && region.status === 'ready' && (
          <p className="text-[14px] text-ink-2">
            {t.region.spread}{' '}
            {!mapRegion && (
              <button type="button" className="link" onClick={() => setMapRegion('here')}>
                {t.region.openTrendMap}
              </button>
            )}
          </p>
        )}
      </div>
      </div>

      <div className="explore-main stack min-w-0">
        <div className="flex flex-wrap gap-2" role="group" aria-label={t.explore.tools}>
          <button type="button" disabled={!loaded || !!regionBox} onClick={() => setScanOpen(true)} className="btn max-sm:w-full" data-tour="scan-button" title={regionBox ? t.region.scanOff : t.explore.scanHint}>
            <Icon name="scan" size={19} />
            {t.explore.scanButton}
            <span className="text-ink-3">{t.explore.scanSub}</span>
          </button>
          <button type="button" onClick={() => setMapRegion(mapRegion ? null : 'here')} aria-pressed={!!mapRegion} className="btn" data-tour="trendmap-button">
            <Icon name="map" size={19} />
            {t.trendMap.button}
          </button>
          <Menu
            label={t.explore.moreTools}
            items={[
              { key: 'tm', icon: 'time', label: t.timeMachine.button, onSelect: () => setTmOpen(true) },
              { key: 'site', icon: 'building', label: t.site.button, active: !!siteType, onSelect: () => setSiteType(siteType ? null : 'hospital') },
              { key: 'upload', icon: 'upload', label: t.upload.button, onSelect: () => setUploadOpen(true) },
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

        <section className="section scroll-mt-20" aria-label={t.explore.variableHeading} id="variable-picker">
          <VariablePicker value={varCode} onChange={setVar} />
          <VariableCard key={varCode} code={varCode} />
        </section>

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

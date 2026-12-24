/**
 * MapLibre globe with NASA GIBS imagery. Lazy-loaded (MapLibre is heavy).
 */
import { useEffect, useRef, useState } from 'react';
import { addProtocol, Map as MlMap, Marker, NavigationControl, setWorkerUrl, type GeoJSONSource, type MapMouseEvent, type RasterTileSource } from 'maplibre-gl';
// Vite bundles MapLibre's module worker and gives us its URL (the default
// relative lookup breaks once the library is pre-bundled).
import maplibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import type { Feature, FeatureCollection } from 'geojson';
import 'maplibre-gl/dist/maplibre-gl.css';

setWorkerUrl(maplibreWorkerUrl);

/**
 * The bundled Blue Marble picture of a tile. Deeper than the bundle goes, the
 * matching piece of its deepest tile, enlarged: a blurred Earth, not a black hole.
 */
async function bundledTile(z: number, row: number, col: number, signal: AbortSignal): Promise<ArrayBuffer | ImageBitmap> {
  const deeper = Math.max(0, z - OFFLINE_TILE_MAX_ZOOM);
  const [y, x] = [row >> deeper, col >> deeper];
  const r = await fetch(dataUrl(`demo/tiles/bm/${z - deeper}/${y}/${x}.jpeg`), { signal });
  if (!r.ok) throw new Error(String(r.status));
  if (!deeper) return r.arrayBuffer();
  const whole = await createImageBitmap(await r.blob());
  const part = whole.width / 2 ** deeper;
  const canvas = new OffscreenCanvas(256, 256);
  canvas.getContext('2d')!.drawImage(whole, (col - (x << deeper)) * part, (row - (y << deeper)) * part, part, part, 0, 0, 256, 256);
  whole.close();
  return canvas.transferToImageBitmap();
}

/**
 * "gibsfb://" = GIBS Blue Marble, network first, falling back to the bundled
 * low-zoom tiles when offline (projector demo without Wi-Fi).
 */
addProtocol('gibsfb', async (params, abort) => {
  const url = params.url.replace('gibsfb://', 'https://');
  try {
    // a silent server counts as offline: the bundled tile is a better answer than a black globe
    const r = await untilSilent((signal) => fetch(url, { signal }), { signal: abort.signal, ms: 8000 });
    if (r.ok) return { data: await r.arrayBuffer() };
    throw new Error(String(r.status));
  } catch (err) {
    const tile = url.match(/\/(\d+)\/(\d+)\/(\d+)\.jpeg$/)?.slice(1).map(Number);
    if (!tile || abort.signal.aborted) throw err;
    return { data: await bundledTile(tile[0], tile[1], tile[2], abort.signal) };
  }
});
import { DETAIL_LABELS, DETAIL_LAYER, GIBS_LAYERS, gibsTileUrl, OFFLINE_TILE_MAX_ZOOM } from '../../data/gibs';
import { HLS_MAX_ZOOM, pickSharpImagery, PROBE_MAX_SPAN, probeBox, SHARP_MIN_ZOOM, tileUrl, type LonLatBox, type Pick } from './sharpImagery';
import { dataUrl } from '../../data/loader';
import { untilSilent } from '../../data/queue';

export interface MapMarker {
  lat: number;
  lon: number;
  label?: string;
}

export interface MapOverlay {
  /** Cell polygons with properties { idx, color, sig } */
  cells: FeatureCollection;
  /** Points for stippling significant cells */
  stipple: FeatureCollection;
  /** [[west, south], [east, north]] to fit the view to. */
  bounds?: [[number, number], [number, number]];
}

/**
 * detail  – Blue Marble, then the 10 m Sentinel-2 cloudless mosaic when zoomed in (default)
 * recent  – Blue Marble, then the clearest recent NASA HLS 30 m image
 * relief  – ASTER shaded relief (30 m)
 */
export type BaseLayer = 'detail' | 'recent' | 'relief';

/** What the zoomed-in imagery is doing (detail and recent modes). */
export interface ImageryStatus {
  state: 'zoom-in' | 'detail' | 'searching' | 'ok' | 'none' | 'error' | 'off';
  picks?: Pick[];
}

/**
 * MapLibre shows 256 px tiles of level L at their native size at map zoom L − 1.
 * So 10 m tiles (level 14) are native at zoom 13 and 30 m tiles (level 12) at
 * zoom 11; one more level is a 2× enlargement, beyond that it only gets blurry.
 */
export const MAX_ZOOM: Record<BaseLayer, number> = { detail: 14, recent: 12, relief: 12 };
/** Zoom from which the 10 m mosaic fades in over Blue Marble (500 m, native up to zoom 7). */
export const DETAIL_MIN_ZOOM = 6;
/** High-DPI screens get tiles one level deeper so imagery is not stretched 2× (128 CSS px per tile). */
const TILE = typeof window !== 'undefined' && window.devicePixelRatio >= 1.5 ? 128 : 256;

export interface GlobeMapProps {
  center: { lat: number; lon: number };
  markers: MapMarker[];
  onPick?: (lat: number, lon: number) => void;
  overlay?: MapOverlay | null;
  onCellClick?: (idx: number) => void;
  baseLayer?: BaseLayer;
  ariaLabel: string;
  /** Changing this key triggers a fly-to. */
  flyKey?: string;
  /** Site-check polygon ([lon, lat] open ring) */
  shape?: { ring: [number, number][]; closed: boolean } | null;
  /** While true, clicks add polygon vertices instead of picking a place. */
  drawing?: boolean;
  onDrawClick?: (lat: number, lon: number) => void;
  /** Click on the first vertex closes the polygon. */
  onDrawFinish?: () => void;
  /** Reports the automatic sharp-imagery state (for an on-map caption). */
  onImagery?: (s: ImageryStatus) => void;
}

const ATTRIBUTION = 'Imagery: <a href="https://earthdata.nasa.gov/gibs" target="_blank" rel="noreferrer">NASA GIBS</a>';

function style(base: BaseLayer): ConstructorParameters<typeof MlMap>[0]['style'] {
  const vis = (on: boolean) => ({ visibility: on ? 'visible' : 'none' }) as const;
  return {
    version: 8,
    projection: { type: 'globe' },
    sources: {
      // Blue Marble (500 m), network first with bundled offline tiles for z ≤ 4
      base: { type: 'raster', tiles: [gibsTileUrl(GIBS_LAYERS.blueMarble).replace('https://', 'gibsfb://')], tileSize: TILE, maxzoom: GIBS_LAYERS.blueMarble.maxZoom, attribution: ATTRIBUTION },
      detail: { type: 'raster', tiles: [DETAIL_LAYER.tiles], tileSize: TILE, maxzoom: DETAIL_LAYER.maxZoom, attribution: DETAIL_LAYER.attribution },
      relief: { type: 'raster', tiles: [gibsTileUrl(GIBS_LAYERS.relief)], tileSize: TILE, maxzoom: GIBS_LAYERS.relief.maxZoom },
      labels: { type: 'raster', tiles: [gibsTileUrl(GIBS_LAYERS.labels)], tileSize: TILE, maxzoom: 9 },
      names: { type: 'raster', tiles: [DETAIL_LABELS.tiles], tileSize: TILE, maxzoom: DETAIL_LABELS.maxZoom, attribution: DETAIL_LABELS.attribution },
    },
    layers: [
      { id: 'bg', type: 'background', paint: { 'background-color': '#000000' } },
      { id: 'base', type: 'raster', source: 'base', paint: { 'raster-saturation': -0.15, 'raster-contrast': 0.05 } },
      { id: 'detail', type: 'raster', source: 'detail', minzoom: DETAIL_MIN_ZOOM, layout: vis(base === 'detail'), paint: { 'raster-opacity': ['interpolate', ['linear'], ['zoom'], DETAIL_MIN_ZOOM, 0, DETAIL_MIN_ZOOM + 1, 1] } },
      { id: 'relief', type: 'raster', source: 'relief', layout: vis(base === 'relief') },
      // NASA labels stop at level 9 (500 m): hand over to the sharp names layer before they blur
      { id: 'labels', type: 'raster', source: 'labels', minzoom: 3, maxzoom: 8.6, paint: { 'raster-opacity': ['interpolate', ['linear'], ['zoom'], 7.5, 0.85, 8.5, 0] } },
      { id: 'names', type: 'raster', source: 'names', minzoom: 7.5, paint: { 'raster-opacity': ['interpolate', ['linear'], ['zoom'], 7.5, 0, 8.5, 0.95] } },
    ],
    sky: { 'atmosphere-blend': ['interpolate', ['linear'], ['zoom'], 0, 1, 5, 1, 7, 0] },
  } as ConstructorParameters<typeof MlMap>[0]['style'];
}

const EMPTY: FeatureCollection = { type: 'FeatureCollection', features: [] };

/**
 * Zoom at which the whole Earth fills the box, seen from above `lat`. MapLibre
 * keeps the ground scale at the centre of the view, so the same zoom draws a
 * bigger Earth nearer the poles.
 */
function wholeEarth({ clientWidth: w, clientHeight: h }: HTMLElement, lat: number) {
  const seen = 0.46 * Math.min(w, h);
  // the camera stands 1.5 box heights above the ground, so a ball of radius R looks like d·R / √(d² + 2dR)
  const d = 1.5 * h;
  const radius = (seen * (seen + Math.hypot(seen, d))) / d;
  return Math.log2((2 * Math.PI * radius * Math.max(0.05, Math.cos((lat * Math.PI) / 180))) / 512);
}

function shapeFeatures(shape: GlobeMapProps['shape']): FeatureCollection {
  const ring = shape?.ring ?? [];
  const feats: Feature[] = ring.map((c, i) => ({ type: 'Feature', properties: { first: i === 0 && !shape?.closed }, geometry: { type: 'Point', coordinates: c } }));
  if (shape?.closed && ring.length >= 3) feats.unshift({ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [[...ring, ring[0]]] } });
  else if (ring.length >= 2) feats.unshift({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: ring } });
  return { type: 'FeatureCollection', features: feats };
}

export default function GlobeMap({ center, markers, onPick, overlay, onCellClick, baseLayer = 'detail', ariaLabel, flyKey, shape, drawing = false, onDrawClick, onDrawFinish, onImagery }: GlobeMapProps) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<MlMap | null>(null);
  const markerObjs = useRef<Marker[]>([]);
  const [ready, setReady] = useState(false);
  const fittedShape = useRef('');
  const cb = useRef({ center, onPick, onCellClick, onDrawClick, onDrawFinish, drawing, shape, onImagery });
  cb.current = { center, onPick, onCellClick, onDrawClick, onDrawFinish, drawing, shape, onImagery };

  // create map once
  useEffect(() => {
    if (!el.current) return;
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const m = new MlMap({
      container: el.current,
      style: style(baseLayer),
      attributionControl: { compact: true },
      fadeDuration: reduce ? 0 : 300,
      maxZoom: MAX_ZOOM[baseLayer],
    });
    m.addControl(new NavigationControl({ showCompass: false }), 'top-right');
    // start with the credits folded into the (i) button: the on-map imagery note names the source
    m.once('load', () => {
      const a = el.current?.querySelector('.maplibregl-ctrl-attrib');
      a?.classList.remove('maplibregl-compact-show');
      a?.removeAttribute('open');
    });
    // the first view is set here and not in the options: until the style has loaded the map is flat,
    // and a flat map refuses to stand above Svalbard with the whole Earth in view
    m.once('style.load', () => {
      const { lat, lon } = cb.current.center;
      m.jumpTo({ center: [lon, lat], zoom: wholeEarth(m.getContainer(), lat) });
      m.addSource('cells', { type: 'geojson', data: EMPTY });
      m.addSource('stipple', { type: 'geojson', data: EMPTY });
      // the climate cells are ~50 km: let the sharp imagery show through when zoomed in
      m.addLayer({ id: 'cells-fill', type: 'fill', source: 'cells', paint: { 'fill-color': ['get', 'color'], 'fill-opacity': ['interpolate', ['linear'], ['zoom'], 4, 0.78, 9, 0.38] } });
      m.addLayer({ id: 'cells-line', type: 'line', source: 'cells', paint: { 'line-color': 'rgba(0,0,0,0.25)', 'line-width': 0.4 } });
      m.addLayer({
        id: 'stipple',
        type: 'circle',
        source: 'stipple',
        paint: {
          'circle-radius': ['interpolate', ['linear'], ['zoom'], 2, 1.2, 4, 2, 6, 3.2],
          'circle-color': '#0b0b0b',
          'circle-stroke-color': '#ffffff',
          'circle-stroke-width': ['interpolate', ['linear'], ['zoom'], 2, 0.4, 6, 0.9],
        },
      });
      m.addSource('site', { type: 'geojson', data: EMPTY });
      m.addLayer({ id: 'site-fill', type: 'fill', source: 'site', filter: ['==', ['geometry-type'], 'Polygon'], paint: { 'fill-color': '#ffffff', 'fill-opacity': 0.12 } });
      // white on a dark casing: readable on snow and on the night side of a mountain alike
      for (const [id, color, width] of [
        ['site-casing', 'rgba(0,0,0,0.6)', 5],
        ['site-line', '#ffffff', 2],
      ] as const) {
        m.addLayer({ id, type: 'line', source: 'site', filter: ['!=', ['geometry-type'], 'Point'], layout: { 'line-join': 'round' }, paint: { 'line-color': color, 'line-width': width } });
      }
      m.addLayer({
        id: 'site-pts',
        type: 'circle',
        source: 'site',
        filter: ['==', ['geometry-type'], 'Point'],
        paint: {
          'circle-radius': ['case', ['get', 'first'], 8, 4],
          'circle-color': '#ffffff',
          'circle-stroke-color': '#000000',
          'circle-stroke-width': 1.5,
        },
      });
      setReady(true);
    });
    m.on('click', (e: MapMouseEvent) => {
      if (cb.current.drawing) {
        const ring = cb.current.shape?.ring ?? [];
        if (ring.length >= 3) {
          const first = m.project(ring[0]);
          if (Math.hypot(first.x - e.point.x, first.y - e.point.y) < 14) {
            cb.current.onDrawFinish?.();
            return;
          }
        }
        const ll = e.lngLat.wrap();
        cb.current.onDrawClick?.(ll.lat, ll.lng);
        return;
      }
      const f = m.getLayer('cells-fill') ? m.queryRenderedFeatures(e.point, { layers: ['cells-fill'] }) : [];
      if (f.length && cb.current.onCellClick) {
        cb.current.onCellClick(Number(f[0].properties?.idx));
        return;
      }
      const ll = e.lngLat.wrap();
      cb.current.onPick?.(ll.lat, ll.lng);
    });
    m.on('mousemove', (e: MapMouseEvent) => {
      const over = m.getLayer('cells-fill') && m.queryRenderedFeatures(e.point, { layers: ['cells-fill'] }).length > 0;
      m.getCanvas().style.cursor = over ? 'pointer' : 'crosshair';
    });
    map.current = m;
    if (import.meta.env.DEV) (window as unknown as { __etdMap?: MlMap }).__etdMap = m;
    // MapLibre only tracks window resizes; the container can change size on its own
    const ro = new ResizeObserver(() => m.resize());
    ro.observe(el.current);
    return () => {
      ro.disconnect();
      m.remove();
      map.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // base layer switch (layers exist from the start; only visibility changes)
  useEffect(() => {
    const m = map.current;
    if (!m || !ready) return;
    m.setLayoutProperty('relief', 'visibility', baseLayer === 'relief' ? 'visible' : 'none');
    m.setLayoutProperty('detail', 'visibility', baseLayer === 'detail' ? 'visible' : 'none');
    for (const id of ['sharp-1', 'sharp-2']) if (m.getLayer(id)) m.setLayoutProperty(id, 'visibility', baseLayer === 'recent' ? 'visible' : 'none');
    m.setMaxZoom(MAX_ZOOM[baseLayer]);
  }, [baseLayer, ready]);

  // Detail mode: report whether the 10 m mosaic is on screen (or unreachable)
  useEffect(() => {
    const m = map.current;
    if (!m || !ready || baseLayer !== 'detail') return;
    let loaded = false;
    let failed = false;
    let reported = '';
    const report = () => {
      const state: ImageryStatus['state'] = m.getZoom() < DETAIL_MIN_ZOOM + 0.5 ? 'zoom-in' : failed && !loaded ? 'error' : 'detail';
      if (state === reported) return;
      reported = state;
      cb.current.onImagery?.({ state });
    };
    const onData = (e: { sourceId?: string; tile?: unknown }) => {
      if (e.sourceId === 'detail' && e.tile) {
        loaded = true;
        report();
      }
    };
    const onError = (e: unknown) => {
      if ((e as { sourceId?: string }).sourceId === 'detail') {
        failed = true;
        report();
      }
    };
    m.on('sourcedata', onData);
    m.on('error', onError);
    m.on('moveend', report);
    report();
    return () => {
      m.off('sourcedata', onData);
      m.off('error', onError);
      m.off('moveend', report);
    };
  }, [baseLayer, ready]);

  // Recent mode: when zoomed in, stack the clearest recent 30 m NASA HLS images
  useEffect(() => {
    const m = map.current;
    if (!m || !ready) return;
    // last probed box and its result (null while the probe runs)
    let last: { box: LonLatBox; picks: Pick[] | null; failed?: boolean } | null = null;
    let ctrl: AbortController | null = null;
    let timer = 0;
    const status = (): ImageryStatus => {
      if (baseLayer !== 'recent') return { state: 'off' };
      if (m.getZoom() < SHARP_MIN_ZOOM) return { state: 'zoom-in' };
      if (!last || last.picks === null) return { state: 'searching' };
      if (last.failed) return { state: 'error' };
      return last.picks.length ? { state: 'ok', picks: last.picks } : { state: 'none' };
    };
    let reported = '';
    const report = () => {
      const st = status();
      const key = st.state + (st.picks ?? []).map((p) => p.sensor + p.date).join();
      if (key === reported) return; // avoid re-rendering the page on every pan
      reported = key;
      if (baseLayer === 'detail') return; // the detail effect reports for that mode
      cb.current.onImagery?.(st);
    };
    const show = (picks: Pick[]) => {
      ['sharp-1', 'sharp-2'].forEach((id, i) => {
        const p = picks[i];
        if (!p) {
          if (m.getLayer(id)) m.setLayoutProperty(id, 'visibility', 'none');
          return;
        }
        const src = m.getSource(id) as RasterTileSource | undefined;
        if (src) src.setTiles([tileUrl(p)]);
        else m.addSource(id, { type: 'raster', tiles: [tileUrl(p)], tileSize: TILE, maxzoom: HLS_MAX_ZOOM, attribution: 'NASA HLS (Landsat 8/9, Sentinel-2)' });
        if (!m.getLayer(id)) {
          m.addLayer(
            { id, type: 'raster', source: id, minzoom: SHARP_MIN_ZOOM, paint: { 'raster-opacity': ['interpolate', ['linear'], ['zoom'], SHARP_MIN_ZOOM, 0, SHARP_MIN_ZOOM + 1, 1] } },
            // best image on top: sharp-2 (gap filler) goes under sharp-1
            id === 'sharp-2' && m.getLayer('sharp-1') ? 'sharp-1' : 'labels',
          );
        }
        m.setLayoutProperty(id, 'visibility', 'visible');
      });
    };
    const update = () => {
      if (baseLayer === 'recent' && m.getZoom() >= SHARP_MIN_ZOOM) {
        const c = m.getCenter().wrap();
        const b = m.getBounds();
        const viewW = b.getEast() - b.getWest();
        const p = last?.box;
        const pw = p ? p.east - p.west : 0;
        const ph = p ? p.north - p.south : 0;
        // keep the current pick while the centre stays inside the middle of the probed box
        // and the zoom has not changed much (zoomed far in: judge clouds on what is actually in view)
        const keep =
          p &&
          !last?.failed &&
          c.lng > p.west + pw * 0.3 &&
          c.lng < p.east - pw * 0.3 &&
          c.lat > p.south + ph * 0.3 &&
          c.lat < p.north - ph * 0.3 &&
          viewW > pw * 0.25 &&
          !(viewW > pw * 2 && pw < PROBE_MAX_SPAN * 0.99);
        if (!keep) {
          ctrl?.abort();
          const job = new AbortController();
          ctrl = job;
          const box = probeBox({ west: c.lng - viewW / 2, east: c.lng + viewW / 2, south: b.getSouth(), north: b.getNorth() }, PROBE_MAX_SPAN);
          // a different area: the old picks probably do not cover it (and their empty tiles can error)
          const prev = last?.box;
          if (prev && (box.west > prev.east || box.east < prev.west || box.south > prev.north || box.north < prev.south)) show([]);
          const entry: NonNullable<typeof last> = { box, picks: null };
          last = entry;
          pickSharpImagery(box, { signal: job.signal })
            .then((picks) => {
              entry.picks = picks;
              show(picks);
              report();
            })
            .catch((e: unknown) => {
              if ((e as Error)?.name === 'AbortError') return;
              entry.picks = [];
              entry.failed = true; // try again on the next move
              report();
            });
        }
      }
      report();
    };
    const onMoveEnd = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(update, 500);
    };
    m.on('moveend', onMoveEnd);
    update();
    return () => {
      m.off('moveend', onMoveEnd);
      window.clearTimeout(timer);
      ctrl?.abort();
    };
  }, [baseLayer, ready]);

  // fly to the centre when the place changes; without a zoom the Earth keeps its size
  const flown = useRef(flyKey);
  useEffect(() => {
    const m = map.current;
    if (!m || !ready || flown.current === flyKey) return;
    flown.current = flyKey;
    const target = { center: [center.lon, center.lat] as [number, number] };
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) m.jumpTo(target);
    else m.flyTo({ ...target, duration: 1600, essential: false });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [flyKey, ready]);

  // markers
  useEffect(() => {
    const m = map.current;
    if (!m) return;
    markerObjs.current.forEach((mk) => mk.remove());
    markerObjs.current = markers.map((mk) => {
      const node = document.createElement('div');
      node.className = 'etd-marker';
      node.style.cssText = 'width:17px;height:17px;border-radius:50%;border:2.5px solid #fff;box-shadow:0 0 0 1.5px #000,inset 0 0 0 1.5px #000;';
      if (mk.label) {
        node.title = mk.label;
        node.setAttribute('role', 'img');
        node.setAttribute('aria-label', mk.label);
      }
      return new Marker({ element: node }).setLngLat([mk.lon, mk.lat]).addTo(m);
    });
  }, [markers]);

  // site polygon
  useEffect(() => {
    const m = map.current;
    if (!m || !ready) return;
    (m.getSource('site') as GeoJSONSource | undefined)?.setData(shapeFeatures(shape));
    // zoom to a newly closed polygon (e.g. opened from a share link)
    const key = shape?.closed ? JSON.stringify(shape.ring) : '';
    if (key && key !== fittedShape.current && shape) {
      fittedShape.current = key;
      const lons = shape.ring.map((p) => p[0]);
      const lats = shape.ring.map((p) => p[1]);
      const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      m.fitBounds(
        [
          [Math.min(...lons), Math.min(...lats)],
          [Math.max(...lons), Math.max(...lats)],
        ],
        // extra room at the bottom: the layer switcher and the imagery note sit there
        { padding: { top: 56, bottom: 104, left: 44, right: 44 }, maxZoom: 11, duration: reduce ? 0 : 1200 },
      );
    }
  }, [shape, ready]);

  // no double-click zoom while drawing (double clicks would add two vertices and zoom)
  useEffect(() => {
    const m = map.current;
    if (!m) return;
    if (drawing) m.doubleClickZoom.disable();
    else m.doubleClickZoom.enable();
  }, [drawing]);

  // overlay
  useEffect(() => {
    const m = map.current;
    if (!m || !ready) return;
    (m.getSource('cells') as GeoJSONSource | undefined)?.setData(overlay?.cells ?? EMPTY);
    (m.getSource('stipple') as GeoJSONSource | undefined)?.setData(overlay?.stipple ?? EMPTY);
    if (overlay?.bounds) {
      const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      m.fitBounds(overlay.bounds, { padding: 40, duration: reduce ? 0 : 1400, maxZoom: 5.5 });
    }
  }, [overlay, ready]);

  return <div ref={el} className="h-full w-full" role="application" aria-label={ariaLabel} />;
}

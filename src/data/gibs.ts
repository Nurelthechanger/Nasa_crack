/**
 * NASA GIBS helpers. Layer names, formats and TileMatrixSets were checked in
 * the EPSG:3857 GetCapabilities document (docs/DATA_NOTES.md §5).
 */
import type { BBox } from './types';

export const GIBS_WMTS = 'https://gibs.earthdata.nasa.gov/wmts/epsg3857/best';
/** Blue Marble tiles up to this zoom are bundled (public/data/demo/tiles/bm) for offline use. */
export const OFFLINE_TILE_MAX_ZOOM = 4;

export const GIBS_WMS = 'https://gibs.earthdata.nasa.gov/wms/epsg4326/best/wms.cgi';

export interface GibsLayer {
  id: string;
  format: 'jpeg' | 'png';
  tileMatrixSet: string;
  maxZoom: number;
  /** Daily layer → needs a {Time} segment. */
  temporal: boolean;
  /** First date with imagery (temporal layers). */
  firstDate?: string;
}

export const GIBS_LAYERS = {
  blueMarble: {
    id: 'BlueMarble_ShadedRelief_Bathymetry',
    format: 'jpeg',
    tileMatrixSet: 'GoogleMapsCompatible_Level8',
    maxZoom: 8,
    temporal: false,
  },
  modisTerra: {
    id: 'MODIS_Terra_CorrectedReflectance_TrueColor',
    format: 'jpeg',
    tileMatrixSet: 'GoogleMapsCompatible_Level9',
    maxZoom: 9,
    temporal: true,
    firstDate: '2000-02-24',
  },
  relief: {
    // colour shaded relief from the ASTER global elevation model (~30 m), static, cloud-free
    id: 'ASTER_GDEM_Color_Shaded_Relief',
    format: 'jpeg',
    tileMatrixSet: 'GoogleMapsCompatible_Level12',
    maxZoom: 12,
    temporal: false,
  },
  labels: {
    // Reference_Labels_15m returned HTTP 500 for many tiles (2026-11-05); this one is reliable.
    id: 'Reference_Labels',
    format: 'png',
    tileMatrixSet: 'GoogleMapsCompatible_Level9',
    maxZoom: 9,
    temporal: false,
  },
  coastlines: {
    id: 'Coastlines_15m',
    format: 'png',
    tileMatrixSet: 'GoogleMapsCompatible_Level13',
    maxZoom: 13,
    temporal: false,
  },
} as const satisfies Record<string, GibsLayer>;

/** XYZ tile URL template for MapLibre raster sources ({z}/{y}/{x} order as in GIBS ResourceURL). */
export function gibsTileUrl(layer: GibsLayer, date?: string): string {
  const time = layer.temporal ? `${date ?? 'default'}/` : '';
  return `${GIBS_WMTS}/${layer.id}/default/${time}${layer.tileMatrixSet}/{z}/{y}/{x}.${layer.format}`;
}

/**
 * WMS GetMap snapshot (EPSG:4326, WMS 1.3.0 → BBOX axis order lat,lon).
 * Used by the Time Machine: one image per date.
 */
export function gibsSnapshotUrl(bbox: BBox, date: string, opts: { width?: number; layer?: string } = {}): string {
  const width = opts.width ?? 800;
  const aspect = (bbox.lonMax - bbox.lonMin) / (bbox.latMax - bbox.latMin) / Math.cos((((bbox.latMin + bbox.latMax) / 2) * Math.PI) / 180);
  const height = Math.max(64, Math.round(width / Math.max(0.2, Math.min(5, aspect))));
  const q = new URLSearchParams({
    SERVICE: 'WMS',
    REQUEST: 'GetMap',
    VERSION: '1.3.0',
    LAYERS: opts.layer ?? GIBS_LAYERS.modisTerra.id,
    STYLES: '',
    CRS: 'EPSG:4326',
    BBOX: [bbox.latMin, bbox.lonMin, bbox.latMax, bbox.lonMax].join(','),
    WIDTH: String(width),
    HEIGHT: String(height),
    FORMAT: 'image/jpeg',
    TIME: date,
  });
  return `${GIBS_WMS}?${q}`;
}

/** Two days ago (UTC) as YYYY-MM-DD — the latest days are often incomplete. */
export function recentGibsDate(now = new Date()): string {
  const d = new Date(now.getTime() - 2 * 86400000);
  return d.toISOString().slice(0, 10);
}

/**
 * Non-NASA detail layers (verified 2026-11-12 in https://tiles.maps.eox.at/wmts/1.0.0/WMTSCapabilities.xml,
 * see docs/DATA_NOTES.md §10). NASA's sharpest imagery on GIBS is 30 m; this
 * cloud-free Sentinel-2 mosaic is 10 m. CORS allowed, no key, attribution required.
 */
export const EOX_WMTS = 'https://tiles.maps.eox.at/wmts/1.0.0';
export const DETAIL_LAYER = {
  id: 's2cloudless-2025_3857',
  year: 2025,
  /** Sentinel-2 is 10 m: tiles are native at level 14 and only upsampled beyond. */
  maxZoom: 14,
  tiles: `${EOX_WMTS}/s2cloudless-2025_3857/default/GoogleMapsCompatible/{z}/{y}/{x}.jpg`,
  attribution:
    '<a href="https://cloudless.eox.at" target="_blank" rel="noreferrer">Sentinel-2 cloudless 2025</a> by EOX (contains modified Copernicus Sentinel data 2025), CC BY-NC-SA 4.0',
} as const;
/** Place names, roads and borders drawn for dark imagery (OpenStreetMap data, rendered by EOX). */
export const DETAIL_LABELS = {
  /** level 15 answers 404 (checked 2026-11-12) */
  maxZoom: 14,
  tiles: `${EOX_WMTS}/overlay_bright_3857/default/GoogleMapsCompatible/{z}/{y}/{x}.png`,
  attribution:
    'Labels: © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> contributors, rendering © <a href="https://eox.at" target="_blank" rel="noreferrer">EOX</a>',
} as const;

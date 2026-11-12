import { useEffect, useState } from 'react';
import { CATALOG, type VarCode } from '../../data/catalog';
import { loadRegional } from '../../data/loader';
import { FIRST_YEAR } from '../../data/power';
import type { BBox, Loaded, PointDataset } from '../../data/types';
import { TREND_REGIONS } from '../../content/places';
import { END_YEAR } from '../../state/store';
import { asPointDataset, contains, regionMean, requestBox, type RegionMean } from './regionSeries';

export interface RegionState {
  status: 'idle' | 'loading' | 'ready' | 'error';
  /** The area mean, shaped like a point dataset (one variable). */
  loaded?: Loaded<PointDataset>;
  mean?: RegionMean;
  /** Which box and variable `loaded` belongs to. */
  key?: string;
  error?: string;
}

const keyOf = (box: BBox, code: VarCode) => `${code}:${box.latMin},${box.lonMin},${box.latMax},${box.lonMax}`;

/**
 * Loads the POWER regional grid for one variable and averages it over `box`.
 * A bundled demo region is used when it covers the box (works offline).
 */
export function useRegion(box: BBox | null, code: VarCode): RegionState & { retry: () => void } {
  const [state, setState] = useState<RegionState>({ status: 'idle' });
  const [attempt, setAttempt] = useState(0);
  const key = box ? keyOf(box, code) : '';

  useEffect(() => {
    if (!box) {
      setState({ status: 'idle' });
      return;
    }
    const ctrl = new AbortController();
    setState((s) => ({ status: 'loading', loaded: s.key === key ? s.loaded : undefined, mean: s.key === key ? s.mean : undefined, key }));
    const bundled = TREND_REGIONS.find((r) => r.params.includes(code) && contains(r.bbox, box));
    loadRegional({ bbox: bundled?.bbox ?? requestBox(box), param: code, start: FIRST_YEAR, end: END_YEAR }, { signal: ctrl.signal })
      .then((res) => {
        if (ctrl.signal.aborted) return;
        const mean = regionMean(res.data, box, CATALOG[code].validRange);
        setState({ status: 'ready', key, mean, loaded: { data: asPointDataset(res.data, mean, box), provenance: res.provenance, fallbackReason: res.fallbackReason } });
      })
      .catch((e: unknown) => {
        if (ctrl.signal.aborted) return;
        setState({ status: 'error', key, error: e instanceof Error ? e.message : String(e) });
      });
    return () => ctrl.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, attempt]);

  return { ...state, retry: () => setAttempt((a) => a + 1) };
}

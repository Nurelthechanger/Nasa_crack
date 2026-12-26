import { useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { loadCities, searchPlaces } from '../../content/cities';
import { PRESETS } from '../../content/places';
import { useT } from '../../content/i18n';
import { Icon } from '../../components/Icon';
import type { PlaceRef } from '../../state/url';

/** Parse "42.9, 74.6" or "42.9N 74.6E" style input. */
export function parseLatLon(s: string): { lat: number; lon: number } | null {
  const m = s.trim().match(/^(-?\d+(?:\.\d+)?)\s*°?\s*([NS])?[\s,;]+(-?\d+(?:\.\d+)?)\s*°?\s*([EW])?$/i);
  if (!m) return null;
  let lat = Number(m[1]);
  let lon = Number(m[3]);
  if (m[2]?.toUpperCase() === 'S') lat = -Math.abs(lat);
  if (m[4]?.toUpperCase() === 'W') lon = -Math.abs(lon);
  if (Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
  return { lat, lon };
}

/** Quick picks shown before "+N more". */
const QUICK = 5;

type Town = Awaited<ReturnType<typeof loadCities>>;

export function PlacePicker({ value, onPick, compact = false }: { value: PlaceRef; onPick: (p: PlaceRef) => void; compact?: boolean }) {
  const t = useT();
  const id = useId();
  const [q, setQ] = useState('');
  const [allPresets, setAllPresets] = useState(false);
  // undefined: not asked for yet or on its way; null: could not be fetched (the quick picks still answer)
  const [towns, setTowns] = useState<Town | null>();
  const [active, setActive] = useState(0);
  const load = () => {
    if (!towns) loadCities().then(setTowns, () => setTowns(null));
  };
  const coords = parseLatLon(q);
  const looksLikeCoords = /^\s*-?\d+(\.\d+)?\s*°?\s*[NSns]?[\s,;]+-?\d/.test(q);
  const options = useMemo<{ key: string; name: string; area?: string; place: PlaceRef }[]>(() => {
    const at = parseLatLon(q);
    if (at) return [{ key: 'coords', name: `${at.lat}, ${at.lon}`, place: at }];
    return searchPlaces(q, towns ?? []).map(({ id: key, name, area, lat, lon }) => ({ key, name, area, place: { lat, lon, name } }));
  }, [q, towns]);
  const at = Math.min(active, options.length - 1);
  const pick = (p: PlaceRef) => {
    onPick(p);
    setQ('');
  };
  // on a desktop the box stands at the foot of the screen: open towards the side with more room
  const list = useRef<HTMLUListElement>(null);
  const [up, setUp] = useState(false);
  useLayoutEffect(() => {
    const el = list.current;
    const box = el?.parentElement?.getBoundingClientRect();
    if (!el || !box) return;
    const below = (window.visualViewport?.height ?? window.innerHeight) - box.bottom;
    setUp(below < el.offsetHeight + 8 && box.top - 56 > below); // 56: the page header
  }, [options]);
  const missing = q.trim().length > 1 && !options.length && !looksLikeCoords && towns !== undefined;

  return (
    <div className="flex flex-wrap items-end gap-x-2 gap-y-2.5" data-tour="place-picker">
      <div className="relative min-w-[200px] flex-1">
        <label htmlFor={`${id}-q`} className="sr-only">
          {t.explore.searchPlaceholder}
        </label>
        <Icon name="search" size={16} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-3" />
        <input
          id={`${id}-q`}
          type="search"
          autoComplete="off"
          spellCheck={false}
          enterKeyHint="search"
          value={q}
          onFocus={load}
          onChange={(e) => {
            load();
            setQ(e.target.value);
            setActive(0);
          }}
          onKeyDown={(e) => {
            if (!options.length) return;
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
              e.preventDefault();
              setActive((at + (e.key === 'ArrowDown' ? 1 : -1) + options.length) % options.length);
            } else if (e.key === 'Enter') {
              pick(options[at].place);
            }
          }}
          placeholder={t.explore.searchPlaceholder}
          className="field h-11 w-full !pl-10"
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={options.length > 0}
          aria-controls={options.length ? `${id}-list` : undefined}
          aria-activedescendant={options.length ? `${id}-${at}` : undefined}
          aria-describedby={missing ? `${id}-none` : undefined}
        />
        {options.length > 0 && (
          <ul ref={list} id={`${id}-list`} role="listbox" aria-label={t.explore.placeHeading} className={`sheet absolute z-20 w-full overflow-hidden rounded-lg py-1.5 ${up ? 'bottom-full mb-1.5' : 'mt-1.5'}`}>
            {options.map((o, i) => (
              <li
                key={o.key}
                id={`${id}-${i}`}
                role="option"
                aria-selected={i === at}
                className={`flex cursor-pointer flex-wrap items-baseline gap-x-2 px-3.5 py-2 pointer-coarse:py-3 ${i === at ? 'bg-surface-3' : ''}`}
                onPointerMove={() => setActive(i)}
                onMouseDown={(e) => e.preventDefault()} // the box keeps the focus
                onClick={() => pick(o.place)}
              >
                {o.name}
                {o.area && <span className="text-[13px] text-ink-3">{o.area}</span>}
              </li>
            ))}
          </ul>
        )}
      </div>
      <span role="status" className="sr-only">
        {q && options.length ? t.explore.searchFound(options.length) : ''}
      </span>

      {missing && (
        <p id={`${id}-none`} role="status" className="w-full text-[14px] text-ink-2" data-testid="place-missing">
          {t.explore.searchNone(q.trim())}
        </p>
      )}
      {looksLikeCoords && !coords && (
        <p role="alert" className="w-full text-[13px] text-warn">
          {t.explore.invalidCoords}
        </p>
      )}

      {!compact && (
        <div className="w-full" role="group" aria-label={t.explore.presets}>
          <div className="flex flex-wrap gap-x-0.5 gap-y-1">
            {(allPresets ? PRESETS : PRESETS.slice(0, QUICK)).map((p) => {
              const active = Math.abs(p.lat - value.lat) < 1e-3 && Math.abs(p.lon - value.lon) < 1e-3;
              return (
                <button
                  key={p.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => onPick({ lat: p.lat, lon: p.lon, name: p.name })}
                  className="choice"
                >
                  {p.name}
                </button>
              );
            })}
            {!allPresets && (
              <button type="button" onClick={() => setAllPresets(true)} className="link px-2.5 text-[14px] pointer-coarse:min-h-10">
                {t.explore.morePresets(PRESETS.length - QUICK)}
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

import { useMemo, useState } from 'react';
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

export function PlacePicker({ value, onPick, compact = false }: { value: PlaceRef; onPick: (p: PlaceRef) => void; compact?: boolean }) {
  const t = useT();
  const [q, setQ] = useState('');
  const [allPresets, setAllPresets] = useState(false);
  const matches = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (!s) return [];
    return PRESETS.filter((p) => `${p.name} ${p.country}`.toLowerCase().includes(s)).slice(0, 6);
  }, [q]);
  const coords = parseLatLon(q);
  const looksLikeCoords = /^\s*-?\d+(\.\d+)?\s*°?\s*[NSns]?[\s,;]+-?\d/.test(q);

  return (
    <div className="flex flex-wrap items-end gap-x-2 gap-y-2.5" data-tour="place-picker">
      <div className="relative min-w-[200px] flex-1">
        <label htmlFor="place-search" className="sr-only">
          {t.explore.searchPlaceholder}
        </label>
        <Icon name="search" size={16} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-3" />
        <input
          id="place-search"
          type="search"
          autoComplete="off"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              if (coords) {
                onPick(coords);
                setQ('');
              } else if (matches[0]) {
                onPick({ lat: matches[0].lat, lon: matches[0].lon, name: matches[0].name });
                setQ('');
              }
            }
          }}
          placeholder={t.explore.searchPlaceholder}
          className="field h-11 w-full !pl-10"
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={matches.length > 0 || !!coords}
          aria-controls={matches.length > 0 || coords ? 'place-results' : undefined}
        />
        {(matches.length > 0 || coords) && (
          <ul id="place-results" role="listbox" className="sheet absolute z-20 mt-1.5 w-full overflow-hidden rounded-lg py-1.5">
            {coords && (
              <li>
                <button type="button" className="w-full px-3.5 py-2 text-left hover:bg-surface-3" onClick={() => (onPick(coords), setQ(''))}>
                  <span>
                    {coords.lat}, {coords.lon}
                  </span>
                </button>
              </li>
            )}
            {matches.map((p) => (
              <li key={p.id}>
                <button type="button" role="option" aria-selected={false} className="w-full px-3.5 py-2 text-left hover:bg-surface-3" onClick={() => (onPick({ lat: p.lat, lon: p.lon, name: p.name }), setQ(''))}>
                  {p.name} <span className="ml-1.5 text-ink-3">{p.country}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {looksLikeCoords && !coords && (
        <p role="alert" className="w-full text-[13px] text-warn">
          {t.explore.invalidCoords}
        </p>
      )}

      {!compact && (
        <div className="-ml-2.5 w-full" role="group" aria-label={t.explore.presets}>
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
              <button type="button" onClick={() => setAllPresets(true)} className="link px-2.5 text-[14px]">
                {t.explore.morePresets(PRESETS.length - QUICK)}
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * Place search: the quick picks plus the towns of Natural Earth
 * (`public/data/cities.json`, made by `scripts/make_cities.mjs`). The list is
 * fetched when the search is first used and works without outside services.
 */
import { PRESETS, type Place } from './places';

type Row = [name: string, country: number, lat: number, lon: number, otherNames: string, state: string];
interface CityFile {
  countries: string[];
  towns: Row[];
}

export interface Hit {
  id: string;
  name: string;
  /** Country, with the state where a country has several towns of this name. */
  area: string;
  lat: number;
  lon: number;
}

export interface Entry extends Hit {
  /** Every spelling, folded. */
  keys: string[];
  /** The Russian name. */
  ru?: string;
}

/** Lower case, no accents, hyphens as spaces: "Jalal-Abad" = "jalal abad", "Zürich" = "zurich", "Орёл" = "орел". */
export const fold = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[-‐–’'ʼ.,()]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const presetEntry = (p: Place): Entry => ({ id: p.id, name: p.name, area: p.country, lat: p.lat, lon: p.lon, keys: [fold(p.name)] });
const presets = PRESETS.map(presetEntry);

export function readCities(f: CityFile): Entry[] {
  return f.towns.map(([name, c, lat, lon, other, state], i) => ({
    id: `town-${i}`,
    name,
    area: state ? `${state}, ${f.countries[c]}` : f.countries[c],
    lat,
    lon,
    keys: [name, ...other.split('|')].filter(Boolean).map(fold),
    ru: other.split('|').find((n) => /[а-яё]/i.test(n)),
  }));
}

let job: Promise<Entry[]> | undefined;
export function loadCities(): Promise<Entry[]> {
  job ??= fetch(`${import.meta.env.BASE_URL}data/cities.json`)
    .then((r) => {
      if (!r.ok) throw new Error(`cities.json: HTTP ${r.status}`);
      return r.json() as Promise<CityFile>;
    })
    .then(readCities)
    .catch((e: unknown) => {
      job = undefined; // the next visit to the search box tries again
      throw e;
    });
  return job;
}

/** 0 = the whole name, 1 = its beginning, 2 = the beginning of a later word; Infinity = no match. */
function rank(e: Entry, q: string): number {
  let best = Infinity;
  for (const k of e.keys) {
    if (k === q) return 0;
    if (k.startsWith(q)) best = Math.min(best, 1);
    else if (k.includes(` ${q}`)) best = Math.min(best, 2);
  }
  return best;
}

/**
 * Best matches first; at the same rank quick picks (they work offline), then
 * larger towns. "osh kyrgyzstan" narrows by country.
 */
export function searchPlaces(query: string, towns: Entry[] = [], max = 6): Hit[] {
  const q = fold(query);
  if (!q) return [];
  const words = q.split(' ');
  const found: { e: Entry; r: number }[] = [];
  for (const e of [...presets, ...towns]) {
    let r = rank(e, q);
    if (r === Infinity) {
      const area = fold(e.area);
      if (area.startsWith(q)) r = 3;
      // name first, then the start of the country or state
      for (let i = words.length - 1; i > 0 && r === Infinity; i--) {
        const tail = words.slice(i).join(' ');
        if ((area.startsWith(tail) || area.includes(` ${tail}`)) && rank(e, words.slice(0, i).join(' ')) < 2) r = 1;
      }
    }
    if (r === Infinity) continue;
    // a town that is already there as a quick pick
    if (found.some((f) => Math.abs(f.e.lat - e.lat) < 0.3 && Math.abs(f.e.lon - e.lon) < 0.3 && f.e.keys[0].startsWith(e.keys[0]))) continue;
    found.push({ e, r });
  }
  return found
    .sort((a, b) => a.r - b.r) // stable: keeps quick picks, then size
    .slice(0, max)
    .map(({ e: { id, name, area, lat, lon } }) => ({ id, name, area, lat, lon }));
}

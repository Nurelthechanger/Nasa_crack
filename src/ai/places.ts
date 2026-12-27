/**
 * From the words the network marked as a place to a point on the map. Names
 * come with endings ("в Оше", "Бишкекте"), so the beginning of a word has to
 * fit and the rest has to look like an ending.
 */
import { fold, type Entry } from '../content/cities';
import { PRESETS } from '../content/places';
import type { Lang } from './model';
import { plain } from './text';

export interface Spot {
  name: string;
  area: string;
  lat: number;
  lon: number;
  /** The name in Russian and, where it differs, in Kyrgyz. */
  ru?: string;
  ky?: string;
  /** A country was named: this is its capital, one point of a large area. */
  country?: true;
}

/** Quick picks (their data come with the site), and names the town list lacks or spells otherwise: id of a quick pick, or "town, country". */
const ALIASES: [string, string][] = [
  ['bishkek', 'Bishkek|Бишкек'],
  ['madrid', 'Madrid|Мадрид'],
  ['delhi', 'New Delhi|Delhi|Дели|Нью-Дели'],
  ['phoenix', 'Phoenix|Финикс'],
  ['yakutsk', 'Yakutsk|Якутск'],
  ['sydney', 'Sydney|Сидней'],
  ['manaus', 'Manaus|Манаус'],
  ['niamey', 'Niamey|Ниамей'],
  ['issyk-kul', 'Issyk-Kul|Иссык-Куль|Ысык-Көл|Issyk Kul'],
  ['tian-shan', 'Tian Shan|Тянь-Шань|Теңир-Тоо'],
  ['aral', 'Aral Sea|Аральское море|Арал|Aral'],
  ['sahara', 'Sahara|Сахара'],
  ['svalbard', 'Svalbard|Шпицберген|Свальбард'],
  ['Jalal Abad, Kyrgyzstan', 'Жалал-Абад'],
  ['Balykchy, Kyrgyzstan', 'Балыкчы'],
  ['Tokmak, Kyrgyzstan', 'Токмок'],
  ['Tash Komur, Kyrgyzstan', 'Таш-Көмүр'],
  ['Almaty, Kazakhstan', 'Алматы'],
];
const COUNTRIES: [string, string][] = [
  ['bishkek', 'Kyrgyzstan|Кыргызстан|Киргизия|Кыргызская Республика'],
  ['Astana, Kazakhstan', 'Kazakhstan|Казахстан|Казакстан'],
  ['Tashkent, Uzbekistan', 'Uzbekistan|Узбекистан|Өзбекстан'],
  ['Dushanbe, Tajikistan', 'Tajikistan|Таджикистан|Тажикстан'],
  ['Ashgabat, Turkmenistan', 'Turkmenistan|Туркменистан|Туркмения|Түркмөнстан'],
  ['Moscow, Russia', 'Russia|Россия|Орусия'],
  ['Ankara, Turkey', 'Turkey|Турция|Түркия'],
  ['Beijing, China', 'China|Китай|Кытай'],
  ['delhi', 'India|Индия'],
  ['Berlin, Germany', 'Germany|Германия'],
  ['Paris, France', 'France|Франция'],
  ['London, United Kingdom', 'England|Britain|Англия|Великобритания|Улуу Британия'],
  ['madrid', 'Spain|Испания'],
  ['Rome, Italy', 'Italy|Италия'],
  ['Tokyo, Japan', 'Japan|Япония'],
  ['Cairo, Egypt', 'Egypt|Египет'],
  ['Nairobi, Kenya', 'Kenya|Кения'],
];
export const ALIAS_TARGETS = [...ALIASES, ...COUNTRIES].map(([target]) => target);

const norm = (s: string) => plain(fold(s));

export function buildGazetteer(towns: Omit<Entry, 'id'>[]): (Spot & { keys: string[][] })[] {
  const split = (names: string[]) => names.map((n) => norm(n).split(' '));
  const cyrillic = (names = '') => names.split('|').filter((n) => /[а-яё]/i.test(n));
  const at = (target: string): Spot | undefined => {
    const [ru, ky] = cyrillic(ALIASES.find(([id]) => id === target)?.[1]);
    const preset = PRESETS.find((p) => p.id === target);
    if (preset) return { name: preset.name, area: preset.country, lat: preset.lat, lon: preset.lon, ru, ky };
    const [name, area] = target.split(', ');
    const t = towns.find((x) => x.name === name && x.area.endsWith(area));
    // the list has the Russian name, the alias the Kyrgyz one
    return t && { name, area: t.area, lat: t.lat, lon: t.lon, ru: t.ru, ky: ru };
  };
  const special = (list: [string, string][], country?: true) =>
    list.flatMap(([target, names]) => {
      const spot = at(target);
      return spot ? [{ ...spot, country, keys: split(names.split('|')) }] : [];
    });
  return [...special(ALIASES), ...special(COUNTRIES, true), ...towns.map(({ name, area, lat, lon, ru, keys }) => ({ name, area, lat, lon, ru, keys: split(keys) }))];
}
export type Gazetteer = ReturnType<typeof buildGazetteer>;

/** Kyrgyz endings, with о for ө and у for ү; after two consonants with a vowel before them (Якутскиде). */
const KY_ENDING = /^[иы]?([дт][аео](гы|ги|гу|н)?|[дтн][ыиу]н|[гк][аео]|ы|и|у|н|ны|ни|ну|дык|дик|луу?|н[ыи]кы)$/;

/** How far a word is from a name: 0 = the same, up to 3 = an ending; Infinity = another word. */
function distance(word: string, key: string, last: boolean): number {
  if (word === key) return 0;
  let same = 0;
  while (same < word.length && word[same] === key[same]) same++;
  const [more, cut] = [word.slice(same), key.length - same];
  if (same < 2 || same < key.length - (last ? 1 : 2)) return Infinity;
  if (cut === 0 && KY_ENDING.test(more)) return 1;
  // short names: "Оше" is Ош, but "Омска" is not Ом
  if (key.length < 4) return cut === 0 && more.length === 1 ? 1 : Infinity;
  if (/^[a-z]+$/.test(word) && word.length > 3) return cut === 0 && /^(s|e|a|u)$/.test(more) ? 1 : Infinity;
  return more.length <= (last ? 2 : 3) ? Math.max(more.length, cut) + (cut ? 0.5 : 0) : Infinity;
}

function closest(words: string[], places: Gazetteer): { spot: Spot; d: number } | null {
  let found: { p: Gazetteer[number]; d: number } | null = null;
  for (const p of places) {
    for (const k of p.keys) {
      if (k.length !== words.length) continue;
      let d = 0;
      for (let i = 0; i < k.length && d < Infinity; i++) d += distance(words[i], k[i], i === k.length - 1);
      // at the same distance the first wins: names of its own, then larger towns
      if (d < (found?.d ?? Infinity)) found = { p, d };
    }
  }
  return found && { spot: found.p, d: found.d };
}

/** Country names of the lists → the same in another language, as far as the browser knows them. */
function countryIn(lang: string, country: string): string {
  // people there call it Кыргызстан, not the name of the dictionaries
  if (country === 'Kyrgyzstan') return 'Кыргызстан';
  // few browsers know Kyrgyz: then the Russian name
  const [en, other] = [['en'], [lang, 'ru']].map((l) => new Intl.DisplayNames(l, { type: 'region', fallback: 'none' }));
  const letters = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'];
  const same: Record<string, string> = { 'United States of America': 'United States', USA: 'United States', Turkey: 'Türkiye' };
  const code = letters.flatMap((a) => letters.map((b) => a + b)).find((c) => en.of(c) === (same[country] ?? country));
  return (code && other.of(code)) || country;
}

/** Name and country of a place in the language of the answer. */
export function nameIn(lang: Lang, s: Spot): { name: string; area: string } {
  if (lang === 'en') return { name: s.name, area: s.area };
  return { name: (lang === 'ky' && s.ky) || s.ru || s.name, area: s.area.split(', ').map((x) => countryIn(lang, x)).join(', ') };
}

export type PlaceFound = { at: [number, number]; spot: Spot } | { at: [number, number]; unknown: string } | null;

/** `p`: how likely each word belongs to a name (from the network). `at` = first and last word of the name. */
export function findPlace(words: string[], p: number[], places: Gazetteer): PlaceFound {
  const marked = p.map((x) => x > 0.5);
  const from = marked.indexOf(true);
  if (from >= 0) {
    let to = from;
    while (marked[to + 1]) to++;
    // the whole name first, then shorter parts of it ("city Osh" → "Osh")
    for (let n = to - from + 1; n > 0; n--) {
      for (let i = from; i + n - 1 <= to; i++) {
        const hit = closest(words.slice(i, i + n), places);
        if (hit) return { at: [i, i + n - 1], spot: hit.spot };
      }
    }
  }
  // a name the network was not sure about, if the list knows it
  let sure: { at: [number, number]; spot: Spot; d: number; w: number } | null = null;
  for (let i = 0; i < words.length; i++) {
    for (const n of [2, 1]) {
      const part = words.slice(i, i + n);
      if (part.length < n || (n === 1 && part[0].length < 3)) continue;
      const w = Math.max(...p.slice(i, i + n));
      if (w < 0.02) continue;
      const hit = closest(part, places);
      if (hit && hit.d <= 1 && w > (sure?.w ?? 0)) sure = { at: [i, i + n - 1], w, ...hit };
    }
  }
  if (sure) return { at: sure.at, spot: sure.spot };
  if (from < 0) return null;
  let to = from;
  while (marked[to + 1]) to++;
  return { at: [from, to], unknown: words.slice(from, to + 1).join(' ') };
}

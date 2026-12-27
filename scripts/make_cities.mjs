/**
 * public/data/cities.json: the towns the place search knows.
 *
 *   node scripts/make_cities.mjs            download and rebuild
 *   node scripts/make_cities.mjs <geojson>  rebuild from a file
 *
 * Source: Natural Earth 1:10m Populated Places v5.1.2, public domain. It has
 * no numbers the app shows: a town is only a way to say which point is meant.
 */
import { readFileSync, writeFileSync } from 'node:fs';

const URL_ = 'https://raw.githubusercontent.com/nvkelso/natural-earth-vector/v5.1.2/geojson/ne_10m_populated_places.geojson';
const file = process.argv[2];
const geo = file ? JSON.parse(readFileSync(file, 'utf8')) : await (await fetch(URL_)).json();

// renamed since this version of the source: Nur-Sultan is Astana again (2022)
const RENAMED = { 'Nur-Sultan': { NAME: 'Astana', NAME_EN: 'Nur-Sultan', NAME_RU: 'Астана|Нур-Султан' } };

const towns = geo.features
  .map((f) => ({ ...f.properties, ...RENAMED[f.properties.NAME] }))
  .filter((p) => p.NAME && Math.abs(p.LATITUDE) <= 90 && Math.abs(p.LONGITUDE) <= 180)
  .sort((a, b) => b.POP_MAX - a.POP_MAX || a.NAME.localeCompare(b.NAME));

// "Springfield, United States of America" needs its state; most names do not
const twins = new Map();
for (const p of towns) {
  const k = `${p.NAME}|${p.ADM0NAME}`;
  twins.set(k, (twins.get(k) ?? 0) + 1);
}

const countries = [...new Set(towns.map((p) => p.ADM0NAME))].sort();
const at = new Map(countries.map((c, i) => [c, i]));
const round = (x) => Math.round(x * 100) / 100;
const rows = towns.map((p) => {
  const other = [p.NAME_EN, p.NAME_RU].filter((n) => n && n !== p.NAME);
  const state = twins.get(`${p.NAME}|${p.ADM0NAME}`) > 1 ? (p.ADM1NAME ?? '') : '';
  return [p.NAME, at.get(p.ADM0NAME), round(p.LATITUDE), round(p.LONGITUDE), other.join('|'), state];
});

const json = `{"source":"Natural Earth 1:10m Populated Places v5.1.2 (public domain)","countries":${JSON.stringify(countries)},"towns":[\n${rows.map((r) => JSON.stringify(r)).join(',\n')}\n]}\n`;
writeFileSync(new URL('../public/data/cities.json', import.meta.url), json);
console.log(`${rows.length} towns, ${Math.round(json.length / 1024)} kB`);

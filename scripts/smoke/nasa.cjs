/**
 * A stand-in for NASA's services, for the browser tests that must not depend on
 * them. Answers have the real format (docs/DATA_NOTES.md) and are filled with
 * the bundled Bishkek record: test material, not data about the place asked for.
 */
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const zlib = require('node:zlib');

const bundled = JSON.parse(readFileSync(join(__dirname, '../../public/data/demo/points/bishkek.json'), 'utf8'));
/** First and last year of the bundled data. */
const FIRST = bundled.start;
const LAST = bundled.end;
const FILL = -999;

const month = (y, m) => `${y}${String(m).padStart(2, '0')}`;

/** One variable, month by month. Months NASA does not have yet hold its fill value, as in real answers. */
function series(code, query, lastMonth, add = 0) {
  const out = {};
  for (let y = Number(query.get('start')); y <= Number(query.get('end')); y++) {
    for (let m = 1; m <= 12; m++) {
      const v = bundled.params[code]?.[(Math.min(y, LAST) - FIRST) * 12 + m - 1];
      out[month(y, m)] = v == null || month(y, m) > lastMonth ? FILL : Number((v + add).toFixed(2));
    }
  }
  return out;
}

const header = { fill_value: FILL, sources: ['MERRA2'], api: { version: 'v2.10.0' } };

function point(url, lastMonth) {
  const q = new URL(url).searchParams;
  const codes = q.get('parameters').split(',');
  return {
    geometry: { coordinates: [Number(q.get('longitude')), Number(q.get('latitude')), 700] },
    properties: { parameter: Object.fromEntries(codes.map((c) => [c, series(c, q, lastMonth)])) },
    header,
    parameters: Object.fromEntries(codes.map((c) => [c, { units: bundled.units[c] }])),
  };
}

function regional(url, lastMonth) {
  const q = new URL(url).searchParams;
  const code = q.get('parameters');
  const range = (name, step) => {
    const [from, to] = [`${name}-min`, `${name}-max`].map((k) => Number(q.get(k)));
    const list = [];
    for (let v = Math.ceil(from / step) * step; v <= to; v += step) list.push(v);
    return list;
  };
  const cells = range('latitude', 0.5).flatMap((lat) => range('longitude', 0.625).map((lon) => [lon, lat]));
  return {
    features: cells.map(([lon, lat], i) => ({ geometry: { coordinates: [lon, lat, 0] }, properties: { parameter: { [code]: series(code, q, lastMonth, (i % 7) * 0.1) } } })),
    header,
    parameters: { [code]: { units: bundled.units[code] } },
  };
}

/** A PNG of one colour (0xRRGGBB), or fully transparent without one. */
function png(width, height, rgb) {
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length, 0);
    body.copy(out, 4);
    out.writeUInt32BE(zlib.crc32(body), body.length + 4);
    return out;
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(width, 0);
  head.writeUInt32BE(height, 4);
  head.set([8, 6], 8); // 8 bits, RGBA
  const px = rgb === undefined ? [0, 0, 0, 0] : [rgb >> 16, (rgb >> 8) & 255, rgb & 255, 255];
  const row = Buffer.from([0, ...Array.from({ length: width }, () => px).flat()]);
  return Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), chunk('IHDR', head), chunk('IDAT', zlib.deflateSync(Buffer.concat(Array.from({ length: height }, () => row)))), chunk('IEND', Buffer.alloc(0))]);
}

/** Ground maps of a dry, level place at about 760 m with a low landslide hazard (colours from src/data/gibsColormaps.ts). */
function ground(url) {
  const q = new URL(url).searchParams;
  const layer = q.get('LAYERS') ?? '';
  const colour = layer.startsWith('ASTER') ? 12574476 : layer.startsWith('NDH') ? 16776908 : undefined;
  return png(Number(q.get('WIDTH')), Number(q.get('HEIGHT')), colour);
}

const allow = { 'access-control-allow-origin': '*' };

/**
 * Answer NASA POWER and the ground maps for every page of `context`; refuse all
 * other outside requests.
 *   lastMonth  newest month NASA has, "202511" (default: the bundled year is complete)
 *   delay(url) milliseconds before a POWER answer; Infinity = never answer
 */
async function standIn(context, { lastMonth = `${LAST}12`, delay = () => 0 } = {}) {
  await context.route('**/*', async (route) => {
    const url = route.request().url();
    const { hostname, pathname } = new URL(url);
    if (hostname === 'localhost') return route.continue();
    if (hostname === 'power.larc.nasa.gov') {
      const wait = delay(url);
      if (wait === Infinity) return undefined;
      if (wait) await new Promise((r) => setTimeout(r, wait));
      const body = JSON.stringify((pathname.endsWith('/regional') ? regional : point)(url, lastMonth));
      return route.fulfill({ status: 200, contentType: 'application/json', headers: allow, body }).catch(() => {});
    }
    if (pathname.endsWith('/wms.cgi')) return route.fulfill({ status: 200, contentType: 'image/png', headers: allow, body: ground(url) }).catch(() => {});
    return route.abort().catch(() => {});
  });
}

module.exports = { standIn, png, FIRST, LAST };

/**
 * The neural network that reads a question. Trained by scripts/ai/train.py,
 * run here without any library: about 275,000 weights of one byte each.
 */
import type { VarCode } from '../data/catalog';
import meta from './model.meta.json';
import { pairOf, pieces } from './text';

/** A variable, "everything", or something the site has no data for. */
export type Topic = VarCode | 'ALL' | 'NONE';
export type Direction = 'open' | 'up' | 'down';
export type Kind = 'trend' | 'forecast' | 'cause';
export type Lang = 'en' | 'ru' | 'ky';

type Name = keyof typeof meta.tensors;
export type Network = Record<Name, Float32Array>;

export const TOPICS = meta.topics as Topic[];
const DIRECTIONS = meta.directions as Direction[];
const KINDS = meta.kinds as Kind[];
const LANGS = meta.languages as Lang[];

export function readNetwork(buffer: ArrayBuffer): Network {
  const bytes = new Int8Array(buffer);
  return Object.fromEntries(
    Object.entries(meta.tensors).map(([name, t]) => {
      const size = t.shape.reduce((a, b) => a * b, 1);
      if (t.at + size > bytes.length) throw new Error('ask-model.bin is too short');
      return [name, Float32Array.from(bytes.subarray(t.at, t.at + size), (v) => v * t.scale)];
    }),
  ) as Network;
}

/** x · W + b */
function layer(x: Float32Array, w: Float32Array, b: Float32Array, relu = false): Float32Array {
  const out = Float32Array.from(b);
  for (let i = 0; i < x.length; i++) if (x[i]) for (let j = 0; j < b.length; j++) out[j] += x[i] * w[i * b.length + j];
  return relu ? out.map((v) => Math.max(0, v)) : out;
}

function softmax(x: Float32Array): number[] {
  const top = Math.max(...x);
  const e = Array.from(x, (v) => Math.exp(v - top));
  const sum = e.reduce((a, b) => a + b, 0);
  return e.map((v) => v / sum);
}

const D = meta.dim;

/** Mean of rows of the table of letter pieces. */
function meanOf(net: Network, rows: number[]): Float32Array {
  const v = new Float32Array(D);
  for (const r of rows) for (let d = 0; d < D; d++) v[d] += net.E[r * D + d];
  return rows.length ? v.map((x) => x / rows.length) : v;
}

export interface Reading {
  /** One probability per entry of TOPICS. */
  topics: number[];
  direction: Direction;
  directionP: number;
  kind: Kind;
  lang: Lang;
  /** For each word: how likely it belongs to the name of a place. */
  place: number[];
}

const best = <T>(names: T[], p: number[]): [T, number] => {
  const i = p.indexOf(Math.max(...p));
  return [names[i], p[i]];
};

export function read(net: Network, words: string[]): Reading {
  const vecs = words.map((w) => meanOf(net, pieces(w)));
  // a word is a place because of itself and its two neighbours on either side
  const place = words.map((_, i) => {
    const around = new Float32Array(D * 5);
    for (let k = 0; k < 5; k++) if (vecs[i + k - 2]) around.set(vecs[i + k - 2], k * D);
    return 1 / (1 + Math.exp(-layer(layer(around, net.P, net.Pb, true), net.Q, net.Qb)[0]));
  });
  // Istanbul must not sound like snow, so the topic is read without the name. If nothing else is left, it stays.
  const named = place.map((p) => p > 0.5);
  const all = named.every(Boolean);
  const rest = words.filter((_, i) => all || !named[i]);
  const kept = vecs.filter((_, i) => all || !named[i]);
  const x = new Float32Array(D * 3);
  for (let d = 0; d < D; d++) {
    x[d] = kept.reduce((s, v) => s + v[d], 0) / (kept.length || 1);
    x[D + d] = kept.length ? Math.max(...kept.map((v) => v[d])) : 0;
  }
  x.set(meanOf(net, rest.slice(1).map((w, i) => pairOf(rest[i], w))), D * 2);
  const out = layer(layer(x, net.H, net.Hb, true), net.O, net.Ob);
  let at = 0;
  const head = (n: number) => softmax(out.slice(at, (at += n)));
  const topics = head(TOPICS.length);
  const [direction, directionP] = best(DIRECTIONS, head(DIRECTIONS.length));
  const [kind] = best(KINDS, head(KINDS.length));
  const [lang] = best(LANGS, head(LANGS.length));
  return { topics, direction, directionP, kind, lang, place };
}

let job: Promise<Network> | undefined;
export function loadNetwork(): Promise<Network> {
  job ??= fetch(`${import.meta.env.BASE_URL}data/ask-model.bin`)
    .then((r) => {
      if (!r.ok) throw new Error(`ask-model.bin: HTTP ${r.status}`);
      return r.arrayBuffer();
    })
    .then(readNetwork)
    .catch((e: unknown) => {
      job = undefined; // the next question tries again
      throw e;
    });
  return job;
}

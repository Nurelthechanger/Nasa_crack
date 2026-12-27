/**
 * A question as numbers, exactly as in scripts/ai/train.py: words are cut into
 * pieces of 3 to 5 letters, so that "теплее", "потеплело" and a typo still look alike.
 */
import meta from './model.meta.json';

const SAME: Record<string, string> = { ө: 'о', ү: 'у', ң: 'н' };

/** Lower case, no accents; the Kyrgyz letters many phones lack count as о, у, н. */
export const plain = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[өүң]/g, (c) => SAME[c]);

export const wordsOf = (s: string): string[] => (plain(s).match(/[\p{L}\p{N}]+/gu) ?? []).slice(0, meta.maxWords);

/** FNV-1a, 32 bits. */
export function bucket(s: string): number {
  let x = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) x = Math.imul(x ^ s.charCodeAt(i), 0x01000193);
  return (x >>> 0) % meta.buckets;
}

const noDigits = (w: string) => w.replace(/\p{Nd}/gu, '0');

export function pieces(word: string): number[] {
  const w = `<${noDigits(word)}>`;
  const out = [bucket(w)];
  for (const n of [3, 4, 5]) for (let i = 0; i + n <= w.length; i++) out.push(bucket(w.slice(i, i + n)));
  return out.slice(0, meta.maxGrams);
}

export const pairOf = (a: string, b: string) => bucket(`${noDigits(a)} ${noDigits(b)}`);

/** Years named in a question. Plain rules: a year is a year in every language. */
import { plain } from './text';

const NUMBER: [RegExp, number][] = [
  [/(?<!\p{L})(ten|десять|он)(?!\p{L})/u, 10],
  [/(?<!\p{L})(twenty|двадцать|жыйырма)(?!\p{L})/u, 20],
  [/(?<!\p{L})(thirty|тридцать|отуз)(?!\p{L})/u, 30],
  [/(?<!\p{L})(forty|сорок|кырк)(?!\p{L})/u, 40],
];

/**
 * [from, to], or null when the question names no years. `end` is the last year
 * of the data; a year after it belongs to a forecast and is left out.
 */
export function periodOf(question: string, end: number): [number, number] | null {
  let q = plain(question);
  for (const [word, n] of NUMBER) q = q.replace(word, String(n));
  const years = [...q.matchAll(/(?<!\d)(?:19|20)\d\d(?!\d)/g)].map((m) => Number(m[0])).filter((y) => y <= end);
  if (years.length > 1) {
    const [a, b] = [Math.min(...years), Math.max(...years)];
    return a < b ? [a, b] : [a, end];
  }
  if (years.length === 1) {
    const until = new RegExp(`(until|till|before|up to|до)\\s+${years[0]}|${years[0]}\\S*\\s*(жылга )?чеин`, 'u').test(q);
    return until ? [0, years[0]] : [years[0], end];
  }
  const span = /(?<!\d)(\d{1,2})\s*-?\s*(years?|лет|года?|жыл\p{L}*)(?!\p{L})(\s*(ago|назад|мурун\p{L}*|илгери))?/u.exec(q);
  if (!span || Number(span[1]) < 3) return null;
  // "20 years ago" is a year to compare with, "the last 20 years" are twenty years
  return [end - Number(span[1]) + (span[3] ? 0 : 1), end];
}

/** The question is about one season; the tests look at whole years. */
export const namesSeason = (question: string) => /(?<!\p{L})(winters?|summers?|spring|autumn|зим\p{L}*|лет(о|ом|а|нии|няя|нее)|весн\p{L}*|осен\p{L}*|кыш\p{L}*|жаи(ы|ын|ында|кы)?|жаз(ында|гы)|куз(ундо|гу))(?!\p{L})/u.test(plain(question));

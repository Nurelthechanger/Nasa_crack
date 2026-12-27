/** What a question asks for: the network reads it, plain rules add the years and look the place up. */
import { read, TOPICS, type Direction, type Kind, type Lang, type Network, type Topic } from './model';
import { namesSeason, periodOf } from './period';
import { findPlace, type Gazetteer, type PlaceFound } from './places';
import { wordsOf } from './text';

export interface Understood {
  question: string;
  lang: Lang;
  topic: Topic;
  /** 0–1: how sure the network is of the topic. */
  sure: number;
  /** The next best topics, best first. */
  others: Topic[];
  direction: Direction;
  kind: Kind;
  place: PlaceFound;
  period: [number, number] | null;
  season: boolean;
  /** The question word by word; `weight` 0–1: how much the topic rests on this word. */
  words: { text: string; weight: number; place: boolean }[];
}

/** Below this the site asks back instead of guessing. */
export const SURE = 0.6;

export function understand(question: string, net: Network, places: Gazetteer, end: number): Understood | null {
  const words = wordsOf(question);
  if (!words.length) return null;
  const r = read(net, words);
  const order = r.topics.map((p, i) => ({ p, topic: TOPICS[i] })).sort((a, b) => b.p - a.p);
  const { topic, p: sure } = order[0];
  const place = findPlace(words, r.place, places);
  // how much surer the network is with a word than without it
  const k = TOPICS.indexOf(topic);
  const drop = words.map((_, i) => (words.length > 1 ? Math.max(0, sure - read(net, words.toSpliced(i, 1)).topics[k]) : 1));
  const most = Math.max(...drop, 0.02);
  // the words as they were typed
  const typed = question.match(/[\p{L}\p{M}\p{N}]+/gu) ?? [];
  return {
    question,
    lang: r.lang,
    topic,
    sure,
    others: order.slice(1, 4).map((o) => o.topic),
    // an unsure direction must not turn into a wrong "yes"
    direction: r.directionP >= 0.7 ? r.direction : 'open',
    kind: r.kind,
    place,
    period: periodOf(question, end),
    season: namesSeason(question),
    words: words.map((w, i) => ({ text: typed.length === words.length || i < typed.length ? typed[i] : w, weight: drop[i] / most, place: !!place && i >= place.at[0] && i <= place.at[1] })),
  };
}

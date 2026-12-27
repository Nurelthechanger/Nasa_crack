import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { readCities } from '../content/cities';
import { PRESETS } from '../content/places';
import { ASK } from '../content/i18n/ask';
import fixtures from './__fixtures__/ask.json';
import meta from './model.meta.json';
import { read, readNetwork, TOPICS } from './model';
import { namesSeason, periodOf } from './period';
import { ALIAS_TARGETS, buildGazetteer, findPlace } from './places';
import { wordsOf } from './text';
import { SURE, understand } from './understand';

const file = (f: string) => new URL(`../../public/data/${f}`, import.meta.url);
const bytes = readFileSync(file('ask-model.bin'));
const net = readNetwork(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer);
const towns = readCities(JSON.parse(readFileSync(file('cities.json'), 'utf8')) as Parameters<typeof readCities>[0]);
const places = buildGazetteer(towns);
const ask = (q: string) => understand(q, net, places, 2025)!;
const spot = (q: string) => {
  const p = ask(q).place;
  return p && ('spot' in p ? p.spot.name : `? ${p.unknown}`);
};

describe('the network in TypeScript', () => {
  it('gives the numbers of the Python version', () => {
    for (const f of fixtures) {
      const words = wordsOf(f.q);
      expect(words, f.q).toEqual(f.out.words);
      const r = read(net, words);
      r.topics.forEach((p, i) => expect(Math.abs(p - f.out.topic[i]), f.q).toBeLessThan(0.002));
      r.place.forEach((p, i) => expect(Math.abs(p - f.out.place[i]), f.q).toBeLessThan(0.002));
    }
  });
  it('reaches the score that the site states', () => {
    const test = fixtures.filter((f) => f.split === 'test');
    const right = test.filter((f) => f.topic.includes(ask(f.q).topic)).length;
    expect(test.length).toBe(meta.test.questions);
    expect(right / test.length).toBeCloseTo(meta.test.topic, 2);
    expect(meta.test.topic).toBeGreaterThan(meta.test.topicBySharedWords + 0.1);
    expect(meta.test.unknownTowns).toBeGreaterThan(0.97);
  });
  it('is not led astray by the name of a town', () => {
    // "холоднее в Стамбуле" was once read as the temperature of the ground (D19.10)
    for (const town of ['Стамбуле', 'Норильске', 'Душанбе', 'Гуанчжоу', 'Снежинске', 'Ветлуге', 'Кукуево']) {
      const u = ask(`Стало ли холоднее в ${town}?`);
      expect([u.topic, u.direction, u.sure > SURE], town).toEqual(['T2M', 'down', true]);
    }
  });
  it('is rarely sure of a wrong topic', () => {
    const wrong = fixtures.filter((f) => ask(f.q).sure >= SURE && !f.topic.includes(ask(f.q).topic));
    expect(wrong.length / fixtures.length).toBeLessThan(0.03);
  });
  it('survives an empty question, signs and a very long text', () => {
    expect(understand(' ?!', net, places, 2025)).toBeNull();
    expect(ask('жарче '.repeat(200)).topic).toBe('T2M');
    expect(TOPICS).toContain(ask('🌧️ 123').topic);
  });
});

describe('places', () => {
  it('finds towns with the endings of three languages', () => {
    expect(spot('Стало ли жарче в Оше?')).toBe('Osh');
    expect(spot('Ошто ысып кеттиби?')).toBe('Osh');
    expect(spot('is it hotter in osh')).toBe('Osh');
    expect(spot('Стало ли холоднее в Москве?')).toBe('Moscow');
    expect(spot('меньше снега в Нью-Йорке?')).toBe('New York');
    expect(spot('Почва в Джалал-Абаде высыхает?')).toBe('Jalal Abad');
    expect(spot('Караколдо жаан көбөйдүбү?')).toBe('Karakol');
    expect(spot('Did rainfall change in Cape Town?')).toBe('Cape Town');
    expect(spot('на Иссык-Куле стало теплее?')).toBe('Issyk-Kul shore (Cholpon-Ata)');
  });
  it('takes the capital for a country and says so', () => {
    const p = ask('Меняется ли климат в Кыргызстане?').place;
    expect(p && 'spot' in p && p.spot).toMatchObject({ name: 'Bishkek', country: true });
  });
  it('understands every example the site offers', () => {
    for (const [lang, T] of Object.entries(ASK))
      for (const q of T.examples) {
        const u = ask(q);
        expect(u.lang, q).toBe(lang);
        expect(u.sure, q).toBeGreaterThan(SURE);
        expect(u.topic, q).not.toBe('NONE');
        expect(u.place && 'spot' in u.place, q).toBe(true);
      }
  });
  it('sees no place where there is none, and admits an unknown one', () => {
    expect(spot('Дождей стало больше?')).toBeNull();
    expect(spot('is there less snow now')).toBeNull();
    expect(findPlace(['жарче', 'в', 'кукуево'], [0, 0, 0.9], places)).toMatchObject({ unknown: 'кукуево' });
  });
  it('finds the place of almost every hand-written question', () => {
    const wrong = fixtures.filter((f) => {
      const p = ask(f.q).place;
      const words = p ? wordsOf(f.q).slice(p.at[0], p.at[1] + 1) : [];
      return words.join(' ') !== (f.place === '-' ? '' : wordsOf(f.place).join(' '));
    });
    expect(wrong.map((f) => f.q).length, wrong.map((f) => `${f.q} → ${spot(f.q)}`).join('\n')).toBeLessThanOrEqual(6);
  });
  it('every other name leads somewhere', () => {
    for (const a of ALIAS_TARGETS) {
      const [name, area] = a.split(', ');
      expect(PRESETS.some((p) => p.id === a) || towns.some((t) => t.name === name && t.area.endsWith(area)), a).toBe(true);
    }
  });
});

describe('years', () => {
  it.each([
    ['с 1990 по 2010', [1990, 2010]],
    ['1995-2020', [1995, 2020]],
    ['since 1990', [1990, 2025]],
    ['1990-жылдан бери', [1990, 2025]],
    ['1990-жылдан 2010-жылга чейин', [1990, 2010]],
    ['жарче, чем в 1985?', [1985, 2025]],
    ['за последние 20 лет', [2006, 2025]],
    ['over the last twenty years', [2006, 2025]],
    ['акыркы 20 жылда', [2006, 2025]],
    ['чем 30 лет назад', [1995, 2025]],
    ['before 2000', [0, 2000]],
    ['в 2050 году', null],
    ['wind at 10 metres', null],
    ['летом', null],
  ] as const)('%s', (q, years) => expect(periodOf(q, 2025)).toEqual(years));
  it('notices a season, not the word for "years"', () => {
    for (const q of ['зимы стали теплее', 'жарко летом', 'are winters milder', 'кыш жылуу', 'жайында']) expect(namesSeason(q), q).toBe(true);
    for (const q of ['за 20 лет', 'жаан көбөйдүбү', 'Is it hotter?']) expect(namesSeason(q), q).toBe(false);
  });
});

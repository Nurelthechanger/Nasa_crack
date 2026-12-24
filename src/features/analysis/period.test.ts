import { describe, expect, it } from 'vitest';
import { periodWith } from './period';

const years: [number, number] = [1981, 2025];

describe('entering a year', () => {
  it('changes that end only', () => {
    expect(periodWith('from', 1995, [1981, 2025], years)).toEqual([1995, 2025]);
    expect(periodWith('to', 2010, [1995, 2025], years)).toEqual([1995, 2010]);
  });
  it('a year past the other end wins: the other end opens up', () => {
    expect(periodWith('from', 2005, [1985, 1995], years)).toEqual([2005, 2025]);
    expect(periodWith('to', 1990, [2005, 2015], years)).toEqual([1981, 1990]);
  });
  it('stays inside the record and covers at least three years', () => {
    expect(periodWith('from', 1900, [1990, 2000], years)).toEqual([1981, 2000]);
    expect(periodWith('from', 2025, [1981, 2025], years)).toEqual([2023, 2025]);
    expect(periodWith('to', 2050, [1981, 2000], years)).toEqual([1981, 2025]);
    expect(periodWith('to', 1981, [1981, 2025], years)).toEqual([1981, 1983]);
  });
});

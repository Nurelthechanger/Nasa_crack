import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { fold, readCities, searchPlaces } from './cities';

const towns = readCities(JSON.parse(readFileSync('public/data/cities.json', 'utf8')));
const first = (q: string) => searchPlaces(q, towns)[0];

describe('place search', () => {
  it('finds towns that are not quick picks', () => {
    expect(first('London')).toMatchObject({ name: 'London', area: 'United Kingdom' });
    const osh = first('osh');
    expect(osh).toMatchObject({ name: 'Osh', area: 'Kyrgyzstan' });
    expect(Math.abs(osh.lat - 40.53)).toBeLessThan(0.1);
    expect(Math.abs(osh.lon - 72.8)).toBeLessThan(0.1);
  });
  it('knows Russian names and forgives accents and hyphens', () => {
    expect(first('Ош').name).toBe('Osh');
    expect(first('джалал-абад').name).toBe('Jalal Abad');
    expect(first('zurich').area).toBe('Switzerland');
    expect(first('Лондон').area).toBe('United Kingdom');
    expect(fold('Орёл')).toBe('орел');
  });
  it('puts the larger town first and narrows by country', () => {
    expect(first('paris').area).toBe('France');
    expect(first('birmingham united states').area).toMatch(/United States/);
    expect(first('london, canada').area).toBe('Canada');
  });
  it('lists a place once: the quick pick, which works offline', () => {
    expect(searchPlaces('bishkek', towns).map((h) => h.id)).toEqual(['bishkek']);
    expect(first('madrid').id).toBe('madrid');
    expect(first('sydney').id).toBe('sydney');
  });
  it('works with the quick picks alone, and finds nothing for nonsense', () => {
    expect(searchPlaces('yakutsk')[0].id).toBe('yakutsk');
    expect(searchPlaces('', towns)).toEqual([]);
    expect(searchPlaces('qqzzx', towns)).toEqual([]);
  });
  it('has valid coordinates and a country for every town', () => {
    expect(towns.length).toBeGreaterThan(7000);
    expect(towns.filter((c) => !c.area || !c.name || Math.abs(c.lat) > 90 || Math.abs(c.lon) > 180)).toEqual([]);
  });
});

import { describe, expect, it } from 'vitest';
import { buildHash, parseHash } from './url';

describe('links from outside', () => {
  it('a place name may hold any character', () => {
    expect(parseHash('#compare?a=42.87,74.59,100%25&b=1,2,%D0%91%D0%B8%D1%88%D0%BA%D0%B5%D0%BA').compareA).toEqual({ lat: 42.87, lon: 74.59, name: '100%' });
    expect(parseHash('#compare?a=42.87,74.59,A,%20B').compareA?.name).toBe('A, B');
    expect(parseHash('#compare?a=42.87,74.59').compareA?.name).toBeUndefined();
  });

  it('nonsense opens the app instead of breaking it', () => {
    const junk = ['%', '%25', '%E0%A4%A', 'NaN', '-1e999', '<script>', '💥', '', ',,,', ';;;', '1,2;3', 'constructor', '__proto__'];
    for (const mode of ['explore', 'compare', 'cases', 'learn', '%', '']) {
      for (const j of junk) {
        const keys = ['lat', 'lon', 'name', 'v', 'from', 'to', 'basis', 'anom', 'a', 'b', 'id', 'step', 'scan', 'map', 'box', 'site', 'poly'];
        const state = parseHash(`#${mode}?${keys.map((k) => `${k}=${j}`).join('&')}`);
        expect(['explore', 'compare', 'cases', 'learn']).toContain(state.mode);
        expect(() => buildHash(state)).not.toThrow();
      }
    }
  });
});

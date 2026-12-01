import { describe, expect, it } from 'vitest';
import { offset } from '../src/life/ambient.ts';
import {
  dateBuildings,
  eraKey,
  eraOf,
  growth,
  guessYear,
  milestoneAt,
  MILESTONES,
  OPENED,
  paved,
  propThere,
  standing,
  type HistoryFile,
} from '../src/history/timeline.ts';

const c = { lng: -73.989, lat: 40.7033 };
/** A square footprint of `size` metres at (x, y) metres from the centre. */
const square = (x: number, y: number, size = 20, height = 12) => {
  const p = (dx: number, dy: number) => {
    const q = offset(c.lng, c.lat, x + dx, y + dy);
    return [q.lng, q.lat] as [number, number];
  };
  const h = size / 2;
  return { height, ring: [p(-h, -h), p(h, -h), p(h, h), p(-h, h), p(-h, -h)] };
};
const at = (x: number, y: number) => {
  const q = offset(c.lng, c.lat, x, y);
  return [q.lng, q.lat] as const;
};
const file = (years: [number, number, number][]): HistoryFile => ({
  area: 'dumbo',
  source: { name: 'test', dataset: '', licence: '' },
  retrieved: '2026-12-01',
  count: years.length,
  missing: 0,
  years: years.map(([x, y, year]) => [...at(x, y), year, null]),
});

describe('dating the buildings', () => {
  it('takes the earliest city record inside each footprint', () => {
    const buildings = [square(0, 0), square(100, 0)];
    const d = dateBuildings(buildings, file([[2, 1, 1910], [-3, 2, 1885], [100, 0, 1999]]));
    expect(Array.from(d.births)).toEqual([1885, 1999]);
    expect(Array.from(d.estimated)).toEqual([0, 0]);
    expect(d.matched).toBe(1);
  });

  it('estimates the rest from the records around them, and says how many were real', () => {
    const buildings = [square(0, 0), square(30, 0)];
    const d = dateBuildings(buildings, file([[2, 1, 1890], [10, 30, 1900], [-20, -20, 1880], [5, -30, 1920]]));
    expect(d.births[0]).toBe(1890);
    expect(d.estimated[1]).toBe(1);
    expect(d.births[1]).toBeGreaterThanOrEqual(1880);
    expect(d.births[1]).toBeLessThanOrEqual(1920);
    expect(d.matched).toBe(0.5);
  });

  it('with no records at all, guesses from height (and marks every guess)', () => {
    const d = dateBuildings([square(0, 0, 20, 8), square(50, 0, 30, 120)], null);
    expect(Array.from(d.estimated)).toEqual([1, 1]);
    expect(d.births[0]).toBeLessThan(1910);
    expect(d.births[1]).toBeGreaterThanOrEqual(1985);
    expect(guessYear(square(0, 0, 20, 8))).toBe(guessYear(square(0, 0, 20, 8)));
  });
});

describe('the playback', () => {
  it('buildings rise over about a second once their year comes', () => {
    expect(growth(1880, 1883)).toBe(0);
    expect(growth(1883, 1883)).toBe(0);
    expect(growth(1883.6, 1883)).toBeGreaterThan(0.3);
    expect(growth(1885, 1883)).toBe(1);
    expect(standing(Float32Array.from([1850, 1900, 1950, 2000]), 1925)).toBe(0.5);
  });

  it('carriages, then early cars, then today’s; dirt lanes paved around 1900', () => {
    expect(eraOf(1850)).toBe('carriage');
    expect(eraOf(1920)).toBe('vintage');
    expect(eraOf(1990)).toBe('modern');
    expect(paved(1850)).toBe(0);
    expect(paved(1900)).toBeGreaterThan(0.3);
    expect(paved(1930)).toBe(1);
  });

  it('street things arrive in their time, and props are rebuilt only then', () => {
    expect(propThere('tree', 1800)).toBe(true);
    expect(propThere('zebra', 1900)).toBe(false);
    expect(propThere('zebra', 1960)).toBe(true);
    expect(propThere('sign', 1910)).toBe(false);
    expect(propThere('tree', 1900, true)).toBe(false);
    expect(eraKey(1801)).toBe(eraKey(1820));
    expect(eraKey(1884)).toBeGreaterThan(eraKey(1882));
  });

  it('bridges open in their year, and milestones show for a few seconds', () => {
    expect(OPENED['Brooklyn Bridge']).toBe(1883);
    expect(OPENED['Manhattan Bridge']).toBe(1909);
    expect(milestoneAt('dumbo', 1883.5)?.text).toContain('Brooklyn Bridge');
    expect(milestoneAt('dumbo', 1890)).toBeNull();
    for (const list of Object.values(MILESTONES)) for (let i = 1; i < list.length; i++) expect(list[i].year).toBeGreaterThan(list[i - 1].year);
  });
});

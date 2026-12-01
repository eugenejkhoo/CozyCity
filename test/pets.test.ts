import { describe, expect, it } from 'vitest';
import type { AreaData } from '../src/area/data.ts';
import { CITIES } from '../src/cities.ts';
import { patternOf, straysFor } from '../src/culture/strays.ts';
import { offset } from '../src/life/ambient.ts';
import { FIRST_STRAY, PetLife, SILL, STRAY_STAYS } from '../src/life/pets.ts';
import { metres, RoadGraph, seeded } from '../src/sim.ts';

describe("the neighbourhood's cats and dogs", () => {
  const all = CITIES.flatMap((c) => c.areas.map((a) => ({ city: c.theme, area: a.id })));

  it('every neighbourhood has its own, the same every time', () => {
    for (const { city, area } of all) {
      const animals = straysFor(city, area);
      expect(animals.length).toBeGreaterThanOrEqual(3);
      expect(straysFor(city, area)).toEqual(animals);
      expect(new Set(animals.map((s) => s.name)).size).toBe(animals.length);
    }
    const ids = all.flatMap(({ city, area }) => straysFor(city, area).map((s) => s.id));
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('they belong to places: a temple cat in Asakusa, a shop cat in Chinatown, a bodega cat in the West Village', () => {
    expect(straysFor('tokyo', 'asakusa').some((s) => s.kind === 'cat' && s.haunt === 'temple')).toBe(true);
    expect(straysFor('singapore', 'chinatown').some((s) => s.kind === 'cat' && s.haunt === 'shop')).toBe(true);
    expect(straysFor('newyork', 'west-village').some((s) => s.haunt === 'bodega')).toBe(true);
  });

  it('each has a pattern that suits its kind, and a trait', () => {
    for (const { city, area } of all)
      for (const s of straysFor(city, area)) {
        expect(patternOf(s.pattern).kinds).toContain(s.kind);
        expect(s.trait.length).toBeGreaterThan(5);
      }
  });
});

describe('napping and wandering by', () => {
  // A small grid of footpaths, 40 m apart, with a row of shops facing one of them.
  const c = { lng: 139.796, lat: 35.714 };
  const p = (x: number, y: number) => {
    const q = offset(c.lng, c.lat, x * 40, y * 40);
    return [q.lng, q.lat] as [number, number];
  };
  const lines = [];
  for (let i = -4; i <= 4; i++) {
    lines.push({ cls: 'path', coords: [p(-4, i), p(4, i)] });
    lines.push({ cls: 'path', coords: [p(i, -4), p(i, 4)] });
  }
  const g = RoadGraph.build(lines);
  const shop = (x: number) => {
    const ring = [offset(c.lng, c.lat, x, 6), offset(c.lng, c.lat, x + 12, 6), offset(c.lng, c.lat, x + 12, 18), offset(c.lng, c.lat, x, 18)].map((q) => [q.lng, q.lat] as [number, number]);
    return { ring: [...ring, ring[0]], height: 10, base: 0 };
  };
  const data = { buildings: [shop(-30), shop(-14), shop(2)], stores: [], water: [] } as unknown as AreaData;
  const animals = straysFor('tokyo', 'asakusa');
  const life = (day = '2026-12-01') => new PetLife(g, { ...c, radius: 700 }, data, [], [], () => true, () => false, 2, seeded(3), 0, animals, day);

  it('two nap today (cats up on a windowsill), a different two another day', () => {
    const l = life();
    expect(l.napping).toHaveLength(2);
    const sills = l.views().filter((v) => v.pose === 'nap');
    expect(sills).toHaveLength(2);
    for (const v of sills) expect(v.y).toBe(SILL);
    const days = new Set(['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04'].map((d) => life(d).napping.join()));
    expect(days.size).toBeGreaterThan(1);
  });

  it('one of the others wanders by now and then: not straight away, then once it is time, one at a time', () => {
    const l = life();
    expect(l.maybeVisit(10)).toBeNull();
    const s = l.maybeVisit(FIRST_STRAY[1] + 1);
    expect(s).not.toBeNull();
    expect(l.napping).not.toContain(s!.id);
    expect(l.maybeVisit(FIRST_STRAY[1] + 2)).toBeNull();
    expect(l.visiting).toEqual([s!.id]);
  });

  it('wanders near its haunt for a few minutes, then wanders off', () => {
    const l = new PetLife(g, { ...c, radius: 700 }, data, [], [], () => true, () => false, 2, seeded(3), 0);
    l.bring(animals[0]);
    const start = l.views()[0];
    let far = 0;
    const poses = new Set<string>();
    for (let t = 0; t < STRAY_STAYS[1] + 10; t += 0.1) {
      l.step(0.1);
      const v = l.views()[0];
      if (!v) break;
      poses.add(v.pose);
      far = Math.max(far, metres(v, start));
    }
    expect(far).toBeGreaterThan(20);
    expect(far).toBeLessThan(240);
    expect(poses.has('walk')).toBe(true);
    expect(l.views()).toHaveLength(0);
  });
});

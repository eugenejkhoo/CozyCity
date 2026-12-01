import { describe, expect, it } from 'vitest';
import type { AreaData } from '../src/area/data.ts';
import { CITIES } from '../src/cities.ts';
import { patternOf, PATTERNS, straysFor } from '../src/culture/strays.ts';
import { DEFAULTS, FREE_SHELTER, Journal, PLUS_SHELTER, type Store } from '../src/journal.ts';
import { offset } from '../src/life/ambient.ts';
import { FIRST_STRAY, PetLife, STRAY_STAYS } from '../src/life/pets.ts';
import { metres, RoadGraph, seeded } from '../src/sim.ts';

const memory = (init: Record<string, string> = {}): Store & { data: Record<string, string> } => ({
  data: { ...init },
  getItem(k) {
    return this.data[k] ?? null;
  },
  setItem(k, v) {
    this.data[k] = v;
  },
});

describe('strays', () => {
  const all = CITIES.flatMap((c) => c.areas.map((a) => ({ city: c.theme, area: a.id })));

  it('every neighbourhood has its own strays, the same every time', () => {
    for (const { city, area } of all) {
      const strays = straysFor(city, area);
      expect(strays.filter((s) => !s.rare).length).toBeGreaterThan(0);
      expect(straysFor(city, area)).toEqual(strays);
      expect(new Set(strays.map((s) => s.name)).size).toBe(strays.length);
    }
    const ids = all.flatMap(({ city, area }) => straysFor(city, area).map((s) => s.id));
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('strays belong to places: a temple cat in Asakusa, a beach dog at Bondi, a bodega cat in New York', () => {
    expect(straysFor('tokyo', 'asakusa').some((s) => s.kind === 'cat' && s.haunt === 'temple')).toBe(true);
    expect(straysFor('sydney', 'bondi').some((s) => s.kind === 'dog' && s.haunt === 'beach')).toBe(true);
    expect(straysFor('singapore', 'chinatown').some((s) => s.kind === 'cat' && s.haunt === 'shop')).toBe(true);
    for (const a of ['west-village', 'times-square', 'dumbo']) expect(straysFor('newyork', a).some((s) => s.haunt === 'bodega')).toBe(true);
  });

  it('each has a pattern that suits its kind (rarer patterns only for the rare ones), and a trait', () => {
    for (const { city, area } of all)
      for (const s of straysFor(city, area)) {
        const p = patternOf(s.pattern);
        expect(p.kinds).toContain(s.kind);
        expect(!!p.rare).toBe(!!s.rare);
        expect(s.trait.length).toBeGreaterThan(5);
      }
    expect(PATTERNS.some((p) => p.rare && p.kinds.includes('cat'))).toBe(true);
    expect(PATTERNS.some((p) => p.rare && p.kinds.includes('dog'))).toBe(true);
  });
});

describe('the journal (kept in this browser)', () => {
  const pet = (i: number) => ({ id: `p${i}`, kind: 'cat' as const, name: `Cat ${i}`, pattern: 'calico', trait: 'naps', city: 'tokyo', area: 'asakusa', title: 'the temple cat' });

  it('adopts once per stray, up to the shelter size (bigger with Plus)', () => {
    const j = new Journal(memory());
    expect(j.adopt(pet(0), '2026-12-01')).toBe(true);
    expect(j.adopt(pet(0), '2026-12-01')).toBe(false);
    for (let i = 1; i < FREE_SHELTER + 3; i++) j.adopt(pet(i), '2026-12-01');
    expect(j.data.pets).toHaveLength(FREE_SHELTER);
    expect(j.full).toBe(true);
    j.data.plus = true;
    expect(j.capacity).toBe(PLUS_SHELTER);
    expect(j.adopt(pet(50), '2026-12-02')).toBe(true);
  });

  it('remembers across visits, and copes with broken or missing storage', () => {
    const store = memory();
    const j = new Journal(store);
    j.adopt(pet(0), '2026-12-01');
    j.meet('asakusa-1', '2026-12-01');
    expect(new Journal(store).data.pets[0].name).toBe('Cat 0');
    expect(new Journal(store).metOn('asakusa-1')).toBe('2026-12-01');
    expect(new Journal(memory({ 'cozy-city-journal': '{not json' })).data).toEqual(DEFAULTS);
    const none = new Journal(null);
    expect(none.adopt(pet(1), '2026-12-01')).toBe(true);
  });

  it('the interactive layer switch turns every part off', () => {
    const j = new Journal(memory());
    expect(j.on('strays')).toBe(true);
    j.set('interactive', false);
    expect(j.on('strays')).toBe(false);
    expect(j.on('pets')).toBe(false);
    j.set('interactive', true);
    j.set('moments', false);
    expect(j.on('moments')).toBe(false);
    expect(j.on('strays')).toBe(true);
  });
});

describe('strays wandering', () => {
  // A small grid of footpaths, 40 m apart.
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
  const data = { buildings: [], stores: [], water: [] } as unknown as AreaData;
  const stray = straysFor('tokyo', 'asakusa')[0];
  const life = () => new PetLife(g, { ...c, radius: 700 }, data, [], [], () => true, () => false, 2, seeded(3), 0);

  it('turns up rarely: not straight away, then once it is time', () => {
    const l = life();
    expect(l.maybeVisit(10, [stray])).toBeNull();
    expect(l.maybeVisit(FIRST_STRAY[1] + 1, [stray])?.id).toBe(stray.id);
    // One at a time.
    expect(l.maybeVisit(FIRST_STRAY[1] + 2, [stray])).toBeNull();
    expect(l.visiting).toEqual([stray.id]);
  });

  it('wanders near its haunt for a few minutes, then wanders off', () => {
    const l = life();
    l.bring(stray);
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

  it('once adopted, it trots off home', () => {
    const l = life();
    l.bring(stray);
    for (let i = 0; i < 20; i++) l.step(0.1);
    l.adopted(stray.id);
    expect(l.visiting).toEqual([]);
    for (let i = 0; i < 40; i++) l.step(0.1);
    expect(l.views()).toHaveLength(0);
  });
});

import { describe, expect, it } from 'vitest';
import type { AreaData } from '../src/area/data.ts';
import { CITIES } from '../src/cities.ts';
import { catalogue, landmarkStamp, placeStamp, seasonalStamps } from '../src/culture/stamps.ts';
import { offset } from '../src/life/ambient.ts';
import { CHANCE_PER_CHECK, FIRST_MOMENT, Moments } from '../src/life/moments.ts';
import type { Place } from '../src/life/places.ts';
import { metres, RoadGraph, seeded } from '../src/sim.ts';

describe('stamp book', () => {
  const all = catalogue();
  it('has one stamp per neighbourhood, landmark, festival and rare moment, each once', () => {
    expect(new Set(all.map((s) => s.id)).size).toBe(all.length);
    for (const c of CITIES) for (const a of c.areas) expect(all.some((s) => s.id === placeStamp(a.id))).toBe(true);
    expect(all.some((s) => s.id === landmarkStamp('asakusa', 'Kaminarimon'))).toBe(true);
    expect(all.some((s) => s.id === landmarkStamp('circular-quay', 'Sydney Harbour Bridge'))).toBe(true);
    expect(all.filter((s) => s.kind === 'moment').map((s) => s.id)).toEqual(['moment:busker', 'moment:wedding', 'moment:rooftop-cat', 'moment:kites']);
  });

  it('festivals and seasons stamp only what that city has', () => {
    expect(seasonalStamps('tokyo', ['illumination', 'lanterns'], 'sakura', false, false)).toEqual(['festival:tokyo:illumination', 'festival:tokyo:sakura']);
    expect(seasonalStamps('newyork', [], 'green', true, true)).toEqual(['festival:newyork:snow', 'festival:newyork:new-year']);
    // Lantern streets hang all year: not a festival stamp.
    expect(seasonalStamps('singapore', ['lanterns'], 'green', false, false)).toEqual([]);
  });
});

describe('rare moments', () => {
  const c = { lng: 103.8445, lat: 1.283, radius: 700, id: 'test' };
  const at = (x: number, y: number) => offset(c.lng, c.lat, x, y);
  const pt = (x: number, y: number) => {
    const p = at(x, y);
    return [p.lng, p.lat] as [number, number];
  };
  // Footpaths every 40 m, an open square at the middle, a big park to the east.
  const lines = [];
  for (let i = -4; i <= 4; i++) {
    lines.push({ cls: 'path', coords: [pt(-160, i * 40), pt(160, i * 40)] });
    lines.push({ cls: 'path', coords: [pt(i * 40, -160), pt(i * 40, 160)] });
  }
  const g = RoadGraph.build(lines);
  const park = [pt(60, -60), pt(160, -60), pt(160, 60), pt(60, 60), pt(60, -60)];
  const data = { buildings: [], stores: [], water: [], parks: [park], sand: [] } as unknown as AreaData;
  const places: Place[] = [{ ...at(10, 10), category: 'plaza', weight: 36, name: 'The Square' }];
  const make = (now = 0) => new Moments(g, c, data, places, [], () => true, () => false, (h) => h, seeded(4), now);

  it('can have a busker in the square, kites in the park and a rooftop cat where there are roofs', () => {
    const m = make();
    expect(m.possible).toContain('busker');
    expect(m.possible).toContain('kites');
    expect(m.possible).not.toContain('wedding');
  });

  it('never in the first minutes, only now and then, and not when switched off', () => {
    const m = make();
    const ctx = { hour: 15, weekday: 6, wet: 0, allowed: true };
    expect(m.maybeStart(30, ctx)).toBeNull();
    // Switched off: nothing, ever.
    for (let t = FIRST_MOMENT[1]; t < 4000; t += 60) expect(m.maybeStart(t, { ...ctx, allowed: false })).toBeNull();
    let started = 0;
    const n = make();
    for (let t = FIRST_MOMENT[1] + 1; t < FIRST_MOMENT[1] + 600; t += 1) if (n.maybeStart(t, ctx)) started++;
    // Ten minutes of checks after the first chance: one (it then rests for a while), not many.
    expect(started).toBeLessThanOrEqual(1);
    expect(CHANCE_PER_CHECK).toBeLessThan(0.5);
  });

  it('a busker draws a crowd that gathers, faces them, then wanders off', () => {
    const m = make();
    expect(m.start('busker')).toBe(true);
    const where = m.current!.where;
    expect(m.current!.name).toBe('The Square');
    expect(m.folk().length).toBe(1);
    for (let i = 0; i < 900; i++) m.step(0.1);
    const crowd = m.folk().filter((f) => f.pose !== 'walk');
    expect(crowd.length).toBeGreaterThan(6);
    for (const f of crowd.slice(1)) {
      // Each watcher faces the busker.
      const want = Math.atan2(where.lat - f.lat, (where.lng - f.lng) * Math.cos((f.lat * Math.PI) / 180));
      expect(Math.abs(Math.atan2(Math.sin(want - f.heading), Math.cos(want - f.heading)))).toBeLessThan(0.05);
      expect(metres(f, where)).toBeLessThan(9);
    }
    expect(m.props().map((p) => p.model).sort()).toEqual(['guitar', 'hat']);
    for (let i = 0; i < 3000; i++) m.step(0.1);
    expect(m.current).toBeNull();
    expect(m.folk()).toEqual([]);
  });

  it('kites fly from the park on strings', () => {
    const m = make();
    expect(m.start('kites')).toBe(true);
    for (let i = 0; i < 300; i++) m.step(0.1);
    const kites = m.kites();
    expect(kites.length).toBeGreaterThan(0);
    for (const k of kites) {
      expect(k.y).toBeGreaterThan(10);
      expect(metres(k, k.hand)).toBeGreaterThan(10);
    }
  });
});

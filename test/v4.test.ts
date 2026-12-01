import { describe, expect, it } from 'vitest';
import type { Building } from '../src/area/data.ts';
import { findArea } from '../src/cities.ts';
import { crossingStripes, findCrossings, STRIPE } from '../src/culture/crossings.ts';
import { chooseFacade, realColour, seedOf } from '../src/culture/facades.ts';
import { MIDNIGHT, newYearNotes, nextShow, showAt, showNight, showsOn, viewingCrowd } from '../src/culture/fireworks.ts';
import { RoadIndex } from '../src/culture/props.ts';
import { THEMES } from '../src/culture/themes.ts';
import { offset } from '../src/life/ambient.ts';
import { caption, meal, placeLabel, type Doing } from '../src/life/captions.ts';
import type { Place } from '../src/life/places.ts';
import { settleSnow } from '../src/life/snow.ts';
import { launchSites } from '../src/life/viewing.ts';
import { windowShare } from '../src/life/windows.ts';
import { GAP, Notes, passed, type NoteState } from '../src/notes.ts';
import { buildingGeometry, signedArea, STYLES, type BuildingSpec } from '../src/scene/buildings.ts';
import { metres, RoadGraph } from '../src/sim.ts';

/** A footprint from local metres around a point. */
const ring = (pts: [number, number][], lng = 103.85, lat = 1.29): [number, number][] => {
  const k = 111_320 * Math.cos((lat * Math.PI) / 180);
  const r = pts.map(([x, y]) => [lng + x / k, lat + y / 110_540] as [number, number]);
  return [...r, r[0]];
};
const building = (pts: [number, number][], height: number, colour?: string): Building => ({ id: 1, ring: ring(pts), height, base: 0, colour });

describe('miniature-model buildings: facades', () => {
  const sg = findArea('singapore', 'chinatown').area;
  const ny = findArea('new-york', 'west-village').area;
  const square = [
    [0, 0],
    [12, 0],
    [12, 12],
    [0, 12],
  ] as [number, number][];

  it('takes the real colour from the map first: glass stays glass, brick stays brick', () => {
    expect(chooseFacade(building(square, 20, '#5a81a0'), 'home', THEMES.singapore, sg, '#5a81a0').facade).toBe('glass');
    expect(chooseFacade(building(square, 20, '#bd8161'), 'home', THEMES.singapore, sg, '#bd8161').facade).toBe('brick');
    expect(realColour('White')).toBe('#f6f3ee');
    expect(realColour('#abc')).toBe('#aabbcc');
    expect(realColour('sparkly')).toBeNull();
  });

  it('styles the rest by city, height and use', () => {
    // Low Chinatown buildings are shophouses with clay roofs and shops below.
    const shophouse = chooseFacade(building(square, 12), 'shop', THEMES.singapore, sg);
    expect(shophouse.facade).toBe('shophouse');
    expect(shophouse.shopfront).toBe(true);
    // A tall office tower is glass anywhere.
    expect(chooseFacade(building(square, 120), 'office', THEMES.singapore, sg).facade).toBe('glass');
    // New York walk-ups are brick.
    expect(chooseFacade(building(square, 18), 'home', THEMES.newyork, ny).facade).toBe('brick');
    expect(chooseFacade(building(square, 18), 'home', THEMES.tokyo, findArea('tokyo', 'asakusa').area).facade).toBe('tiled');
  });

  it('gives every building a stable seed', () => {
    const b = building(square, 20);
    expect(seedOf(b)).toBe(seedOf({ ...b }));
    expect(seedOf(b)).toBeGreaterThanOrEqual(0);
    expect(seedOf(b)).toBeLessThan(1);
  });
});

describe('miniature-model buildings: geometry', () => {
  const k = 111_320 * Math.cos((1.29 * Math.PI) / 180);
  const toLocal = (lng: number, lat: number) => ({ x: (lng - 103.85) * k, z: -(lat - 1.29) * 110_540 });
  const spec = (pts: [number, number][], height: number, shopfront = false): BuildingSpec => ({
    ring: ring(pts),
    height,
    base: 0,
    seed: 0,
    index: 0,
    choice: { facade: 'rendered', colour: '#ffffff', roof: '#cccccc', shopfront },
  });
  const triangles = (g: { geometry: import('three').BufferGeometry }) => {
    const pos = g.geometry.getAttribute('position');
    const idx = g.geometry.getIndex()!.array;
    const out: { a: number[]; b: number[]; c: number[] }[] = [];
    for (let i = 0; i < idx.length; i += 3) out.push({ a: [pos.getX(idx[i]), pos.getY(idx[i]), pos.getZ(idx[i])], b: [pos.getX(idx[i + 1]), pos.getY(idx[i + 1]), pos.getZ(idx[i + 1])], c: [pos.getX(idx[i + 2]), pos.getY(idx[i + 2]), pos.getZ(idx[i + 2])] });
    return out;
  };
  const cross = (t: { a: number[]; b: number[]; c: number[] }) => {
    const u = [t.b[0] - t.a[0], t.b[1] - t.a[1], t.b[2] - t.a[2]];
    const v = [t.c[0] - t.a[0], t.c[1] - t.a[1], t.c[2] - t.a[2]];
    return [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
  };
  const L = [
    [0, 0],
    [30, 0],
    [30, 10],
    [10, 10],
    [10, 30],
    [0, 30],
  ] as [number, number][];

  it('walls face outward and count bays and floors in their texture coordinates', () => {
    for (const pts of [L, [...L].reverse()]) {
      const parts = buildingGeometry([spec(pts, 21)], toLocal);
      const wall = parts.find((p) => p.style === 'rendered')!;
      const c = signedArea(pts.map(([x, y]) => ({ x, z: -y })));
      expect(Math.abs(c)).toBeGreaterThan(0);
      // Walls are vertical, with unit horizontal normals.
      const stored = wall.geometry.getAttribute('normal');
      for (const t of triangles(wall)) expect(Math.abs(cross(t)[1])).toBeLessThan(1e-6);
      for (let i = 0; i < stored.count; i++) expect(Math.hypot(stored.getX(i), stored.getZ(i))).toBeCloseTo(1, 5);
      // Normals agree with the winding.
      const pos = wall.geometry.getAttribute('position');
      const nor = wall.geometry.getAttribute('normal');
      const idx = wall.geometry.getIndex()!.array;
      for (let i = 0; i < idx.length; i += 3) {
        const t = { a: [pos.getX(idx[i]), pos.getY(idx[i]), pos.getZ(idx[i])], b: [pos.getX(idx[i + 1]), pos.getY(idx[i + 1]), pos.getZ(idx[i + 1])], c: [pos.getX(idx[i + 2]), pos.getY(idx[i + 2]), pos.getZ(idx[i + 2])] };
        const n = cross(t);
        expect(n[0] * nor.getX(idx[i]) + n[2] * nor.getZ(idx[i])).toBeGreaterThan(0);
      }
      // u runs in bays around the walls, v in floors up them.
      const uv = wall.geometry.getAttribute('uv');
      let uMin = Infinity;
      let uMax = -Infinity;
      let vMax = 0;
      for (let i = 0; i < uv.count; i++) {
        uMin = Math.min(uMin, uv.getX(i));
        uMax = Math.max(uMax, uv.getX(i));
        vMax = Math.max(vMax, uv.getY(i));
      }
      expect(uMax - uMin).toBeCloseTo(120 / STYLES.rendered.bay, 1);
      expect(vMax).toBeCloseTo(21 / STYLES.rendered.floor, 5);
    }
  });

  it('roofs cover the whole footprint (an L too), facing up', () => {
    const roof = buildingGeometry([spec(L, 21)], toLocal).find((p) => p.style === 'roof')!;
    let area = 0;
    for (const t of triangles(roof)) {
      const n = cross(t);
      expect(n[1]).toBeGreaterThan(0);
      area += n[1] / 2;
    }
    expect(area).toBeCloseTo(500, 0);
  });

  it('puts shops at street level when the building has them', () => {
    const parts = buildingGeometry([spec(L, 21, true)], toLocal);
    expect(parts.map((p) => p.style).sort()).toEqual(['rendered', 'roof', 'shop']);
  });
});

describe('lit windows (continuous)', () => {
  it('offices are dark at 2 am and busy at 10 am; homes glow in the evening', () => {
    const uses = ['office', 'home', 'home', 'office'] as const;
    const at = (hour: number, weekday = 3) => windowShare([...uses], { hour, weekday, wet: 0 });
    expect(at(2)[0]).toBeLessThan(0.08);
    expect(at(10)[0]).toBeGreaterThan(0.4);
    expect(at(20)[1]).toBeGreaterThan(at(14)[1]);
    for (const v of at(21)) expect(v).toBeLessThanOrEqual(0.95);
  });
});

describe('zebra crossings', () => {
  // A plus-shaped junction of a secondary road and a minor road.
  const c = { lng: 103.85, lat: 1.29 };
  const arm = (dx: number, dy: number) => {
    const p = offset(c.lng, c.lat, dx, dy);
    return [p.lng, p.lat] as [number, number];
  };
  const g = RoadGraph.build([
    { cls: 'secondary', coords: [arm(-80, 0), [c.lng, c.lat], arm(80, 0)] },
    { cls: 'minor', coords: [arm(0, -80), [c.lng, c.lat], arm(0, 80)] },
  ]);
  const crossings = findCrossings(g, new RoadIndex(g), { ...c, radius: 500 });

  it('crosses each arm just outside the junction, clear of the other road', () => {
    expect(crossings).toHaveLength(4);
    for (const x of crossings) {
      const d = metres(x, c);
      // Past the widest road's half width, and not far down the street.
      expect(d).toBeGreaterThan(7);
      expect(d).toBeLessThan(14);
    }
  });

  it('lays stripes along the road, spaced across it', () => {
    const stripes = crossingStripes(crossings, g, 'nowhere');
    expect(stripes.length).toBeGreaterThan(20);
    for (const s of stripes) {
      expect(s.model).toBe('zebra');
      expect(s.length).toBe(STRIPE.length);
    }
  });
});

describe('following someone: captions', () => {
  const places: Place[] = [
    { lng: 0, lat: 0, category: 'foodcourt', weight: 6, name: 'Maxwell Food Centre' },
    { lng: 0, lat: 0, category: 'restaurant', weight: 1, name: '一蘭' },
    { lng: 0, lat: 0, category: 'plaza', weight: 36 },
  ];
  const d = (o: Partial<Doing>): Doing => ({ walking: false, leaving: false, goal: -1, pose: 'stand', dog: false, balloon: false, kid: false, together: false, ...o });

  it('says where they are heading, and what they are doing once there', () => {
    expect(caption(d({ walking: true, goal: 0 }), places, 12)).toBe('Heading to Maxwell Food Centre');
    expect(caption(d({ goal: 0 }), places, 12.5)).toBe('Having lunch at Maxwell Food Centre');
    expect(caption(d({ goal: 0 }), places, 19)).toBe('Having dinner at Maxwell Food Centre');
    expect(caption(d({ goal: 2, pose: 'taichi' }), places, 7)).toBe('Doing tai chi in the square');
    expect(caption(d({ leaving: true, together: true, kid: true }), places, 20)).toBe('Heading home with family');
    expect(caption(d({ dog: true }), places, 8)).toBe('Walking the dog');
    expect(caption(d({}), places, 8)).toBe('Out for a stroll');
  });

  it('explains names not written in Latin letters', () => {
    expect(placeLabel(places[1])).toBe('一蘭 (a restaurant)');
    expect(placeLabel({ lng: 0, lat: 0, category: 'park', weight: 1 })).toBe('the park');
    expect(meal(8)).toBe('breakfast');
  });
});

describe('notes', () => {
  const base: NoteState = { hour: 11.5, weekday: 3, day: 'd3', area: 'chinatown', categories: new Set(['foodcourt', 'zoo', 'nightlife']), precipitation: 'none', festivals: [] };

  it('notices the moment as the clock passes it, not when you jump to a time', () => {
    expect(passed(11.8, 12.0, 11.9)).toBe(true);
    expect(passed(11.95, 12.0, 11.9)).toBe(false);
    expect(passed(23.9, 0.1, 0.01)).toBe(true);
    // Jumping hours ahead (choosing a time) says nothing.
    expect(passed(8, 13, 11.9)).toBe(false);
  });

  it('the lunch rush, then the zoo closing, at most one note per gap, never twice a day', () => {
    const n = new Notes();
    expect(n.check(base, 0)).toBeNull();
    expect(n.check({ ...base, hour: 11.95 }, 1)?.id).toBe('lunch');
    // Back and forth over noon: not again today.
    n.check({ ...base, hour: 11.5 }, 2);
    expect(n.check({ ...base, hour: 11.95 }, GAP + 10)).toBeNull();
    n.check({ ...base, hour: 16.7 }, GAP + 20);
    expect(n.check({ ...base, hour: 16.8 }, GAP + 21)?.id).toBe('zoo-closing');
    // Rain starts straight after: that note waits for the gap.
    expect(n.check({ ...base, hour: 16.81, precipitation: 'rain' }, GAP + 25)).toBeNull();
    expect(n.check({ ...base, hour: 16.82, precipitation: 'rain' }, 2 * GAP + 22)?.text).toContain('rain');
  });

  it('says what festival is on when you arrive, and when rain starts', () => {
    const n = new Notes();
    expect(n.check({ ...base, festivals: ['Christmas lights'] }, 0)?.text).toContain('Christmas lights');
    n.check(base, 100);
    expect(n.check({ ...base, precipitation: 'rain' }, 200)?.text).toContain('rain');
  });

  it('counts down to the fireworks', () => {
    const n = new Notes();
    n.check({ ...base, hour: 23.6 }, 0);
    expect(n.check({ ...base, hour: 23.8, fireworks: MIDNIGHT }, 60)?.id).toBe('fireworks');
  });
});

describe('New Year fireworks', () => {
  it('Sydney has a 9 pm show and the midnight show, running past midnight', () => {
    expect(showsOn('sydney', 'circular-quay', 11, 31).map((s) => s.start)).toEqual([21, MIDNIGHT]);
    expect(showAt('sydney', 'circular-quay', { month: 11, day: 31 }, 21.05)?.show.kind).toBe('fireworks');
    expect(showAt('sydney', 'circular-quay', { month: 11, day: 31 }, 22)).toBeNull();
    // Five past midnight on New Year's Day: still going.
    const late = showAt('sydney', 'circular-quay', { month: 0, day: 1 }, 0.08);
    expect(late?.show.start).toBe(MIDNIGHT);
    expect(late!.t).toBeGreaterThan(0);
    expect(showAt('sydney', 'circular-quay', { month: 0, day: 1 }, 1)).toBeNull();
    expect(nextShow('sydney', 'circular-quay', { month: 11, day: 31 }, 22)).toBe(MIDNIGHT);
  });

  it('confetti in Times Square; bells, not fireworks, in Tokyo and Shanghai; nothing on other nights', () => {
    expect(showsOn('newyork', 'times-square', 11, 31)[0].kind).toBe('confetti');
    expect(showsOn('newyork', 'dumbo', 11, 31)[0].kind).toBe('fireworks');
    expect(showsOn('tokyo', 'asakusa', 11, 31)).toEqual([]);
    expect(showsOn('shanghai', 'the-bund', 11, 31)).toEqual([]);
    expect(newYearNotes('tokyo', 'asakusa').map((n) => n.id)).toContain('joya');
    expect(showsOn('sydney', 'circular-quay', 6, 4)).toEqual([]);
    expect(showNight('sydney', 'circular-quay', { month: 0, day: 1 })).toBe(true);
    expect(showNight('sydney', 'circular-quay', { month: 0, day: 2 })).toBe(false);
  });

  it('crowds gather through the evening and go home after', () => {
    expect(viewingCrowd('singapore', 20)).toBe(0);
    expect(viewingCrowd('singapore', 23)).toBeGreaterThan(0.5);
    expect(viewingCrowd('singapore', 24.1)).toBe(1);
    expect(viewingCrowd('singapore', 25.5)).toBe(0);
    expect(viewingCrowd('sydney', 21)).toBeGreaterThan(0.4);
  });

  it('launches over open water near the middle when there is some, otherwise from the tallest roof', () => {
    const centre = { lng: 151.21, lat: -33.86 };
    // Water everywhere north of the centre.
    const north = (_lng: number, lat: number) => lat > centre.lat + 0.0004;
    const sites = launchSites(centre, 600, north, []);
    expect(sites.length).toBeGreaterThan(0);
    for (const s of sites) expect(north(s.lng, s.lat)).toBe(true);
    const roof = launchSites(centre, 600, () => false, [
      { ...offset(centre.lng, centre.lat, 50, 0), height: 30 },
      { ...offset(centre.lng, centre.lat, -60, 20), height: 80 },
    ]);
    expect(metres(roof[0], offset(centre.lng, centre.lat, -60, 20))).toBeLessThan(1);
  });
});

describe('snow', () => {
  it('settles while it snows, melts slowly after (faster in rain), and is already there if it is snowing when you arrive', () => {
    expect(settleSnow(-1, 0.016, 'snow', 0.5)).toBe(0.9);
    expect(settleSnow(-1, 0.016, 'none', 0)).toBe(0);
    let c = 0;
    for (let i = 0; i < 60 * 30; i++) c = settleSnow(c, 1 / 60, 'snow', 0.6);
    expect(c).toBeGreaterThan(0.8);
    let dry = c;
    let wet = c;
    for (let i = 0; i < 60 * 30; i++) {
      dry = settleSnow(dry, 1 / 60, 'none', 0);
      wet = settleSnow(wet, 1 / 60, 'rain', 0.5);
    }
    expect(dry).toBeGreaterThan(wet);
    expect(dry).toBeLessThan(c);
  });
});

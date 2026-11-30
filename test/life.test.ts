import { describe, expect, it } from 'vitest';
import { ActivityField, Birds, Boats, Footprints, lampPositions, offset, parkedCars, pointInRing, randomInRing } from '../src/life/ambient.ts';
import { Crowd } from '../src/life/crowd.ts';
import { pavementOffset, route, walkable, walkCost } from '../src/life/path.ts';
import { categorize, toPlace, type Place } from '../src/life/places.ts';
import { activity, streetLife, traffic, type Moment } from '../src/life/schedule.ts';
import { metres, RoadGraph, seeded, type Line } from '../src/sim.ts';

const at = (hour: number, weekday = 2, wet = 0): Moment => ({ hour, weekday, wet });

describe('categories', () => {
  it('maps tile POI classes to kinds of place', () => {
    expect(categorize('bar', 'nightclub')).toBe('nightlife');
    expect(categorize('beer', 'pub')).toBe('nightlife');
    expect(categorize('fast_food', 'food_court')).toBe('foodcourt');
    expect(categorize('shop', 'mall')).toBe('mall');
    expect(categorize('zoo', 'zoo')).toBe('zoo');
    expect(categorize('entrance', 'subway_entrance')).toBe('transit');
    expect(categorize('art_gallery', 'artwork')).toBeNull(); // statues don't draw crowds
    expect(categorize('bollard', 'bollard')).toBeNull();
  });
  it('makes nightclubs pull more than ordinary bars', () => {
    expect(toPlace(0, 0, 'bar', 'nightclub')!.weight).toBeGreaterThan(toPlace(0, 0, 'bar', 'bar')!.weight);
  });
});

describe('typical hours', () => {
  it('the zoo is busy by day and empty at night', () => {
    expect(activity('zoo', at(13))).toBeGreaterThan(0.5);
    expect(activity('zoo', at(23))).toBe(0);
    expect(activity('zoo', at(3))).toBe(0);
  });
  it('bars and clubs fill after dark, not at lunchtime', () => {
    expect(activity('nightlife', at(23))).toBeGreaterThan(activity('nightlife', at(13)));
    expect(activity('nightlife', at(13))).toBe(0);
  });
  it('Friday night runs into the small hours of Saturday', () => {
    const satEarly = activity('nightlife', at(1, 6));
    const wedEarly = activity('nightlife', at(1, 3));
    expect(satEarly).toBeGreaterThan(wedEarly);
  });
  it('offices are busy on weekdays, quiet at weekends', () => {
    expect(activity('office', at(10, 2))).toBeGreaterThan(0.7);
    expect(activity('office', at(10, 0))).toBeLessThan(0.1);
  });
  it('rain empties parks but not malls', () => {
    expect(activity('park', at(10, 6, 1))).toBeLessThan(activity('park', at(10, 6, 0)) * 0.3);
    expect(activity('mall', at(15, 6, 1))).toBe(activity('mall', at(15, 6, 0)));
  });
  it('traffic peaks at rush hour and dips in the small hours', () => {
    expect(traffic(at(8.5))).toBeGreaterThan(traffic(at(3)) * 4);
    expect(streetLife(at(18))).toBeGreaterThan(streetLife(at(3)));
  });
});

// A street with a footpath beside it and a trunk road (200 m) between two junctions.
const D = 0.0009; // ~100 m
const town: Line[] = [
  { cls: 'trunk', coords: [[103.85, 1.29], [103.85 + 2 * D, 1.29]] }, // 200 m: never walked along
  { cls: 'trunk', coords: [[103.85 + 2 * D, 1.29], [103.85 + 2 * D, 1.29 + 0.0002]] }, // 22 m: a crossing
  { cls: 'minor', coords: [[103.85, 1.29 + 0.0002], [103.85 + D, 1.29 + 0.0002], [103.85 + 2 * D, 1.29 + 0.0002]] },
  { cls: 'path', coords: [[103.85, 1.29], [103.85, 1.29 + 0.0002]] },
];

describe('walking', () => {
  const g = RoadGraph.build(town);
  it('never walks along trunk roads, but crosses them at junctions', () => {
    const long = g.edges.find((e) => e.cls === 'trunk' && e.len > 100)!;
    const crossing = g.edges.find((e) => e.cls === 'trunk' && e.len < 25)!;
    expect(walkCost(long)).toBe(Infinity);
    expect(walkable(crossing)).toBe(true);
    expect(walkCost({ ...long, cls: 'motorway' })).toBe(Infinity);
  });
  it('walks the pavements of ordinary streets, preferring quieter ones', () => {
    const street = { a: 0, b: 1, len: 200 };
    expect(walkCost({ ...street, cls: 'secondary' })).toBeLessThan(Infinity);
    expect(walkCost({ ...street, cls: 'secondary' })).toBeGreaterThan(walkCost({ ...street, cls: 'minor' }));
  });
  it('routes along the side street instead of the trunk road', () => {
    const start = g.nodes.findIndex((n) => n.lng === 103.85 && n.lat === 1.29);
    const end = g.nodes.findIndex((n) => Math.abs(n.lng - (103.85 + 2 * D)) < 1e-9 && n.lat === 1.29);
    const path = route(g, start, end)!;
    expect(path).not.toBeNull();
    // Up the footpath, along the minor street, back across the short crossing.
    expect(path.length).toBe(5);
  });
  it('keeps people on the pavement, clear of the carriageway', () => {
    const minor = g.edges.find((e) => e.cls === 'minor')!;
    const foot = g.edges.find((e) => e.cls === 'path')!;
    expect(pavementOffset(minor)).toBeGreaterThan(4);
    expect(pavementOffset(foot)).toBe(0);
  });
});

describe('crowd', () => {
  const g = RoadGraph.build(town);
  const bar: Place = { lng: 103.85 + D, lat: 1.29 + 0.00025, category: 'nightlife', weight: 4 };
  const office: Place = { lng: 103.85, lat: 1.29 + 0.0001, category: 'office', weight: 1.5 };

  it('shares people between places by how busy they are', () => {
    const c = new Crowd(g, [bar, office], ['#fff'], seeded(4));
    c.setTargets([1, 0], 2, 100, 0); // bar busy (night), office empty
    for (let i = 0; i < 40; i++) c.step(0.1);
    const s = c.stats();
    expect(s.byPlace[0]).toBe(8);
    expect(s.byPlace[1]).toBe(0);
  });

  it('caps the total and sends people home when a place quietens', () => {
    const c = new Crowd(g, [bar], ['#fff'], seeded(5));
    c.setTargets([1], 10, 6, 0);
    for (let i = 0; i < 60; i++) c.step(0.1);
    expect(c.stats().byPlace[0]).toBe(6);
    c.setTargets([0], 10, 6, 0); // closing time
    for (let i = 0; i < 3000; i++) c.step(0.1);
    expect(c.stats().total).toBe(0);
  });

  it('people stand near the place on the street network, never on the main road', () => {
    const c = new Crowd(g, [bar], ['#fff'], seeded(6));
    c.setTargets([1], 2, 100, 0);
    for (let i = 0; i < 1200; i++) c.step(0.1);
    const staying = c.people.filter((p) => p.spot);
    expect(staying.length).toBeGreaterThan(0);
    for (const p of staying) expect(metres(p.spot!, bar)).toBeLessThan(60);
    for (const p of c.people) {
      const v = c.view(p);
      expect(['walk', 'stand', 'sit', 'dance', 'peek']).toContain(v.pose);
    }
  });

  it('gathers outdoors when the nearest walkway is inside a building', () => {
    // A building covering the minor street's middle: the bar's nearest node is indoors.
    const roof = new Footprints([[[103.85 + D - 0.0001, 1.29 + 0.0001], [103.85 + D + 0.0001, 1.29 + 0.0001], [103.85 + D + 0.0001, 1.29 + 0.0003], [103.85 + D - 0.0001, 1.29 + 0.0003], [103.85 + D - 0.0001, 1.29 + 0.0001]]]);
    expect(roof.indoors(103.85 + D, 1.29 + 0.0002)).toBe(true);
    const c = new Crowd(g, [bar], ['#fff'], seeded(8), (lng, lat) => !roof.indoors(lng, lat));
    c.setTargets([1], 2, 100, 0);
    for (let i = 0; i < 1500; i++) c.step(0.1);
    const staying = c.people.filter((p) => p.spot);
    expect(staying.length).toBeGreaterThan(0);
    for (const p of staying) expect(metres(p.spot!, { lng: 103.85 + D, lat: 1.29 + 0.0002 })).toBeGreaterThan(15);
  });

  it('walks clear of shophouses built up to the kerb', () => {
    const street = RoadGraph.build([
      { cls: 'minor', coords: [[103.85, 1.29], [103.8505, 1.29], [103.851, 1.29], [103.8515, 1.29], [103.852, 1.29]] },
    ]);
    // A row of shophouses along the north side, 5 m from the centre line.
    const n = 1.29 + 0.000045;
    const row = new Footprints([[[103.85, n], [103.852, n], [103.852, 1.2903], [103.85, 1.2903], [103.85, n]]]);
    const c = new Crowd(street, [], ['#fff'], seeded(9), (lng, lat) => !row.indoors(lng, lat), 2);
    c.setTargets([], 1, 100, 8);
    let north = 0;
    let south = 0;
    for (let i = 0; i < 600; i++) {
      c.step(0.1);
      for (const p of c.people) {
        const v = c.view(p);
        if (v.pose !== 'walk' || !v.lateral) continue;
        const at = offset(v.lng, v.lat, -Math.sin(v.heading) * v.lateral, Math.cos(v.heading) * v.lateral);
        expect(row.indoors(at.lng, at.lat)).toBe(false);
        if (at.lat > 1.29) north++;
        else south++;
      }
    }
    expect(north).toBeGreaterThan(0); // squeezed to the kerb rather than through the shopfronts
    expect(south).toBeGreaterThan(0);
  });

  it('commuters vanish into offices rather than standing outside', () => {
    const c = new Crowd(g, [office], ['#fff'], seeded(7));
    c.setTargets([1], 2, 100, 0);
    for (let i = 0; i < 2000; i++) c.step(0.1);
    expect(c.people.every((p) => !p.spot)).toBe(true);
  });
});

describe('scenery', () => {
  const square: [number, number][] = [[0, 0], [0.001, 0], [0.001, 0.001], [0, 0.001], [0, 0]];
  it('finds points inside a park', () => {
    expect(pointInRing(0.0005, 0.0005, square)).toBe(true);
    expect(pointInRing(0.002, 0.0005, square)).toBe(false);
    const rand = seeded(1);
    for (let i = 0; i < 20; i++) {
      const p = randomInRing(square, rand)!;
      expect(pointInRing(p.lng, p.lat, square)).toBe(true);
    }
  });

  it('birds stay in their park on the ground and fly off together', () => {
    const b = new Birds([square], seeded(2));
    b.setCount(10);
    for (let i = 0; i < 3000; i++) b.step(0.05, 10);
    for (const bird of b.birds.filter((x) => x.state === 'ground')) expect(pointInRing(bird.lng, bird.lat, square)).toBe(true);
    expect(b.birds.length).toBe(10);
    // At dusk none are wanted: they fade away.
    for (let i = 0; i < 100; i++) b.step(0.05, 0);
    expect(b.birds.length).toBe(0);
  });

  it('boats stay on their river', () => {
    const river: [number, number][] = [[0, 0], [0.003, 0], [0.003, 0.002]];
    const boats = new Boats([river], seeded(3));
    boats.setCount(4);
    for (let i = 0; i < 5000; i++) boats.step(0.1);
    for (const boat of boats.boats) {
      expect(boat.pos).toBeGreaterThanOrEqual(0);
      expect(boat.pos).toBeLessThanOrEqual(boats.length());
    }
  });

  it('spaces streetlights along roads', () => {
    const g = RoadGraph.build([{ cls: 'minor', coords: [[0, 0], [0.0036, 0]] }]); // ~400 m
    const lamps = lampPositions(g, { lng: 0.0018, lat: 0 }, 40);
    expect(lamps.length).toBeGreaterThanOrEqual(9);
    expect(lamps.length).toBeLessThanOrEqual(11);
  });

  it('fills car parks with activity, keeping the same cars as it fills', () => {
    const lot: Place = { lng: 103.79, lat: 1.404, category: 'parking', weight: 0 };
    const day = parkedCars([lot], () => 0.9, ['#a', '#b']);
    const night = parkedCars([lot], () => 0.1, ['#a', '#b']);
    expect(day.length).toBe(8);
    expect(night.length).toBe(1);
    expect(night).toEqual(day.slice(0, 1));
  });

  it('finds where things are happening', () => {
    const f = new ActivityField();
    f.build([{ lng: 0, lat: 0, category: 'nightlife', weight: 4 }, { lng: 0.01, lat: 0.01, category: 'cafe', weight: 1 }], [1, 0]);
    expect(f.at(0, 0)).toBeGreaterThan(0.4);
    expect(f.at(0.01, 0.01)).toBe(0);
  });
});

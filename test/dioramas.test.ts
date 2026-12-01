import { describe, expect, it } from 'vitest';
import { buildAreaData, keepNear } from '../src/area/data.ts';
import { clipLine, clipRing, tileBounds, tileOf, tilesCovering, type TileFeature } from '../src/area/tiles.ts';
import { CITIES, findArea, type Area } from '../src/cities.ts';
import { festivals, treeLook } from '../src/culture/calendar.ts';
import { bridgesFrom, landmarksFor } from '../src/culture/landmarks.ts';
import { makeProps } from '../src/culture/props.ts';
import { THEMES } from '../src/culture/themes.ts';
import { Footprints, Harbour, inPolygon } from '../src/life/ambient.ts';
import { Crowd } from '../src/life/crowd.ts';
import { mainNetwork } from '../src/life/path.ts';
import type { Place } from '../src/life/places.ts';
import { activity } from '../src/life/schedule.ts';
import { railRuns, Trains } from '../src/life/trains.ts';
import { buildingUses, windowLevels } from '../src/life/windows.ts';
import { metres, RoadGraph, seeded } from '../src/sim.ts';

const day = (s: string) => new Date(`${s}T12:00:00Z`);

describe('cities', () => {
  it('has one neighbourhood in each of the five cities', () => {
    expect(CITIES.map((c) => c.id)).toEqual(['singapore', 'tokyo', 'sydney', 'new-york', 'shanghai']);
    for (const c of CITIES) {
      expect(c.areas).toHaveLength(1);
      expect(THEMES[c.theme]).toBeDefined();
      for (const a of c.areas) expect(a.radius).toBeGreaterThanOrEqual(600);
    }
  });
  it('finds a neighbourhood by link, falling back sensibly', () => {
    expect(findArea('new-york', 'west-village').area.name).toBe('West Village');
    expect(findArea('tokyo', 'nowhere').area.id).toBe('asakusa');
    expect(findArea('atlantis').city.id).toBe('singapore');
  });
});

describe('tiles', () => {
  it('covers a neighbourhood with the tiles around it', () => {
    const t = tileOf(103.8445, 1.283);
    const [w, s, e, n] = tileBounds(t);
    expect(103.8445).toBeGreaterThan(w);
    expect(103.8445).toBeLessThan(e);
    expect(1.283).toBeGreaterThan(s);
    expect(1.283).toBeLessThan(n);
    const tiles = tilesCovering(103.8445, 1.283, 800);
    expect(tiles.length).toBeGreaterThanOrEqual(1);
    expect(tiles.length).toBeLessThanOrEqual(4);
  });
  it('clips roads and footprints to the tile so neighbouring tiles meet exactly', () => {
    const box: [number, number, number, number] = [0, 0, 1, 1];
    expect(clipLine([[-1, 0.5], [2, 0.5]], box)).toEqual([[[0, 0.5], [1, 0.5]]]);
    expect(clipLine([[2, 2], [3, 3]], box)).toEqual([]);
    const ring = clipRing([[-1, -1], [0.5, -1], [0.5, 0.5], [-1, 0.5], [-1, -1]], box);
    expect(ring.every(([x, y]) => x >= 0 && x <= 0.5 && y >= 0 && y <= 0.5)).toBe(true);
    expect(ring[0]).toEqual(ring.at(-1));
  });
});

const area: Area = { id: 'test', name: 'Test', blurb: '', lng: 103.85, lat: 1.29, radius: 300, zoom: 18, pitch: 55, bearing: 0, tags: ['lanterns', 'chinatown'] };
const f = (layer: string, props: TileFeature['props'], geometry: GeoJSON.Geometry): TileFeature => ({ layer, id: 1, props, geometry });
const sq = (lng: number, lat: number, d: number): [number, number][] => [[lng - d, lat - d], [lng + d, lat - d], [lng + d, lat + d], [lng - d, lat + d], [lng - d, lat - d]];

describe('area data', () => {
  const features = [
    f('transportation', { class: 'minor' }, { type: 'LineString', coordinates: [[103.847, 1.29], [103.853, 1.29]] }),
    f('transportation', { class: 'minor', brunnel: 'tunnel' }, { type: 'LineString', coordinates: [[103.85, 1.288], [103.85, 1.292]] }),
    f('transportation', { class: 'rail' }, { type: 'LineString', coordinates: [[103.847, 1.291], [103.853, 1.291]] }),
    f('poi', { class: 'bar', subclass: 'bar' }, { type: 'Point', coordinates: [103.8501, 1.2902] }),
    f('poi', { class: 'cafe', subclass: 'cafe' }, { type: 'Point', coordinates: [103.86, 1.29] }), // outside the circle
    f('building', { render_height: 12 }, { type: 'Polygon', coordinates: [sq(103.8502, 1.2903, 0.00005)] }),
    f('building', { render_height: 12 }, { type: 'Polygon', coordinates: [sq(103.87, 1.29, 0.00005)] }), // outside
    f('landcover', { class: 'sand' }, { type: 'Polygon', coordinates: [sq(103.8495, 1.2895, 0.0002)] }),
  ];
  const d = buildAreaData(features, area);
  it('keeps only what lies in the circle, and no tunnels', () => {
    expect(d.roads.length).toBe(1);
    expect(d.rails.length).toBe(1);
    expect(d.places.map((p) => p.category)).toEqual(['nightlife']);
    expect(d.buildings.length).toBe(1);
    expect(d.sand.length).toBe(1);
  });
  it('trims long roads to the circle (with a little margin)', () => {
    const runs = keepNear([[103.84, 1.29], [103.845, 1.29], [103.85, 1.29], [103.855, 1.29], [103.86, 1.29]], { lng: 103.85, lat: 1.29 }, 300);
    expect(runs.length).toBe(1);
    expect(runs[0].length).toBeLessThan(5);
  });
});

describe('seasons and festivals', () => {
  it('trees follow each city’s seasons', () => {
    expect(treeLook('tokyo', day('2027-04-01'))).toBe('sakura');
    expect(treeLook('tokyo', day('2026-11-30'))).toBe('autumn');
    expect(treeLook('newyork', day('2027-01-15'))).toBe('bare');
    expect(treeLook('sydney', day('2026-11-01'))).toBe('jacaranda');
    expect(treeLook('singapore', day('2027-01-15'))).toBe('green');
  });
  it('lanterns for Lunar New Year in Chinatown, on the real dates', () => {
    const chinatown = { tags: ['chinatown'] as Area['tags'] };
    expect(festivals('singapore', chinatown, day('2027-02-01')).map((x) => x.id)).toContain('lunar-new-year');
    expect(festivals('singapore', chinatown, day('2027-05-01')).map((x) => x.id)).not.toContain('lunar-new-year');
    expect(festivals('singapore', chinatown, day('2027-09-10')).map((x) => x.id)).toContain('mid-autumn');
  });
  it('Deepavali lights in Little India, Christmas in New York, illuminations in Shibuya', () => {
    expect(festivals('singapore', { tags: ['little-india'] }, day('2026-11-01')).map((x) => x.id)).toContain('deepavali');
    expect(festivals('newyork', { tags: [] }, day('2026-12-10')).map((x) => x.id)).toContain('christmas');
    expect(festivals('newyork', { tags: [] }, day('2026-07-10')).map((x) => x.id)).not.toContain('christmas');
    expect(festivals('tokyo', { tags: ['bright-lights'] }, day('2026-12-10')).map((x) => x.id)).toContain('illumination');
    expect(festivals('tokyo', { tags: ['river'] }, day('2026-12-10')).map((x) => x.id)).not.toContain('christmas');
  });
});

describe('lit windows', () => {
  const rings = [sq(0, 0, 0.0001), sq(0.001, 0, 0.0001), sq(0.002, 0, 0.0001)];
  const fp = new Footprints(rings);
  const places: Place[] = [
    { lng: 0.001, lat: 0, category: 'office', weight: 1 },
    { lng: 0.002, lat: 0, category: 'zoo', weight: 1 },
  ];
  const uses = buildingUses(3, places, (lng, lat) => fp.which(lng, lat));
  it('knows homes, offices and closed attractions apart', () => {
    expect(uses).toEqual(['home', 'office', 'civic']);
  });
  it('offices go dark late at night, homes glow in the evening, the zoo is dark', () => {
    const evening = windowLevels(uses, { hour: 21, weekday: 3, wet: 0 });
    const late = windowLevels(uses, { hour: 2, weekday: 3, wet: 0 });
    expect(evening[0]).toBeGreaterThan(late[0]);
    expect(late[1]).toBe(0);
    expect(evening[2]).toBe(0);
  });
});

describe('trains and harbour boats', () => {
  it('chains rail pieces into runs and keeps trains on them', () => {
    const rails = [
      { cls: 'rail', coords: [[0, 0], [0.003, 0]] as [number, number][] },
      { cls: 'rail', coords: [[0.003, 0], [0.006, 0.0001]] as [number, number][] },
    ];
    const runs = railRuns(rails);
    expect(runs.length).toBe(1);
    expect(runs[0].cum.at(-1)!).toBeGreaterThan(600);
    const t = new Trains(runs, seeded(2));
    t.setCount(2);
    for (let i = 0; i < 3000; i++) t.step(0.1);
    for (const c of t.carriages()) expect(Math.abs(c.lat)).toBeLessThan(0.0002);
  });
  it('harbour boats stay on the water', () => {
    const bay = [sq(0, 0, 0.003)];
    const h = new Harbour([bay], { lng: 0, lat: 0 }, 300, seeded(4), ['#fff']);
    h.setCount(5);
    for (let i = 0; i < 2000; i++) h.step(0.2);
    expect(h.boats.length).toBe(5);
    for (const b of h.boats) expect(inPolygon(b.lng, b.lat, bay)).toBe(true);
  });
});

describe('props', () => {
  const roads = [{ cls: 'minor', coords: [[103.847, 1.29], [103.853, 1.29]] as [number, number][] }];
  const g = RoadGraph.build(roads);
  // A row of buildings along the north side, a park to the south.
  const row = sq(103.85, 1.29 + 0.00012, 0.00006);
  const data = buildAreaData([], area);
  data.roads = roads;
  data.buildings = [{ id: 1, ring: row, height: 10, base: 0 }];
  data.parks = [sq(103.85, 1.2895, 0.0003)];
  const fp = new Footprints([row]);
  const props = makeProps({ area, data, graph: g, footprints: fp, theme: THEMES.singapore, trees: 'green', festivals: festivals('singapore', area, day('2027-02-01')), toyHeight: (h) => h * 0.6 });
  it('puts trees in the park, never in buildings or on the road', () => {
    const trees = props.filter((p) => p.model === 'tree' || p.model === 'palm');
    expect(trees.length).toBeGreaterThan(5);
    for (const t of trees) {
      expect(fp.indoors(t.lng, t.lat)).toBe(false);
      expect(Math.abs(t.lat - 1.29) * 110_540).toBeGreaterThan(4); // off the carriageway
    }
  });
  it('hangs lanterns over the street for Lunar New Year', () => {
    const lanterns = props.filter((p) => p.model === 'lantern');
    expect(lanterns.length).toBeGreaterThan(0);
    for (const l of lanterns) expect(l.y).toBeGreaterThan(4);
  });
});

describe('townsfolk', () => {
  const D = 0.0009;
  const g = RoadGraph.build([
    { cls: 'minor', coords: [[103.85, 1.29], [103.85 + D, 1.29], [103.85 + 2 * D, 1.29]] },
    { cls: 'path', coords: [[103.85 + D, 1.29], [103.85 + D, 1.29 + D]] },
    // A scrap of footpath that joins nothing: walks never start or end there.
    { cls: 'path', coords: [[103.86, 1.3], [103.8605, 1.3]] },
  ]);
  it('only uses the main connected walking network', () => {
    const main = mainNetwork(g);
    const scrap = g.nodes.findIndex((n) => n.lng === 103.86);
    expect(main.has(scrap)).toBe(false);
    expect(main.size).toBe(4);
  });
  it('comes in pairs to the playground, children with balloons, without changing the count', () => {
    const playground: Place = { lng: 103.85 + D, lat: 1.29 + 0.0002, category: 'playground', weight: 4 };
    const c = new Crowd(g, [playground], ['#fff'], seeded(11));
    c.hour = 10;
    c.setTargets([1], 3, 100, 0);
    for (let i = 0; i < 400; i++) c.step(0.1);
    expect(c.stats().byPlace[0]).toBe(12);
    const companions = c.people.filter((p) => p.leader);
    expect(companions.length).toBeGreaterThan(2);
    expect(c.people.some((p) => p.kid)).toBe(true);
    // Companions are drawn next to the person they're with.
    for (const p of companions) expect(metres(c.view(p), c.view(p.leader!))).toBeLessThan(6);
  });
  it('walks over to their spot instead of appearing there', () => {
    const cafe: Place = { lng: 103.85 + 2 * D, lat: 1.29 + 0.00006, category: 'cafe', weight: 1 };
    const c = new Crowd(g, [cafe], ['#fff'], seeded(12), { kerb: 2 });
    c.setTargets([1], 1, 100, 0);
    let approached = false;
    for (let i = 0; i < 1500; i++) {
      c.step(0.1);
      if (c.people.some((p) => p.straight)) approached = true;
    }
    expect(approached).toBe(true);
  });
  it('turns over faster in a time-lapse', () => {
    const bar: Place = { lng: 103.85 + D, lat: 1.29 + 0.0002, category: 'nightlife', weight: 4 };
    const run = (pace: number) => {
      const c = new Crowd(g, [bar], ['#fff'], seeded(13));
      c.setPace(pace);
      c.setTargets([1], 2, 100, 0);
      for (let i = 0; i < 300; i++) c.step(0.1);
      c.setTargets([0], 2, 100, 0);
      let t = 0;
      while (c.stats().total > 0 && t < 6000) {
        c.step(0.1);
        t++;
      }
      return t;
    };
    expect(run(8)).toBeLessThan(run(1));
  });
  it('dances in the plaza in the evening and does tai chi in the morning (Shanghai)', () => {
    expect(activity('plaza', { hour: 19.5, weekday: 3, wet: 0 })).toBeGreaterThan(0.8);
    expect(activity('plaza', { hour: 6.6, weekday: 3, wet: 0 })).toBeGreaterThan(0.6);
    expect(activity('plaza', { hour: 14, weekday: 3, wet: 0 })).toBe(0);
  });
});

describe('landmarks, bridges, signs and arrival', () => {
  it('replaces the real temple footprint with the toy temple', () => {
    const asakusa = findArea('tokyo', 'asakusa').area;
    const d = buildAreaData([], asakusa);
    d.buildings = [
      { id: 1, ring: sq(139.79675, 35.71474, 0.0002), height: 30, base: 0 },
      { id: 2, ring: sq(139.7975, 35.7155, 0.0001), height: 12, base: 0 },
    ];
    const fp = new Footprints(d.buildings.map((b) => b.ring));
    const { landmarks, hidden } = landmarksFor(asakusa, d, RoadGraph.build([]), fp);
    expect(landmarks.map((l) => l.kind)).toEqual(['temple', 'pagoda', 'gate']);
    expect([...hidden]).toEqual([0]);
  });

  it('finds a long bridge over water once, even with two carriageways', () => {
    const d = buildAreaData([], area);
    d.water = [[sq(103.85, 1.29, 0.0015)]];
    const across = (dy: number) => ({ cls: 'primary', coords: [[103.847, 1.29 + dy], [103.853, 1.29 + dy]] as [number, number][] });
    d.bridges = [across(0), across(0.0001)];
    const bridges = bridgesFrom(d, THEMES.newyork);
    expect(bridges.length).toBe(1);
    expect(bridges[0].from).toBeGreaterThan(0.1);
    expect(bridges[0].to).toBeLessThan(0.9);
    expect(bridgesFrom(d, THEMES.sydney)[0].style).toBe('arch');
  });

  it('hangs neon signs on street-facing walls in bright-lights neighbourhoods, outside the building', () => {
    const shibuya: Area = { ...findArea('tokyo', 'asakusa').area, lng: 103.85, lat: 1.29, tags: ['bright-lights'] };
    const roads = [{ cls: 'primary', coords: [[103.847, 1.29], [103.853, 1.29]] as [number, number][] }];
    const g = RoadGraph.build(roads);
    const d = buildAreaData([], shibuya);
    d.roads = roads;
    const tower = sq(103.85, 1.29 + 0.0002, 0.0001); // its south wall is ~11 m from the road
    d.buildings = [{ id: 1, ring: tower, height: 40, base: 0 }];
    const fp = new Footprints([tower]);
    const props = makeProps({ area: shibuya, data: d, graph: g, footprints: fp, theme: THEMES.tokyo, trees: 'green', festivals: [], toyHeight: (h) => h * 0.8 });
    const signs = props.filter((p) => p.model === 'sign');
    expect(signs.length).toBeGreaterThan(0);
    for (const s of signs) {
      expect(fp.indoors(s.lng, s.lat)).toBe(false);
      expect(s.y! + s.height!).toBeLessThanOrEqual(32);
    }
  });

  it('a neighbourhood is lively the moment you arrive', () => {
    const D = 0.0009;
    const g = RoadGraph.build([{ cls: 'minor', coords: [[103.85, 1.29], [103.85 + D, 1.29], [103.85 + 2 * D, 1.29]] }]);
    const bar: Place = { lng: 103.85 + D, lat: 1.29 + 0.0001, category: 'nightlife', weight: 4 };
    const c = new Crowd(g, [bar], ['#fff'], seeded(21), { kerb: 2 });
    c.setTargets([1], 2, 100, 0);
    c.prefill();
    expect(c.stats().byPlace[0]).toBe(8);
    const leaders = c.people.filter((p) => !p.leader);
    expect(leaders.every((p) => p.spot && !p.straight)).toBe(true);
    // Spread out along the street, not piled on one spot.
    const spots = leaders.map((p) => p.spot!);
    const spread = Math.max(...spots.map((a) => Math.max(...spots.map((b) => metres(a, b)))));
    expect(spread).toBeGreaterThan(5);
  });
});

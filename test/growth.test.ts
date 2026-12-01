import { describe, expect, it } from 'vitest';
import { DEFAULTS, Journal } from '../src/journal.ts';
import { offset } from '../src/life/ambient.ts';
import { GROWTH, growthProps, growthSpots, nextGrowth } from '../src/life/growth.ts';
import { metres, RoadGraph } from '../src/sim.ts';

describe('focus sessions grow the town', () => {
  const c = { lng: 121.49, lat: 31.23 };
  const pt = (x: number, y: number) => {
    const p = offset(c.lng, c.lat, x, y);
    return [p.lng, p.lat] as [number, number];
  };
  const lines = [];
  for (let i = -3; i <= 3; i++) {
    lines.push({ cls: 'path', coords: [pt(-150, i * 50), pt(150, i * 50)] });
    lines.push({ cls: 'path', coords: [pt(i * 50, -150), pt(i * 50, 150)] });
  }
  const g = RoadGraph.build(lines);
  // A building block covers the north-east corner.
  const building = (lng: number, lat: number) => {
    const ne = offset(c.lng, c.lat, 60, 60);
    return lng > c.lng + (ne.lng - c.lng) * 0.4 && lat > c.lat + (ne.lat - c.lat) * 0.4 && lng < ne.lng && lat < ne.lat;
  };
  const spots = growthSpots(g, { ...c, radius: 700 }, (lng, lat) => !building(lng, lat));

  it('finds open spots beside the paths, nearest the middle first, never in buildings and not crowded together', () => {
    expect(spots.length).toBeGreaterThan(10);
    for (const s of spots) expect(building(s.lng, s.lat)).toBe(false);
    for (let i = 1; i < spots.length; i++) for (let j = 0; j < i; j++) expect(metres(spots[i], spots[j])).toBeGreaterThanOrEqual(7);
    expect(metres(spots[0], c)).toBeLessThan(metres(spots.at(-1)!, c));
  });

  it('each session adds the next thing: flowers, a tree, a café table, fairy lights…', () => {
    expect(growthProps(spots, 0, 'x')).toEqual([]);
    const four = growthProps(spots, 4, 'x');
    expect(four.map((p) => p.model)).toEqual(['planter', 'tree', 'cafe', 'tree']);
    expect(four[3].lights).toBeTruthy();
    expect(growthProps(spots, 4, 'x')).toEqual(four);
    expect(nextGrowth(0)).toBe('planter');
    expect(nextGrowth(GROWTH.length)).toBe('planter');
  });

  it('sessions are kept in the journal, with nothing running to start with', () => {
    expect(DEFAULTS.sessions).toEqual({ done: {}, minutes: 0, active: null, focusMode: true });
    const j = new Journal(null);
    j.data.sessions.done.chinatown = 3;
    expect(j.data.sessions.done.chinatown).toBe(3);
  });
});

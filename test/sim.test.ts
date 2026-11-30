import { describe, expect, it } from 'vitest';
import { colourAt, mix } from '../src/palette.ts';
import { drivesOnLeft, locate, metres, RoadGraph, seeded, spawn, step, type Line } from '../src/sim.ts';
import { darkness, phaseOf, sunAltitude } from '../src/sky.ts';
import { moodOf } from '../src/weather.ts';

// A small grid of streets around (103.85, 1.29), ~110 m blocks, plus one footpath.
const D = 0.001;
const grid: Line[] = [
  { cls: 'primary', coords: [[103.85, 1.29], [103.85 + D, 1.29], [103.85 + 2 * D, 1.29]] },
  { cls: 'minor', coords: [[103.85, 1.29 + D], [103.85 + D, 1.29 + D], [103.85 + 2 * D, 1.29 + D]] },
  { cls: 'minor', coords: [[103.85, 1.29], [103.85, 1.29 + D]] },
  { cls: 'minor', coords: [[103.85 + 2 * D, 1.29], [103.85 + 2 * D, 1.29 + D]] },
  { cls: 'path', coords: [[103.85 + D, 1.29], [103.85 + D, 1.29 + D]] },
];

describe('RoadGraph', () => {
  it('joins lines at shared and nearly-shared points', () => {
    const lines: Line[] = [...grid, { cls: 'minor', coords: [[103.85 + 2 * D + 0.000005, 1.29 + D], [103.85 + 3 * D, 1.29 + D]] }];
    const g = RoadGraph.build(lines);
    // The extra line starts 0.5 m from an existing corner: snapped onto it.
    const corner = g.nodes.findIndex((n) => Math.abs(n.lng - (103.85 + 2 * D)) < 1e-9 && Math.abs(n.lat - (1.29 + D)) < 1e-9);
    expect(g.nodes[corner].edges.length).toBe(3);
  });

  it('drops duplicate pieces that neighbouring tiles both carry', () => {
    const g = RoadGraph.build([...grid, grid[0]]);
    expect(g.edges.length).toBe(RoadGraph.build(grid).edges.length);
  });

  it('keeps cars off footpaths and people off main roads', () => {
    const g = RoadGraph.build(grid);
    const lenCar = g.length('car');
    const lenPeople = g.length('person');
    // 4 horizontal blocks (primary + top minor) and 2 vertical sides; the footpath doesn't count.
    const across = metres({ lng: 103.85, lat: 1.29 }, { lng: 103.85 + D, lat: 1.29 });
    const up = metres({ lng: 103.85, lat: 1.29 }, { lng: 103.85, lat: 1.29 + D });
    expect(lenCar).toBeCloseTo(4 * across + 2 * up, 3);
    expect(lenPeople).toBeGreaterThan(0);
    const rand = seeded(3);
    for (let i = 0; i < 50; i++) {
      expect(g.edges[g.randomEdge('car', rand)!].cls).not.toBe('path');
      expect(g.edges[g.randomEdge('person', rand)!].cls).not.toBe('primary');
    }
  });
});

describe('agents', () => {
  it('drive along the graph and stay on it', () => {
    const g = RoadGraph.build(grid);
    const rand = seeded(7);
    const agents = Array.from({ length: 30 }, (_, i) => spawn(g, i % 2 ? 'car' : 'person', ['#fff'], rand)!);
    for (let t = 0; t < 600; t++) step(g, agents, 0.1, rand);
    for (const ag of agents) {
      expect(g.allows(ag.kind, g.edges[ag.edge])).toBe(true);
      expect(ag.pos).toBeGreaterThanOrEqual(0);
      expect(ag.pos).toBeLessThanOrEqual(g.edges[ag.edge].len + 1e-9);
      const p = locate(g, ag);
      expect(p.lng).toBeGreaterThanOrEqual(103.85 - 1e-9);
      expect(p.lng).toBeLessThanOrEqual(103.85 + 2 * D + 1e-9);
    }
  });

  it('cars queue behind the car ahead instead of overlapping', () => {
    const g = RoadGraph.build([{ cls: 'minor', coords: [[0, 0], [0.01, 0]] }]);
    const rand = seeded(1);
    const lead = { ...spawn(g, 'car', ['#fff'], rand)!, forward: true, pos: 100, speed: 0 };
    const follower = { ...spawn(g, 'car', ['#fff'], rand)!, edge: lead.edge, forward: true, pos: 90, speed: 6 };
    for (let i = 0; i < 50; i++) step(g, [lead, follower], 0.1, rand);
    expect(lead.pos - follower.pos).toBeGreaterThanOrEqual(5 - 1e-6);
  });

  it('turn around at dead ends', () => {
    const g = RoadGraph.build([{ cls: 'minor', coords: [[0, 0], [0.001, 0]] }]);
    const ag = { ...spawn(g, 'car', ['#fff'], seeded(2))!, forward: true, pos: 100, speed: 10 };
    step(g, [ag], 2, seeded(2));
    expect(ag.forward).toBe(false);
  });
});

describe('sky', () => {
  it('puts the sun high at Singapore noon and below the horizon at midnight', () => {
    // 12:00 and 00:00 Singapore time (UTC+8) on 30 Nov 2026.
    expect(sunAltitude(new Date('2026-11-30T04:30:00Z'), 1.29, 103.85)).toBeGreaterThan(60);
    expect(sunAltitude(new Date('2026-11-29T16:30:00Z'), 1.29, 103.85)).toBeLessThan(-60);
  });
  it('maps altitude to darkness and phase', () => {
    expect(darkness(30)).toBe(0);
    expect(darkness(-30)).toBe(1);
    expect(phaseOf(darkness(0))).toBe('dusk');
    expect(phaseOf(darkness(5))).toBe('golden');
  });
});

describe('palette', () => {
  it('mixes colours and blends day to night', () => {
    expect(mix('#000000', '#ffffff', 0.5)).toBe('#808080');
    expect(colourAt('water', 0)).toBe('#a3d5f2');
    expect(colourAt('water', 1)).toBe('#1e3358');
  });
});

describe('weather and traffic side', () => {
  it('reads WMO codes', () => {
    expect(moodOf(0).mood).toBe('clear');
    expect(moodOf(53)).toMatchObject({ mood: 'drizzle' });
    expect(moodOf(65)).toMatchObject({ mood: 'rain', intensity: 0.9 });
    expect(moodOf(95).mood).toBe('storm');
    expect(moodOf(73).mood).toBe('snow');
  });
  it('knows where cars keep left', () => {
    expect(drivesOnLeft(103.85, 1.29)).toBe(true); // Singapore
    expect(drivesOnLeft(139.7, 35.66)).toBe(true); // Tokyo
    expect(drivesOnLeft(-0.13, 51.51)).toBe(true); // London
    expect(drivesOnLeft(2.35, 48.86)).toBe(false); // Paris
    expect(drivesOnLeft(-74.0, 40.73)).toBe(false); // New York
  });
});

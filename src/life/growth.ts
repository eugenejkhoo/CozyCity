/**
 * Focus sessions grow the town: each one you finish adds something to the
 * neighbourhood you're in (a planter of flowers, a tree, a café table, a tree
 * in fairy lights, a parasol), in open spots near the middle, filling outward.
 * They're there every time you come back.
 */
import type { Prop } from '../culture/props.ts';
import { RoadIndex } from '../culture/props.ts';
import { hashOf } from '../culture/strays.ts';
import { metres, type RoadGraph } from '../sim.ts';
import { offset } from './ambient.ts';
import { walkable } from './path.ts';

type LngLat = { lng: number; lat: number };

export type Growth = 'planter' | 'tree' | 'cafe' | 'lit-tree' | 'parasol';
/** What each session adds, in turn. */
export const GROWTH: Growth[] = ['planter', 'tree', 'cafe', 'lit-tree', 'planter', 'parasol', 'tree', 'planter', 'lit-tree', 'cafe'];
export const GROWTH_NAMES: Record<Growth, string> = {
  planter: 'a planter of flowers',
  tree: 'a young tree',
  cafe: 'a café table',
  'lit-tree': 'a tree in fairy lights',
  parasol: 'a parasol',
};

const FLOWERS = ['#ff8fab', '#ffd166', '#c9a7ff', '#ff9f68', '#7cc6fe'];

/** Open spots beside the paths, nearest the middle first, a few metres apart. */
export function growthSpots(g: RoadGraph, centre: LngLat & { radius: number }, ok: (lng: number, lat: number) => boolean, max = 120): LngLat[] {
  const roads = new RoadIndex(g);
  const nodes = g.nodes
    .map((n, i) => ({ n, i, d: metres(n, centre) }))
    .filter(({ n, d }) => d < centre.radius * 0.45 && n.edges.some((e) => walkable(g.edges[e])))
    .sort((a, b) => a.d - b.d);
  const out: LngLat[] = [];
  for (const { n, i } of nodes) {
    if (out.length >= max) break;
    for (let k = 0; k < 4; k++) {
      const a = hashOf(`${i}:${k}`) * Math.PI * 2;
      const r = 3 + hashOf(`${i}:${k}:r`) * 4;
      const p = offset(n.lng, n.lat, Math.cos(a) * r, Math.sin(a) * r);
      if (!ok(p.lng, p.lat) || !roads.clear(p.lng, p.lat, 1.5)) continue;
      // Open ground round about, so it isn't tucked away out of sight in a narrow lane.
      const open = [0, 1, 2, 3, 4, 5, 6, 7].filter((j) => {
        const q = offset(p.lng, p.lat, Math.cos((j * Math.PI) / 4) * 9, Math.sin((j * Math.PI) / 4) * 9);
        return ok(q.lng, q.lat);
      }).length;
      if (open < 7) continue;
      if (out.some((q) => metres(q, p) < 7)) continue;
      out.push(p);
      break;
    }
  }
  return out;
}

/** The props for the first `count` sessions in a neighbourhood. */
export function growthProps(spots: LngLat[], count: number, seed: string): Prop[] {
  const out: Prop[] = [];
  for (let i = 0; i < Math.min(count, spots.length); i++) {
    const p = spots[i];
    const kind = GROWTH[i % GROWTH.length];
    const h = hashOf(`${seed}:${i}`);
    const heading = h * Math.PI * 2;
    switch (kind) {
      case 'planter':
        out.push({ model: 'planter', ...p, heading, colour: FLOWERS[Math.floor(h * FLOWERS.length)] });
        break;
      case 'tree':
        out.push({ model: 'tree', ...p, heading, colour: ['#a8dba0', '#8fd19e', '#b9e3a3'][Math.floor(h * 3)], scale: 0.85 });
        break;
      case 'lit-tree':
        out.push({ model: 'tree', ...p, heading, colour: '#9fd8a4', scale: 0.9, lights: '#ffd27a' });
        break;
      case 'cafe':
        out.push({ model: 'cafe', ...p, heading, colour: ['#ff8fab', '#7cc6fe', '#ffd166'][Math.floor(h * 3)] });
        break;
      case 'parasol':
        out.push({ model: 'parasol', ...p, heading: 0, colour: ['#ff8fab', '#ffd166', '#8fdc9a'][Math.floor(h * 3)] });
        break;
    }
  }
  return out;
}

/** What the next session will add. */
export const nextGrowth = (done: number): Growth => GROWTH[done % GROWTH.length];

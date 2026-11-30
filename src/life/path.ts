/**
 * Walking: which road pieces people may use, how far they stand from the
 * kerb, a nearest-node index, and A* routing.
 *
 * People walk footpaths, pedestrian streets and the pavements of ordinary
 * streets (preferring quieter ones). Trunk roads and expressways may only be
 * crossed (short pieces at junctions), never walked along, and motorways not
 * at all.
 */
import { metres, type Edge, type RoadGraph } from '../sim.ts';

const FOOT = new Set(['path', 'pedestrian', 'track', 'footway', 'steps']);
const SMALL = new Set(['minor', 'service']);
/** Streets with pavements: walked along, though quieter streets are preferred. */
const STREET_COST: Record<string, number> = { tertiary: 1.3, secondary: 1.5, primary: 1.8 };
/** Roads without pavements: crossed at junctions only. */
const HIGHWAY = new Set(['trunk']);
/** A main-road piece this short is a crossing at a junction, not a walk along it. */
export const CROSSING_MAX_M = 25;

/** Half the carriageway width by class (m): pavements sit just beyond it. */
export const HALF_WIDTH: Record<string, number> = {
  motorway: 11,
  trunk: 9,
  primary: 8,
  secondary: 7,
  tertiary: 5.5,
  minor: 4,
  service: 3,
};

/** Cost multiplier for walking an edge, or Infinity if people may not. */
export function walkCost(e: Edge): number {
  if (FOOT.has(e.cls)) return 1;
  if (SMALL.has(e.cls)) return 1.15;
  if (e.cls in STREET_COST) return STREET_COST[e.cls];
  if (HIGHWAY.has(e.cls) && e.len <= CROSSING_MAX_M) return 3;
  return Infinity;
}

export const walkable = (e: Edge) => walkCost(e) < Infinity;

/** How far from the road's centre line a person walks (0 on footpaths). */
export function pavementOffset(e: Edge): number {
  if (FOOT.has(e.cls)) return 0;
  return (HALF_WIDTH[e.cls] ?? 4) + 1.2;
}

/** Grid of graph nodes that have at least one walkable edge, for nearest-node lookups. */
export class NodeIndex {
  private cells = new Map<string, number[]>();
  constructor(
    private g: RoadGraph,
    private cell = 0.0006, // ~65 m
    filter: (e: Edge) => boolean = walkable,
    keep: (lng: number, lat: number, id: number) => boolean = () => true,
  ) {
    g.nodes.forEach((n, id) => {
      if (!n.edges.some((ei) => filter(g.edges[ei])) || !keep(n.lng, n.lat, id)) return;
      const key = this.key(n.lng, n.lat);
      const list = this.cells.get(key);
      if (list) list.push(id);
      else this.cells.set(key, [id]);
    });
  }

  private key(lng: number, lat: number) {
    return `${Math.floor(lng / this.cell)}:${Math.floor(lat / this.cell)}`;
  }

  /** Nearest indexed node within `maxRings` cells, or null. */
  nearest(lng: number, lat: number, maxRings = 3): number | null {
    const cx = Math.floor(lng / this.cell);
    const cy = Math.floor(lat / this.cell);
    let best: number | null = null;
    let bestD = Infinity;
    for (let r = 0; r <= maxRings; r++) {
      for (let x = cx - r; x <= cx + r; x++) {
        for (let y = cy - r; y <= cy + r; y++) {
          if (Math.max(Math.abs(x - cx), Math.abs(y - cy)) !== r) continue;
          for (const id of this.cells.get(`${x}:${y}`) ?? []) {
            const d = metres({ lng, lat }, this.g.nodes[id]);
            if (d < bestD) {
              bestD = d;
              best = id;
            }
          }
        }
      }
      // A node found in ring r can't be beaten by anything two rings further out.
      if (best !== null && r >= 1) break;
    }
    return best;
  }

  /** All indexed nodes, for picking random starting points. */
  all(): number[] {
    return [...this.cells.values()].flat();
  }
}

/** A* over walkable edges (minus any `blocked` ones). Returns the node list from start to goal, or null. */
export function route(g: RoadGraph, start: number, goal: number, maxExpanded = 3000, blocked?: ReadonlySet<number>): number[] | null {
  if (start === goal) return [start];
  const target = g.nodes[goal];
  const gScore = new Map<number, number>([[start, 0]]);
  const came = new Map<number, number>();
  // Binary heap of [f, node].
  const heap: [number, number][] = [[metres(g.nodes[start], target), start]];
  const push = (item: [number, number]) => {
    heap.push(item);
    let i = heap.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (heap[p][0] <= heap[i][0]) break;
      [heap[p], heap[i]] = [heap[i], heap[p]];
      i = p;
    }
  };
  const pop = () => {
    const top = heap[0];
    const last = heap.pop()!;
    if (heap.length) {
      heap[0] = last;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1;
        const r = l + 1;
        let m = i;
        if (l < heap.length && heap[l][0] < heap[m][0]) m = l;
        if (r < heap.length && heap[r][0] < heap[m][0]) m = r;
        if (m === i) break;
        [heap[m], heap[i]] = [heap[i], heap[m]];
        i = m;
      }
    }
    return top;
  };

  let expanded = 0;
  while (heap.length && expanded++ < maxExpanded) {
    const [, node] = pop();
    if (node === goal) {
      const path = [goal];
      let cur = goal;
      while (came.has(cur)) {
        cur = came.get(cur)!;
        path.push(cur);
      }
      return path.reverse();
    }
    const base = gScore.get(node)!;
    for (const ei of g.nodes[node].edges) {
      const e = g.edges[ei];
      const cost = walkCost(e);
      if (cost === Infinity || blocked?.has(ei)) continue;
      const next = e.a === node ? e.b : e.a;
      const score = base + e.len * cost;
      if (score < (gScore.get(next) ?? Infinity)) {
        gScore.set(next, score);
        came.set(next, node);
        push([score + metres(g.nodes[next], target), next]);
      }
    }
  }
  return null;
}

/**
 * Nodes in the largest connected piece of the walking network (leaving out
 * `blocked` edges). Tiles and covered walkways leave little disconnected
 * scraps; starting or ending a walk on one would make routes fail.
 */
export function mainNetwork(g: RoadGraph, blocked?: ReadonlySet<number>): Set<number> {
  const comp = new Int32Array(g.nodes.length).fill(-1);
  let best: number[] = [];
  for (let s = 0; s < g.nodes.length; s++) {
    if (comp[s] >= 0 || !g.nodes[s].edges.some((ei) => walkable(g.edges[ei]) && !blocked?.has(ei))) continue;
    const members = [s];
    comp[s] = s;
    for (let k = 0; k < members.length; k++) {
      for (const ei of g.nodes[members[k]].edges) {
        const e = g.edges[ei];
        if (!walkable(e) || blocked?.has(ei)) continue;
        const next = e.a === members[k] ? e.b : e.a;
        if (comp[next] < 0) {
          comp[next] = s;
          members.push(next);
        }
      }
    }
    if (members.length > best.length) best = members;
  }
  return new Set(best);
}

/** The edge joining two neighbouring nodes. */
export function edgeBetween(g: RoadGraph, a: number, b: number): number | null {
  for (const ei of g.nodes[a].edges) {
    const e = g.edges[ei];
    if ((e.a === a && e.b === b) || (e.a === b && e.b === a)) return ei;
  }
  return null;
}

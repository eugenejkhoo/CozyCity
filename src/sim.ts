/**
 * The little world: a road graph built from the real road lines in view, and
 * cars and people moving along it. Pure logic (no map, no canvas), so it can
 * be tested and run headless.
 */

export type Kind = 'car' | 'person';

export interface Line {
  cls: string;
  coords: [number, number][];
}

export interface Node {
  lng: number;
  lat: number;
  edges: number[];
}

export interface Edge {
  a: number;
  b: number;
  cls: string;
  /** Length in metres. */
  len: number;
}

/** Road classes from OpenMapTiles that cars and people use. */
const CAR_CLASSES = new Set(['motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'minor', 'service']);
const PEOPLE_CLASSES = new Set(['path', 'pedestrian', 'track', 'minor', 'service', 'tertiary', 'secondary', 'primary']);

/** Calm, not realistic, speeds in metres per second. */
const CAR_SPEED: Record<string, number> = { motorway: 15, trunk: 13, primary: 10, secondary: 9, tertiary: 8, minor: 6, service: 4 };

export const metres = (a: { lng: number; lat: number }, b: { lng: number; lat: number }) => {
  const k = Math.cos(((a.lat + b.lat) / 2) * (Math.PI / 180));
  return Math.hypot((b.lng - a.lng) * k * 111_320, (b.lat - a.lat) * 110_540);
};

export class RoadGraph {
  nodes: Node[] = [];
  edges: Edge[] = [];
  /** Edge indexes usable by each kind, and their cumulative lengths for weighted picking. */
  private usable: Record<Kind, { ids: number[]; cum: number[] }> = { car: { ids: [], cum: [] }, person: { ids: [], cum: [] } };

  /**
   * Tiles cut roads at their edges, so endpoints are snapped to a ~2 m grid
   * to join pieces across tile borders and at junctions.
   */
  static build(lines: Line[], snapDeg = 2e-5): RoadGraph {
    const g = new RoadGraph();
    const index = new Map<string, number>();
    const seen = new Set<string>();
    const nodeAt = (lng: number, lat: number) => {
      const key = `${Math.round(lng / snapDeg)}:${Math.round(lat / snapDeg)}`;
      let id = index.get(key);
      if (id === undefined) {
        id = g.nodes.push({ lng, lat, edges: [] }) - 1;
        index.set(key, id);
      }
      return id;
    };
    for (const line of lines) {
      for (let i = 1; i < line.coords.length; i++) {
        const a = nodeAt(...line.coords[i - 1]);
        const b = nodeAt(...line.coords[i]);
        if (a === b) continue;
        // Neighbouring tiles repeat road pieces in their buffers; keep one copy.
        const key = a < b ? `${a}-${b}` : `${b}-${a}`;
        if (seen.has(key)) continue;
        seen.add(key);
        const len = metres(g.nodes[a], g.nodes[b]);
        const id = g.edges.push({ a, b, cls: line.cls, len }) - 1;
        g.nodes[a].edges.push(id);
        g.nodes[b].edges.push(id);
      }
    }
    g.edges.forEach((e, id) => {
      for (const kind of ['car', 'person'] as Kind[]) {
        if (!g.allows(kind, e)) continue;
        const u = g.usable[kind];
        u.ids.push(id);
        u.cum.push((u.cum.at(-1) ?? 0) + e.len);
      }
    });
    return g;
  }

  allows(kind: Kind, e: Edge): boolean {
    return kind === 'car' ? CAR_CLASSES.has(e.cls) : PEOPLE_CLASSES.has(e.cls);
  }

  /** Total metres of road usable by a kind: drives how many agents fit. */
  length(kind: Kind): number {
    return this.usable[kind].cum.at(-1) ?? 0;
  }

  /** A random edge, longer edges more likely, so agents spread evenly per metre. */
  randomEdge(kind: Kind, rand: () => number): number | null {
    const { ids, cum } = this.usable[kind];
    if (!ids.length) return null;
    const target = rand() * cum[cum.length - 1];
    let lo = 0;
    let hi = cum.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (cum[mid] < target) lo = mid + 1;
      else hi = mid;
    }
    return ids[lo];
  }
}

export interface Agent {
  kind: Kind;
  edge: number;
  /** Travelling from edge.a to edge.b (true) or b to a. */
  forward: boolean;
  /** Metres travelled along the current edge. */
  pos: number;
  speed: number;
  colour: string;
  /** Seconds left standing still (people pause now and then). */
  pause: number;
  /** For people: bobbing phase. */
  phase: number;
  /** Fades in after spawning, 0 … 1. */
  alpha: number;
}

/** Deterministic random numbers, so tests and screenshots are repeatable. */
export function seeded(seed = 1): () => number {
  let s = seed % 2147483647 || 1;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

/** A new agent on a random edge, or on `at` when given (e.g. a road near somewhere busy). */
export function spawn(g: RoadGraph, kind: Kind, colours: string[], rand: () => number, at?: number): Agent | null {
  const edge = at ?? g.randomEdge(kind, rand);
  if (edge === null) return null;
  const e = g.edges[edge];
  return {
    kind,
    edge,
    forward: rand() < 0.5,
    pos: rand() * e.len,
    speed: kind === 'car' ? (CAR_SPEED[e.cls] ?? 6) * (0.85 + rand() * 0.3) : 1.0 + rand() * 0.5,
    colour: colours[Math.floor(rand() * colours.length)],
    pause: 0,
    phase: rand() * Math.PI * 2,
    alpha: 0,
  };
}

/** Where an agent is, and the edge's direction of travel (for drawing cars facing the right way). */
export function locate(g: RoadGraph, ag: Agent): { lng: number; lat: number; from: Node; to: Node } {
  const e = g.edges[ag.edge];
  const from = g.nodes[ag.forward ? e.a : e.b];
  const to = g.nodes[ag.forward ? e.b : e.a];
  const t = e.len ? Math.min(1, ag.pos / e.len) : 0;
  return { lng: from.lng + (to.lng - from.lng) * t, lat: from.lat + (to.lat - from.lat) * t, from, to };
}

/**
 * Move every agent forward by `dt` seconds. Cars slow down behind the car ahead
 * on the same stretch, so they queue politely instead of overlapping.
 */
export function step(g: RoadGraph, agents: Agent[], dt: number, rand: () => number): void {
  const lanes = new Map<string, Agent[]>();
  for (const ag of agents) {
    if (ag.kind !== 'car') continue;
    const key = `${ag.edge}:${ag.forward}`;
    const lane = lanes.get(key);
    if (lane) lane.push(ag);
    else lanes.set(key, [ag]);
  }
  const factor = new Map<Agent, number>();
  for (const lane of lanes.values()) {
    if (lane.length < 2) continue;
    lane.sort((x, y) => y.pos - x.pos);
    for (let i = 1; i < lane.length; i++) {
      const gap = lane[i - 1].pos - lane[i].pos;
      if (gap < 12) factor.set(lane[i], Math.max(0, (gap - 5) / 7));
    }
  }

  for (const ag of agents) {
    ag.alpha = Math.min(1, ag.alpha + dt * 1.5);
    ag.phase += dt * (ag.kind === 'person' ? 7 : 0);
    if (ag.pause > 0) {
      ag.pause -= dt;
      continue;
    }
    ag.pos += ag.speed * dt * (factor.get(ag) ?? 1);
    let guard = 0;
    while (ag.pos >= g.edges[ag.edge].len && guard++ < 8) {
      const e = g.edges[ag.edge];
      ag.pos -= e.len;
      const node = ag.forward ? e.b : e.a;
      const options = g.nodes[node].edges.filter((id) => id !== ag.edge && g.allows(ag.kind, g.edges[id]));
      if (options.length) {
        ag.edge = options[Math.floor(rand() * options.length)];
        ag.forward = g.edges[ag.edge].a === node;
      } else {
        ag.forward = !ag.forward; // dead end: turn around
      }
      if (ag.kind === 'car') ag.speed = (CAR_SPEED[g.edges[ag.edge].cls] ?? 6) * (0.85 + rand() * 0.3);
      else if (rand() < 0.08) ag.pause = 1 + rand() * 3; // stop to look around
    }
  }
}

/** Which side of the road cars keep to: left in Singapore, Japan, the UK and others. */
const LEFT_HAND: [number, number, number, number][] = [
  // [west, south, east, north]
  [103.5, 1.1, 104.1, 1.5], // Singapore
  [99.6, 0.8, 119.3, 7.4], // Malaysia
  [122.9, 24.0, 146.0, 45.6], // Japan
  [-8.7, 49.8, 1.8, 60.9], // UK
  [-10.6, 51.4, -5.9, 55.4], // Ireland
  [112.9, -43.7, 153.7, -10.6], // Australia
  [166.3, -47.3, 178.6, -34.4], // New Zealand
  [97.3, 5.6, 105.7, 20.5], // Thailand
  [68.1, 6.7, 97.4, 35.5], // India
  [113.8, 22.1, 114.5, 22.6], // Hong Kong
  [95.0, -11.0, 141.0, 6.0], // Indonesia
  [16.4, -34.9, 32.9, -22.1], // South Africa
];

export function drivesOnLeft(lng: number, lat: number): boolean {
  return LEFT_HAND.some(([w, s, e, n]) => lng >= w && lng <= e && lat >= s && lat <= n);
}

/**
 * The little things that make each city feel like itself, placed from the
 * real map: trees in parks and along streets (in season), lanterns and
 * festival lights strung across streets, Tokyo's vending machines and
 * glowing convenience stores, hawker centre tables in Singapore, pavement
 * café tables, New York's rooftop water towers and food carts, and beach
 * umbrellas at Bondi. Everything is checked to stand on open ground: never
 * inside a building, on a road or in the water.
 */
import { crossingStripes, findCrossings } from './crossings.ts';
import type { AreaData, Building } from '../area/data.ts';
import type { Area } from '../cities.ts';
import { Footprints, inPolygon, offset, pointInRing, randomInRing } from '../life/ambient.ts';
import { HALF_WIDTH, NodeIndex, walkable } from '../life/path.ts';
import type { Place } from '../life/places.ts';
import { metres, seeded, type Edge, type RoadGraph } from '../sim.ts';
import type { Festival, TreeLook } from './calendar.ts';
import type { Theme } from './themes.ts';

export type PropModel =
  | 'tree'
  | 'palm'
  | 'lantern'
  | 'bulb'
  | 'vending'
  | 'storeglow'
  | 'hawker'
  | 'cafe'
  | 'watertower'
  | 'cart'
  | 'parasol'
  | 'towel'
  /** The string a row of lanterns or lights hangs from. */
  | 'string'
  /** A glowing sign or screen on a facade (Shibuya, Times Square). */
  | 'sign'
  /** Rooftop air-conditioning units and little rooftop gardens. */
  | 'acunit'
  | 'garden'
  /** One white stripe of a zebra crossing, flat on the road. */
  | 'zebra'
  /** A wooden planter of flowers (grown by focus sessions). */
  | 'planter';

export interface Prop {
  model: PropModel;
  lng: number;
  lat: number;
  /** Radians, 0 = east, counter-clockwise. */
  heading: number;
  colour: string;
  /** Height above the ground (m). */
  y?: number;
  scale?: number;
  /** Shown only when its group is active (beach things appear on sunny days). */
  group?: 'beach';
  /** Trees wrapped in festive lights: this colour after dark. */
  lights?: string;
  /** Strings and signs: width (m, along their heading) and, for signs, height. */
  length?: number;
  height?: number;
  /** Signs that are video screens: their colours change. */
  screen?: boolean;
}

/** Props drawn at the townsfolk's (toy) scale, growing with them as you zoom out. */
export const HUMAN_SCALE: ReadonlySet<PropModel> = new Set(['hawker', 'cafe', 'vending', 'cart', 'parasol', 'towel', 'lantern', 'bulb', 'planter']);

export interface PropContext {
  area: Area;
  data: AreaData;
  graph: RoadGraph;
  footprints: Footprints;
  theme: Theme;
  trees: TreeLook;
  festivals: Festival[];
  /** Real heights (and footprint, m²) of buildings: rooftop props sit at their toy height. */
  toyHeight: (h: number, footprint?: number) => number;
}

const CANOPY: Record<TreeLook, string[]> = {
  green: ['#9fd89a', '#8fcf94', '#b2e0a0', '#a5d6a7'],
  sakura: ['#ffc4d8', '#ffb3cc', '#ffd6e4', '#ffc0cb'],
  autumn: ['#ffb86b', '#ff9a6b', '#ffd166', '#e8a15c', '#f2c14e'],
  bare: ['#c8b4a4', '#bfa999'],
  jacaranda: ['#b9a3f0', '#a78bfa', '#c4b1f7'],
};

const LIGHT_COLOURS: Record<Festival['lights'], string[]> = {
  'red-lanterns': ['#ff5a5a', '#ff6b6b', '#ff7a6b'],
  'festival-lanterns': ['#ff8fab', '#ffd166', '#7cc6fe', '#8fdc9a', '#ffb86b', '#d4a5f5'],
  'gold-arches': ['#ffd166', '#ffb703', '#ff8fab', '#8fdcc8', '#ffe8a3'],
  'warm-strings': ['#fff1c1', '#ffe08a', '#ffd6a5'],
  'blue-strings': ['#9fd3ff', '#cfe8ff', '#7cb8ff'],
};

/** Small streets that get decorations and street trees. */
const STREETS = new Set(['minor', 'service', 'tertiary', 'secondary', 'primary', 'pedestrian', 'path']);
const TREE_STREETS = new Set(['minor', 'tertiary', 'secondary', 'primary']);
const LANTERN_STREETS = new Set(['minor', 'service', 'pedestrian', 'path']);

/** Stable 0 … 1 per edge, so whole streets (not random pieces) get trees or lights. */
const hash = (x: number) => {
  let h = Math.imul(x ^ 0x9e3779b9, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
};

/** Grid of road pieces, for "is this spot clear of the carriageway?" checks. */
export class RoadIndex {
  private cells = new Map<string, number[]>();
  constructor(
    private g: RoadGraph,
    private cell = 0.0005,
  ) {
    g.edges.forEach((e, i) => {
      const a = g.nodes[e.a];
      const b = g.nodes[e.b];
      for (let x = Math.floor(Math.min(a.lng, b.lng) / cell); x <= Math.floor(Math.max(a.lng, b.lng) / cell); x++) {
        for (let y = Math.floor(Math.min(a.lat, b.lat) / cell); y <= Math.floor(Math.max(a.lat, b.lat) / cell); y++) {
          const k = `${x}:${y}`;
          const list = this.cells.get(k);
          if (list) list.push(i);
          else this.cells.set(k, [i]);
        }
      }
    });
  }

  /** Clear of every road's carriageway (and footpaths' width) by `margin` metres, ignoring `except`. */
  clear(lng: number, lat: number, margin: number, except = -1): boolean {
    const cx = Math.floor(lng / this.cell);
    const cy = Math.floor(lat / this.cell);
    const k = 111_320 * Math.cos((lat * Math.PI) / 180);
    for (let x = cx - 1; x <= cx + 1; x++) {
      for (let y = cy - 1; y <= cy + 1; y++) {
        for (const i of this.cells.get(`${x}:${y}`) ?? []) {
          if (i === except) continue;
          const e = this.g.edges[i];
          const a = this.g.nodes[e.a];
          const b = this.g.nodes[e.b];
          // Distance from the point to the segment, in metres.
          const ax = (a.lng - lng) * k;
          const ay = (a.lat - lat) * 110_540;
          const bx = (b.lng - lng) * k;
          const by = (b.lat - lat) * 110_540;
          const dx = bx - ax;
          const dy = by - ay;
          const t = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / (dx * dx + dy * dy || 1)));
          const d = Math.hypot(ax + dx * t, ay + dy * t);
          const width = HALF_WIDTH[e.cls] ?? 1.5;
          if (d < width + margin) return false;
        }
      }
    }
    return true;
  }
}

/** Area of a ring in square metres (shoelace). */
export function ringArea(ring: [number, number][]): number {
  if (ring.length < 3) return 0;
  const k = 111_320 * Math.cos((ring[0][1] * Math.PI) / 180);
  let s = 0;
  for (let i = 0; i < ring.length - 1; i++) s += ring[i][0] * k * ring[i + 1][1] * 110_540 - ring[i + 1][0] * k * ring[i][1] * 110_540;
  return Math.abs(s) / 2;
}

const centroid = (ring: [number, number][]) => {
  const n = Math.max(1, ring.length - 1);
  let x = 0;
  let y = 0;
  for (let i = 0; i < n; i++) {
    x += ring[i][0];
    y += ring[i][1];
  }
  return { lng: x / n, lat: y / n };
};

/** A unit normal (east, north) to the left of an edge, and the point at fraction t along it. */
function along(g: RoadGraph, e: Edge, t: number) {
  const a = g.nodes[e.a];
  const b = g.nodes[e.b];
  const dx = (b.lng - a.lng) * 111_320 * Math.cos((a.lat * Math.PI) / 180);
  const dy = (b.lat - a.lat) * 110_540;
  const len = Math.hypot(dx, dy) || 1;
  return { lng: a.lng + (b.lng - a.lng) * t, lat: a.lat + (b.lat - a.lat) * t, nx: -dy / len, ny: dx / len, heading: Math.atan2(dy, dx) };
}

export function makeProps(ctx: PropContext): Prop[] {
  const { area, data, graph: g, footprints, theme } = ctx;
  const rand = seeded(97);
  const pick = <T>(xs: T[]) => xs[Math.floor(rand() * xs.length)];
  const roads = new RoadIndex(g);
  const centre = { lng: area.lng, lat: area.lat };
  const inside = (p: { lng: number; lat: number }, r = area.radius) => metres(p, centre) <= r;
  const wet = (lng: number, lat: number) => data.water.some((w) => inPolygon(lng, lat, w));
  const open = (lng: number, lat: number, margin = 1) => !footprints.indoors(lng, lat) && !wet(lng, lat) && roads.clear(lng, lat, margin);
  const out: Prop[] = [];
  const add = (p: Prop) => out.push(p);

  /* ---------- trees ---------- */
  const canopy = CANOPY[ctx.trees];
  const tropical = theme.id === 'singapore';
  const palmShare = area.tags.includes('beach') ? 0.45 : tropical ? 0.15 : 0;
  const treeColour = () => (ctx.trees === 'jacaranda' && rand() > 0.35 ? pick(CANOPY.green) : pick(canopy));
  const treeModel = (): PropModel => (rand() < palmShare ? 'palm' : 'tree');
  let trees = 0;
  const MAX_TREES = 1800;
  for (const ring of data.parks) {
    const n = Math.min(160, Math.floor(ringArea(ring) / 140));
    for (let i = 0; i < n && trees < MAX_TREES; i++) {
      const p = randomInRing(ring, rand);
      if (!p || !inside(p) || !open(p.lng, p.lat, 3)) continue;
      // Toy trees, a little larger than life to sit with the toy-sized townsfolk.
      add({ model: treeModel(), ...p, heading: rand() * Math.PI * 2, colour: treeColour(), scale: 1.5 + rand() * 0.7 });
      trees++;
    }
  }
  // Street trees on a share of streets (plane-tree avenues and brownstone blocks get more).
  const share = area.tags.includes('plane-trees') ? 0.9 : area.tags.includes('brownstones') ? 0.7 : theme.streetTrees;
  g.edges.forEach((e, ei) => {
    if (!TREE_STREETS.has(e.cls) || hash(ei * 3 + 1) > share || trees >= MAX_TREES) return;
    const n = Math.floor(e.len / 16);
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n;
      const p = along(g, e, t);
      for (const side of [1, -1]) {
        const off = (HALF_WIDTH[e.cls] ?? 4) + 1.4;
        const at = offset(p.lng, p.lat, p.nx * off * side, p.ny * off * side);
        // Only the trunk needs open ground; canopies may brush the facades.
        const behind = offset(p.lng, p.lat, p.nx * (off + 0.8) * side, p.ny * (off + 0.8) * side);
        if (!inside(at) || footprints.indoors(at.lng, at.lat) || footprints.indoors(behind.lng, behind.lat) || wet(at.lng, at.lat)) continue;
        if (!roads.clear(at.lng, at.lat, 0.5, ei)) continue;
        add({ model: theme.tree === 'palm' ? 'palm' : 'tree', ...at, heading: rand() * 6.28, colour: treeColour(), scale: theme.tree === 'plane' ? 1.7 : 1.3 + rand() * 0.4 });
        trees++;
      }
    }
  });

  /* ---------- doors: where a place meets the street ---------- */
  const walkIndex = new NodeIndex(g, undefined, walkable, (lng, lat) => !footprints.indoors(lng, lat));
  const door = (pl: { lng: number; lat: number }): { lng: number; lat: number; heading: number } | null => {
    if (!footprints.indoors(pl.lng, pl.lat)) {
      const id = walkIndex.nearest(pl.lng, pl.lat);
      const n = id === null ? pl : g.nodes[id];
      return { lng: pl.lng, lat: pl.lat, heading: Math.atan2(n.lat - pl.lat, (n.lng - pl.lng) * Math.cos((pl.lat * Math.PI) / 180)) };
    }
    const id = walkIndex.nearest(pl.lng, pl.lat);
    if (id === null) return null;
    const n = g.nodes[id];
    const d = metres(pl, n);
    // Walk from the place towards the street until we're outside.
    for (let s = 1; s < d; s += 1) {
      const t = s / d;
      const p = { lng: pl.lng + (n.lng - pl.lng) * t, lat: pl.lat + (n.lat - pl.lat) * t };
      if (!footprints.indoors(p.lng, p.lat)) {
        return { ...p, heading: Math.atan2(n.lat - pl.lat, (n.lng - pl.lng) * Math.cos((pl.lat * Math.PI) / 180)) };
      }
    }
    return null;
  };
  const placesOf = (cats: Place['category'][]) => data.places.filter((p) => cats.includes(p.category));

  /* ---------- lanterns and festival lights ---------- */
  // Christmas and winter illuminations: street trees wrapped in lights.
  for (const f of ctx.festivals.filter((x) => x.lights === 'warm-strings' || x.lights === 'blue-strings')) {
    const colours = LIGHT_COLOURS[f.lights];
    out.forEach((p, i) => {
      if ((p.model === 'tree' || p.model === 'palm') && inside(p, area.radius * 0.85) && hash(i * 5 + 3) < f.density * 1.5) p.lights = pick(colours);
    });
  }
  for (const f of ctx.festivals.filter((x) => x.lights !== 'warm-strings' && x.lights !== 'blue-strings')) {
    const lantern = f.lights === 'red-lanterns' || f.lights === 'festival-lanterns';
    const colours = LIGHT_COLOURS[f.lights];
    // Festival lanes cluster around the heart of the neighbourhood, a few blocks at a time,
    // so they read as lantern streets rather than lanterns scattered everywhere.
    const zone = area.radius * 0.55;
    const block = (p: { lng: number; lat: number }) => hash(Math.floor(p.lng / 0.0008) * 73856093 + Math.floor(p.lat / 0.0008) * 19349663 + f.id.length);
    let strings = 0;
    g.edges.forEach((e) => {
      // Lanterns hang over lanes and side streets; light strings can cross bigger roads too.
      const lanes = lantern ? LANTERN_STREETS.has(e.cls) : STREETS.has(e.cls);
      if (!lanes || strings > 260) return;
      const mid = along(g, e, 0.5);
      if (!inside(mid, zone) || block(mid) > f.density) return;
      const half = (HALF_WIDTH[e.cls] ?? 2.5) + 0.8;
      const n = Math.max(1, Math.floor(e.len / 9));
      for (let i = 0; i < n; i++) {
        const p = along(g, e, (i + 0.5) / n);
        // Strung between the buildings, above the townsfolk's heads.
        const Y = f.lights === 'gold-arches' ? 6.4 : 7.4;
        add({ model: 'string', ...p, heading: p.heading + Math.PI / 2, colour: '#4a3f55', y: Y, length: 2 * half });
        const bulbs = lantern ? (half > 4 ? 3 : 2) : Math.max(5, Math.round(half / 0.9));
        for (let k = 0; k < bulbs; k++) {
          const t = (k + 0.5) / bulbs;
          const across = -half + 2 * half * t;
          const bow = 4 * t * (1 - t);
          // Lanterns hang below the string; Deepavali arches rise above it.
          const y = f.lights === 'gold-arches' ? Y + 1.6 * bow : lantern ? Y - 0.9 : Y - 0.15;
          const at = offset(p.lng, p.lat, p.nx * across, p.ny * across);
          add({ model: lantern ? 'lantern' : 'bulb', ...at, heading: p.heading, colour: pick(colours), y, scale: lantern ? 1.6 : 2.2 });
        }
        strings++;
      }
    });
  }

  /* ---------- Tokyo: vending machines, konbini, izakaya lanterns ---------- */
  if (theme.props.includes('vending')) {
    let n = 0;
    g.edges.forEach((e, ei) => {
      if (!(e.cls === 'minor' || e.cls === 'service') || n > 160 || hash(ei * 11) > e.len / 120) return;
      const p = along(g, e, 0.3 + rand() * 0.4);
      const side = rand() < 0.5 ? 1 : -1;
      const off = (HALF_WIDTH[e.cls] ?? 4) + 0.7;
      const at = offset(p.lng, p.lat, p.nx * off * side, p.ny * off * side);
      const wall = offset(p.lng, p.lat, p.nx * (off + 2.5) * side, p.ny * (off + 2.5) * side);
      // Vending machines stand against a wall, facing the street.
      if (!inside(at) || footprints.indoors(at.lng, at.lat) || !footprints.indoors(wall.lng, wall.lat)) return;
      add({ model: 'vending', ...at, heading: Math.atan2(-p.ny * side, -p.nx * side), colour: pick(['#ffffff', '#ff8f8f', '#7cc6fe', '#ffffff']), scale: 1 });
      n++;
    });
  }
  if (theme.props.includes('konbini')) {
    for (const s of data.stores.slice(0, 60)) {
      const d = door(s);
      if (d) add({ model: 'storeglow', ...d, colour: '#eaf6ff', scale: 9 });
    }
  }
  if (theme.props.includes('izakaya')) {
    let n = 0;
    for (const pl of placesOf(['restaurant', 'nightlife'])) {
      if (n > 240 || hash(Math.round(pl.lng * 1e6) ^ Math.round(pl.lat * 1e6)) > 0.45) continue;
      const d = door(pl);
      if (!d) continue;
      add({ model: 'lantern', ...d, colour: pick(['#ff5a5a', '#ff6b5a', '#fff1d6']), y: 3.4, scale: 1.4 });
      n++;
    }
  }

  /* ---------- Singapore: hawker centre tables ---------- */
  if (theme.props.includes('hawker')) {
    for (const pl of placesOf(['foodcourt']).slice(0, 40)) {
      const d = door(pl);
      if (!d) continue;
      // A little grid of round tables in the open by the hawker centre.
      const away = d.heading + Math.PI;
      for (let row = 0; row < 2; row++) {
        for (let col = -1; col <= 1; col++) {
          const fwd = 5 + row * 5.5;
          const side = col * 5.5;
          const at = offset(d.lng, d.lat, Math.cos(away) * fwd - Math.sin(away) * side, Math.sin(away) * fwd + Math.cos(away) * side);
          if (inside(at) && open(at.lng, at.lat, 2)) add({ model: 'hawker', ...at, heading: rand() * 6.28, colour: pick(['#ffffff', '#f6e7c8', '#cfe8ff']), scale: 1 });
        }
      }
    }
  }

  /* ---------- pavement cafés ---------- */
  if (theme.props.includes('cafetables')) {
    let n = 0;
    for (const pl of placesOf(['cafe'])) {
      if (n > 160) break;
      const d = door(pl);
      if (!d) continue;
      for (const s of [-3.2, 3.2]) {
        const at = offset(d.lng, d.lat, -Math.sin(d.heading) * s + Math.cos(d.heading) * 1.8, Math.cos(d.heading) * s + Math.sin(d.heading) * 1.8);
        if (inside(at) && open(at.lng, at.lat, 0.5)) {
          add({ model: 'cafe', ...at, heading: d.heading, colour: pick(['#ffffff', '#ff9aa2', '#9ad7e8', '#ffd88a', '#b5e8a3']), scale: 1 });
          n++;
        }
      }
    }
  }

  /* ---------- New York: water towers and food carts ---------- */
  if (theme.props.includes('watertowers')) {
    let n = 0;
    data.buildings.forEach((b: Building, i) => {
      if (n > 160 || b.height < 18 || b.height > 75 || hash(i * 13 + 5) > 0.3 || ringArea(b.ring) < 180) return;
      const c = centroid(b.ring);
      if (!pointInRing(c.lng, c.lat, b.ring)) return;
      add({ model: 'watertower', ...c, heading: rand() * 6.28, colour: pick(['#c9a27a', '#b8916a', '#d6b48c']), y: ctx.toyHeight(b.height, ringArea(b.ring)), scale: 1.2 });
      n++;
    });
  }
  if (theme.props.includes('foodcarts')) {
    let n = 0;
    g.nodes.forEach((node, ni) => {
      if (n > 18 || node.edges.length < 3 || hash(ni * 17) > 0.12) return;
      const big = node.edges.map((ei) => g.edges[ei]).find((e) => ['primary', 'secondary', 'tertiary'].includes(e.cls));
      if (!big) return;
      const a = rand() * Math.PI * 2;
      const off = (HALF_WIDTH[big.cls] ?? 6) + 2;
      const at = offset(node.lng, node.lat, Math.cos(a) * off, Math.sin(a) * off);
      if (inside(at) && open(at.lng, at.lat, 0.2)) {
        add({ model: 'cart', ...at, heading: a, colour: pick(['#ffd166', '#7cc6fe', '#ff8f8f']), scale: 1 });
        n++;
      }
    });
  }

  /* ---------- rooftops: air-conditioning units and the odd garden ---------- */
  {
    let n = 0;
    data.buildings.forEach((b: Building, bi) => {
      if (n > 900 || b.height < 10) return;
      const area = ringArea(b.ring);
      if (area < 120) return;
      const c = centroid(b.ring);
      if (!pointInRing(c.lng, c.lat, b.ring) || !inside(c)) return;
      const y = ctx.toyHeight(b.height, ringArea(b.ring));
      if (area > 300 && hash(bi * 19 + 7) < 0.07) {
        add({ model: 'garden', ...c, heading: hash(bi) * 6.28, colour: pick(['#9fd89a', '#b2e0a0', '#8fcf94']), y, scale: Math.min(2.2, Math.sqrt(area) / 12) });
        n++;
        return;
      }
      if (hash(bi * 23 + 1) > 0.45) return;
      const units = 1 + Math.floor(hash(bi * 29) * 3);
      for (let k = 0; k < units; k++) {
        const at = offset(c.lng, c.lat, (hash(bi * 31 + k) - 0.5) * 8, (hash(bi * 37 + k) - 0.5) * 8);
        if (pointInRing(at.lng, at.lat, b.ring)) {
          add({ model: 'acunit', ...at, heading: hash(bi) * 6.28, colour: '#e4e2e8', y, scale: 1.2 });
          n++;
        }
      }
    });
  }

  /* ---------- Shibuya and Times Square: signs and screens ---------- */
  if (area.tags.includes('bright-lights')) {
    const NEON = ['#ff4fa3', '#36e0ff', '#ffe14f', '#7dff7a', '#b46bff', '#ff7a3d', '#ffffff'];
    let n = 0;
    const k = 111_320 * Math.cos((area.lat * Math.PI) / 180);
    data.buildings.forEach((b: Building, bi) => {
      if (n > 260 || b.height < 14) return;
      const c = centroid(b.ring);
      if (!inside(c, area.radius * 0.6)) return;
      const toyH = ctx.toyHeight(b.height, ringArea(b.ring));
      // Facades that face a street (there's road just in front of them).
      const faces: { mid: { lng: number; lat: number }; nx: number; ny: number; len: number; heading: number }[] = [];
      for (let i = 0; i < b.ring.length - 1; i++) {
        const [x0, y0] = b.ring[i];
        const [x1, y1] = b.ring[i + 1];
        const dx = (x1 - x0) * k;
        const dy = (y1 - y0) * 110_540;
        const len = Math.hypot(dx, dy);
        if (len < 8) continue;
        const mid = { lng: (x0 + x1) / 2, lat: (y0 + y1) / 2 };
        let nx = -dy / len;
        let ny = dx / len;
        if (nx * (c.lng - mid.lng) * k + ny * (c.lat - mid.lat) * 110_540 > 0) {
          nx = -nx;
          ny = -ny;
        }
        const front = offset(mid.lng, mid.lat, nx * 6, ny * 6);
        if (roads.clear(front.lng, front.lat, 4)) continue;
        faces.push({ mid, nx, ny, len, heading: Math.atan2(dy, dx) });
      }
      faces
        .sort((a, b2) => b2.len - a.len)
        .slice(0, 3)
        .forEach((f, j) => {
          const tall = hash(bi * 3 + j) < 0.35;
          const width = tall ? 4.5 : Math.min(f.len * 0.85, 24);
          const height = tall ? Math.min(toyH * 0.65, 20) : Math.min(toyH * 0.4, 12);
          const y = tall ? toyH * 0.2 : Math.max(3.5, toyH * (0.45 + hash(bi * 7 + j) * 0.3) - height / 2);
          const at = offset(f.mid.lng, f.mid.lat, f.nx * 0.5, f.ny * 0.5);
          add({ model: 'sign', ...at, heading: f.heading, colour: pick(NEON), y, length: width, height, screen: !tall && hash(bi * 11 + j) < 0.45 });
          n++;
        });
    });
  }

  /* ---------- zebra crossings at junctions with main roads ---------- */
  for (const p of crossingStripes(findCrossings(g, roads, area), g, area.id)) add(p);

  /* ---------- Bondi: umbrellas and towels on the sand ---------- */
  if (theme.props.includes('beach') && area.tags.includes('beach')) {
    let n = 0;
    for (const ring of data.sand) {
      const k = Math.min(140, Math.floor(ringArea(ring) / 120));
      for (let i = 0; i < k && n < 140; i++) {
        const p = randomInRing(ring, rand);
        if (!p || !inside(p) || wet(p.lng, p.lat)) continue;
        const colour = pick(['#ff8fab', '#ffd166', '#7cc6fe', '#8fdc9a', '#ffb86b', '#ffffff']);
        add({ model: 'towel', ...p, heading: rand() * 6.28, colour, group: 'beach', scale: 1.1 });
        if (rand() < 0.6) add({ model: 'parasol', ...offset(p.lng, p.lat, 2.4, 1.2), heading: 0, colour: pick(['#ff8fab', '#ffd166', '#7cc6fe', '#ffffff']), group: 'beach', scale: 1.1 });
        n++;
      }
    }
  }
  return out;
}

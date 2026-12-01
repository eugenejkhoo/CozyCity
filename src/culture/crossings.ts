/**
 * Zebra crossings where roads meet a main road: white stripes across each
 * arm, just outside the junction. Shibuya's scramble also gets its two
 * diagonals. Stripes run along the road (people walk across them).
 */
import type { Area } from '../cities.ts';
import { offset } from '../life/ambient.ts';
import { HALF_WIDTH } from '../life/path.ts';
import { metres, type RoadGraph } from '../sim.ts';
import type { Prop } from './props.ts';
import type { RoadIndex } from './props.ts';

const MAJOR = new Set(['primary', 'secondary', 'tertiary']);
const CROSSED = new Set(['primary', 'secondary', 'tertiary', 'minor']);
/** Stripe length (along the road), width, and spacing across it, in metres. */
export const STRIPE = { length: 3, width: 0.55, pitch: 1.15 };
const MAX_STRIPES = 9000;

/** The scramble crossings, drawn with diagonals too. */
const SCRAMBLES: Record<string, { lng: number; lat: number }[]> = {
  shibuya: [{ lng: 139.70056, lat: 35.6595 }],
};

export interface Crossing {
  lng: number;
  lat: number;
  /** Direction of the road being crossed (radians, 0 = east, counter-clockwise). */
  heading: number;
  /** Half the width to cover, across the road (m). */
  half: number;
}

const headingOf = (a: { lng: number; lat: number }, b: { lng: number; lat: number }) =>
  Math.atan2((b.lat - a.lat) * 110_540, (b.lng - a.lng) * 111_320 * Math.cos((a.lat * Math.PI) / 180));

/** Where the crossings go: one per road arm at junctions with a main road. */
export function findCrossings(g: RoadGraph, roads: RoadIndex, area: Pick<Area, 'lng' | 'lat' | 'radius'>): Crossing[] {
  const out: Crossing[] = [];
  g.nodes.forEach((n, id) => {
    if (metres(n, area) > area.radius) return;
    const arms = n.edges.map((i) => g.edges[i]).filter((e) => CROSSED.has(e.cls) || e.cls === 'service' || e.cls === 'trunk');
    if (arms.length < 3 || !arms.some((e) => MAJOR.has(e.cls))) return;
    // Clear of the widest road meeting here.
    const reach = Math.max(...arms.map((e) => HALF_WIDTH[e.cls] ?? 4));
    for (const e of arms) {
      if (!CROSSED.has(e.cls)) continue;
      const d = reach + 1 + STRIPE.length / 2;
      // Short pieces are the inside of a big junction (dual carriageways), not an arm; and the
      // crossing should sit well inside this piece, clear of the next one.
      if (e.len < d + STRIPE.length + 6) continue;
      const other = g.nodes[e.a === id ? e.b : e.a];
      const heading = headingOf(n, other);
      const at = offset(n.lng, n.lat, Math.cos(heading) * d, Math.sin(heading) * d);
      // Not on top of another road.
      const edge = g.edges.indexOf(e);
      if (!roads.clear(at.lng, at.lat, -1.5, edge)) continue;
      out.push({ ...at, heading, half: (HALF_WIDTH[e.cls] ?? 4) * 0.85 });
    }
  });
  // Dual carriageways meeting can put two crossings on top of each other: keep one.
  const kept: Crossing[] = [];
  for (const c of out) if (!kept.some((k) => metres(k, c) < 6 && Math.abs(Math.sin(k.heading - c.heading)) < 0.4)) kept.push(c);
  return kept;
}

/** Stripe props for the crossings (and the scramble's diagonals). */
export function crossingStripes(crossings: Crossing[], g: RoadGraph, areaId: string): Prop[] {
  const out: Prop[] = [];
  const stripe = (lng: number, lat: number, heading: number) =>
    out.push({ model: 'zebra', lng, lat, heading, colour: '#f7f4ee', y: 0.07, length: STRIPE.length });
  const across = (c: { lng: number; lat: number }, heading: number, half: number) => {
    // People walk along `heading + 90°`; stripes lie along `heading`.
    const wx = Math.cos(heading + Math.PI / 2);
    const wy = Math.sin(heading + Math.PI / 2);
    const n = Math.max(2, Math.floor((half * 2) / STRIPE.pitch));
    for (let i = 0; i < n; i++) {
      const s = -half + STRIPE.pitch / 2 + i * ((half * 2 - STRIPE.pitch) / Math.max(1, n - 1));
      const p = offset(c.lng, c.lat, wx * s, wy * s);
      stripe(p.lng, p.lat, heading);
    }
  };
  for (const c of crossings) {
    if (out.length >= MAX_STRIPES) break;
    across(c, c.heading, c.half);
  }
  for (const s of SCRAMBLES[areaId] ?? []) {
    // The junction node nearest the scramble's centre, and the directions of its arms.
    let best = -1;
    let bd = 40;
    g.nodes.forEach((n, i) => {
      const d = metres(n, s);
      if (d < bd && n.edges.length >= 3) {
        bd = d;
        best = i;
      }
    });
    if (best < 0) continue;
    const n = g.nodes[best];
    const arms = n.edges
      .map((i) => g.edges[i])
      .filter((e) => CROSSED.has(e.cls))
      .map((e) => headingOf(n, g.nodes[e.a === best ? e.b : e.a]))
      .sort((a, b) => a - b);
    if (arms.length < 4) continue;
    // Diagonals bisect neighbouring arms; one per pair of opposite corners.
    const corners = arms.map((a, i) => {
      const b = arms[(i + 1) % arms.length] + (i === arms.length - 1 ? Math.PI * 2 : 0);
      return (a + b) / 2;
    });
    for (let i = 0; i < 2; i++) {
      const walk = corners[i];
      const len = 22;
      // Stripes lie across the walking direction.
      const heading = walk + Math.PI / 2;
      for (let t = -len / 2; t <= len / 2; t += STRIPE.pitch) {
        for (const side of [-1, 1]) {
          const p = offset(n.lng, n.lat, Math.cos(walk) * t + Math.cos(heading) * side * STRIPE.length * 0.5, Math.sin(walk) * t + Math.sin(heading) * side * STRIPE.length * 0.5);
          stripe(p.lng, p.lat, heading);
        }
      }
    }
  }
  return out;
}

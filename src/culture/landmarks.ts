/**
 * Where each neighbourhood's landmarks go. Hand-placed ones sit exactly on
 * the real building's footprint (checked against the map) and replace it;
 * skyline towers beyond the edge (Pudong, seen from the Bund) stand on the
 * horizon. Bridges come from the map itself: long bridges over water get toy
 * towers and cables (a steel arch in Sydney). Zoos get a few toy animals.
 */
import type { AreaData } from '../area/data.ts';
import type { Area } from '../cities.ts';
import { Footprints, inPolygon, offset } from '../life/ambient.ts';
import { HALF_WIDTH } from '../life/path.ts';
import type { LandmarkKind } from '../scene/landmarks.ts';
import { metres, seeded, type RoadGraph } from '../sim.ts';
import { RoadIndex } from './props.ts';
import type { Theme } from './themes.ts';

export interface LandmarkSpec {
  kind: LandmarkKind;
  lng: number;
  lat: number;
  /** Footprint width (m) and overall height (m), at toy scale. */
  size: number;
  height: number;
  /** Radians, 0 = facing east (the model's front looks south at 0). */
  heading?: number;
  /** Hide the map's own building here (the landmark replaces it). */
  replace?: boolean;
  /** Animals sway gently. */
  alive?: boolean;
  /** Its name (for the stamp book). */
  name?: string;
}

export interface BridgeSpec {
  pts: { lng: number; lat: number }[];
  cum: number[];
  /** Fractions along the bridge where it is over water. */
  from: number;
  to: number;
  halfWidth: number;
  style: 'suspension' | 'arch';
  colour: string;
}

/** Placed on the real footprints (positions and sizes checked against OpenStreetMap). */
export const PLACED: Record<string, LandmarkSpec[]> = {
  asakusa: [
    { kind: 'temple', lng: 139.79675, lat: 35.71474, size: 50, height: 32, replace: true, name: 'Sensō-ji Main Hall' },
    { kind: 'pagoda', lng: 139.79603, lat: 35.7141, size: 17, height: 44, replace: true, name: 'Sensō-ji Five-storey Pagoda' },
    { kind: 'gate', lng: 139.79637, lat: 35.71113, size: 16, height: 15, replace: true, name: 'Kaminarimon' },
  ],
  ueno: [
    { kind: 'pagoda', lng: 139.7718, lat: 35.71561, size: 9, height: 26, replace: true, name: "Kan'ei-ji Pagoda" },
    // Bentendo, the octagonal hall on its island in Shinobazu pond.
    { kind: 'pond-hall', lng: 139.77114, lat: 35.71213, size: 15, height: 13, replace: true, name: 'Bentendō on Shinobazu Pond' },
  ],
  // Bondi Icebergs' ocean pool at the south end of the beach (mapped as sea; 50 m, running north–south).
  bondi: [{ kind: 'ocean-pool', lng: 151.27455, lat: -33.89507, size: 46, height: 1.6, heading: Math.PI / 2, name: 'Bondi Icebergs pool' }],
  // The red steps above the TKTS booth in Duffy Square, rising uptown along the grid.
  'times-square': [{ kind: 'red-steps', lng: -73.98493, lat: 40.75915, size: 20, height: 6.5, heading: 1.06, replace: true, name: 'The red steps, Duffy Square' }],
  // Jane's Carousel in its glass box on the Brooklyn waterfront.
  dumbo: [{ kind: 'carousel', lng: -73.99238, lat: 40.70443, size: 20, height: 10, replace: true, name: "Jane's Carousel" }],
  chinatown: [{ kind: 'temple', lng: 103.84425, lat: 1.28148, size: 44, height: 30, heading: Math.PI / 2, replace: true, name: 'Buddha Tooth Relic Temple' }],
  'little-india': [{ kind: 'gopuram', lng: 103.85215, lat: 1.30775, size: 14, height: 22, replace: true, name: 'Sri Veeramakaliamman Temple' }],
  'yu-garden': [
    { kind: 'pavilion', lng: 121.49263, lat: 31.22718, size: 20, height: 16, replace: true, name: 'Huxinting Teahouse' },
    // The zigzag bridge and a little lotus pond, south-east of the teahouse (the pond isn't in the map's
    // water at this scale, and roads run close by to the north and west, so it's kept small).
    { kind: 'zigzag-bridge', lng: 121.49275, lat: 31.22707, size: 26, height: 2.4, heading: -0.94, name: 'The Nine-turn Bridge' },
  ],
  // Across the river from the Bund: the Pudong skyline on the horizon.
  'the-bund': [
    { kind: 'pearl-tower', lng: 121.4998, lat: 31.2397, size: 30, height: 190, name: 'Oriental Pearl Tower' },
    { kind: 'twist-tower', lng: 121.5055, lat: 31.2335, size: 55, height: 250, name: 'Shanghai Tower' },
    { kind: 'tiered-tower', lng: 121.5013, lat: 31.2349, size: 40, height: 170, name: 'Jin Mao Tower' },
    { kind: 'slim-tower', lng: 121.5031, lat: 31.2346, size: 45, height: 200, name: 'Shanghai World Financial Center' },
  ],
};

const lengthOf = (pts: { lng: number; lat: number }[]) => {
  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + metres(pts[i - 1], pts[i]));
  return cum;
};

/** Point at a fraction along a polyline. */
export function pointAt(pts: { lng: number; lat: number }[], cum: number[], f: number): { lng: number; lat: number; heading: number } {
  const s = f * cum[cum.length - 1];
  let i = 1;
  while (i < cum.length - 1 && cum[i] < s) i++;
  const a = pts[i - 1];
  const b = pts[i];
  const t = (s - cum[i - 1]) / Math.max(0.01, cum[i] - cum[i - 1]);
  return {
    lng: a.lng + (b.lng - a.lng) * t,
    lat: a.lat + (b.lat - a.lat) * t,
    heading: Math.atan2(b.lat - a.lat, (b.lng - a.lng) * Math.cos((a.lat * Math.PI) / 180)),
  };
}

/** Long bridges over water, one per crossing (parallel carriageways merged). */
export function bridgesFrom(data: AreaData, theme: Theme): BridgeSpec[] {
  const wet = (p: { lng: number; lat: number }) => data.water.some((w) => inPolygon(p.lng, p.lat, w));
  const found: (BridgeSpec & { len: number; mid: { lng: number; lat: number; heading: number } })[] = [];
  const lines = data.bridges.map((l) => ({ cls: l.cls, pts: l.coords.map(([lng, lat]) => ({ lng, lat })) }));
  for (const l of lines) {
    const cum = lengthOf(l.pts);
    const len = cum[cum.length - 1];
    if (len < 180) continue;
    const samples = Array.from({ length: 21 }, (_, i) => wet(pointAt(l.pts, cum, i / 20)));
    const first = samples.indexOf(true);
    const last = samples.lastIndexOf(true);
    if (first < 0 || samples.filter(Boolean).length < 6) continue;
    const mid = pointAt(l.pts, cum, 0.5);
    const twin = found.find((b) => metres(b.mid, mid) < 90 && Math.abs(Math.cos(b.mid.heading - mid.heading)) > 0.85);
    if (twin && twin.len >= len) continue;
    if (twin) found.splice(found.indexOf(twin), 1);
    found.push({
      pts: l.pts,
      cum,
      len,
      mid,
      from: Math.max(0, (first - 0.5) / 20),
      to: Math.min(1, (last + 0.5) / 20),
      halfWidth: (HALF_WIDTH[l.cls] ?? 6) + 3,
      style: theme.id === 'sydney' ? 'arch' : 'suspension',
      colour: theme.id === 'sydney' ? '#8f9bb0' : found.length % 2 ? '#9fb3c8' : '#d6c4a8',
    });
  }
  return found.slice(0, 4).map(({ pts, cum, from, to, halfWidth, style, colour }) => ({ pts, cum, from, to, halfWidth, style, colour }));
}

/** Landmarks for a neighbourhood, and which of the map's buildings they replace. */
export function landmarksFor(area: Area, data: AreaData, graph: RoadGraph, footprints: Footprints): { landmarks: LandmarkSpec[]; hidden: Set<number> } {
  const landmarks = [...(PLACED[area.id] ?? [])];
  const hidden = new Set<number>();
  // A landmark replaces every building part standing on its footprint (temples are often mapped in pieces).
  for (const l of landmarks) {
    if (!l.replace) continue;
    const i = footprints.which(l.lng, l.lat);
    if (i >= 0) hidden.add(i);
    data.buildings.forEach((b, k) => {
      const n = b.ring.length - 1;
      const c = { lng: b.ring.slice(0, n).reduce((a, p) => a + p[0], 0) / n, lat: b.ring.slice(0, n).reduce((a, p) => a + p[1], 0) / n };
      if (metres(c, l) < l.size * 0.6) hidden.add(k);
    });
  }
  // Zoos: a few toy animals out in the open near the attractions.
  if (area.tags.includes('zoo')) {
    const rand = seeded(23);
    const roads = new RoadIndex(graph);
    const kinds: LandmarkKind[] = area.id === 'ueno' ? ['panda', 'elephant', 'panda', 'giraffe'] : ['giraffe', 'elephant', 'giraffe', 'elephant', 'panda'];
    // Toy animals, a little larger than life like the townsfolk.
    const heights: Record<string, number> = { giraffe: 14, elephant: 8.5, panda: 4.5 };
    const wet = (lng: number, lat: number) => data.water.some((w) => inPolygon(lng, lat, w));
    const spots = data.places.filter((p) => (p.category === 'attraction' || p.category === 'zoo') && metres(p, area) < area.radius * 0.9);
    let groups = 0;
    for (const s of spots) {
      if (groups >= 14) break;
      const kind = kinds[groups % kinds.length];
      const at = offset(s.lng, s.lat, (rand() - 0.5) * 20, (rand() - 0.5) * 20);
      if (footprints.indoors(at.lng, at.lat) || wet(at.lng, at.lat) || !roads.clear(at.lng, at.lat, 5)) continue;
      const n = kind === 'elephant' ? 2 : 1 + Math.floor(rand() * 2);
      for (let k = 0; k < n; k++) {
        const p = offset(at.lng, at.lat, k * 7 * Math.cos(k), k * 7 * Math.sin(k));
        if (footprints.indoors(p.lng, p.lat) || wet(p.lng, p.lat)) continue;
        landmarks.push({ kind, ...p, size: 3, height: heights[kind] * (k ? 0.75 : 1), heading: rand() * Math.PI * 2, alive: true });
      }
      groups++;
    }
  }
  return { landmarks, hidden };
}

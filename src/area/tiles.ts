/**
 * Loads everything a neighbourhood needs, once: the vector tiles (zoom 14,
 * the most detailed level) covering the area are fetched, decoded and
 * clipped to their own edges, so pieces from neighbouring tiles meet exactly
 * instead of overlapping in the tiles' buffers. The world is then built from
 * this and never rebuilt while you zoom and pan.
 */
import { VectorTile } from '@mapbox/vector-tile';
import Pbf from 'pbf';

export type LngLat = [number, number];

export interface TileFeature {
  layer: string;
  id: number;
  props: Record<string, string | number | boolean>;
  geometry: GeoJSON.Geometry;
}

export interface Tile {
  x: number;
  y: number;
  z: number;
}

export const TILE_ZOOM = 14;

/** The tile layers the little world uses. */
export const LAYERS = ['transportation', 'poi', 'building', 'park', 'landcover', 'landuse', 'water', 'waterway'];

const M_PER_DEG_LAT = 110_540;
const mPerDegLng = (lat: number) => 111_320 * Math.cos((lat * Math.PI) / 180);

export function tileOf(lng: number, lat: number, z = TILE_ZOOM): Tile {
  const n = 2 ** z;
  const r = (lat * Math.PI) / 180;
  return {
    x: Math.floor(((lng + 180) / 360) * n),
    y: Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * n),
    z,
  };
}

/** West, south, east, north edges of a tile in degrees. */
export function tileBounds({ x, y, z }: Tile): [number, number, number, number] {
  const n = 2 ** z;
  const lat = (yy: number) => (Math.atan(Math.sinh(Math.PI * (1 - (2 * yy) / n))) * 180) / Math.PI;
  return [(x / n) * 360 - 180, lat(y + 1), ((x + 1) / n) * 360 - 180, lat(y)];
}

/** Tiles covering a circle of `radiusM` metres around a point. */
export function tilesCovering(lng: number, lat: number, radiusM: number, z = TILE_ZOOM): Tile[] {
  const dLat = radiusM / M_PER_DEG_LAT;
  const dLng = radiusM / mPerDegLng(lat);
  const a = tileOf(lng - dLng, lat + dLat, z);
  const b = tileOf(lng + dLng, lat - dLat, z);
  const out: Tile[] = [];
  for (let x = a.x; x <= b.x; x++) for (let y = a.y; y <= b.y; y++) out.push({ x, y, z });
  return out;
}

type Box = [number, number, number, number];
const inside = ([w, s, e, n]: Box, [x, y]: LngLat) => x >= w && x <= e && y >= s && y <= n;

/** Clip a polyline to a box (Liang–Barsky per segment); returns the pieces inside. */
export function clipLine(line: LngLat[], box: Box): LngLat[][] {
  const [w, s, e, n] = box;
  const out: LngLat[][] = [];
  let cur: LngLat[] = [];
  for (let i = 0; i < line.length - 1; i++) {
    const [x0, y0] = line[i];
    const [x1, y1] = line[i + 1];
    const dx = x1 - x0;
    const dy = y1 - y0;
    let t0 = 0;
    let t1 = 1;
    let ok = true;
    for (const [p, q] of [
      [-dx, x0 - w],
      [dx, e - x0],
      [-dy, y0 - s],
      [dy, n - y0],
    ]) {
      if (p === 0) {
        if (q < 0) ok = false;
      } else {
        const t = q / p;
        if (p < 0) t0 = Math.max(t0, t);
        else t1 = Math.min(t1, t);
      }
    }
    if (!ok || t0 > t1) {
      if (cur.length > 1) out.push(cur);
      cur = [];
      continue;
    }
    const a: LngLat = [x0 + dx * t0, y0 + dy * t0];
    const b: LngLat = [x0 + dx * t1, y0 + dy * t1];
    if (!cur.length) cur.push(a);
    cur.push(b);
    if (t1 < 1) {
      if (cur.length > 1) out.push(cur);
      cur = [];
    }
  }
  if (cur.length > 1) out.push(cur);
  return out;
}

/** Clip a polygon ring to a box (Sutherland–Hodgman). */
export function clipRing(ring: LngLat[], box: Box): LngLat[] {
  const [w, s, e, n] = box;
  const edges: [(p: LngLat) => boolean, (a: LngLat, b: LngLat) => LngLat][] = [
    [(p) => p[0] >= w, (a, b) => [w, a[1] + ((b[1] - a[1]) * (w - a[0])) / (b[0] - a[0])]],
    [(p) => p[0] <= e, (a, b) => [e, a[1] + ((b[1] - a[1]) * (e - a[0])) / (b[0] - a[0])]],
    [(p) => p[1] >= s, (a, b) => [a[0] + ((b[0] - a[0]) * (s - a[1])) / (b[1] - a[1]), s]],
    [(p) => p[1] <= n, (a, b) => [a[0] + ((b[0] - a[0]) * (n - a[1])) / (b[1] - a[1]), n]],
  ];
  let pts = ring.slice(0, -1);
  for (const [keep, cross] of edges) {
    const next: LngLat[] = [];
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % pts.length];
      if (keep(b)) {
        if (!keep(a)) next.push(cross(a, b));
        next.push(b);
      } else if (keep(a)) next.push(cross(a, b));
    }
    pts = next;
    if (!pts.length) return [];
  }
  return pts.length >= 3 ? [...pts, pts[0]] : [];
}

function clipGeometry(g: GeoJSON.Geometry, box: Box): GeoJSON.Geometry | null {
  switch (g.type) {
    case 'Point':
      return inside(box, g.coordinates as LngLat) ? g : null;
    case 'MultiPoint': {
      const pts = (g.coordinates as LngLat[]).filter((p) => inside(box, p));
      return pts.length ? { type: 'MultiPoint', coordinates: pts } : null;
    }
    case 'LineString':
    case 'MultiLineString': {
      const lines = (g.type === 'LineString' ? [g.coordinates] : g.coordinates) as LngLat[][];
      const parts = lines.flatMap((l) => clipLine(l, box));
      if (!parts.length) return null;
      return parts.length === 1 ? { type: 'LineString', coordinates: parts[0] } : { type: 'MultiLineString', coordinates: parts };
    }
    case 'Polygon':
    case 'MultiPolygon': {
      const polys = (g.type === 'Polygon' ? [g.coordinates] : g.coordinates) as LngLat[][][];
      const out: LngLat[][][] = [];
      for (const [outer, ...holes] of polys) {
        const o = clipRing(outer, box);
        if (o.length) out.push([o, ...holes.map((h) => clipRing(h, box)).filter((h) => h.length)]);
      }
      if (!out.length) return null;
      return out.length === 1 ? { type: 'Polygon', coordinates: out[0] } : { type: 'MultiPolygon', coordinates: out };
    }
    default:
      return null;
  }
}

/** Decode one tile's features from the layers we use, clipped to the tile's own edges. */
export function decodeTile(buf: ArrayBuffer | Uint8Array, t: Tile, layers = LAYERS): TileFeature[] {
  const vt = new VectorTile(new Pbf(buf instanceof Uint8Array ? buf : new Uint8Array(buf)));
  const box = tileBounds(t);
  const out: TileFeature[] = [];
  for (const name of layers) {
    const layer = vt.layers[name];
    if (!layer) continue;
    for (let i = 0; i < layer.length; i++) {
      const f = layer.feature(i);
      const geometry = clipGeometry(f.toGeoJSON(t.x, t.y, t.z).geometry, box);
      if (!geometry) continue;
      out.push({ layer: name, id: Number(f.id ?? -1), props: f.properties as TileFeature['props'], geometry });
    }
  }
  return out;
}

/** Fetch and decode all tiles covering an area. `template` has {z}/{x}/{y}. */
export async function fetchArea(
  template: string,
  lng: number,
  lat: number,
  radiusM: number,
  get: (url: string) => Promise<ArrayBuffer> = (url) => fetch(url).then((r) => (r.ok ? r.arrayBuffer() : new ArrayBuffer(0))),
): Promise<TileFeature[]> {
  const tiles = tilesCovering(lng, lat, radiusM);
  const bufs = await Promise.all(
    tiles.map((t) => get(template.replace('{z}', String(t.z)).replace('{x}', String(t.x)).replace('{y}', String(t.y)))),
  );
  return tiles.flatMap((t, i) => (bufs[i].byteLength ? decodeTile(bufs[i], t) : []));
}

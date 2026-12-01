/**
 * Turns a neighbourhood's decoded tiles into what the little world needs:
 * roads and footpaths, rail, places, buildings, parks, water and sand, all
 * kept to the diorama's circle.
 */
import type { Area } from '../cities.ts';
import { toPlace, type Place } from '../life/places.ts';
import { metres, type Line } from '../sim.ts';
import type { LngLat, TileFeature } from './tiles.ts';

export interface Building {
  id: number;
  ring: LngLat[];
  /** Real heights in metres (the map draws them at toy scale). */
  height: number;
  base: number;
  /** The map's colour or material for it (e.g. '#5a81a0' for glass, 'brick' browns, 'white'), if known. */
  colour?: string;
}

export interface AreaData {
  centre: { lng: number; lat: number };
  radius: number;
  roads: Line[];
  /** Surface railway lines (not tunnels), for trains. */
  rails: Line[];
  /** Road and rail lines on bridges (reaching a little past the edge), for toy bridges. */
  bridges: Line[];
  places: Place[];
  /** Car parks (kept apart from places: they hold parked cars, not people). */
  lots: Place[];
  /** Convenience stores, which glow day and night (very Tokyo). */
  stores: { lng: number; lat: number }[];
  buildings: Building[];
  parks: LngLat[][];
  /** Water polygons as [outer, ...holes]: harbours, rivers, lakes. */
  water: LngLat[][][];
  /** River and canal centre lines, for boats. */
  rivers: LngLat[][];
  sand: LngLat[][];
}

const RAIL = new Set(['rail', 'transit']);
/** Roads may run a little past the edge, so traffic fades out rather than U-turning at the rim. */
const ROAD_MARGIN = 60;

const lines = (g: GeoJSON.Geometry): LngLat[][] =>
  (g.type === 'LineString' ? [g.coordinates] : g.type === 'MultiLineString' ? g.coordinates : []) as LngLat[][];
const polygons = (g: GeoJSON.Geometry): LngLat[][][] =>
  (g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : []) as LngLat[][][];

/** Split a line into the runs of segments that come within `r` metres of the centre. */
export function keepNear(line: LngLat[], centre: { lng: number; lat: number }, r: number): LngLat[][] {
  const near = line.map(([lng, lat]) => metres({ lng, lat }, centre) <= r);
  const out: LngLat[][] = [];
  let cur: LngLat[] = [];
  for (let i = 0; i < line.length - 1; i++) {
    if (near[i] || near[i + 1]) {
      if (!cur.length) cur.push(line[i]);
      cur.push(line[i + 1]);
    } else if (cur.length) {
      out.push(cur);
      cur = [];
    }
  }
  if (cur.length > 1) out.push(cur);
  return out;
}

const centroid = (ring: LngLat[]) => {
  let x = 0;
  let y = 0;
  const n = Math.max(1, ring.length - 1);
  for (let i = 0; i < n; i++) {
    x += ring[i][0];
    y += ring[i][1];
  }
  return { lng: x / n, lat: y / n };
};

/** Whether a ring's bounding box overlaps the circle's (big parks and harbours have no vertex inside it). */
const touches = (ring: LngLat[], centre: { lng: number; lat: number }, r: number) => {
  const dLat = r / 110_540;
  const dLng = r / (111_320 * Math.cos((centre.lat * Math.PI) / 180));
  let w = Infinity, s = Infinity, e = -Infinity, n = -Infinity;
  for (const [x, y] of ring) {
    w = Math.min(w, x); e = Math.max(e, x); s = Math.min(s, y); n = Math.max(n, y);
  }
  return e >= centre.lng - dLng && w <= centre.lng + dLng && n >= centre.lat - dLat && s <= centre.lat + dLat;
};

export function buildAreaData(features: TileFeature[], area: Area): AreaData {
  const centre = { lng: area.lng, lat: area.lat };
  const R = area.radius;
  const d: AreaData = { centre, radius: R, roads: [], rails: [], bridges: [], places: [], lots: [], stores: [], buildings: [], parks: [], water: [], rivers: [], sand: [] };
  const seen = new Set<string>();

  for (const f of features) {
    const cls = String(f.props.class ?? '');
    const g = f.geometry;
    switch (f.layer) {
      case 'transportation': {
        if (f.props.brunnel === 'tunnel') break;
        const target = RAIL.has(cls) ? d.rails : d.roads;
        // Footpaths are tagged class "path" with subclass footway, pedestrian, steps…
        for (const l of lines(g)) for (const coords of keepNear(l, centre, R + ROAD_MARGIN)) target.push({ cls, coords });
        if (f.props.brunnel === 'bridge' && cls !== 'path') for (const l of lines(g)) for (const coords of keepNear(l, centre, R + 500)) d.bridges.push({ cls, coords });
        break;
      }
      case 'poi': {
        if (g.type !== 'Point') break;
        const [lng, lat] = g.coordinates as LngLat;
        if (metres({ lng, lat }, centre) > R) break;
        const sub = String(f.props.subclass ?? '');
        if (sub === 'convenience') d.stores.push({ lng, lat });
        const name = String(f.props.name_en ?? f.props.name ?? '').trim();
        const place = toPlace(lng, lat, cls, sub, name || undefined);
        if (!place) break;
        const key = `${place.category}:${lng.toFixed(5)}:${lat.toFixed(5)}`;
        if (seen.has(key)) break;
        seen.add(key);
        (place.category === 'parking' ? d.lots : d.places).push(place);
        break;
      }
      case 'building': {
        if (f.props.hide_3d === true) break;
        const height = Number(f.props.render_height ?? 6) || 6;
        const base = Number(f.props.render_min_height ?? 0) || 0;
        const colour = f.props.colour ? String(f.props.colour) : undefined;
        for (const [ring] of polygons(g)) {
          if (ring.length < 4 || metres(centroid(ring), centre) > R) continue;
          d.buildings.push({ id: f.id, ring, height, base, colour });
        }
        break;
      }
      case 'park':
      case 'landcover':
      case 'landuse': {
        const green =
          f.layer === 'park' ||
          (f.layer === 'landcover' && (cls === 'grass' || cls === 'wood')) ||
          (f.layer === 'landuse' && ['park', 'garden', 'grass', 'recreation_ground'].includes(cls));
        const sand = f.layer === 'landcover' && cls === 'sand';
        if (!green && !sand) break;
        for (const [ring] of polygons(g)) if (ring.length > 3 && touches(ring, centre, R)) (sand ? d.sand : d.parks).push(ring);
        break;
      }
      case 'water':
        for (const p of polygons(g)) if (p[0].length > 3 && touches(p[0], centre, R)) d.water.push(p);
        break;
      case 'waterway':
        if ((cls === 'river' || cls === 'canal') && f.props.brunnel !== 'tunnel') {
          for (const l of lines(g)) for (const coords of keepNear(l, centre, R)) d.rivers.push(coords);
        }
        break;
    }
  }
  return d;
}

/**
 * The base map: OpenFreeMap's light style, recoloured into soft pastels that
 * follow the time of day. Each neighbourhood is shown as a diorama: the
 * world outside its circle fades into a soft tabletop, and its buildings
 * come from our own copy of the area's footprints, so each can get its own
 * colour and its own lit windows at night (offices go dark late, homes glow
 * in the evening, the zoo is shut).
 */
import * as maplibregl from 'maplibre-gl';
import type { GeoJSONSource } from 'maplibre-gl';
// MapLibre v6 finds its worker next to its own module, which Vite's
// dependency pre-bundling moves. Point it at the (self-contained) worker.
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import type { Area } from './cities.ts';
import type { Theme } from './culture/themes.ts';
import { MODEL, MODEL_GROUND } from './look.ts';
import { colourAt, mix, type Role } from './palette.ts';

maplibregl.setWorkerUrl(workerUrl);

const STYLE_URL = 'https://tiles.openfreemap.org/styles/positron';

/** Which palette role each style layer takes, and on which paint property. */
const ROLES: Record<string, [Role, string][]> = {
  background: [['land', 'background-color']],
  park: [['park', 'fill-color']],
  water: [['water', 'fill-color']],
  waterway: [['water', 'line-color']],
  landuse_residential: [['residential', 'fill-color']],
  landcover_wood: [['wood', 'fill-color']],
  highway_path: [['path', 'line-color']],
  highway_minor: [['roadMinor', 'line-color']],
  highway_major_casing: [['roadCasing', 'line-color']],
  highway_major_inner: [['roadMajor', 'line-color']],
  highway_major_subtle: [['roadMajor', 'line-color']],
  highway_motorway_casing: [['roadCasing', 'line-color']],
  highway_motorway_inner: [['roadMotorway', 'line-color']],
  highway_motorway_subtle: [['roadMotorway', 'line-color']],
  highway_motorway_bridge_casing: [['roadCasing', 'line-color']],
  highway_motorway_bridge_inner: [['roadMotorway', 'line-color']],
  tunnel_motorway_casing: [['roadCasing', 'line-color']],
  tunnel_motorway_inner: [['roadMotorway', 'line-color']],
  road_pier: [['roadMinor', 'line-color']],
  road_area_pier: [['roadMinor', 'fill-color']],
  'aeroway-taxiway': [['roadMinor', 'line-color']],
  'aeroway-runway': [['roadMajor', 'line-color']],
  'aeroway-runway-casing': [['roadCasing', 'line-color']],
  'aeroway-area': [['residential', 'fill-color']],
  railway: [['rail', 'line-color']],
  railway_transit: [['rail', 'line-color']],
  railway_service: [['rail', 'line-color']],
  'area-mask': [['table', 'fill-color']],
};

/** Clutter that doesn't belong in a cozy view (and the base buildings: we draw our own). */
const HIDDEN = /^(boundary|highway-shield|road_shield|landcover_(ice|glacier)|building|airport|label_(country|state|city|town|other))/;

/**
 * Toy-town scale: buildings at 80% of real height, capped so streets stay
 * visible; at least 9 m (taller than the toy townsfolk), or 7 m for small
 * footprints (under 150 m²), so little houses stay little and the skyline varies.
 */
export const toyHeight = (h: number, footprint = Infinity) => {
  if (MODEL) {
    // The model is built floor by floor, and a row of shophouses or townhouses stays one row:
    // neighbours a little apart in height line up (only kiosk-sized footprints stay low).
    const toy = Math.max(footprint < 60 ? 6 : 9, Math.min(h, 90) * 0.8);
    return Math.round(toy / 3) * 3;
  }
  return Math.max(footprint < 150 ? 7 : 9, Math.min(h, 90) * 0.8);
};

/** How far out the camera can go. */
export const MIN_ZOOM = 17.5;

export function createMap(container: HTMLElement, at: { lng: number; lat: number; zoom: number; pitch: number; bearing: number }) {
  const map = new maplibregl.Map({
    container,
    style: STYLE_URL,
    center: [at.lng, at.lat],
    zoom: at.zoom,
    pitch: at.pitch,
    bearing: at.bearing,
    // Stay close and tilted, like looking into a model town: never far enough out to
    // see the whole place at once (where it starts to look busy), never flat like a map.
    minZoom: MIN_ZOOM,
    maxZoom: 21,
    minPitch: 35,
    maxPitch: 65,
    attributionControl: false,
    canvasContextAttributes: { antialias: true },
  });
  map.addControl(new maplibregl.AttributionControl({ compact: true }), 'bottom-right');
  // On small screens the expanded credits cover the city; keep them behind the (i) button.
  map.once('load', () => {
    if (matchMedia('(max-width: 640px)').matches) {
      container.querySelector('.maplibregl-ctrl-attrib')?.classList.remove('maplibregl-compact-show');
    }
  });
  return map;
}

const EMPTY: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [] };

/** One-time changes once the style has loaded: hide clutter, add the diorama's own layers. */
export function prepareStyle(map: maplibregl.Map): void {
  for (const layer of map.getStyle().layers) {
    // The model has no writing on the ground and no dashed railway sleepers: just the ground itself.
    const own = MODEL && (layer.type === 'symbol' || /dashline|hatching/.test(layer.id));
    if (HIDDEN.test(layer.id) || own) map.setLayoutProperty(layer.id, 'visibility', 'none');
  }
  // Softer, rounder roads.
  for (const id of ['highway_minor', 'highway_major_inner', 'highway_motorway_inner', 'highway_path']) {
    if (map.getLayer(id)) map.setLayoutProperty(id, 'line-cap', 'round');
  }
  map.addSource('area-mask', { type: 'geojson', data: EMPTY });
  // The mask goes over everything flat (labels too), so the world beyond the edge fades
  // away; the 3D layer (buildings and life) is drawn after it.
  map.addLayer({ id: 'area-mask', type: 'fill', source: 'area-mask', paint: { 'fill-color': '#ebe1d1', 'fill-opacity': ['get', 'o'], 'fill-antialias': false } });
}

/** A circle as a ring of [lng, lat], `n` points. */
export function circle(lng: number, lat: number, r: number, n = 96): [number, number][] {
  const out: [number, number][] = [];
  const kx = 111_320 * Math.cos((lat * Math.PI) / 180);
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * Math.PI * 2;
    out.push([lng + (Math.cos(a) * r) / kx, lat + (Math.sin(a) * r) / 110_540]);
  }
  return out;
}

/** The world outside the circle, opaque, with a soft feathered edge. */
function maskData(area: Area): GeoJSON.FeatureCollection {
  const BANDS = 7;
  const FEATHER = 110;
  const ring = (r: number) => circle(area.lng, area.lat, r);
  const features: GeoJSON.Feature[] = [
    {
      type: 'Feature',
      properties: { o: 1 },
      geometry: { type: 'Polygon', coordinates: [[[-179.9, -85], [179.9, -85], [179.9, 85], [-179.9, 85], [-179.9, -85]], ring(area.radius + FEATHER).reverse()] },
    },
  ];
  for (let i = 0; i < BANDS; i++) {
    const inner = area.radius + (FEATHER * i) / BANDS;
    const outer = area.radius + (FEATHER * (i + 1)) / BANDS;
    // Ease in, so the edge melts rather than steps.
    const o = ((i + 1) / (BANDS + 1)) ** 1.4;
    features.push({ type: 'Feature', properties: { o }, geometry: { type: 'Polygon', coordinates: [ring(outer), ring(inner).reverse()] } });
  }
  return { type: 'FeatureCollection', features };
}

/** Show a neighbourhood's soft edge (its buildings are drawn in the 3D layer). */
export function showArea(map: maplibregl.Map, area: Area): void {
  (map.getSource('area-mask') as GeoJSONSource).setData(maskData(area));
}

/** Night ground and road colours come from each city's own palette. */
const NIGHT_ROLE: Partial<Record<Role, keyof Theme['night']>> = { land: 'land', residential: 'land', roadMinor: 'road', roadMajor: 'road', table: 'land' };

/** How white each kind of ground goes under full snow (roads and paths are cleared, water never settles). */
const SNOWY: Partial<Record<Role, number>> = { land: 0.85, residential: 0.85, park: 0.9, wood: 0.8, table: 0.75, path: 0.6, roadMinor: 0.45, roadMajor: 0.3, roadMotorway: 0.25, roadCasing: 0.3 };

/** Recolour everything for a darkness level (0 day … 1 night) and snow cover (0 … 1). */
export function applyPalette(map: maplibregl.Map, dark: number, theme: Theme, snow = 0): void {
  const snowWhite = mix('#f7f8fc', '#c3c6dd', Math.min(1, dark * 1.2));
  for (const [id, roles] of Object.entries(ROLES)) {
    if (!map.getLayer(id)) continue;
    // Property names come from our own ROLES table above.
    for (const [role, prop] of roles) {
      const c = roleColour(role, dark, theme);
      map.setPaintProperty(id, prop as Parameters<typeof map.setPaintProperty>[1], snow > 0 ? mix(c, snowWhite, snow * (SNOWY[role] ?? 0)) : c);
    }
  }
  for (const layer of map.getStyle().layers) {
    if (layer.type !== 'symbol' || HIDDEN.test(layer.id)) continue;
    map.setPaintProperty(layer.id, 'text-color', colourAt('label', dark));
    map.setPaintProperty(layer.id, 'text-halo-color', colourAt('labelHalo', dark));
  }
  // Warm low sun at dusk, cool soft light at night.
  const light = dark < 0.5 ? mix('#ffffff', '#ffdcc4', dark / 0.5) : mix('#ffdcc4', '#9ea6ff', (dark - 0.5) / 0.5);
  // A little more shade by day gives the toy town some shape without muddying the pastels.
  map.setLight({ anchor: 'map', color: light, intensity: 0.3 - dark * 0.14, position: [1.4, 210, 40] });
  const table = mix(roleColour('table', dark, theme), snowWhite, snow * (SNOWY.table ?? 0));
  const sky = dark < 0.5 ? mix('#cfe9ff', '#f7b7a3', dark / 0.5) : mix('#f7b7a3', '#1b1d3a', (dark - 0.5) / 0.5);
  try {
    // The horizon melts into the tabletop colour, so the diorama floats in soft light.
    map.setSky({ 'sky-color': sky, 'horizon-color': table, 'fog-color': table, 'sky-horizon-blend': 0.7, 'horizon-fog-blend': 0.6, 'fog-ground-blend': 0.55 });
  } catch {
    /* older renderers without sky support simply skip it */
  }
}

/** A palette role's colour, with the city's own night colours for ground and roads. */
function roleColour(role: Role, dark: number, theme: Theme): string {
  const own = NIGHT_ROLE[role];
  const model = MODEL ? (MODEL_GROUND as Partial<Record<Role, readonly [string, string, string]>>)[role] : undefined;
  if (model) {
    // Card and paper by day; after dark, half way to the city's own night colours.
    const [day, dusk, night] = model;
    const base = dark <= 0.5 ? mix(day, dusk, dark / 0.5) : mix(dusk, night, (dark - 0.5) / 0.5);
    return own && dark > 0.5 && role !== 'table' ? mix(base, theme.night[own], ((dark - 0.5) / 0.5) * 0.5) : base;
  }
  if (!own || dark <= 0.5) return colourAt(role, dark);
  return mix(colourAt(role, 0.5), theme.night[own], (dark - 0.5) / 0.5);
}

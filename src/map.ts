/**
 * The base map: OpenFreeMap's light style, recoloured into soft pastels that
 * follow the time of day. Each neighbourhood is shown as a diorama: the
 * world outside its circle fades into a soft tabletop, and its buildings
 * come from our own copy of the area's footprints, so each can get its own
 * colour and its own lit windows at night (offices go dark late, homes glow
 * in the evening, the zoo is shut).
 */
import * as maplibregl from 'maplibre-gl';
import type { ExpressionSpecification, GeoJSONSource } from 'maplibre-gl';
// MapLibre v6 finds its worker next to its own module, which Vite's
// dependency pre-bundling moves. Point it at the (self-contained) worker.
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import type { Building } from './area/data.ts';
import type { Area } from './cities.ts';
import type { Theme } from './culture/themes.ts';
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

/** Toy-town scale: buildings at 80% of real height, capped so streets stay visible, at least 9 m (taller than the toy townsfolk). */
export const toyHeight = (h: number) => Math.max(9, Math.min(h, 90) * 0.8);

/** Window light levels: 0 dark … LEVELS-1 most windows lit. */
export const WINDOW_LEVELS = 5;
/** After dark, buildings show lit windows. */
const NIGHT_WINDOWS = 0.6;

export function createMap(container: HTMLElement, at: { lng: number; lat: number; zoom: number; pitch: number; bearing: number }) {
  const map = new maplibregl.Map({
    container,
    style: STYLE_URL,
    center: [at.lng, at.lat],
    zoom: at.zoom,
    pitch: at.pitch,
    bearing: at.bearing,
    maxPitch: 70,
    maxZoom: 21,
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

/** A building's colour after dark: a dusky version of its own pastel, so streets stay varied at night. */
export const nightOf = (day: string) => mix(day, '#2a2446', 0.52);

/** Windows for each building colour and light level: the night colour with a grid of windows. */
function windowPatterns(map: maplibregl.Map, theme: Theme): void {
  theme.buildings.forEach(([day], pick) => {
    const wall = nightOf(day);
    const SIZE = 48;
    for (let level = 0; level < WINDOW_LEVELS; level++) {
      const c = document.createElement('canvas');
      c.width = c.height = SIZE;
      const ctx = c.getContext('2d')!;
      ctx.fillStyle = wall;
      ctx.fillRect(0, 0, SIZE, SIZE);
      let seed = 7 + pick * 13 + level * 101;
      const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
      // Calm walls: well-spaced windows, at most about half lit, unlit ones barely there.
      const lit = (level / (WINDOW_LEVELS - 1)) * 0.55;
      for (let row = 0; row < 3; row++) {
        for (let col = 0; col < 3; col++) {
          const on = rand() < lit;
          ctx.fillStyle = on ? (rand() < 0.5 ? '#ffd98a' : '#ffe6b0') : 'rgba(20, 18, 50, 0.1)';
          ctx.fillRect(7 + col * 15, 7 + row * 15, 5, 6);
        }
      }
      const name = `win-${pick}-${level}`;
      const img = ctx.getImageData(0, 0, SIZE, SIZE);
      if (map.hasImage(name)) map.updateImage(name, img);
      else map.addImage(name, img);
    }
  });
}

const EMPTY: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [] };

/** One-time changes once the style has loaded: hide clutter, add the diorama's own layers. */
export function prepareStyle(map: maplibregl.Map): void {
  for (const layer of map.getStyle().layers) {
    if (HIDDEN.test(layer.id)) map.setLayoutProperty(layer.id, 'visibility', 'none');
  }
  // Softer, rounder roads.
  for (const id of ['highway_minor', 'highway_major_inner', 'highway_motorway_inner', 'highway_path']) {
    if (map.getLayer(id)) map.setLayoutProperty(id, 'line-cap', 'round');
  }
  map.addSource('area-mask', { type: 'geojson', data: EMPTY });
  map.addSource('area-buildings', { type: 'geojson', data: EMPTY });
  // The mask goes over everything flat (labels too), so the world beyond the edge fades
  // away; the 3D buildings and life are drawn after it.
  map.addLayer({ id: 'area-mask', type: 'fill', source: 'area-mask', paint: { 'fill-color': '#ebe1d1', 'fill-opacity': ['get', 'o'], 'fill-antialias': false } });
  map.addLayer({
    id: 'area-buildings-3d',
    type: 'fill-extrusion',
    source: 'area-buildings',
    // Buildings replaced by a toy landmark are left out.
    filter: ['!=', ['get', 'hide'], true],
    paint: {
      'fill-extrusion-color': '#f6cdc4',
      'fill-extrusion-height': ['get', 'h'],
      'fill-extrusion-base': ['get', 'b'],
      'fill-extrusion-opacity': 0.97,
    },
  });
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

/** The current neighbourhood's buildings, with their colour pick and window level. */
let buildingFeatures: GeoJSON.Feature<GeoJSON.Polygon, { h: number; b: number; pick: number; win: number; hide: boolean }>[] = [];
let currentTheme: Theme | null = null;

/** A stable pick of colour per building, from where it stands (tile buildings rarely carry ids). */
function pickColour(b: Building, n: number): number {
  const [lng, lat] = b.ring[0];
  let h = Math.imul(Math.round(lng * 1e5) ^ Math.imul(Math.round(lat * 1e5), 0x9e3779b1), 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h ^ Math.round(b.height), 0xc2b2ae35);
  h ^= h >>> 16;
  return (h >>> 0) % n;
}

/** Show a neighbourhood: its edge, its buildings in the city's colours (minus any a landmark replaces). */
export function showArea(map: maplibregl.Map, area: Area, buildings: Building[], theme: Theme, hidden: ReadonlySet<number> = new Set()): void {
  if (currentTheme !== theme) windowPatterns(map, theme);
  currentTheme = theme;
  (map.getSource('area-mask') as GeoJSONSource).setData(maskData(area));
  const n = theme.buildings.length;
  buildingFeatures = buildings.map((b, i) => ({
    type: 'Feature',
    id: i,
    properties: { h: toyHeight(b.height), b: Math.min(toyHeight(b.height) - 1, Math.min(b.base, 90) * 0.8), pick: pickColour(b, n), win: 0, hide: hidden.has(i) },
    geometry: { type: 'Polygon', coordinates: [b.ring] },
  }));
  (map.getSource('area-buildings') as GeoJSONSource).setData({ type: 'FeatureCollection', features: buildingFeatures });
}

/** Set how many windows are lit in each building (0 … WINDOW_LEVELS-1), in the order passed to showArea. */
export function setWindows(map: maplibregl.Map, levels: ArrayLike<number>): void {
  let changed = false;
  buildingFeatures.forEach((f, i) => {
    const w = levels[i] ?? 0;
    if (f.properties.win !== w) {
      f.properties.win = w;
      changed = true;
    }
  });
  if (changed) (map.getSource('area-buildings') as GeoJSONSource | undefined)?.setData({ type: 'FeatureCollection', features: buildingFeatures });
}

/** Recolour everything for a darkness level (0 day … 1 night). */
export function applyPalette(map: maplibregl.Map, dark: number, theme: Theme): void {
  for (const [id, roles] of Object.entries(ROLES)) {
    if (!map.getLayer(id)) continue;
    // Property names come from our own ROLES table above.
    for (const [role, prop] of roles) map.setPaintProperty(id, prop as Parameters<typeof map.setPaintProperty>[1], colourAt(role, dark));
  }
  // Each building keeps its own pastel by day; after dark it shows its windows.
  const at = ([day, dusk]: [string, string, string]) => (dark <= 0.5 ? mix(day, dusk, dark / 0.5) : mix(dusk, nightOf(day), (dark - 0.5) / 0.5));
  const choices = theme.buildings.flatMap((c, i) => [i, at(c)]);
  map.setPaintProperty('area-buildings-3d', 'fill-extrusion-color', ['match', ['get', 'pick'], ...choices, '#f6cdc4'] as unknown as ExpressionSpecification);
  map.setPaintProperty(
    'area-buildings-3d',
    'fill-extrusion-pattern',
    dark >= NIGHT_WINDOWS ? (['concat', 'win-', ['to-string', ['get', 'pick']], '-', ['to-string', ['get', 'win']]] as ExpressionSpecification) : undefined,
  );
  for (const layer of map.getStyle().layers) {
    if (layer.type !== 'symbol' || HIDDEN.test(layer.id)) continue;
    map.setPaintProperty(layer.id, 'text-color', colourAt('label', dark));
    map.setPaintProperty(layer.id, 'text-halo-color', colourAt('labelHalo', dark));
  }
  // Warm low sun at dusk, cool soft light at night.
  const light = dark < 0.5 ? mix('#ffffff', '#ffdcc4', dark / 0.5) : mix('#ffdcc4', '#9ea6ff', (dark - 0.5) / 0.5);
  // A little more shade by day gives the toy town some shape without muddying the pastels.
  map.setLight({ anchor: 'map', color: light, intensity: 0.3 - dark * 0.14, position: [1.4, 210, 40] });
  const table = colourAt('table', dark);
  const sky = dark < 0.5 ? mix('#cfe9ff', '#f7b7a3', dark / 0.5) : mix('#f7b7a3', '#1b1d3a', (dark - 0.5) / 0.5);
  try {
    // The horizon melts into the tabletop colour, so the diorama floats in soft light.
    map.setSky({ 'sky-color': sky, 'horizon-color': table, 'fog-color': table, 'sky-horizon-blend': 0.7, 'horizon-fog-blend': 0.6, 'fog-ground-blend': 0.55 });
  } catch {
    /* older renderers without sky support simply skip it */
  }
}

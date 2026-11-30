/**
 * The base map: OpenFreeMap's light style, recoloured into soft pastels that
 * follow the time of day, with 3D buildings when zoomed in.
 */
import * as maplibregl from 'maplibre-gl';
import type { ExpressionSpecification } from 'maplibre-gl';
// MapLibre v6 finds its worker next to its own module, which Vite's
// dependency pre-bundling moves. Point it at the (self-contained) worker.
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import { BUILDING_COLOURS, buildingColourAt, colourAt, mix, type Role } from './palette.ts';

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
  building: [
    ['building', 'fill-color'],
    ['buildingTall', 'fill-outline-color'],
  ],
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
};

/** Clutter that doesn't belong in a cozy view. */
const HIDDEN = /^(boundary|highway-shield|road_shield|landcover_(ice|glacier))/;
const BUILDINGS_3D_FROM = 14.5;
/**
 * Toy-town scale: buildings at 55% of real height, capped so streets stay visible, and at
 * least 6 m so even little shophouses stand taller than the (toy-sized) people and cars.
 */
const HEIGHT = ['max', 6, ['*', ['min', ['coalesce', ['get', 'render_height'], 6], 70], 0.55]] as ExpressionSpecification;
const BASE = ['*', ['min', ['coalesce', ['get', 'render_min_height'], 0], 70], 0.55] as ExpressionSpecification;
/** A stable per-building pick among the pastel colours. */
const PICK = ['%', ['+', ['to-number', ['id']], ['round', ['*', ['coalesce', ['get', 'render_height'], 6], 3]]], BUILDING_COLOURS.length] as ExpressionSpecification;

export function createMap(container: HTMLElement, at: { lng: number; lat: number; zoom: number; pitch: number; bearing: number }) {
  const map = new maplibregl.Map({
    container,
    style: STYLE_URL,
    center: [at.lng, at.lat],
    zoom: at.zoom,
    pitch: at.pitch,
    bearing: at.bearing,
    maxPitch: 70,
    attributionControl: false,
    // The simulation canvas sits on top; keep MapLibre's own canvas lean.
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

/** After dark, buildings switch to these: their night colour with a grid of windows, some lit. */
const NIGHT_WINDOWS = 0.62;

function addWindowPatterns(map: maplibregl.Map): void {
  BUILDING_COLOURS.forEach(([, , night], i) => {
    const c = document.createElement('canvas');
    c.width = c.height = 32;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = night;
    ctx.fillRect(0, 0, 32, 32);
    // A different, fixed scatter of lit windows per pattern.
    let seed = 7 + i * 13;
    const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    // Small windows, about a third lit, unlit ones close to the wall: walls twinkle, roofs stay calm.
    for (let row = 0; row < 3; row++) {
      for (let col = 0; col < 3; col++) {
        const lit = rand() < 0.35;
        ctx.fillStyle = lit ? (rand() < 0.5 ? '#ffd98a' : '#ffe9b8') : 'rgba(20, 18, 50, 0.35)';
        ctx.fillRect(4 + col * 10, 4 + row * 10, 4, 5);
      }
    }
    map.addImage(`windows-${i}`, ctx.getImageData(0, 0, 32, 32));
  });
}

/** One-time changes once the style has loaded: hide clutter, add 3D buildings. */
export function prepareStyle(map: maplibregl.Map): void {
  addWindowPatterns(map);
  for (const layer of map.getStyle().layers) {
    if (HIDDEN.test(layer.id)) map.setLayoutProperty(layer.id, 'visibility', 'none');
  }
  // Softer, rounder roads.
  for (const id of ['highway_minor', 'highway_major_inner', 'highway_motorway_inner', 'highway_path']) {
    if (map.getLayer(id)) map.setLayoutProperty(id, 'line-cap', 'round');
  }
  map.setLayerZoomRange('building', 0, BUILDINGS_3D_FROM + 0.1);
  const firstLabel = map.getStyle().layers.find((l) => l.type === 'symbol')?.id;
  map.addLayer(
    {
      id: 'building-3d',
      type: 'fill-extrusion',
      source: 'openmaptiles',
      'source-layer': 'building',
      minzoom: BUILDINGS_3D_FROM,
      paint: {
        'fill-extrusion-color': '#f6cdc4',
        // Buildings rise gently as you zoom in, rather than popping up.
        'fill-extrusion-height': ['interpolate', ['linear'], ['zoom'], BUILDINGS_3D_FROM, 0, BUILDINGS_3D_FROM + 0.8, HEIGHT],
        'fill-extrusion-base': BASE,
        'fill-extrusion-opacity': 0.97,
      },
    },
    firstLabel,
  );
}

/** Recolour everything for a darkness level (0 day … 1 night). */
export function applyPalette(map: maplibregl.Map, dark: number): void {
  for (const [id, roles] of Object.entries(ROLES)) {
    if (!map.getLayer(id)) continue;
    // Property names come from our own ROLES table above.
    for (const [role, prop] of roles) map.setPaintProperty(id, prop as Parameters<typeof map.setPaintProperty>[1], colourAt(role, dark));
  }
  // Each building keeps its own pastel by day; after dark it shows lit windows.
  const choices = BUILDING_COLOURS.flatMap((_, i) => [i, buildingColourAt(i, dark)]);
  map.setPaintProperty('building-3d', 'fill-extrusion-color', ['match', PICK, ...choices, colourAt('building', dark)] as unknown as ExpressionSpecification);
  const windows = BUILDING_COLOURS.flatMap((_, i) => [i, `windows-${i}`]);
  map.setPaintProperty(
    'building-3d',
    'fill-extrusion-pattern',
    dark >= NIGHT_WINDOWS ? (['match', PICK, ...windows, 'windows-0'] as unknown as ExpressionSpecification) : undefined,
  );
  for (const layer of map.getStyle().layers) {
    if (layer.type !== 'symbol' || HIDDEN.test(layer.id)) continue;
    map.setPaintProperty(layer.id, 'text-color', colourAt('label', dark));
    map.setPaintProperty(layer.id, 'text-halo-color', colourAt('labelHalo', dark));
  }
  // Warm low sun at dusk, cool soft light at night.
  const light = dark < 0.5 ? mix('#ffffff', '#ffdcc4', dark / 0.5) : mix('#ffdcc4', '#9ea6ff', (dark - 0.5) / 0.5);
  // Soft, low-contrast light keeps the pastels clean instead of muddy on shaded sides.
  map.setLight({ anchor: 'map', color: light, intensity: 0.22 - dark * 0.08, position: [1.4, 210, 40] });
  const sky = dark < 0.5 ? mix('#cfe9ff', '#f7b7a3', dark / 0.5) : mix('#f7b7a3', '#1b1d3a', (dark - 0.5) / 0.5);
  const horizon = dark < 0.5 ? mix('#fff3e6', '#ffd9b0', dark / 0.5) : mix('#ffd9b0', '#3b3a6c', (dark - 0.5) / 0.5);
  try {
    map.setSky({ 'sky-color': sky, 'horizon-color': horizon, 'fog-color': horizon, 'sky-horizon-blend': 0.6, 'horizon-fog-blend': 0.6, 'fog-ground-blend': 0.85 });
  } catch {
    /* older renderers without sky support simply skip it */
  }
}

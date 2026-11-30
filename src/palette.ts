/**
 * The city's colours by time of day. Each map role has a day, dusk and night
 * colour; the current colour is blended from the sun's position, so evenings
 * turn warm and then slip into a soft lavender night.
 */

export type Role =
  | 'land'
  | 'residential'
  | 'park'
  | 'wood'
  | 'water'
  | 'building'
  | 'buildingTall'
  | 'roadMajor'
  | 'roadMotorway'
  | 'roadMinor'
  | 'roadCasing'
  | 'path'
  | 'rail'
  | 'label'
  | 'labelHalo';

type Triple = [day: string, dusk: string, night: string];

export const PALETTE: Record<Role, Triple> = {
  land: ['#f4ecdf', '#f3dccf', '#2a2c49'],
  residential: ['#f1e8dd', '#efd3c6', '#2e3050'],
  park: ['#bfe5bf', '#c8d8b0', '#2a4a46'],
  wood: ['#a8dbb1', '#b5c79a', '#264440'],
  water: ['#a3d5f2', '#b8b6e6', '#1e3358'],
  building: ['#f6cdc4', '#efb5a7', '#3c3a66'],
  buildingTall: ['#d9c9f2', '#d3a9c9', '#4b4880'],
  roadMajor: ['#ffffff', '#fff1e6', '#4a4e7c'],
  roadMotorway: ['#ffe7a3', '#ffd3a1', '#5e5c8f'],
  roadMinor: ['#ffffff', '#fdf0e6', '#3d406a'],
  roadCasing: ['#eadccd', '#e3c4b4', '#262845'],
  path: ['#e8d6c3', '#dfc0ae', '#45476f'],
  rail: ['#d6c6f0', '#cfb2dc', '#5b4f92'],
  label: ['#7b6a8f', '#7a5a78', '#d6d0ff'],
  labelHalo: ['#fffaf3', '#fbe8dc', '#2a2c49'],
};

function hex(c: string): [number, number, number] {
  const n = parseInt(c.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function mix(a: string, b: string, t: number): string {
  const [ar, ag, ab] = hex(a);
  const [br, bg, bb] = hex(b);
  const m = (x: number, y: number) => Math.round(x + (y - x) * t);
  return `#${((1 << 24) | (m(ar, br) << 16) | (m(ag, bg) << 8) | m(ab, bb)).toString(16).slice(1)}`;
}

/** Colour for a role at a given darkness (0 day … 1 night): day → dusk → night. */
export function colourAt(role: Role, dark: number): string {
  const [day, dusk, night] = PALETTE[role];
  return dark <= 0.5 ? mix(day, dusk, dark / 0.5) : mix(dusk, night, (dark - 0.5) / 0.5);
}

/**
 * Buildings get one of these pastel colours each (picked per building), so a
 * street reads like a row of toy houses. Night versions are dusky, and the
 * last one is a warm "lights on" colour.
 */
export const BUILDING_COLOURS: Triple[] = [
  ['#ffc9b9', '#f4b0a0', '#3d3b6b'],
  ['#ffb8cc', '#efa2b6', '#463f72'],
  ['#ffe2a6', '#f3c78f', '#3a4370'],
  ['#bfe8cf', '#e9c2b4', '#4c3f6e'],
  ['#d8c8f5', '#d0b0d8', '#52477d'],
  ['#bfdcfa', '#d9b7d6', '#7d6a93'],
];

export function buildingColourAt(i: number, dark: number): string {
  const [day, dusk, night] = BUILDING_COLOURS[i];
  return dark <= 0.5 ? mix(day, dusk, dark / 0.5) : mix(dusk, night, (dark - 0.5) / 0.5);
}

/** Pastel car and people colours: chosen to read well on both day and night ground. */
export const CAR_COLOURS = ['#ff9aa2', '#ffb7a1', '#ffd88a', '#b5e8a3', '#9ad7e8', '#a9b8ff', '#d4a5f5', '#ffffff'];
export const PEOPLE_COLOURS = ['#ff8fab', '#ffb86b', '#ffe066', '#8fdc9a', '#7cc6fe', '#b39ddb', '#f7a8d8'];

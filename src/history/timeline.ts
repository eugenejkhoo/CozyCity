/**
 * "Watch it grow": a neighbourhood from 1800 to today, one year a second.
 *
 * Every building gets the year it went up. Where the city publishes it (New
 * York's building records), that's the real year: the earliest record whose
 * centroid lies inside the building's footprint. Where there's no record, an
 * estimate: the middle year of the records nearby, or failing that a guess
 * from the building's height. Estimates are counted and shown as estimates.
 *
 * Everything else follows the year: carriages, then early cars, then today's;
 * dirt lanes paved around the turn of the century; neon, zebra crossings and
 * air conditioners when they arrived; bridges and landmarks when they opened.
 */
import type { Building } from '../area/data.ts';
import type { PropModel } from '../culture/props.ts';
import { hashOf } from '../culture/strays.ts';

export const START_YEAR = 1800;
export const thisYear = () => new Date().getFullYear();
/** Seconds a building takes to rise (at one year a second). */
export const RISE = 1.2;

/** The fetched records (scripts/history/nyc.mjs): [lng, lat, year, height m]. */
export interface HistoryFile {
  area: string;
  source: { name: string; dataset: string; licence: string; field?: string };
  retrieved: string;
  count: number;
  missing: number;
  years: [number, number, number, number | null][];
}

export interface Dated {
  /** Year each building went up (by index into the area's buildings). */
  births: Float32Array;
  /** Which were estimated rather than found in the records. */
  estimated: Uint8Array;
  /** Share of buildings with a real year (0 … 1). */
  matched: number;
}

/** Neighbourhoods with a playback. */
export const HISTORY_AREAS: ReadonlySet<string> = new Set(['dumbo', 'west-village']);

/** A grid of record points for quick lookups. */
class Grid {
  private cells = new Map<string, number[]>();
  constructor(
    private pts: [number, number, number, number | null][],
    private cell = 0.0004,
  ) {
    pts.forEach((p, i) => {
      const k = `${Math.floor(p[0] / cell)}:${Math.floor(p[1] / cell)}`;
      const list = this.cells.get(k);
      if (list) list.push(i);
      else this.cells.set(k, [i]);
    });
  }
  near(lng: number, lat: number, rings = 1): number[] {
    const cx = Math.floor(lng / this.cell);
    const cy = Math.floor(lat / this.cell);
    const out: number[] = [];
    for (let x = cx - rings; x <= cx + rings; x++) for (let y = cy - rings; y <= cy + rings; y++) out.push(...(this.cells.get(`${x}:${y}`) ?? []));
    return out;
  }
  point(i: number) {
    return this.pts[i];
  }
}

function inRing(lng: number, lat: number, ring: [number, number][]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > lat !== yj > lat && lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

const centre = (ring: [number, number][]) => {
  const n = Math.max(1, ring.length - 1);
  let x = 0;
  let y = 0;
  for (let i = 0; i < n; i++) {
    x += ring[i][0];
    y += ring[i][1];
  }
  return [x / n, y / n] as const;
};

/** A guess from the building alone (no records nearby): low brick buildings early, towers late. */
export function guessYear(b: Pick<Building, 'height' | 'ring'>): number {
  const s = hashOf(`${b.ring[0][0].toFixed(6)}:${b.ring[0][1].toFixed(6)}`);
  const h = b.height;
  if (h >= 60) return Math.round(1985 + s * 35);
  if (h >= 30) return Math.round(1915 + s * 60);
  if (h >= 15) return Math.round(1870 + s * 60);
  return Math.round(1830 + s * 70);
}

/** When each building went up: real years from the records where they match, estimates elsewhere. */
export function dateBuildings(buildings: Pick<Building, 'height' | 'ring'>[], file: HistoryFile | null): Dated {
  const births = new Float32Array(buildings.length);
  const estimated = new Uint8Array(buildings.length);
  const grid = file && file.years.length ? new Grid(file.years) : null;
  let matched = 0;
  buildings.forEach((b, i) => {
    if (grid) {
      // Records whose centroid lies inside this footprint: the earliest is when it went up.
      const [cx, cy] = centre(b.ring);
      let year = Infinity;
      for (const k of grid.near(cx, cy, 1)) {
        const [lng, lat, y] = grid.point(k);
        if (y < year && inRing(lng, lat, b.ring)) year = y;
      }
      if (year < Infinity) {
        births[i] = year;
        matched++;
        return;
      }
      // Otherwise the middle year of the records around it.
      const around = grid
        .near(cx, cy, 2)
        .map((k) => grid.point(k)[2])
        .sort((a, c) => a - c);
      if (around.length >= 3) {
        births[i] = around[Math.floor(around.length / 2)];
        estimated[i] = 1;
        return;
      }
    }
    births[i] = guessYear(b);
    estimated[i] = 1;
  });
  return { births, estimated, matched: buildings.length ? matched / buildings.length : 0 };
}

/** How far up a building is (0 … 1) in a given year: it rises over about a second (eased). */
export function growth(year: number, birth: number): number {
  const t = Math.min(1, Math.max(0, (year - birth) / RISE));
  return t * t * (3 - 2 * t);
}

/** Share of buildings standing in a year. */
export function standing(births: Float32Array, year: number): number {
  if (!births.length) return 1;
  let n = 0;
  for (const b of births) if (b <= year) n++;
  return n / births.length;
}

export type Era = 'carriage' | 'vintage' | 'modern';
/** What's on the roads: horses and carriages, then early cars (dark and boxy), then today's. */
export const eraOf = (year: number): Era => (year < 1905 ? 'carriage' : year < 1955 ? 'vintage' : 'modern');
export const VINTAGE_CARS = ['#2f2b36', '#4a3f3a', '#2e3d4e', '#5b2f33', '#2d3a31', '#6b6258'];

/** The year street things arrived. */
const ARRIVED: Partial<Record<PropModel, number>> = {
  zebra: 1951,
  sign: 1925,
  acunit: 1960,
  watertower: 1880,
  cafe: 1960,
  vending: 1960,
  storeglow: 1950,
  cart: 1890,
  parasol: 1950,
  garden: 1990,
  bulb: 1950,
  planter: 1970,
};

/** Is this prop around yet? (Festive lights only in modern times.) */
export function propThere(model: PropModel, year: number, lights = false): boolean {
  if (lights && year < 1950) return false;
  return year >= (ARRIVED[model] ?? START_YEAR);
}

/** Changes only when something arrives or opens (so the street props are rebuilt only then). */
export function eraKey(year: number): number {
  const moments = [...Object.values(ARRIVED), 1950, ...Object.values(OPENED)];
  return moments.filter((m) => year >= m).length;
}

/** How paved the streets are (0: dirt lanes … 1: asphalt). */
export const paved = (year: number) => Math.min(1, Math.max(0, (year - 1880) / 40));

/** Landmarks and bridges by name: when they opened. */
export const OPENED: Record<string, number> = {
  'Brooklyn Bridge': 1883,
  'Manhattan Bridge': 1909,
  "Jane's Carousel": 2011,
};

export interface Milestone {
  year: number;
  text: string;
}

/** A few real moments per neighbourhood (each checked against a source). */
export const MILESTONES: Record<string, Milestone[]> = {
  dumbo: [
    { year: 1814, text: 'Steam ferries begin crossing from the foot of Fulton Street' },
    { year: 1883, text: 'The Brooklyn Bridge opens' },
    { year: 1909, text: 'The Manhattan Bridge opens' },
    { year: 2011, text: "Jane's Carousel opens on the waterfront" },
  ],
  'west-village': [
    { year: 1822, text: 'Yellow fever sends New Yorkers north to Greenwich Village' },
    { year: 1868, text: "The city's first elevated railway runs up Greenwich Street" },
    { year: 1877, text: 'Jefferson Market Courthouse is finished' },
    { year: 1940, text: 'The Ninth Avenue elevated railway closes' },
  ],
};

/** The milestone to show at a year (for a few seconds after it). */
export function milestoneAt(area: string, year: number, linger = 4): Milestone | null {
  return (MILESTONES[area] ?? []).find((m) => year >= m.year && year < m.year + linger) ?? null;
}

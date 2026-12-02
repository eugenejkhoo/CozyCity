/**
 * The rest of the scenery that moves or glows: birds in parks, boats on
 * rivers, streetlights along roads, parked cars at busy places, and an
 * activity map that steers traffic towards where things are happening.
 */
import { metres, seeded, type RoadGraph } from '../sim.ts';
import type { Category, Place } from './places.ts';

type LngLat = [number, number];
const M_PER_DEG_LAT = 110_540;
const mPerDegLng = (lat: number) => 111_320 * Math.cos((lat * Math.PI) / 180);
/** Move a point by metres east/north. */
export const offset = (lng: number, lat: number, east: number, north: number) => ({
  lng: lng + east / mPerDegLng(lat),
  lat: lat + north / M_PER_DEG_LAT,
});

export function pointInRing(lng: number, lat: number, ring: LngLat[]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > lat !== yj > lat && lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** A random point inside a polygon ring (rejection sampling in its bounding box). */
export function randomInRing(ring: LngLat[], rand: () => number): { lng: number; lat: number } | null {
  let w = Infinity, s = Infinity, e = -Infinity, n = -Infinity;
  for (const [x, y] of ring) {
    w = Math.min(w, x); e = Math.max(e, x); s = Math.min(s, y); n = Math.max(n, y);
  }
  for (let i = 0; i < 30; i++) {
    const lng = w + rand() * (e - w);
    const lat = s + rand() * (n - s);
    if (pointInRing(lng, lat, ring)) return { lng, lat };
  }
  return null;
}

/** Building footprints in a coarse grid, for "is this spot indoors?" checks. */
export class Footprints {
  private cells = new Map<string, number[]>();
  constructor(
    private rings: LngLat[][],
    private cell = 0.0008,
  ) {
    rings.forEach((r, i) => {
      let w = Infinity, s = Infinity, e = -Infinity, n = -Infinity;
      for (const [x, y] of r) {
        w = Math.min(w, x); e = Math.max(e, x); s = Math.min(s, y); n = Math.max(n, y);
      }
      for (let x = Math.floor(w / cell); x <= Math.floor(e / cell); x++) {
        for (let y = Math.floor(s / cell); y <= Math.floor(n / cell); y++) {
          const key = `${x}:${y}`;
          const list = this.cells.get(key);
          if (list) list.push(i);
          else this.cells.set(key, [i]);
        }
      }
    });
  }

  /** Index of the footprint containing a point, or -1. */
  which(lng: number, lat: number): number {
    for (const i of this.cells.get(`${Math.floor(lng / this.cell)}:${Math.floor(lat / this.cell)}`) ?? []) {
      if (pointInRing(lng, lat, this.rings[i])) return i;
    }
    return -1;
  }

  indoors(lng: number, lat: number): boolean {
    return this.which(lng, lat) >= 0;
  }

  /** The tallest of the footprints over a point (they overlap: a tower on its podium), 0 in the open. */
  tallest(lng: number, lat: number, heights: readonly number[]): number {
    let h = 0;
    for (const i of this.cells.get(`${Math.floor(lng / this.cell)}:${Math.floor(lat / this.cell)}`) ?? []) {
      if (heights[i] > h && pointInRing(lng, lat, this.rings[i])) h = heights[i];
    }
    return h;
  }
}


/* ---------- birds ---------- */

export interface Bird {
  lng: number;
  lat: number;
  /** Height above ground (m). */
  alt: number;
  heading: number;
  state: 'ground' | 'fly' | 'land';
  timer: number;
  park: number;
  phase: number;
  alpha: number;
  colour: string;
  /** Flight: circle centre, radius, angle; landing target. */
  cx: number;
  cy: number;
  r: number;
  angle: number;
  to: { lng: number; lat: number } | null;
}

const BIRD_COLOURS = ['#b9b6c9', '#a7a3b8', '#c9c3d6', '#d8c3b0', '#bfb4a6'];

export class Birds {
  birds: Bird[] = [];
  private flockTimer: number[];

  constructor(
    private parks: LngLat[][],
    private rand: () => number,
  ) {
    this.flockTimer = parks.map(() => 10 + rand() * 40);
  }

  get parkCount(): number {
    return this.parks.length;
  }

  setCount(n: number): void {
    if (!this.parks.length) return;
    while (this.birds.length < n) {
      const park = Math.floor(this.rand() * this.parks.length);
      const at = randomInRing(this.parks[park], this.rand);
      if (!at) break;
      this.birds.push({
        ...at,
        alt: 0,
        heading: this.rand() * Math.PI * 2,
        state: 'ground',
        timer: this.rand() * 2,
        park,
        phase: this.rand() * 6,
        alpha: 0,
        colour: BIRD_COLOURS[Math.floor(this.rand() * BIRD_COLOURS.length)],
        cx: 0,
        cy: 0,
        r: 0,
        angle: 0,
        to: null,
      });
    }
    // Fewer wanted (dusk) is handled in step(): the extras fade away.
  }

  step(dt: number, wanted: number): void {
    // A whole park's flock takes off together now and then.
    this.flockTimer.forEach((t, park) => {
      this.flockTimer[park] = t - dt;
      if (this.flockTimer[park] > 0) return;
      this.flockTimer[park] = 25 + this.rand() * 50;
      const flock = this.birds.filter((b) => b.park === park && b.state === 'ground');
      if (flock.length < 2) return;
      const cx = flock.reduce((a, b) => a + b.lng, 0) / flock.length;
      const cy = flock.reduce((a, b) => a + b.lat, 0) / flock.length;
      const r = 12 + this.rand() * 18;
      for (const b of flock) Object.assign(b, { state: 'fly', timer: 8 + this.rand() * 6, cx, cy, r: r * (0.8 + this.rand() * 0.4), angle: this.rand() * Math.PI * 2 });
    });

    this.birds.forEach((b, i) => {
      const fading = i >= wanted;
      b.alpha = fading ? b.alpha - dt * 0.5 : Math.min(1, b.alpha + dt);
      b.phase += dt * (b.state === 'ground' ? 3 : 18);
      b.timer -= dt;
      if (b.state === 'ground') {
        if (b.timer <= 0) {
          // A little hop in a new direction.
          b.heading = this.rand() * Math.PI * 2;
          const hop = 0.3 + this.rand() * 0.6;
          const next = offset(b.lng, b.lat, Math.cos(b.heading) * hop, Math.sin(b.heading) * hop);
          if (pointInRing(next.lng, next.lat, this.parks[b.park])) Object.assign(b, next);
          b.timer = 0.6 + this.rand() * 2;
        }
      } else if (b.state === 'fly') {
        b.angle += dt * 0.7;
        b.alt = Math.min(14, b.alt + dt * 6);
        Object.assign(b, offset(b.cx, b.cy, Math.cos(b.angle) * b.r, Math.sin(b.angle) * b.r));
        b.heading = b.angle + Math.PI / 2;
        if (b.timer <= 0) {
          b.state = 'land';
          b.to = randomInRing(this.parks[b.park], this.rand) ?? { lng: b.lng, lat: b.lat };
          b.timer = 2.5;
        }
      } else if (b.to) {
        // Glide down to the landing spot.
        const k = Math.min(1, dt / Math.max(0.05, b.timer));
        b.heading = Math.atan2(b.to.lat - b.lat, (b.to.lng - b.lng) * Math.cos((b.lat * Math.PI) / 180));
        b.lng += (b.to.lng - b.lng) * k;
        b.lat += (b.to.lat - b.lat) * k;
        b.alt *= 1 - k;
        if (b.timer <= 0) Object.assign(b, { state: 'ground', alt: 0, timer: 1, to: null });
      }
    });
    this.birds = this.birds.filter((b) => b.alpha > 0);
  }
}

/* ---------- boats ---------- */

export interface Boat {
  line: number;
  pos: number;
  dir: 1 | -1;
  speed: number;
  colour: string;
  alpha: number;
}

const BOAT_COLOURS = ['#ff9aa2', '#ffd88a', '#9ad7e8', '#b5e8a3', '#d4a5f5', '#ffffff'];

export class Boats {
  boats: Boat[] = [];
  private cum: number[][];

  constructor(
    private lines: LngLat[][],
    private rand: () => number,
    private colours = BOAT_COLOURS,
  ) {
    this.cum = lines.map((l) => {
      const c = [0];
      for (let i = 1; i < l.length; i++) c.push(c[i - 1] + metres({ lng: l[i - 1][0], lat: l[i - 1][1] }, { lng: l[i][0], lat: l[i][1] }));
      return c;
    });
  }

  /** Total river length (m), which sets how many boats fit. */
  length(): number {
    return this.cum.reduce((a, c) => a + (c.at(-1) ?? 0), 0);
  }

  setCount(n: number): void {
    const usable = this.lines.map((_, i) => i).filter((i) => (this.cum[i].at(-1) ?? 0) > 80);
    while (this.boats.length < n && usable.length) {
      const line = usable[Math.floor(this.rand() * usable.length)];
      this.boats.push({
        line,
        pos: this.rand() * this.cum[line].at(-1)!,
        dir: this.rand() < 0.5 ? 1 : -1,
        speed: 1.5 + this.rand() * 1.5,
        colour: this.colours[Math.floor(this.rand() * this.colours.length)],
        alpha: 0,
      });
    }
    if (this.boats.length > n) this.boats.length = n;
  }

  step(dt: number): void {
    for (const b of this.boats) {
      b.alpha = Math.min(1, b.alpha + dt);
      const len = this.cum[b.line].at(-1)!;
      b.pos += b.speed * b.dir * dt;
      // Turn around gently at the ends of the stretch.
      if (b.pos > len - 10) b.dir = -1;
      if (b.pos < 10) b.dir = 1;
    }
  }

  view(b: Boat): { lng: number; lat: number; heading: number } {
    const line = this.lines[b.line];
    const cum = this.cum[b.line];
    let i = 1;
    while (i < cum.length - 1 && cum[i] < b.pos) i++;
    const t = (b.pos - cum[i - 1]) / Math.max(0.01, cum[i] - cum[i - 1]);
    const [x0, y0] = line[i - 1];
    const [x1, y1] = line[i];
    const heading = Math.atan2((y1 - y0) * b.dir, (x1 - x0) * b.dir * Math.cos((y0 * Math.PI) / 180));
    return { lng: x0 + (x1 - x0) * t, lat: y0 + (y1 - y0) * t, heading };
  }
}

/* ---------- boats on open water (harbours, wide rivers) ---------- */

/** Water polygons as [outer, ...holes]. */
export type Polygon = LngLat[][];

export const inPolygon = (lng: number, lat: number, p: Polygon) => pointInRing(lng, lat, p[0]) && !p.slice(1).some((h) => pointInRing(lng, lat, h));

export interface HarbourBoat {
  lng: number;
  lat: number;
  heading: number;
  to: { lng: number; lat: number } | null;
  /** Seconds to wait (as if at a wharf) before setting off again. */
  wait: number;
  speed: number;
  colour: string;
  alpha: number;
}

/**
 * Boats crossing open water inside the neighbourhood: each picks a point on
 * the water, checks the way there is all water, sails over, waits a little
 * (a ferry at its wharf) and sets off again.
 */
export class Harbour {
  boats: HarbourBoat[] = [];
  constructor(
    private water: Polygon[],
    private centre: { lng: number; lat: number },
    private radius: number,
    private rand: () => number,
    private colours: string[],
  ) {}

  isWater(lng: number, lat: number): boolean {
    return this.water.some((p) => inPolygon(lng, lat, p));
  }

  /** A random point on the water within the circle, or null. */
  private spot(): { lng: number; lat: number } | null {
    for (let i = 0; i < 40; i++) {
      const a = this.rand() * Math.PI * 2;
      const r = Math.sqrt(this.rand()) * this.radius * 0.95;
      const p = offset(this.centre.lng, this.centre.lat, Math.cos(a) * r, Math.sin(a) * r);
      if (this.isWater(p.lng, p.lat)) return p;
    }
    return null;
  }

  private clearWay(a: { lng: number; lat: number }, b: { lng: number; lat: number }): boolean {
    for (let t = 0.1; t < 1; t += 0.1) if (!this.isWater(a.lng + (b.lng - a.lng) * t, a.lat + (b.lat - a.lat) * t)) return false;
    return true;
  }

  setCount(n: number): void {
    while (this.boats.length < n) {
      const at = this.spot();
      if (!at) return;
      this.boats.push({ ...at, heading: this.rand() * Math.PI * 2, to: null, wait: this.rand() * 5, speed: 3 + this.rand() * 3, colour: this.colours[Math.floor(this.rand() * this.colours.length)], alpha: 0 });
    }
    if (this.boats.length > n) this.boats.length = n;
  }

  step(dt: number): void {
    for (const b of this.boats) {
      b.alpha = Math.min(1, b.alpha + dt);
      if (!b.to) {
        b.wait -= dt;
        if (b.wait > 0) continue;
        for (let i = 0; i < 6 && !b.to; i++) {
          const next = this.spot();
          if (next && metres(b, next) > 60 && this.clearWay(b, next)) b.to = next;
        }
        if (!b.to) b.wait = 2;
        continue;
      }
      const d = metres(b, b.to);
      if (d < 2) {
        b.to = null;
        b.wait = 4 + this.rand() * 12;
        continue;
      }
      const want = Math.atan2(b.to.lat - b.lat, (b.to.lng - b.lng) * Math.cos((b.lat * Math.PI) / 180));
      // Turn gently towards the target, slow down when close.
      let turn = want - b.heading;
      turn = Math.atan2(Math.sin(turn), Math.cos(turn));
      b.heading += Math.max(-dt * 0.6, Math.min(dt * 0.6, turn));
      const v = b.speed * Math.min(1, d / 25) * (Math.abs(turn) > 1 ? 0.4 : 1);
      const step = Math.min(d, v * dt);
      Object.assign(b, offset(b.lng, b.lat, Math.cos(want) * step, Math.sin(want) * step));
    }
  }
}

/* ---------- streetlights ---------- */

export interface Lamp {
  lng: number;
  lat: number;
}

const LIT_ROADS = new Set(['motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'minor']);
const LAMP_SIDE: Record<string, number> = { motorway: 12, trunk: 10, primary: 9, secondary: 8, tertiary: 6.5, minor: 5 };

/** Lamps every ~`spacing` m along lit roads, alternating sides, nearest the centre first. */
export function lampPositions(g: RoadGraph, centre: { lng: number; lat: number }, spacing = 35, max = 500): Lamp[] {
  const rand = seeded(11);
  const lamps: (Lamp & { d: number })[] = [];
  let side = 1;
  for (const e of g.edges) {
    if (!LIT_ROADS.has(e.cls)) continue;
    const a = g.nodes[e.a];
    const b = g.nodes[e.b];
    const k = mPerDegLng(a.lat);
    const dx = (b.lng - a.lng) * k;
    const dy = (b.lat - a.lat) * M_PER_DEG_LAT;
    const len = Math.hypot(dx, dy);
    if (!len) continue;
    // Short pieces get a lamp with probability len/spacing, so density stays even.
    const n = Math.floor(len / spacing + rand());
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / Math.max(1, n);
      const off = (LAMP_SIDE[e.cls] ?? 6) * side;
      side = -side;
      const p = offset(a.lng + (b.lng - a.lng) * t, a.lat + (b.lat - a.lat) * t, (-dy / len) * off, (dx / len) * off);
      lamps.push({ ...p, d: metres(p, centre) });
    }
  }
  return lamps.sort((p, q) => p.d - q.d).slice(0, max).map(({ lng, lat }) => ({ lng, lat }));
}

/* ---------- parked cars ---------- */

export interface ParkedCar {
  lng: number;
  lat: number;
  heading: number;
  colour: string;
}

/** Slots per car park: a small 3 × 3 block, enough to read as "full" or "empty". */
const SLOTS = 9;

/**
 * Cars parked at each car park, filled to `occupancy(i)` (0 … 1). Slots and
 * colours are fixed per car park, so cars don't shuffle as occupancy changes.
 */
export function parkedCars(lots: Place[], occupancy: (i: number) => number, colours: string[]): ParkedCar[] {
  const out: ParkedCar[] = [];
  lots.forEach((lot, i) => {
    const rand = seeded(1 + Math.floor(Math.abs(lot.lng * 1e5 + lot.lat * 1e7)) % 2147483646);
    const angle = rand() * Math.PI;
    const filled = Math.round(SLOTS * Math.max(0, Math.min(1, occupancy(i))));
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    for (let s = 0; s < SLOTS; s++) {
      const colour = colours[Math.floor(rand() * colours.length)];
      const keep = rand();
      if (s >= filled) continue;
      const col = (s % 3) - 1;
      const row = Math.floor(s / 3) - 1;
      const east = col * 3 * cos - row * 6.5 * sin;
      const north = col * 3 * sin + row * 6.5 * cos;
      out.push({ ...offset(lot.lng, lot.lat, east, north), heading: angle + Math.PI / 2 + (keep < 0.5 ? 0 : Math.PI), colour });
    }
  });
  return out;
}

/* ---------- where it's happening ---------- */

/** A coarse grid of how much is going on (weight × activity), for steering traffic and glows. */
export class ActivityField {
  private cells = new Map<string, { sum: number; lng: number; lat: number; top: Category; topV: number; by: Map<Category, number> }>();
  max = 0;
  constructor(private cell = 0.0015) {}

  build(places: Place[], activity: number[]): void {
    this.cells.clear();
    places.forEach((p, i) => {
      const v = p.weight * activity[i];
      if (!v) return;
      const key = this.key(p.lng, p.lat);
      let c = this.cells.get(key);
      if (!c) this.cells.set(key, (c = { sum: 0, lng: 0, lat: 0, top: p.category, topV: 0, by: new Map() }));
      // Running weighted centre, and which kind of place dominates the cell.
      c.lng = (c.lng * c.sum + p.lng * v) / (c.sum + v);
      c.lat = (c.lat * c.sum + p.lat * v) / (c.sum + v);
      c.sum += v;
      const k = (c.by.get(p.category) ?? 0) + v;
      c.by.set(p.category, k);
      if (k > c.topV) {
        c.top = p.category;
        c.topV = k;
      }
    });
    this.max = 0;
    for (const c of this.cells.values()) this.max = Math.max(this.max, c.sum);
  }

  private key(lng: number, lat: number) {
    return `${Math.floor(lng / this.cell)}:${Math.floor(lat / this.cell)}`;
  }

  /** Total activity around a point (its cell and neighbours), in weight units. */
  raw(lng: number, lat: number): number {
    const cx = Math.floor(lng / this.cell);
    const cy = Math.floor(lat / this.cell);
    let sum = 0;
    for (let x = cx - 1; x <= cx + 1; x++) for (let y = cy - 1; y <= cy + 1; y++) sum += this.cells.get(`${x}:${y}`)?.sum ?? 0;
    return sum;
  }

  /** 0 … 1: activity around a point relative to the busiest cell in view. */
  at(lng: number, lat: number): number {
    return this.max ? Math.min(1, this.raw(lng, lat) / (this.max * 2)) : 0;
  }

  /** Busy cells, for glows: centre, size and what kind of place is busiest there. */
  hotspots(min: number): { lng: number; lat: number; sum: number; top: Category }[] {
    return [...this.cells.values()].filter((c) => c.sum >= min).map(({ lng, lat, sum, top }) => ({ lng, lat, sum, top }));
  }
}

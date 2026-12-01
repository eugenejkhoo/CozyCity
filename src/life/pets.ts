/**
 * Strays and your pets in a neighbourhood. Now and then (rarely) one of the
 * neighbourhood's strays turns up near its usual haunt (the temple, the
 * hawker centre, the bodega, the beach) and wanders the pavements among the
 * townsfolk for a few minutes, stopping to sit or nap, before wandering
 * off. Each stray turns up at most once a day; one you miss comes back
 * another day. Pets you've adopted nap on windowsills and doorsteps.
 */
import type { AreaData } from '../area/data.ts';
import type { LandmarkSpec } from '../culture/landmarks.ts';
import { RoadIndex, ringArea } from '../culture/props.ts';
import { hashOf, patternOf, type Haunt, type Pattern, type PetKind, type Stray } from '../culture/strays.ts';
import { metres, type RoadGraph } from '../sim.ts';
import { offset } from './ambient.ts';
import { mainNetwork, NodeIndex, pavementOffset, walkable } from './path.ts';
import type { Place } from './places.ts';

type LngLat = { lng: number; lat: number };
export type PetPose = 'walk' | 'sit' | 'nap';

/** Where to draw a pet this frame. */
export interface PetView {
  id: string;
  kind: PetKind;
  pattern: Pattern;
  lng: number;
  lat: number;
  heading: number;
  pose: PetPose;
  /** Height above the ground (windowsills). */
  y: number;
  alpha: number;
  phase: number;
  stray: boolean;
  collar: string | null;
}

/** An adopted pet to show (just what's needed to draw them). */
export interface ShownPet {
  id: string;
  kind: PetKind;
  pattern: string;
  collar?: string;
}

interface Walker {
  stray: Stray;
  home: number;
  from: number;
  to: number;
  pos: number;
  len: number;
  /** Seconds left sitting or napping at a node. */
  rest: number;
  restPose: PetPose;
  /** Seconds left before wandering off. */
  left: number;
  alpha: number;
  phase: number;
  side: 1 | -1;
  leaving: boolean;
  /** Adopted: trots off happily and fades. */
  adopted: boolean;
}

/** A spot to nap in: on a windowsill (cats) or a doorstep (dogs), facing along the wall. */
interface Nook {
  lng: number;
  lat: number;
  heading: number;
  y: number;
}

/** How high a windowsill is: just above the shopfronts (toy metres). */
export const SILL = 4.35;

/** When strays turn up: the first a minute or few after you arrive, then every ten minutes or so. */
export const FIRST_STRAY = [70, 200];
export const NEXT_STRAY = [480, 1000];
/** How long a stray stays around (seconds). */
export const STRAY_STAYS = [150, 280];

export class PetLife {
  private walkers: Walker[] = [];
  private index: NodeIndex;
  private main: Set<number>;
  private spots = new Map<Haunt, LngLat[]>();
  private nooks: { sills: Nook[]; steps: Nook[] };
  private shown: { pet: ShownPet; nook: Nook; phase: number }[] = [];
  private nextAt: number;
  private lateral = new Map<string, number>();

  constructor(
    private g: RoadGraph,
    private centre: LngLat & { radius: number },
    data: AreaData,
    places: Place[],
    landmarks: LandmarkSpec[],
    private outdoors: (lng: number, lat: number) => boolean,
    private wet: (lng: number, lat: number) => boolean,
    private kerb: number,
    private rand: () => number,
    now: number,
  ) {
    this.main = mainNetwork(g);
    this.index = new NodeIndex(g, undefined, walkable, (lng, lat, id) => this.main.has(id) && outdoors(lng, lat) && !wet(lng, lat));
    this.findSpots(data, places, landmarks);
    this.nooks = this.findNooks(data);
    this.nextAt = now + FIRST_STRAY[0] + rand() * (FIRST_STRAY[1] - FIRST_STRAY[0]);
  }

  /* ---------- where strays like to be ---------- */

  private findSpots(data: AreaData, places: Place[], landmarks: LandmarkSpec[]): void {
    const near = (p: LngLat) => metres(p, this.centre) < this.centre.radius * 0.65;
    const of = (...cats: string[]) => places.filter((p) => cats.includes(p.category) && near(p));
    const temples = [...landmarks.filter((l) => ['temple', 'gopuram', 'pavilion', 'pond-hall', 'pagoda', 'gate'].includes(l.kind)), ...of('worship')].filter(near);
    const river: LngLat[] = [];
    const lanes: LngLat[] = [];
    this.g.edges.forEach((e) => {
      const a = this.g.nodes[e.a];
      if (!near(a) || !this.main.has(e.a)) return;
      if (e.cls === 'path' || e.cls === 'service') lanes.push(a);
      const wetBy = (dx: number, dy: number) => {
        const p = offset(a.lng, a.lat, dx, dy);
        return this.wet(p.lng, p.lat);
      };
      if (river.length < 200 && [20, -20].some((d) => wetBy(d, 0) || wetBy(0, d))) river.push(a);
    });
    const stores = data.stores.filter(near);
    const set: Record<Haunt, LngLat[]> = {
      temple: temples,
      shop: of('shop', 'mall'),
      hawker: of('foodcourt').length ? of('foodcourt') : of('restaurant'),
      bodega: stores.length ? stores : of('shop'),
      beach: of('beach'),
      park: of('park', 'zoo', 'playground'),
      river,
      station: of('transit'),
      cafe: of('cafe').length ? of('cafe') : of('restaurant'),
      lane: lanes,
    };
    for (const [h, list] of Object.entries(set) as [Haunt, LngLat[]][]) this.spots.set(h, list);
  }

  /** Street-facing walls near the middle, for napping pets. */
  private findNooks(data: AreaData): { sills: Nook[]; steps: Nook[] } {
    const roads = new RoadIndex(this.g);
    const sills: Nook[] = [];
    const steps: Nook[] = [];
    const k = 111_320 * Math.cos((this.centre.lat * Math.PI) / 180);
    for (const b of data.buildings) {
      if (sills.length > 60 && steps.length > 60) break;
      if (b.base > 0.5 || ringArea(b.ring) < 60) continue;
      const c = b.ring[0];
      if (metres({ lng: c[0], lat: c[1] }, this.centre) > this.centre.radius * 0.45) continue;
      const n = b.ring.length - 1;
      const mid = { lng: b.ring.slice(0, n).reduce((a, p) => a + p[0], 0) / n, lat: b.ring.slice(0, n).reduce((a, p) => a + p[1], 0) / n };
      for (let i = 0; i < n; i++) {
        const [x0, y0] = b.ring[i];
        const [x1, y1] = b.ring[i + 1];
        const dx = (x1 - x0) * k;
        const dy = (y1 - y0) * 110_540;
        const len = Math.hypot(dx, dy);
        if (len < 7) continue;
        let nx = -dy / len;
        let ny = dx / len;
        const m = { lng: (x0 + x1) / 2, lat: (y0 + y1) / 2 };
        if (nx * (mid.lng - m.lng) * k + ny * (mid.lat - m.lat) * 110_540 > 0) {
          nx = -nx;
          ny = -ny;
        }
        // Facing a street, with nothing built right outside.
        const front = offset(m.lng, m.lat, nx * 7, ny * 7);
        const out = offset(m.lng, m.lat, nx * 1.2, ny * 1.2);
        if (roads.clear(front.lng, front.lat, 4) || !this.outdoors(out.lng, out.lat)) continue;
        const heading = Math.atan2(dy, dx);
        sills.push({ ...offset(m.lng, m.lat, nx * 0.9, ny * 0.9), heading, y: SILL });
        steps.push({ ...offset(m.lng, m.lat, nx * 1.8, ny * 1.8), heading: heading + Math.PI, y: 0 });
        break;
      }
    }
    return { sills, steps };
  }

  /* ---------- strays ---------- */

  /** Is it time for a stray to turn up? Returns which one (from those not adopted or met today), and brings it in. */
  maybeVisit(now: number, candidates: Stray[]): Stray | null {
    if (this.walkers.some((w) => !w.leaving) || now < this.nextAt || !candidates.length) return null;
    this.nextAt = now + NEXT_STRAY[0] + this.rand() * (NEXT_STRAY[1] - NEXT_STRAY[0]);
    const s = candidates[Math.floor(this.rand() * candidates.length)];
    return this.bring(s) ? s : null;
  }

  /** Bring a stray in now, near its haunt. */
  bring(s: Stray): boolean {
    const spots = this.spots.get(s.haunt)?.length ? this.spots.get(s.haunt)! : this.spots.get('lane')!.length ? this.spots.get('lane')! : [this.centre];
    // Its usual corner: the same one each time.
    const spot = spots[Math.floor(hashOf(`${s.id}:spot`) * spots.length) % spots.length];
    const home = this.index.nearest(spot.lng, spot.lat, 3);
    if (home === null) return false;
    const w: Walker = {
      stray: s,
      home,
      from: home,
      to: home,
      pos: 0,
      len: 0,
      rest: 2,
      restPose: 'sit',
      left: STRAY_STAYS[0] + this.rand() * (STRAY_STAYS[1] - STRAY_STAYS[0]),
      alpha: 0,
      phase: this.rand() * 6,
      side: this.rand() < 0.5 ? 1 : -1,
      leaving: false,
      adopted: false,
    };
    this.walkers.push(w);
    return true;
  }

  /** The strays here now (ids). */
  get visiting(): string[] {
    return this.walkers.filter((w) => !w.leaving).map((w) => w.stray.id);
  }

  /** They've been adopted: they trot off home (to your shelter). */
  adopted(id: string): void {
    for (const w of this.walkers) if (w.stray.id === id) {
      w.adopted = true;
      w.leaving = true;
    }
  }

  /** Everyone heads off (the interactive layer was switched off). */
  shoo(): void {
    for (const w of this.walkers) w.leaving = true;
  }

  /* ---------- your pets ---------- */

  /** Show some of your pets napping around (cats on windowsills, dogs on doorsteps). */
  show(pets: ShownPet[]): void {
    const key = pets.map((p) => `${p.id}:${p.collar ?? ''}:${p.pattern}`).join(',');
    if (key === this.shownKey) return;
    this.shownKey = key;
    const used = new Set<Nook>();
    this.shown = [];
    for (const pet of pets) {
      const list = (pet.kind === 'cat' ? this.nooks.sills : this.nooks.steps).filter((n) => !used.has(n));
      if (!list.length) continue;
      const nook = list[Math.floor(hashOf(`${pet.id}:nook`) * list.length) % list.length];
      used.add(nook);
      this.shown.push({ pet, nook, phase: hashOf(pet.id) * 6 });
    }
  }
  private shownKey = '';

  /* ---------- every frame ---------- */

  step(dt: number): void {
    for (const w of this.walkers) {
      w.phase += dt * 6;
      w.left -= dt;
      if (w.left <= 0) w.leaving = true;
      w.alpha = w.leaving ? w.alpha - dt * (w.adopted ? 0.9 : 0.5) : Math.min(1, w.alpha + dt * 0.8);
      if (w.rest > 0) {
        w.rest -= dt;
        if (w.rest > 0 && !w.leaving) continue;
        this.pickNext(w);
      }
      const speed = (w.stray.kind === 'cat' ? 0.9 : 1.1) * (w.adopted ? 2 : 1);
      w.pos += speed * dt;
      if (w.pos >= w.len) {
        w.from = w.to;
        w.pos = 0;
        w.len = 0;
        // Now and then, a sit or a nap (a long one, in its own corner).
        const nearHome = metres(this.g.nodes[w.from], this.g.nodes[w.home]) < 40;
        if (!w.leaving && this.rand() < 0.35) {
          w.restPose = nearHome && this.rand() < 0.4 ? 'nap' : 'sit';
          w.rest = w.restPose === 'nap' ? 12 + this.rand() * 18 : 3 + this.rand() * 6;
        } else this.pickNext(w);
      }
    }
    this.walkers = this.walkers.filter((w) => w.alpha > 0 || !w.leaving);
    for (const s of this.shown) s.phase += dt;
  }

  private pickNext(w: Walker): void {
    const n = this.g.nodes[w.from];
    const home = this.g.nodes[w.home];
    const options = n.edges
      .map((ei) => this.g.edges[ei])
      .filter((e) => walkable(e))
      .map((e) => (e.a === w.from ? e.b : e.a))
      .filter((o) => this.main.has(o) && this.outdoors(this.g.nodes[o].lng, this.g.nodes[o].lat));
    if (!options.length) {
      w.rest = 2;
      return;
    }
    // Wander, but not far from home (and not straight back, unless it must).
    const ok = options.filter((o) => metres(this.g.nodes[o], home) < 140);
    const pool = (ok.length ? ok : options).filter((o) => o !== w.to || options.length === 1);
    const next = (pool.length ? pool : options)[Math.floor(this.rand() * (pool.length || options.length))];
    w.to = next;
    w.len = metres(n, this.g.nodes[next]);
    w.pos = 0;
    w.rest = 0;
  }

  /** Pavement offset for a stretch of path (clear of buildings). */
  private sideOf(a: number, b: number, side: 1 | -1): number {
    const key = `${a}-${b}-${side}`;
    let v = this.lateral.get(key);
    if (v === undefined) {
      const e = this.g.nodes[a].edges.map((i) => this.g.edges[i]).find((x) => (x.a === a && x.b === b) || (x.a === b && x.b === a));
      const na = this.g.nodes[a];
      const nb = this.g.nodes[b];
      const full = e ? pavementOffset(e) * this.kerb * 0.85 : 0;
      const h = Math.atan2((nb.lat - na.lat) * 110_540, (nb.lng - na.lng) * 111_320 * Math.cos((na.lat * Math.PI) / 180));
      const m = { lng: (na.lng + nb.lng) / 2, lat: (na.lat + nb.lat) / 2 };
      v = 0;
      for (const f of [1, 0.6, 0.3]) {
        const d = full * f * side;
        const p = offset(m.lng, m.lat, -Math.sin(h) * d, Math.cos(h) * d);
        if (this.outdoors(p.lng, p.lat) && !this.wet(p.lng, p.lat)) {
          v = d;
          break;
        }
      }
      this.lateral.set(key, v);
    }
    return v;
  }

  views(shownCollar = (p: ShownPet) => p.collar ?? null): PetView[] {
    const out: PetView[] = [];
    for (const w of this.walkers) {
      const a = this.g.nodes[w.from];
      const b = this.g.nodes[w.to];
      const t = w.len > 0 ? Math.min(1, w.pos / w.len) : 0;
      const walking = w.len > 0 && w.rest <= 0;
      const k = Math.cos((a.lat * Math.PI) / 180);
      const heading = w.from === w.to ? w.phase * 0.02 : Math.atan2(b.lat - a.lat, (b.lng - a.lng) * k);
      // On the pavement while walking between two nodes; at the node itself otherwise.
      const lat = w.from === w.to ? 0 : this.sideOf(w.from, w.to, w.side);
      const base = { lng: a.lng + (b.lng - a.lng) * t, lat: a.lat + (b.lat - a.lat) * t };
      const at = lat ? offset(base.lng, base.lat, -Math.sin(heading) * lat, Math.cos(heading) * lat) : base;
      out.push({
        id: w.stray.id,
        kind: w.stray.kind,
        pattern: patternOf(w.stray.pattern),
        ...at,
        heading,
        pose: walking || w.leaving ? 'walk' : w.restPose,
        y: 0,
        alpha: Math.max(0, w.alpha),
        phase: w.phase,
        stray: !w.adopted,
        collar: null,
      });
    }
    for (const s of this.shown) {
      out.push({
        id: s.pet.id,
        kind: s.pet.kind,
        pattern: patternOf(s.pet.pattern),
        lng: s.nook.lng,
        lat: s.nook.lat,
        heading: s.nook.heading,
        pose: 'nap',
        y: s.nook.y,
        alpha: 1,
        phase: s.phase,
        stray: false,
        collar: shownCollar(s.pet),
      });
    }
    return out;
  }
}

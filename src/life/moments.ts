/**
 * Rare little moments: a busker drawing a crowd, a wedding outside a
 * temple, a cat up on a rooftop, kites in the park. One at a time, now and
 * then (minutes apart, never on a schedule you could set a watch by), each
 * lasting a few minutes. Places come from the real map: a busy square or
 * station front for the busker, a temple or place of worship for the
 * wedding, a park or beach for kites, a low roof near the middle for the cat.
 * Townsfolk walk over to watch, and wander off when it's done.
 */
import type { AreaData } from '../area/data.ts';
import type { LngLat as Point } from '../area/tiles.ts';
import type { LandmarkSpec } from '../culture/landmarks.ts';
import { RoadIndex, ringArea } from '../culture/props.ts';
import { hashOf, PATTERNS } from '../culture/strays.ts';
import { PEOPLE_COLOURS } from '../palette.ts';
import { metres, type RoadGraph } from '../sim.ts';
import { offset, pointInRing, randomInRing } from './ambient.ts';
import type { Place } from './places.ts';
import type { PetView } from './pets.ts';

type LngLat = { lng: number; lat: number };
export type MomentKind = 'busker' | 'wedding' | 'rooftop-cat' | 'kites';
type Pose = 'walk' | 'stand' | 'dance';

export interface MomentFolk {
  lng: number;
  lat: number;
  heading: number;
  pose: Pose;
  phase: number;
  alpha: number;
  colour: string;
  kid: boolean;
}

/** Things held or set down: offsets and height are in townsfolk units (they grow with them). */
export interface MomentProp {
  model: 'guitar' | 'hat' | 'bouquet';
  lng: number;
  lat: number;
  heading: number;
  dx: number;
  dz: number;
  y: number;
  alpha: number;
}

export interface KiteView {
  lng: number;
  lat: number;
  /** Kite height (m) and the hand it's tied to. */
  y: number;
  hand: LngLat;
  colour: string;
  heading: number;
  phase: number;
  alpha: number;
}

interface Actor {
  from: LngLat;
  to: LngLat;
  /** Seconds after the start when they set off, and how long the walk takes. */
  set: number;
  walk: number;
  facing: number;
  pose: Pose;
  colour: string;
  kid: boolean;
  phase: number;
}

interface Stage {
  at: LngLat;
  /** Direction the crowd stands in (from the performer), radians from east. */
  toward: number;
  slots: LngLat[];
  name?: string;
}

interface Active {
  kind: MomentKind;
  where: LngLat;
  name?: string;
  t: number;
  dur: number;
  actors: Actor[];
  props: (Omit<MomentProp, 'lng' | 'lat' | 'alpha'> & { actor: number })[];
  cat?: { lng: number; lat: number; y: number; heading: number; pattern: string };
  kites?: { actor: number; colour: string; dir: number; length: number; height: number }[];
  /** Petals over the couple. */
  petals?: LngLat;
}

const DURATION: Record<MomentKind, number> = { busker: 240, wedding: 200, 'rooftop-cat': 240, kites: 300 };
/** The first chance a few minutes after you arrive; then a quiet spell after each one. */
export const FIRST_MOMENT = [90, 240];
export const QUIET_AFTER = [360, 720];
/** Each minute after the quiet spell, the chance one begins. */
export const CHANCE_PER_CHECK = 0.25;

export class Moments {
  private roads: RoadIndex;
  private buskerStages: Stage[] = [];
  private weddingStages: Stage[] = [];
  private kiteFields: Point[][] = [];
  private roofs: { lng: number; lat: number; y: number; heading: number }[] = [];
  private active: Active | null = null;
  private nextAt: number;
  private nextCheck = 0;

  constructor(
    g: RoadGraph,
    private centre: LngLat & { radius: number; id: string },
    data: AreaData,
    places: Place[],
    landmarks: LandmarkSpec[],
    private outdoors: (lng: number, lat: number) => boolean,
    private wet: (lng: number, lat: number) => boolean,
    toyHeight: (h: number, footprint?: number) => number,
    private rand: () => number,
    now: number,
  ) {
    this.roads = new RoadIndex(g);
    this.nextAt = now + FIRST_MOMENT[0] + rand() * (FIRST_MOMENT[1] - FIRST_MOMENT[0]);
    const near = (p: LngLat, f: number) => metres(p, centre) < centre.radius * f;

    // Buskers: busy squares, station fronts, shopping streets, food centres.
    const busy = places
      .filter((p) => ['plaza', 'transit', 'mall', 'shop', 'foodcourt', 'park', 'attraction'].includes(p.category) && near(p, 0.55))
      .sort((a, b) => metres(a, centre) - metres(b, centre))
      .slice(0, 40);
    for (const p of busy) {
      if (this.buskerStages.length >= 6) break;
      const s = this.stageNear(p, 7);
      if (s && this.buskerStages.every((o) => metres(o.at, s.at) > 60)) this.buskerStages.push({ ...s, name: p.name });
    }

    // Weddings: in front of a temple (or a place of worship), the crowd facing it.
    const temples = [
      ...landmarks.filter((l) => ['temple', 'gopuram', 'pond-hall', 'pavilion', 'pagoda'].includes(l.kind)).map((l) => ({ lng: l.lng, lat: l.lat, r: l.size * 0.6 + 6, name: l.name })),
      ...places.filter((p) => p.category === 'worship').map((p) => ({ lng: p.lng, lat: p.lat, r: 10, name: p.name })),
    ].filter((t) => near(t, 0.6));
    for (const t of temples) {
      if (this.weddingStages.length >= 4) break;
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * Math.PI * 2;
        const at = offset(t.lng, t.lat, Math.cos(a) * t.r, Math.sin(a) * t.r);
        if (!this.free(at)) continue;
        const slots = this.slots(at, a);
        if (slots.length >= 7) {
          this.weddingStages.push({ at, toward: a, slots, name: t.name });
          break;
        }
      }
    }

    // Kites: big parks and beaches.
    this.kiteFields = [...data.parks, ...data.sand].filter((r) => ringArea(r) > 3000 && near({ lng: r[0][0], lat: r[0][1] }, 0.7)).slice(0, 6);

    // The rooftop cat: low roofs near the middle.
    for (const b of data.buildings) {
      if (this.roofs.length >= 30) break;
      if (b.height > 60 || b.base > 0.5 || ringArea(b.ring) < 80) continue;
      const n = b.ring.length - 1;
      const c = { lng: b.ring.slice(0, n).reduce((a, p) => a + p[0], 0) / n, lat: b.ring.slice(0, n).reduce((a, p) => a + p[1], 0) / n };
      if (!near(c, 0.35)) continue;
      const [vx, vy] = b.ring[Math.floor(hashOf(`${b.id}:${n}`) * n)];
      // Just in from the edge, looking out.
      const at = { lng: vx + (c.lng - vx) * 0.12, lat: vy + (c.lat - vy) * 0.12 };
      const heading = Math.atan2(vy - c.lat, (vx - c.lng) * Math.cos((c.lat * Math.PI) / 180));
      this.roofs.push({ ...at, y: toyHeight(b.height, ringArea(b.ring)), heading });
    }
  }

  /** Which moments this neighbourhood can have. */
  get possible(): MomentKind[] {
    return [
      ...(this.buskerStages.length ? (['busker'] as const) : []),
      ...(this.weddingStages.length ? (['wedding'] as const) : []),
      ...(this.roofs.length ? (['rooftop-cat'] as const) : []),
      ...(this.kiteFields.length ? (['kites'] as const) : []),
    ];
  }

  private free(p: LngLat): boolean {
    return this.outdoors(p.lng, p.lat) && !this.wet(p.lng, p.lat) && this.roads.clear(p.lng, p.lat, 0.5);
  }

  /** A semicircle of spots (two rows) facing back towards `at`, in direction `toward`. */
  private slots(at: LngLat, toward: number): LngLat[] {
    const out: LngLat[] = [];
    for (const [r, from, to] of [
      [5, -60, 60],
      [7.2, -50, 50],
    ] as const) {
      for (let d = from; d <= to; d += 20) {
        const a = toward + (d * Math.PI) / 180;
        const p = offset(at.lng, at.lat, Math.cos(a) * r, Math.sin(a) * r);
        if (this.free(p)) out.push(p);
      }
    }
    return out;
  }

  /** Open ground all round (so nearby buildings don't hide the crowd): how many of 16 points 12 m out are outdoors. */
  private openness(at: LngLat): number {
    let n = 0;
    for (let k = 0; k < 16; k++) {
      const a = (k / 16) * Math.PI * 2;
      const q = offset(at.lng, at.lat, Math.cos(a) * 12, Math.sin(a) * 12);
      if (this.outdoors(q.lng, q.lat)) n++;
    }
    return n;
  }

  /** The best open spot near a place with room for a crowd. */
  private stageNear(p: LngLat, min: number): Stage | null {
    let best: Stage | null = null;
    for (const [dx, dy] of [
      [0, 0],
      [6, 0],
      [-6, 0],
      [0, 6],
      [0, -6],
      [9, 9],
      [-9, -9],
    ]) {
      const at = offset(p.lng, p.lat, dx, dy);
      if (!this.free(at) || this.openness(at) < 14) continue;
      for (let k = 0; k < 8; k++) {
        const toward = (k / 8) * Math.PI * 2;
        const slots = this.slots(at, toward);
        if (slots.length >= min && (!best || slots.length > best.slots.length)) best = { at, toward, slots };
      }
      if (best && best.slots.length >= 11) break;
    }
    return best;
  }

  /* ---------- when ---------- */

  /** Called every second or so: maybe begin a moment (returns its kind). */
  maybeStart(now: number, ctx: { hour: number; weekday: number; wet: number; allowed: boolean }): MomentKind | null {
    if (!ctx.allowed) {
      if (this.active) this.end();
      return null;
    }
    if (this.active || now < this.nextAt || now < this.nextCheck) return null;
    this.nextCheck = now + 60;
    const h = ctx.hour;
    const dry = ctx.wet < 0.2;
    const weekend = ctx.weekday === 0 || ctx.weekday === 6;
    const options: [MomentKind, number][] = [];
    if (this.buskerStages.length && dry && h >= 10 && h < 21.5) options.push(['busker', 3]);
    if (this.weddingStages.length && dry && h >= 9.5 && h < 17) options.push(['wedding', weekend ? 3 : 1]);
    if (this.kiteFields.length && dry && h >= 11 && h < 18.5) options.push(['kites', 2]);
    if (this.roofs.length) options.push(['rooftop-cat', h >= 19 || h < 6 ? 3 : 1.5]);
    if (!options.length || this.rand() > CHANCE_PER_CHECK) return null;
    let r = this.rand() * options.reduce((a, [, w]) => a + w, 0);
    const kind = options.find(([, w]) => (r -= w) < 0)?.[0] ?? options[0][0];
    this.start(kind);
    this.nextAt = now + DURATION[kind] + QUIET_AFTER[0] + this.rand() * (QUIET_AFTER[1] - QUIET_AFTER[0]);
    return kind;
  }

  /** Begin a moment now (if this neighbourhood has a place for it). */
  start(kind: MomentKind): boolean {
    const rand = this.rand;
    const colour = () => PEOPLE_COLOURS[Math.floor(rand() * PEOPLE_COLOURS.length)];
    const actors: Actor[] = [];
    // Someone walks over from a little way off (from open ground), then stays.
    const arrive = (to: LngLat, facing: number, set: number, pose: Pose, c = colour(), kid = rand() < 0.15) => {
      let from = to;
      for (let k = 0; k < 6; k++) {
        const a = rand() * Math.PI * 2;
        const d = 14 + rand() * 10;
        const p = offset(to.lng, to.lat, Math.cos(a) * d, Math.sin(a) * d);
        const mid = { lng: (p.lng + to.lng) / 2, lat: (p.lat + to.lat) / 2 };
        if (this.outdoors(p.lng, p.lat) && this.outdoors(mid.lng, mid.lat) && !this.wet(p.lng, p.lat)) {
          from = p;
          break;
        }
      }
      actors.push({ from, to, set, walk: metres(from, to) / 1.1, facing, pose, colour: c, kid, phase: rand() * 6 });
      return actors.length - 1;
    };
    const facingTo = (p: LngLat, q: LngLat) => Math.atan2(q.lat - p.lat, (q.lng - p.lng) * Math.cos((p.lat * Math.PI) / 180));
    let a: Active;
    if (kind === 'busker' || kind === 'wedding') {
      const stages = kind === 'busker' ? this.buskerStages : this.weddingStages;
      if (!stages.length) return false;
      const s = stages[Math.floor(rand() * stages.length)];
      a = { kind, where: s.at, name: s.name, t: 0, dur: DURATION[kind], actors, props: [] };
      if (kind === 'busker') {
        const me = arrive(s.at, s.toward, 0, 'dance');
        a.props.push({ model: 'guitar', actor: me, heading: 0, dx: 0.42, dz: -0.12, y: 0.62 }, { model: 'hat', actor: me, heading: 0, dx: 1.4, dz: 0, y: 0 });
      } else {
        // The couple side by side, facing their guests.
        const side = s.toward + Math.PI / 2;
        const bride = arrive(offset(s.at.lng, s.at.lat, Math.cos(side) * 0.9, Math.sin(side) * 0.9), s.toward, 0, 'stand', '#ffffff', false);
        arrive(offset(s.at.lng, s.at.lat, -Math.cos(side) * 0.9, -Math.sin(side) * 0.9), s.toward, 0, 'stand', '#4a4656', false);
        a.props.push({ model: 'bouquet', actor: bride, heading: 0, dx: 0.45, dz: 0.2, y: 0.72 });
        a.petals = s.at;
      }
      // The crowd gathers over the first minute or so.
      const order = [...s.slots].sort(() => rand() - 0.5);
      order.forEach((slot, i) => {
        arrive(slot, facingTo(slot, s.at), 4 + i * (kind === 'busker' ? 6 : 3) + rand() * 3, kind === 'busker' && rand() < 0.2 ? 'dance' : 'stand');
      });
    } else if (kind === 'kites') {
      if (!this.kiteFields.length) return false;
      const field = this.kiteFields[Math.floor(rand() * this.kiteFields.length)];
      const wind = hashOf(this.centre.id) * Math.PI * 2;
      a = { kind, where: { lng: field[0][0], lat: field[0][1] }, t: 0, dur: DURATION.kites, actors, props: [], kites: [] };
      const flyers: LngLat[] = [];
      for (let k = 0; k < 30 && flyers.length < 4; k++) {
        const p = randomInRing(field, rand);
        if (p && this.free(p) && pointInRing(p.lng, p.lat, field) && flyers.every((f) => metres(f, p) > 8)) flyers.push(p);
      }
      if (!flyers.length) return false;
      a.where = flyers[0];
      flyers.forEach((p, i) => {
        const who = arrive(p, wind, i * 5, 'stand', colour(), rand() < 0.4);
        a.kites!.push({ actor: who, colour: ['#ff6f91', '#ffd23f', '#5fa8ff', '#5fd3a1', '#b48cff'][i % 5], dir: wind + (rand() - 0.5) * 0.5, length: 14 + rand() * 6, height: 13 + rand() * 7 });
      });
    } else {
      if (!this.roofs.length) return false;
      const r = this.roofs[Math.floor(rand() * this.roofs.length)];
      const cats = PATTERNS.filter((p) => p.kinds.includes('cat') && !p.rare);
      a = { kind, where: r, t: 0, dur: DURATION['rooftop-cat'], actors, props: [], cat: { ...r, pattern: cats[Math.floor(rand() * cats.length)].id } };
    }
    this.active = a;
    return true;
  }

  /** Wind it up early (the interactive layer was switched off). */
  end(): void {
    if (this.active) this.active.dur = Math.min(this.active.dur, this.active.t + 4);
  }

  get current(): { kind: MomentKind; where: LngLat; name?: string } | null {
    return this.active ? { kind: this.active.kind, where: this.active.where, name: this.active.name } : null;
  }

  step(dt: number): void {
    if (!this.active) return;
    this.active.t += dt;
    if (this.active.t >= this.active.dur) this.active = null;
  }

  /* ---------- what to draw ---------- */

  /** Where each person is: walking over, staying, or (in the last stretch) wandering off and fading. */
  folk(): MomentFolk[] {
    const a = this.active;
    if (!a) return [];
    return a.actors.flatMap((p, i) => this.place(a, p, i) ?? []);
  }

  private place(a: Active, p: Actor, i: number): MomentFolk | null {
    const t = a.t;
    const leave = a.dur - 22 + (i % 8) * 1.5;
    if (t < p.set) return null;
    let pos: LngLat;
    let pose: Pose = p.pose;
    let heading = p.facing;
    let alpha = 1;
    if (t < p.set + p.walk) {
      const f = (t - p.set) / Math.max(0.1, p.walk);
      pos = { lng: p.from.lng + (p.to.lng - p.from.lng) * f, lat: p.from.lat + (p.to.lat - p.from.lat) * f };
      pose = 'walk';
      heading = Math.atan2(p.to.lat - p.from.lat, (p.to.lng - p.from.lng) * Math.cos((p.to.lat * Math.PI) / 180));
      alpha = Math.min(1, (t - p.set) / 1.5);
    } else if (t > leave) {
      const f = Math.min(1, (t - leave) / Math.max(4, p.walk));
      pos = { lng: p.to.lng + (p.from.lng - p.to.lng) * f, lat: p.to.lat + (p.from.lat - p.to.lat) * f };
      pose = 'walk';
      heading = Math.atan2(p.from.lat - p.to.lat, (p.from.lng - p.to.lng) * Math.cos((p.to.lat * Math.PI) / 180));
      alpha = Math.max(0, 1 - f * 1.1);
      if (alpha <= 0) return null;
    } else pos = p.to;
    const phase = p.phase + t * (pose === 'dance' ? 9 : 7);
    return { ...pos, heading, pose, phase, alpha, colour: p.colour, kid: p.kid };
  }

  props(): MomentProp[] {
    const a = this.active;
    if (!a) return [];
    const folk = a.actors.map((p, i) => this.place(a, p, i));
    return a.props.flatMap((pr) => {
      const f = folk[pr.actor];
      // The hat waits on the ground; the guitar and bouquet stay with whoever's holding them.
      if (!f || (pr.model === 'hat' && f.pose === 'walk')) return [];
      return [{ model: pr.model, lng: f.lng, lat: f.lat, heading: f.heading, dx: pr.dx, dz: pr.dz, y: pr.y, alpha: f.alpha }];
    });
  }

  kites(): KiteView[] {
    const a = this.active;
    if (!a?.kites) return [];
    return a.kites.flatMap((k) => {
      const f = this.place(a, a.actors[k.actor], k.actor);
      if (!f || f.pose === 'walk') return [];
      const sway = Math.sin(a.t * 0.7 + k.actor) * 0.25;
      const at = offset(f.lng, f.lat, Math.cos(k.dir + sway) * k.length, Math.sin(k.dir + sway) * k.length);
      return [{ ...at, y: k.height + Math.sin(a.t * 1.3 + k.actor * 2) * 1.2, hand: { lng: f.lng, lat: f.lat }, colour: k.colour, heading: k.dir, phase: a.t + k.actor, alpha: f.alpha }];
    });
  }

  /** The rooftop cat (drawn with the pets). */
  pets(): PetView[] {
    const a = this.active;
    if (!a?.cat) return [];
    const fade = Math.min(1, a.t / 2, (a.dur - a.t) / 3);
    const cat = PATTERNS.find((p) => p.id === a.cat!.pattern)!;
    return [{ id: 'moment-cat', kind: 'cat', pattern: cat, lng: a.cat.lng, lat: a.cat.lat, heading: a.cat.heading, pose: a.t % 60 < 40 ? 'sit' : 'nap', y: a.cat.y, alpha: Math.max(0, fade), phase: a.t, stray: true, collar: null }];
  }

  /** Where petals are falling (the wedding), if anywhere. */
  petals(): LngLat | null {
    const a = this.active;
    return a?.petals && a.t > 20 && a.t < a.dur - 25 ? a.petals : null;
  }
}

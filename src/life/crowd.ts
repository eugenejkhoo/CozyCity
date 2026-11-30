/**
 * The townsfolk. Each person heads for a place that's busy right now, does
 * something there that fits the place (dance outside a club, sit in a park,
 * browse outside a shop), then moves on or goes home. How many people go
 * where follows the places' typical hours (schedule.ts).
 */
import { metres, type Edge, type RoadGraph } from '../sim.ts';
import { offset } from './ambient.ts';
import { edgeBetween, NodeIndex, pavementOffset, route, walkable } from './path.ts';
import type { Category, Place } from './places.ts';

export type Pose = 'walk' | 'stand' | 'sit' | 'dance' | 'peek';

export interface Person {
  colour: string;
  /** Node route being walked; legs are route[i] → route[i + 1]. */
  route: number[];
  leg: number;
  /** Metres along the current leg. */
  pos: number;
  speed: number;
  /** Which pavement (left or right of the road's centre line). */
  side: 1 | -1;
  pose: Pose;
  /** Seconds left at the current spot (when not walking). */
  stay: number;
  /** Index into places, or -1 for a stroller with no destination. */
  goal: number;
  /** Where they stand while staying, with a little personal space. */
  spot: { lng: number; lat: number } | null;
  /** Direction faced while staying (radians, 0 = east, counter-clockwise). */
  facing: number;
  phase: number;
  alpha: number;
  /** Heading home: fade out on arrival. */
  leaving: boolean;
  /** No longer counted towards a place (or the strollers). */
  released: boolean;
}

/** Where to draw a person this frame. */
export interface PersonView {
  lng: number;
  lat: number;
  /** Direction of travel or facing (radians, 0 = east, counter-clockwise). */
  heading: number;
  /** Metres to the left (+) or right (-) of the line being walked: the pavement. */
  lateral: number;
  pose: Pose;
  phase: number;
  alpha: number;
  colour: string;
}

const POSES: Partial<Record<Category, [Pose, number][]>> = {
  nightlife: [['dance', 0.45], ['stand', 0.5], ['peek', 0.05]],
  park: [['sit', 0.5], ['stand', 0.4], ['peek', 0.1]],
  playground: [['dance', 0.3], ['stand', 0.6], ['sit', 0.1]],
  restaurant: [['stand', 0.9], ['peek', 0.1]],
  cafe: [['sit', 0.35], ['stand', 0.6], ['peek', 0.05]],
  foodcourt: [['stand', 0.6], ['sit', 0.4]],
  shop: [['peek', 0.35], ['stand', 0.65]],
  mall: [['stand', 0.8], ['peek', 0.2]],
};

/** Places people stroll around inside rather than stand at (zoo paths, attractions, parks). */
const WANDER: ReadonlySet<Category> = new Set(['zoo', 'attraction', 'museum', 'park']);
/** Places people go into: they vanish at the door rather than stand outside. */
const ENTER: ReadonlySet<Category> = new Set(['office', 'school', 'hospital', 'hotel', 'transit', 'worship']);

export class Crowd {
  people: Person[] = [];
  private index: NodeIndex;
  private placeNode: (number | null)[];
  private desired: number[] = [];
  private assigned: number[] = [];
  private strollers = 0;
  private indoorEdges = new Set<number>();
  /** Per edge: metres from the centre line to walk, left and right of a → b, clear of buildings. */
  private sides = new Map<number, [number, number]>();
  private desiredStrollers = 0;

  /**
   * `outdoors` says whether a spot is outside buildings: people gather and
   * wander only where they'd be seen (OpenStreetMap often maps a whole complex,
   * like Clarke Quay, as one building with walkways inside). `kerb` widens
   * pavements to suit figures drawn bigger than life.
   */
  constructor(
    private g: RoadGraph,
    private places: Place[],
    private colours: string[],
    private rand: () => number,
    private outdoors: (lng: number, lat: number) => boolean = () => true,
    private kerb = 1,
  ) {
    this.index = new NodeIndex(g, undefined, undefined, outdoors);
    // Walkways under buildings (covered arcades, malls) would hide walkers under roofs: avoid them.
    g.edges.forEach((e, i) => {
      const a = g.nodes[e.a];
      const b = g.nodes[e.b];
      const under = [0.2, 0.5, 0.8].some((t) => !outdoors(a.lng + (b.lng - a.lng) * t, a.lat + (b.lat - a.lat) * t));
      if (under) this.indoorEdges.add(i);
    });
    // The walkable node nearest each place: its "front door" on the pavement.
    this.placeNode = places.map((p) => this.index.nearest(p.lng, p.lat));
    this.assigned = places.map(() => 0);
  }

  /** How many people each place should have now, and how many idle strollers. */
  setTargets(activity: number[], perWeight: number, max: number, strollers: number): void {
    const want = this.places.map((p, i) => (this.placeNode[i] === null ? 0 : p.weight * activity[i] * perWeight));
    const total = want.reduce((a, b) => a + b, 0);
    const scale = total > max ? max / total : 1;
    // Largest-remainder rounding so the total is exact and small places still get someone.
    const exact = want.map((w) => w * scale);
    const floor = exact.map(Math.floor);
    let left = Math.round(exact.reduce((a, b) => a + b, 0)) - floor.reduce((a, b) => a + b, 0);
    exact
      .map((x, i) => [x - floor[i], i] as const)
      .sort((a, b) => b[0] - a[0])
      .forEach(([, i]) => {
        if (left-- > 0) floor[i]++;
      });
    this.desired = floor;
    this.desiredStrollers = strollers;
  }

  /** Counts for tests and the sound (busier streets, more murmur). */
  stats(): { total: number; byPlace: number[]; strollers: number } {
    return { total: this.people.length, byPlace: [...this.assigned], strollers: this.strollers };
  }

  step(dt: number): void {
    this.rebalance();
    for (const p of this.people) {
      p.phase += dt * (p.pose === 'dance' ? 9 : 7);
      p.alpha = p.leaving && this.arrived(p) ? p.alpha - dt * 1.5 : Math.min(1, p.alpha + dt * 1.5);
      if (this.arrived(p)) this.atDestination(p, dt);
      else this.walk(p, dt);
    }
    // Remove people who have faded away at home.
    const gone = this.people.filter((p) => p.alpha <= 0);
    if (gone.length) {
      for (const p of gone) this.release(p);
      this.people = this.people.filter((p) => p.alpha > 0);
    }
  }

  view(p: Person): PersonView {
    const g = this.g;
    if (p.spot && this.arrived(p)) {
      return { ...p.spot, heading: p.facing, lateral: 0, pose: p.pose, phase: p.phase, alpha: p.alpha, colour: p.colour };
    }
    const a = g.nodes[p.route[p.leg]];
    const b = g.nodes[p.route[Math.min(p.leg + 1, p.route.length - 1)]];
    const len = metres(a, b) || 1;
    const t = Math.min(1, p.pos / len);
    const ei = edgeBetween(g, p.route[p.leg], p.route[Math.min(p.leg + 1, p.route.length - 1)]);
    let lateral = 0;
    if (ei !== null) {
      // p.side is left/right of travel; the pavement widths are stored left/right of the edge's a → b.
      const [left, right] = this.pavement(ei);
      const forward = g.edges[ei].a === p.route[p.leg];
      lateral = ((forward ? p.side : -p.side) === 1 ? left : right) * p.side;
    }
    const k = Math.cos((a.lat * Math.PI) / 180);
    return {
      lng: a.lng + (b.lng - a.lng) * t,
      lat: a.lat + (b.lat - a.lat) * t,
      heading: Math.atan2(b.lat - a.lat, (b.lng - a.lng) * k),
      lateral,
      pose: 'walk',
      phase: p.phase,
      alpha: p.alpha,
      colour: p.colour,
    };
  }

  /* ---------- internals ---------- */

  private pavement(ei: number): [number, number] {
    let s = this.sides.get(ei);
    if (!s) {
      const e = this.g.edges[ei];
      const full = pavementOffset(e) * this.kerb;
      s = full === 0 ? [0, 0] : [this.clearOffset(e, full, 1), this.clearOffset(e, full, -1)];
      this.sides.set(ei, s);
    }
    return s;
  }

  /**
   * The widest pavement offset on one side of an edge that stays out of
   * buildings. Old streets (shophouses built to the kerb) get walked at the
   * kerb's edge instead of through the shopfronts.
   */
  private clearOffset(e: Edge, full: number, side: 1 | -1): number {
    const a = this.g.nodes[e.a];
    const b = this.g.nodes[e.b];
    const dx = (b.lng - a.lng) * Math.cos((a.lat * Math.PI) / 180);
    const dy = b.lat - a.lat;
    const len = Math.hypot(dx, dy) || 1;
    // Unit normal to the left of a → b, in metres east/north.
    const nx = (-dy / len) * side;
    const ny = (dx / len) * side;
    const BODY = 1.5; // keep a little room for the figure itself
    for (const f of [1, 0.75, 0.5, 0.3]) {
      const o = full * f;
      const clear = [0.15, 0.5, 0.85].every((t) => {
        const lng = a.lng + (b.lng - a.lng) * t;
        const lat = a.lat + (b.lat - a.lat) * t;
        const near = offset(lng, lat, nx * o, ny * o);
        const far = offset(lng, lat, nx * (o + BODY), ny * (o + BODY));
        return this.outdoors(near.lng, near.lat) && this.outdoors(far.lng, far.lat);
      });
      if (clear) return o;
    }
    return 0; // hemmed in on this side: walk the middle of the lane
  }

  /** Somewhere to stand by a door: off the carriageway, towards the place, out in the open. */
  private standSpot(node: number, place: Place | null): { lng: number; lat: number } {
    const n = this.g.nodes[node];
    const widths = n.edges.map((ei) => this.g.edges[ei]).filter(walkable).map(pavementOffset);
    const kerb = (widths.length ? Math.min(...widths) : 0) * this.kerb;
    const k = Math.cos((n.lat * Math.PI) / 180);
    const toPlace = place ? metres(n, place) : 0;
    const angle = toPlace > 1 ? Math.atan2(place!.lat - n.lat, (place!.lng - n.lng) * k) : this.rand() * Math.PI * 2;
    for (const f of [1, 0.6, 0.3, 0]) {
      const d = Math.min(kerb * f, toPlace || Infinity);
      // About ±4 m of personal space around the chosen spot.
      const spot = offset(n.lng, n.lat, Math.cos(angle) * d + (this.rand() - 0.5) * 8, Math.sin(angle) * d + (this.rand() - 0.5) * 8);
      if (this.outdoors(spot.lng, spot.lat)) return spot;
    }
    return { lng: n.lng, lat: n.lat };
  }

  private arrived(p: Person): boolean {
    return p.leg >= p.route.length - 1;
  }

  private walk(p: Person, dt: number): void {
    p.pose = 'walk';
    p.pos += p.speed * dt;
    for (let guard = 0; guard < 8 && !this.arrived(p); guard++) {
      const a = this.g.nodes[p.route[p.leg]];
      const b = this.g.nodes[p.route[p.leg + 1]];
      const len = metres(a, b);
      if (p.pos < len) break;
      p.pos -= len;
      p.leg++;
    }
    if (this.arrived(p)) this.arrive(p);
  }

  private arrive(p: Person): void {
    p.pos = 0;
    if (p.leaving) return; // fades out in step()
    const place = p.goal >= 0 ? this.places[p.goal] : null;
    if (place && ENTER.has(place.category)) {
      p.leaving = true; // went inside
      return;
    }
    // Stand near the door with a little space, facing the place.
    p.spot = this.standSpot(p.route[p.route.length - 1], place);
    p.facing = place
      ? Math.atan2(place.lat - p.spot.lat, (place.lng - p.spot.lng) * Math.cos((p.spot.lat * Math.PI) / 180)) + (this.rand() - 0.5) * 1.2
      : this.rand() * Math.PI * 2;
    p.pose = this.pickPose(place?.category);
    p.stay = 20 + this.rand() * 70;
  }

  private atDestination(p: Person, dt: number): void {
    if (p.leaving) return;
    p.stay -= dt;
    if (p.stay > 0) return;
    const place = p.goal >= 0 ? this.places[p.goal] : null;
    // Wanderers drift to another spot nearby; others move on to the next stop or head home.
    if (place && WANDER.has(place.category) && this.desired[p.goal] >= this.assigned[p.goal] && this.rand() < 0.75) {
      this.sendTo(p, this.nearbyNode(this.placeNode[p.goal]!, 120), p.goal);
      return;
    }
    this.goHome(p);
  }

  private pickPose(category?: Category): Pose {
    const options = category ? POSES[category] : undefined;
    if (!options) return 'stand';
    let r = this.rand();
    for (const [pose, w] of options) {
      if ((r -= w) <= 0) return pose;
    }
    return options[0][0];
  }

  /** Add or send home people so each place drifts towards its desired count. */
  private rebalance(): void {
    // Crowds build gradually, but faster when far below target (e.g. just after arriving).
    const shortfall = this.desired.reduce((a, d, i) => a + Math.max(0, d - this.assigned[i]), 0);
    let budget = Math.min(8, 2 + Math.floor(shortfall / 25));
    for (let i = 0; i < this.places.length && budget > 0; i++) {
      if (this.assigned[i] < this.desired[i]) {
        if (this.spawnFor(i)) budget--;
      }
    }
    if (this.strollers < this.desiredStrollers && budget > 0) this.spawnStroller();
    // Too many: the longest-staying at that place leave first.
    for (const p of this.people) {
      if (p.leaving || p.goal < 0) continue;
      if (this.assigned[p.goal] > this.desired[p.goal] && this.arrived(p) && p.stay < 5) this.goHome(p);
    }
    if (this.strollers > this.desiredStrollers) {
      const s = this.people.find((p) => p.goal < 0 && !p.leaving);
      if (s) this.goHome(s);
    }
  }

  private nearbyNode(from: number, radiusM: number): number {
    const n = this.g.nodes[from];
    const d = radiusM / 111_000;
    const id = this.index.nearest(n.lng + (this.rand() - 0.5) * 2 * d, n.lat + (this.rand() - 0.5) * 2 * d);
    return id ?? from;
  }

  private newPerson(): Person {
    return {
      colour: this.colours[Math.floor(this.rand() * this.colours.length)],
      route: [],
      leg: 0,
      pos: 0,
      speed: 1.1 + this.rand() * 0.4,
      side: this.rand() < 0.5 ? 1 : -1,
      pose: 'walk',
      stay: 0,
      goal: -1,
      spot: null,
      facing: 0,
      phase: this.rand() * Math.PI * 2,
      alpha: 0,
      leaving: false,
      released: false,
    };
  }

  /** Someone sets off for place i from somewhere a short walk away. */
  private spawnFor(i: number): boolean {
    const door = this.placeNode[i];
    if (door === null) return false;
    const p = this.newPerson();
    const start = this.nearbyNode(door, 250);
    const path = route(this.g, start, door, undefined, this.indoorEdges);
    if (!path) return false;
    Object.assign(p, { route: path, goal: i });
    this.assigned[i]++;
    this.people.push(p);
    if (path.length === 1) this.arrive(p);
    return true;
  }

  private spawnStroller(): void {
    const nodes = this.index.all();
    if (!nodes.length) return;
    const start = nodes[Math.floor(this.rand() * nodes.length)];
    const p = this.newPerson();
    const path = route(this.g, start, this.nearbyNode(start, 300), undefined, this.indoorEdges);
    if (!path || path.length < 2) return;
    Object.assign(p, { route: path, goal: -1 });
    this.strollers++;
    this.people.push(p);
  }

  private sendTo(p: Person, node: number, goal: number): void {
    const from = p.route[p.route.length - 1];
    const path = route(this.g, from, node, undefined, this.indoorEdges);
    if (!path || path.length < 2) {
      p.stay = 10 + this.rand() * 20;
      return;
    }
    Object.assign(p, { route: path, leg: 0, pos: 0, spot: null, goal });
  }

  private goHome(p: Person): void {
    this.release(p);
    p.leaving = true;
    const from = p.route[p.route.length - 1];
    const path = route(this.g, from, this.nearbyNode(from, 300), undefined, this.indoorEdges);
    Object.assign(p, { route: path && path.length > 1 ? path : [from], leg: 0, pos: 0, spot: null, goal: -1 });
  }

  /** Stop counting a person towards their place (or the strollers). */
  private release(p: Person): void {
    if (p.released) return;
    p.released = true;
    if (p.goal >= 0) this.assigned[p.goal]--;
    else this.strollers--;
  }
}

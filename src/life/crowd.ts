/**
 * The townsfolk. Each person heads for a place that's busy right now, does
 * something there that fits the place (dance outside a club, sit in a park,
 * browse outside a shop, spread a towel on the beach, join the evening
 * square dancing), then moves on or goes home. How many people go where
 * follows the places' typical hours (schedule.ts).
 *
 * Some come in pairs (friends, or a parent with a child), some kids carry
 * balloons, and some people walk their dogs.
 */
import { metres, type Edge, type RoadGraph } from '../sim.ts';
import { offset } from './ambient.ts';
import { edgeBetween, mainNetwork, NodeIndex, pavementOffset, route, walkable } from './path.ts';
import type { Category, Place } from './places.ts';

export type Pose = 'walk' | 'stand' | 'sit' | 'dance' | 'peek' | 'taichi';

interface Straight {
  from: { lng: number; lat: number };
  to: { lng: number; lat: number };
  len: number;
  pos: number;
  /** What happens at the end: settle at the spot, or carry on along the route. */
  then: 'stay' | 'route';
}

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
  /** What they'll do once at their spot. */
  stayPose: Pose;
  /** Seconds left at the current spot (when not walking). */
  stay: number;
  /** Index into places, or -1 for a stroller with no destination. */
  goal: number;
  /** Where they stand while staying. */
  spot: { lng: number; lat: number } | null;
  /** Walking straight between the street and their spot (off the network). */
  straight: Straight | null;
  /** Direction faced while staying (radians, 0 = east, counter-clockwise). */
  facing: number;
  phase: number;
  alpha: number;
  /** Heading home: fade out on arrival. */
  leaving: boolean;
  /** No longer counted towards a place (or the strollers). */
  released: boolean;
  kid: boolean;
  /** Colour of the dog they're walking, if any. */
  dog: string | null;
  /** Colour of the balloon they're holding, if any. */
  balloon: string | null;
  /** The person this one is with (they walk side by side and chat). */
  leader: Person | null;
  friend: Person | null;
  /** The resident you adopted: their routine moves them, not the crowd. */
  resident?: boolean;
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
  kid: boolean;
  dog: string | null;
  balloon: string | null;
}

const POSES: Partial<Record<Category, [Pose, number][]>> = {
  nightlife: [['dance', 0.45], ['stand', 0.5], ['peek', 0.05]],
  park: [['sit', 0.5], ['stand', 0.4], ['peek', 0.1]],
  playground: [['dance', 0.3], ['stand', 0.6], ['sit', 0.1]],
  restaurant: [['stand', 0.9], ['peek', 0.1]],
  cafe: [['sit', 0.35], ['stand', 0.6], ['peek', 0.05]],
  foodcourt: [['stand', 0.4], ['sit', 0.6]],
  shop: [['peek', 0.35], ['stand', 0.65]],
  mall: [['stand', 0.8], ['peek', 0.2]],
  beach: [['sit', 0.6], ['stand', 0.3], ['peek', 0.1]],
};

/** Places people stroll around inside rather than stand at (zoo paths, attractions, parks). */
const WANDER: ReadonlySet<Category> = new Set(['zoo', 'attraction', 'museum', 'park', 'beach']);
/** Places people go into: they vanish at the door rather than stand outside. */
const ENTER: ReadonlySet<Category> = new Set(['office', 'school', 'hospital', 'hotel', 'transit', 'worship']);
/** How likely someone going to a kind of place has company. */
const PAIRS: Partial<Record<Category, number>> = { nightlife: 0.45, restaurant: 0.4, cafe: 0.35, park: 0.35, zoo: 0.5, playground: 0.6, beach: 0.45, mall: 0.35, attraction: 0.4, foodcourt: 0.3, shop: 0.25 };
/** Where children come along (by day), and how often they carry a balloon. */
const KIDS: Partial<Record<Category, number>> = { playground: 0.7, zoo: 0.55, park: 0.35, beach: 0.35, attraction: 0.35, mall: 0.2 };
const BALLOONS: Partial<Record<Category, number>> = { zoo: 0.45, attraction: 0.35, playground: 0.3, park: 0.15 };
const DOG_PLACES: ReadonlySet<Category> = new Set(['park', 'beach']);
const BALLOON_COLOURS = ['#ff5a7a', '#ffd166', '#7cc6fe', '#8fdc9a', '#ff9f68', '#c39bff'];
const DOG_COLOURS = ['#f5e6d3', '#d9a066', '#8a6a55', '#ffffff', '#3d3542', '#e8c07d'];

export interface CrowdOptions {
  /** Whether a spot is outside buildings. */
  outdoors?: (lng: number, lat: number) => boolean;
  /** Widens pavements to suit figures drawn bigger than life. */
  kerb?: number;
  /** A spot for places where people spread out (a beach), or null to use the street. */
  scatter?: (place: Place) => { lng: number; lat: number } | null;
}

export class Crowd {
  people: Person[] = [];
  /** Local hour: decides tai chi or dancing, and whether children are out. */
  hour = 12;
  private index: NodeIndex;
  private placeNode: (number | null)[];
  private desired: number[] = [];
  private assigned: number[] = [];
  private slots: number[] = [];
  /** Seconds before trying a place again after its door couldn't be reached. */
  private cooldown: Float32Array;
  /** Where the next round of spawning starts, so every place gets its turn. */
  private cursor = 0;
  private strollers = 0;
  private indoorEdges = new Set<number>();
  /** Per edge: metres from the centre line to walk, left and right of a → b, clear of buildings. */
  private sides = new Map<number, [number, number]>();
  private desiredStrollers = 0;
  /** Time-lapse speed: people stay for shorter and crowds change faster. */
  private pace = 1;
  private outdoors: (lng: number, lat: number) => boolean;
  private kerb: number;
  private scatter?: CrowdOptions['scatter'];

  /**
   * People gather and wander only where they'd be seen (OpenStreetMap often
   * maps a whole complex, like Clarke Quay, as one building with walkways
   * inside). The last two arguments are kept for older callers: prefer `options`.
   */
  constructor(
    private g: RoadGraph,
    private places: Place[],
    private colours: string[],
    private rand: () => number,
    outdoors: ((lng: number, lat: number) => boolean) | CrowdOptions = () => true,
    kerb = 1,
  ) {
    const o: CrowdOptions = typeof outdoors === 'function' ? { outdoors, kerb } : outdoors;
    this.outdoors = o.outdoors ?? (() => true);
    this.kerb = o.kerb ?? 1;
    this.scatter = o.scatter;
    // Walkways under buildings (covered arcades, malls) would hide walkers under roofs: avoid them.
    g.edges.forEach((e, i) => {
      const a = g.nodes[e.a];
      const b = g.nodes[e.b];
      const under = [0.2, 0.5, 0.8].some((t) => !this.outdoors(a.lng + (b.lng - a.lng) * t, a.lat + (b.lat - a.lat) * t));
      if (under) this.indoorEdges.add(i);
    });
    // Walks start and end on the main, connected network, so a route always exists.
    const main = mainNetwork(g, this.indoorEdges);
    this.index = new NodeIndex(g, undefined, undefined, (lng, lat, id) => main.has(id) && this.outdoors(lng, lat));
    // The walkable node nearest each place: its "front door" on the pavement.
    this.placeNode = places.map((p) => this.index.nearest(p.lng, p.lat));
    this.assigned = places.map(() => 0);
    this.slots = places.map(() => 0);
    this.cooldown = new Float32Array(places.length);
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

  /** Time-lapse: 1 is real time; higher means shorter stays and faster turnover. */
  setPace(pace: number): void {
    this.pace = Math.max(1, pace);
  }

  /** Counts for tests and the sound (busier streets, more murmur). */
  stats(): { total: number; byPlace: number[]; strollers: number } {
    return { total: this.people.length, byPlace: [...this.assigned], strollers: this.strollers };
  }

  step(dt: number): void {
    this.rebalance(dt);
    const fade = dt * 1.5 * Math.min(4, this.pace);
    for (const p of this.people) {
      p.phase += dt * (p.pose === 'dance' ? 9 : p.pose === 'taichi' ? 1.2 : 7);
      // Companions mirror the person they're with.
      if (p.leader) {
        p.alpha = p.leader.alpha;
        p.pose = p.leader.straight || !this.arrived(p.leader) ? 'walk' : p.leader.pose === 'dance' ? 'dance' : p.kid ? 'stand' : p.leader.pose;
        continue;
      }
      const done = this.arrived(p) && !p.straight;
      // In a time-lapse, people heading home fade as they go (they can't walk 1,440 times faster).
      if (p.leaving && this.pace > 1 && !done) p.alpha -= dt * 0.25 * this.pace;
      else p.alpha = p.leaving && done ? p.alpha - fade : Math.min(1, p.alpha + fade);
      if (p.straight) this.walkStraight(p, dt);
      else if (this.arrived(p)) this.atDestination(p, dt);
      else this.walk(p, dt);
    }
    // Remove people who have faded away at home (and whoever was with them).
    if (this.people.some((p) => p.alpha <= 0)) {
      for (const p of this.people) if (p.alpha <= 0) this.release(p);
      this.people = this.people.filter((p) => p.alpha > 0);
    }
  }

  view(p: Person): PersonView {
    if (p.leader) return this.companionView(p);
    const g = this.g;
    const base = { phase: p.phase, alpha: p.alpha, colour: p.colour, kid: p.kid, dog: p.dog, balloon: p.balloon };
    if (p.straight) {
      const s = p.straight;
      const t = Math.min(1, s.pos / (s.len || 1));
      const k = Math.cos((s.from.lat * Math.PI) / 180);
      return {
        lng: s.from.lng + (s.to.lng - s.from.lng) * t,
        lat: s.from.lat + (s.to.lat - s.from.lat) * t,
        heading: Math.atan2(s.to.lat - s.from.lat, (s.to.lng - s.from.lng) * k),
        lateral: 0,
        pose: 'walk',
        ...base,
      };
    }
    if (p.spot && this.arrived(p)) return { ...p.spot, heading: p.facing, lateral: 0, pose: p.pose, ...base };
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
      ...base,
    };
  }

  /** Side by side while walking; face to face (chatting) while staying. */
  private companionView(p: Person): PersonView {
    const v = this.view(p.leader!);
    const gap = 1.3 * this.kerb;
    const own = { colour: p.colour, kid: p.kid, dog: p.dog, balloon: p.balloon, phase: p.phase, alpha: p.alpha };
    if (v.pose === 'walk') {
      // Step towards the road if the leader is out on a pavement, so neither walks into a wall.
      const lateral = Math.abs(v.lateral) > gap ? v.lateral - Math.sign(v.lateral) * gap : v.lateral + gap;
      return { ...v, ...own, lateral, pose: 'walk' };
    }
    const at = offset(v.lng, v.lat, Math.cos(v.heading) * gap, Math.sin(v.heading) * gap);
    const spot = this.outdoors(at.lng, at.lat) ? at : offset(v.lng, v.lat, -Math.sin(v.heading) * gap, Math.cos(v.heading) * gap);
    const heading = Math.atan2(v.lat - spot.lat, (v.lng - spot.lng) * Math.cos((v.lat * Math.PI) / 180));
    return { ...v, ...own, ...spot, heading, lateral: 0, pose: p.pose };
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

  /**
   * Somewhere to stand by a door: off the carriageway, towards the place, out
   * in the open. The busier the place, the further people spread along the
   * street, so a popular door draws a crowd rather than a pile.
   */
  private standSpot(node: number, place: Place | null, already = 0): { lng: number; lat: number } {
    const g = this.g;
    const n0 = g.nodes[node];
    // Slide along one of the streets at the door.
    const walks = n0.edges.filter((ei) => walkable(g.edges[ei]));
    let n = { lng: n0.lng, lat: n0.lat };
    if (walks.length) {
      const e = g.edges[walks[Math.floor(this.rand() * walks.length)]];
      const other = g.nodes[e.a === node ? e.b : e.a];
      const slide = Math.min(e.len * 0.8, 3 + 2.2 * Math.sqrt(already)) * this.rand();
      const t = slide / (e.len || 1);
      n = { lng: n0.lng + (other.lng - n0.lng) * t, lat: n0.lat + (other.lat - n0.lat) * t };
    }
    const widths = n0.edges.map((ei) => g.edges[ei]).filter(walkable).map(pavementOffset);
    const kerb = (widths.length ? Math.min(...widths) : 0) * this.kerb;
    const k = Math.cos((n.lat * Math.PI) / 180);
    const toPlace = place ? metres(n, place) : 0;
    const angle = toPlace > 1 ? Math.atan2(place!.lat - n.lat, (place!.lng - n.lng) * k) : this.rand() * Math.PI * 2;
    const space = Math.min(10, 4 + Math.sqrt(already) * 1.2);
    for (const f of [1, 0.6, 0.3, 0]) {
      const d = Math.min(kerb * f, toPlace || Infinity);
      const spot = offset(n.lng, n.lat, Math.cos(angle) * d + (this.rand() - 0.5) * space * 2, Math.sin(angle) * d + (this.rand() - 0.5) * space * 2);
      if (this.outdoors(spot.lng, spot.lat)) return spot;
    }
    return { lng: n0.lng, lat: n0.lat };
  }

  /** A place in the dance (or tai chi) formation: rows facing the same way. */
  private formationSpot(i: number): { lng: number; lat: number } {
    const place = this.places[i];
    // The formation gathers within easy reach of the path people arrive by.
    const door = this.g.nodes[this.placeNode[i]!];
    const d = metres(door, place);
    const centre = d < 30 ? place : { lng: door.lng + ((place.lng - door.lng) * 18) / d, lat: door.lat + ((place.lat - door.lat) * 18) / d };
    const k = this.slots[i]++ % 36;
    const gap = 1.25 * this.kerb;
    const row = Math.floor(k / 6);
    const col = (k % 6) - 2.5;
    const spot = offset(centre.lng, centre.lat, col * gap, -row * gap);
    return this.outdoors(spot.lng, spot.lat) ? spot : { lng: centre.lng, lat: centre.lat };
  }

  /* ---------- your resident ---------- */

  /** Make someone already here your resident: no longer counted at places, never sent home by the crowd. */
  makeResident(p: Person): void {
    if (p.leader) {
      // A companion steps out on their own, from where their friend is.
      const lead = p.leader;
      lead.friend = null;
      p.leader = null;
      Object.assign(p, { route: [...lead.route], leg: lead.leg, pos: lead.pos, goal: lead.goal, straight: null, spot: lead.spot ? { ...lead.spot } : null, stay: 30 });
    }
    this.release(p);
    p.resident = true;
    p.leaving = false;
    p.alpha = Math.max(p.alpha, 0.01);
  }

  /** Your resident steps out (from home, or from where they were) and heads to a place. */
  addResident(opts: { colour: string; kid: boolean; from: { lng: number; lat: number }; goal: number }): Person | null {
    const start = this.index.nearest(opts.from.lng, opts.from.lat);
    const door = this.placeNode[opts.goal];
    if (start === null || door === null || door === undefined) return null;
    const path = route(this.g, start, door, undefined, this.indoorEdges);
    if (!path) return null;
    const p = this.newPerson();
    Object.assign(p, { colour: opts.colour, kid: opts.kid, route: path, goal: opts.goal, resident: true, released: true, dog: null, balloon: null, alpha: 0 });
    this.people.push(p);
    if (path.length === 1) this.arrive(p);
    return p;
  }

  /** Send your resident on to another place, or home (goal -1, to `home`). */
  moveResident(p: Person, goal: number, home: { lng: number; lat: number }): void {
    if (goal >= 0) {
      const door = this.placeNode[goal];
      if (door !== null && door !== undefined) this.sendTo(p, door, goal);
      return;
    }
    const to = this.index.nearest(home.lng, home.lat);
    const from = p.route[p.route.length - 1];
    const path = to === null ? null : route(this.g, from, to, undefined, this.indoorEdges);
    this.leaveSpot(p, path && path.length > 1 ? path : [from]);
    p.goal = -1;
    if (!path || path.length <= 1) p.leaving = true;
  }

  /** At their destination (or the end of their route). */
  arrived(p: Person): boolean {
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

  private walkStraight(p: Person, dt: number): void {
    const s = p.straight!;
    p.pose = 'walk';
    s.pos += p.speed * dt;
    if (s.pos < s.len) return;
    p.straight = null;
    if (s.then === 'stay') p.pose = p.stayPose;
  }

  private arrive(p: Person): void {
    p.pos = 0;
    if (p.leaving) return; // fades out in step()
    const place = p.goal >= 0 ? this.places[p.goal] : null;
    if (!place && p.resident) {
      p.leaving = true; // home: they go inside
      return;
    }
    if (place && ENTER.has(place.category)) {
      p.leaving = true; // went inside
      return;
    }
    const node = p.route[p.route.length - 1];
    if (place?.category === 'plaza') p.spot = this.formationSpot(p.goal);
    else if (place && this.scatter && place.category === 'beach') p.spot = this.scatter(place) ?? this.standSpot(node, place);
    else p.spot = this.standSpot(node, place, p.goal >= 0 ? this.assigned[p.goal] : 0);
    const plaza = place?.category === 'plaza';
    p.facing = plaza
      ? Math.PI / 2 // everyone faces the same way in a formation
      : place?.face
        ? Math.atan2(place.face.lat - p.spot.lat, (place.face.lng - p.spot.lng) * Math.cos((p.spot.lat * Math.PI) / 180)) + (this.rand() - 0.5) * 0.5
        : place
          ? Math.atan2(place.lat - p.spot.lat, (place.lng - p.spot.lng) * Math.cos((p.spot.lat * Math.PI) / 180)) + (this.rand() - 0.5) * 1.2
        : this.rand() * Math.PI * 2;
    p.stayPose = plaza ? (this.hour < 12 ? 'taichi' : 'dance') : this.pickPose(place?.category);
    p.stay = (20 + this.rand() * 70) * (plaza ? 3 : 1);
    // Walk over to the spot rather than appearing there.
    const from = this.g.nodes[node];
    const len = metres(from, p.spot);
    if (len > 0.5) p.straight = { from: { lng: from.lng, lat: from.lat }, to: p.spot, len, pos: 0, then: 'stay' };
    else p.pose = p.stayPose;
  }

  private atDestination(p: Person, dt: number): void {
    if (p.leaving) return;
    p.stay -= dt * this.pace;
    if (p.stay > 0) return;
    const place = p.goal >= 0 ? this.places[p.goal] : null;
    // Your resident stays put (strolling about in parks) until their routine moves them on.
    if (p.resident) {
      if (place && WANDER.has(place.category) && this.rand() < 0.6) this.sendTo(p, this.nearbyNode(this.placeNode[p.goal]!, 80), p.goal);
      else p.stay = 20 + this.rand() * 40;
      return;
    }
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
  private rebalance(dt: number): void {
    // Crowds build gradually, but faster when far below target (and in a time-lapse).
    const shortfall = this.desired.reduce((a, d, i) => a + Math.max(0, d - this.assigned[i]), 0);
    let budget = Math.min(24, Math.min(8, 2 + Math.floor(shortfall / 25)) * this.pace);
    // Route searches are the expensive part: a few attempts per frame, places taking turns,
    // and a rest for places whose door can't be reached.
    let attempts = budget * 2;
    const n = this.places.length;
    for (let i = 0; i < n; i++) if (this.cooldown[i] > 0) this.cooldown[i] -= dt;
    for (let k = 0; k < n && budget > 0 && attempts > 0; k++) {
      const i = (this.cursor + k) % n;
      if (this.assigned[i] >= this.desired[i] || this.cooldown[i] > 0) continue;
      attempts--;
      if (this.spawnFor(i)) budget--;
      else this.cooldown[i] = 20;
      this.cursor = (i + 1) % n;
    }
    if (this.strollers < this.desiredStrollers && budget > 0) this.spawnStroller();
    // Too many: the longest-staying at that place leave first.
    for (const p of this.people) {
      if (p.leaving || p.goal < 0 || p.leader || p.resident) continue;
      if (this.assigned[p.goal] > this.desired[p.goal] && this.arrived(p) && !p.straight && p.stay < 5 * this.pace) this.goHome(p);
    }
    if (this.strollers > this.desiredStrollers) {
      const s = this.people.find((p) => p.goal < 0 && !p.leaving && !p.leader && !p.resident);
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
      stayPose: 'stand',
      stay: 0,
      goal: -1,
      spot: null,
      straight: null,
      facing: 0,
      phase: this.rand() * Math.PI * 2,
      alpha: 0,
      leaving: false,
      released: false,
      kid: false,
      dog: null,
      balloon: null,
      leader: null,
      friend: null,
    };
  }

  /** Day-time extras: children, balloons and dogs, by where people are going. */
  private dressUp(p: Person, category: Category | null, kid: boolean): void {
    const day = this.hour >= 8 && this.hour <= 20;
    p.kid = kid;
    if (kid) p.speed = Math.max(0.9, p.speed - 0.2);
    if (category && kid && day && this.rand() < (BALLOONS[category] ?? 0)) p.balloon = BALLOON_COLOURS[Math.floor(this.rand() * BALLOON_COLOURS.length)];
    const walkies = (this.hour >= 6 && this.hour <= 9.5) || (this.hour >= 17 && this.hour <= 21.5);
    const dogChance = category && DOG_PLACES.has(category) ? 0.25 : category === null && walkies ? 0.2 : 0;
    if (!kid && this.rand() < dogChance) p.dog = DOG_COLOURS[Math.floor(this.rand() * DOG_COLOURS.length)];
  }

  /** Someone sets off for place i from somewhere a short walk away (maybe with company). */
  private spawnFor(i: number): boolean {
    const door = this.placeNode[i];
    if (door === null) return false;
    const p = this.newPerson();
    const start = this.nearbyNode(door, 250);
    const path = route(this.g, start, door, undefined, this.indoorEdges);
    if (!path) return false;
    const category = this.places[i].category;
    Object.assign(p, { route: path, goal: i });
    this.dressUp(p, category, false);
    this.assigned[i]++;
    this.people.push(p);
    this.maybeCompany(p, i);
    if (path.length === 1) this.arrive(p);
    return true;
  }

  /** Company comes along (and doesn't count towards the place: a pair is one visit). */
  private maybeCompany(p: Person, i: number): void {
    const category = this.places[i].category;
    if (this.rand() >= (PAIRS[category] ?? 0.1)) return;
    const day = this.hour >= 8 && this.hour <= 20;
    const f = this.newPerson();
    this.dressUp(f, category, day && this.rand() < (KIDS[category] ?? 0));
    Object.assign(f, { goal: i, leader: p, released: false, speed: p.speed });
    p.friend = f;
    this.people.push(f);
  }

  /**
   * Fill every place straight away, as if people had already arrived, so a
   * neighbourhood is lively the moment you open it. Stays end at different
   * times, so the crowd starts changing naturally.
   */
  prefill(): void {
    this.places.forEach((place, i) => {
      const door = this.placeNode[i];
      if (door === null || ENTER.has(place.category)) return;
      while (this.assigned[i] < this.desired[i]) {
        const p = this.newPerson();
        Object.assign(p, { route: [door], goal: i });
        this.dressUp(p, place.category, false);
        this.assigned[i]++;
        this.people.push(p);
        this.maybeCompany(p, i);
        this.arrive(p);
        if (p.straight) {
          p.straight = null;
          p.pose = p.stayPose;
        }
        p.stay *= 0.2 + this.rand() * 0.8;
      }
    });
  }

  private spawnStroller(): void {
    const nodes = this.index.all();
    if (!nodes.length) return;
    const start = nodes[Math.floor(this.rand() * nodes.length)];
    const p = this.newPerson();
    const path = route(this.g, start, this.nearbyNode(start, 300), undefined, this.indoorEdges);
    if (!path || path.length < 2) return;
    Object.assign(p, { route: path, goal: -1 });
    this.dressUp(p, null, false);
    this.strollers++;
    this.people.push(p);
  }

  /** Back from the spot to the street (walking, not jumping), then along the route. */
  private leaveSpot(p: Person, path: number[]): void {
    const start = this.g.nodes[path[0]];
    const here = p.spot && this.arrived(p) ? p.spot : null;
    Object.assign(p, { route: path, leg: 0, pos: 0, spot: null, straight: null });
    if (here) {
      const len = metres(here, start);
      if (len > 0.5) p.straight = { from: here, to: { lng: start.lng, lat: start.lat }, len, pos: 0, then: 'route' };
    }
  }

  private sendTo(p: Person, node: number, goal: number): void {
    const from = p.route[p.route.length - 1];
    const path = route(this.g, from, node, undefined, this.indoorEdges);
    if (!path || path.length < 2) {
      p.stay = 10 + this.rand() * 20;
      return;
    }
    this.leaveSpot(p, path);
    p.goal = goal;
  }

  private goHome(p: Person): void {
    this.release(p);
    p.leaving = true;
    const from = p.route[p.route.length - 1];
    const path = route(this.g, from, this.nearbyNode(from, 300), undefined, this.indoorEdges);
    this.leaveSpot(p, path && path.length > 1 ? path : [from]);
    p.goal = -1;
  }

  /** Stop counting a person (and their companion) towards their place or the strollers. */
  private release(p: Person): void {
    if (p.released) return;
    p.released = true;
    if (p.leader) return; // companions were never counted
    if (p.goal >= 0) this.assigned[p.goal]--;
    else if (!p.leader) this.strollers--;
    if (p.friend) this.release(p.friend);
  }
}

/**
 * Runs one neighbourhood: built once when you arrive (roads, places,
 * buildings, parks, water, rail and the city's cultural props), then
 * simulated every frame however you zoom and pan. Nothing is rebuilt while
 * you look around, so nobody vanishes and reappears.
 */
import type { Map as MlMap } from 'maplibre-gl';
import { buildAreaData, type AreaData } from './area/data.ts';
import { fetchArea } from './area/tiles.ts';
import type { Area, City } from './cities.ts';
import { festivals, treeLook, type Festival } from './culture/calendar.ts';
import { bridgesFrom, landmarksFor } from './culture/landmarks.ts';
import { makeProps, ringArea } from './culture/props.ts';
import { THEMES, type Accent, type Theme } from './culture/themes.ts';
import { ActivityField, Birds, Boats, Footprints, Harbour, inPolygon, lampPositions, offset, parkedCars, pointInRing, randomInRing, type Lamp, type ParkedCar } from './life/ambient.ts';
import type { Doing } from './life/captions.ts';
import { Crowd, type Person } from './life/crowd.ts';
import { NodeIndex } from './life/path.ts';
import type { Category, Place } from './life/places.ts';
import { activity, streetLife, traffic, type Moment } from './life/schedule.ts';
import { railRuns, Trains } from './life/trains.ts';
import { chooseFacade, seedOf } from './culture/facades.ts';
import { showAt, showNight, showsOn, viewingCrowd } from './culture/fireworks.ts';
import { launchSites, viewingPlaces } from './life/viewing.ts';
import { settleSnow } from './life/snow.ts';
import { PetLife, type PetView } from './life/pets.ts';
import { straysFor } from './culture/strays.ts';
import { Moments, type MomentKind } from './life/moments.ts';
import { nightUniforms } from './scene/buildings.ts';
import { snowCover } from './scene/models.ts';
import { buildingUses, windowShare, type Use } from './life/windows.ts';
import { showArea, toyHeight } from './map.ts';
import { FOLK_BOOST, MODEL } from './look.ts';
import { PEOPLE_COLOURS } from './palette.ts';
import { metresPerPixel, Precipitation } from './render.ts';
import { SceneLayer, type Glow } from './scene/layer.ts';
import { drivesOnLeft, locate, metres, RoadGraph, seeded, spawn, step, type Agent } from './sim.ts';

/** Below this zoom busy places show as soft glows. */
const GLOW_ZOOM = 16.2;
const MAX_CARS = 320;
const MAX_PEOPLE = 800;
/** Visits per unit of place weight at full activity (about a third come with company). */
const PER_WEIGHT = 0.55;
/** Toy figures are drawn bigger than life, so their pavements sit further from the road's centre. */
const FOLK_KERB = 2;
/** The tallest a toy building gets (see toyHeight). */
const TALLEST = toyHeight(Infinity);
const TILES = 'https://tiles.openfreemap.org/planet';

/** Glow colour by the kind of place that's busiest in a spot. */
const GLOW: Partial<Record<Category, string>> = {
  nightlife: '#ff7ac8',
  restaurant: '#ffb36b',
  foodcourt: '#ffb36b',
  cafe: '#ffcf8a',
  mall: '#c59bff',
  shop: '#c59bff',
  zoo: '#8fe3a0',
  park: '#8fe3a0',
  beach: '#ffe08a',
  plaza: '#ff9fb2',
  attraction: '#7cc6fe',
  museum: '#7cc6fe',
  office: '#9fb4ff',
  transit: '#9fb4ff',
};

/** Toy scale of the townsfolk for a map scale: readable when zoomed out, near life size close up (larger in the model look). */
export const folkScaleAt = (mpp: number) => Math.min(3, Math.max(1.25, (20 * mpp) / 2)) * FOLK_BOOST;

export interface Env {
  dark: number;
  /** The sun (degrees): altitude and azimuth clockwise from north. */
  sun?: { altitude: number; azimuth: number };
  precipitation: 'rain' | 'snow' | 'none';
  intensity: number;
  moment: Moment;
  /** Time-lapse speed (1 = real time). */
  pace: number;
  /** Local calendar date shown (month 0 … 11), for New Year's Eve; defaults to the day of arrival. */
  date?: { month: number; day: number };
}

/** Someone the drift camera could watch next, and what makes them worth watching. */
export interface Watchable<P = Person> {
  person: P;
  /** How far they are from where the camera is now. */
  metres: number;
  walking: boolean;
  /** Heading home (about to go inside). */
  leaving: boolean;
  /** With someone (walking side by side and chatting). */
  together: boolean;
  /** With a dog, a balloon, or a kid. */
  extra: boolean;
  /** Not boxed in by tall buildings: the camera can find a way to see them. */
  open: boolean;
}

/** What's on screen, for the sound: 0 … 1 each. */
export interface ViewMix {
  traffic: number;
  people: number;
  nature: number;
  water: number;
  beach: number;
  nightlife: number;
  hawker: number;
  trains: number;
  boats: number;
}

let tileTemplate: Promise<string> | null = null;
/** The current tile set's URL template, from OpenFreeMap's TileJSON. */
function template(): Promise<string> {
  tileTemplate ??= fetch(TILES)
    .then((r) => r.json())
    .then((j: { tiles: string[] }) => j.tiles[0]);
  return tileTemplate;
}

export class World {
  readonly layer = new SceneLayer();
  /** Building footprints (kept for debugging from the console). */
  footprints = new Footprints([]);
  /** How tall each building stands in the toy town (m), by footprint. */
  private toyHeights: number[] = [];
  area: Area | null = null;
  theme: Theme = THEMES.singapore;
  festivals: Festival[] = [];
  /** The city's sound accents that fit the season (no cicadas in winter). */
  accents: Accent[] = [];
  private data: AreaData | null = null;
  private graph = RoadGraph.build([]);
  private cars: Agent[] = [];
  private scooters: Agent[] = [];
  private carColours: string[] = [];
  private crowd: Crowd | null = null;
  private birds: Birds | null = null;
  private boats: Boats | null = null;
  private harbour: Harbour | null = null;
  private trains: Trains | null = null;
  private lamps: Lamp[] = [];
  private places: Place[] = [];
  private lots: Place[] = [];
  private parked: ParkedCar[] = [];
  private uses: Use[] = [];
  private act: number[] = [];
  private field = new ActivityField();
  private carEdges: { ids: number[]; cum: number[] } = { ids: [], cum: [] };
  private rand = seeded(42);
  private rain = new Precipitation();
  private ctx: CanvasRenderingContext2D;
  private left = false;
  private dpr = Math.min(2, window.devicePixelRatio || 1);
  private sinceRetarget = Infinity;
  private lastMomentKey = '';
  private windowKey = '';
  private wantCars = 0;
  private beachOut = 0;
  /** Local month (0 … 11) of the visit, for beach seasons. */
  private month = 0;
  /** Just arrived: fill the places at once on the first retarget. */
  private fresh = false;
  private waterShare = 0;
  private sinceView = Infinity;
  /** Arrival date, fireworks launch sites (if there's a show tonight) and snow on the ground (0 … 1, -1 until the first frame). */
  private showDate = { month: 0, day: 1 };
  private sites: { lng: number; lat: number }[] = [];
  private bangs: { lng: number; lat: number; size: number }[] = [];
  snow = -1;
  /** The neighbourhood's cats and dogs. */
  pets: PetLife | null = null;
  /** Rare little moments. */
  moments: Moments | null = null;
  private petViews: PetView[] = [];
  /** Last counts, for the sound. */
  view: ViewMix = { traffic: 0, people: 0, nature: 0, water: 0, beach: 0, nightlife: 0, hawker: 0, trains: 0, boats: 0 };
  stats = { cars: 0, people: 0 };

  constructor(
    private map: MlMap,
    private canvas: HTMLCanvasElement,
  ) {
    this.ctx = canvas.getContext('2d')!;
    this.resize();
    new ResizeObserver(() => this.resize()).observe(canvas.parentElement!);
  }

  /** Add the 3D layer under the labels; call once the style has loaded. */
  attach(beforeId?: string): void {
    this.map.addLayer(this.layer, beforeId);
  }

  private resize(): void {
    const { clientWidth: w, clientHeight: h } = this.canvas.parentElement!;
    this.canvas.width = Math.round(w * this.dpr);
    this.canvas.height = Math.round(h * this.dpr);
    this.canvas.style.width = `${w}px`;
    this.canvas.style.height = `${h}px`;
  }

  /** Fetch a neighbourhood's map data and build its little world. `date`: local date (UTC fields). */
  async load(city: City, area: Area, date: Date): Promise<void> {
    const features = await fetchArea(await template(), area.lng, area.lat, area.radius + 150);
    this.build(city, area, buildAreaData(features, area), date);
  }

  private build(city: City, area: Area, data: AreaData, date: Date): void {
    const theme = THEMES[city.theme];
    this.area = area;
    this.theme = theme;
    this.data = data;
    this.rand = seeded(7 + area.id.length * 31);
    const centre = { lng: area.lng, lat: area.lat };
    this.left = drivesOnLeft(area.lng, area.lat);
    this.graph = RoadGraph.build(data.roads);
    this.footprints = new Footprints(data.buildings.map((b) => b.ring));
    this.toyHeights = data.buildings.map((b) => toyHeight(b.height, ringArea(b.ring)));
    const fp = this.footprints;
    const outdoors = (lng: number, lat: number) => !fp.indoors(lng, lat);
    const wet = (lng: number, lat: number) => data.water.some((w) => inPolygon(lng, lat, w));

    // Places: the map's, plus beaches and (in Shanghai) plazas for dancing and tai chi.
    this.places = [...data.places, ...this.extraPlaces(data, theme, outdoors)];
    // New Year's Eve: launch sites over the water (or a rooftop), and spots where crowds gather to watch.
    this.showDate = { month: date.getUTCMonth(), day: date.getUTCDate() };
    this.sites = [];
    this.snow = -1;
    if (showNight(city.theme, area.id, this.showDate)) {
      const roofs = data.buildings.map((b) => {
        const n = b.ring.length - 1;
        return { lng: b.ring.slice(0, n).reduce((a, p) => a + p[0], 0) / n, lat: b.ring.slice(0, n).reduce((a, p) => a + p[1], 0) / n, height: b.height };
      });
      this.sites = launchSites(centre, area.radius, wet, roofs);
      this.places.push(...viewingPlaces(this.sites, this.graph, (lng, lat) => outdoors(lng, lat) && !wet(lng, lat)));
    }
    this.lots = data.lots.filter((l) => outdoors(l.lng, l.lat));
    this.uses = buildingUses(data.buildings.length, data.places, (lng, lat) => fp.which(lng, lat));

    const sandNear = (p: Place) => {
      for (let i = 0; i < 25; i++) {
        const a = this.rand() * Math.PI * 2;
        const at = offset(p.lng, p.lat, Math.cos(a) * this.rand() * 90, Math.sin(a) * this.rand() * 90);
        if (data.sand.some((r) => pointInRing(at.lng, at.lat, r)) && !wet(at.lng, at.lat)) return at;
      }
      return null;
    };
    this.crowd = new Crowd(this.graph, this.places, PEOPLE_COLOURS, this.rand, { outdoors, kerb: FOLK_KERB, scatter: sandNear });
    this.birds = new Birds(data.parks, this.rand);
    const riverLength = data.rivers.reduce((a, l) => a + l.slice(1).reduce((s, p, i) => s + metres({ lng: p[0], lat: p[1] }, { lng: l[i][0], lat: l[i][1] }), 0), 0);
    this.boats = riverLength > 300 ? new Boats(data.rivers, this.rand, theme.boatColours.hull) : null;
    this.waterShare = this.share((lng, lat) => wet(lng, lat));
    this.harbour = !this.boats && this.waterShare > 0.06 ? new Harbour(data.water, centre, area.radius, this.rand, theme.boatColours.hull) : null;
    this.trains = new Trains(railRuns(data.rails), this.rand);
    this.lamps = lampPositions(this.graph, centre, 35, 1500);
    this.cars = [];
    this.scooters = [];
    const taxis = theme.taxi ? Array(Math.round((theme.cars.length * theme.taxi.share) / (1 - theme.taxi.share))).fill(theme.taxi.colour) : [];
    this.carColours = [...theme.cars, ...taxis];

    this.month = date.getUTCMonth();
    // Insects follow the season: cicadas in high summer, crickets from summer into autumn (always, in the tropics).
    const m = city.south ? (this.month + 6) % 12 : this.month;
    const tropical = Math.abs(area.lat) < 23.5;
    this.accents = theme.accents.filter((a) => (a === 'cicadas' ? tropical || (m >= 5 && m <= 8) : a === 'crickets' ? tropical || (m >= 4 && m <= 9) : true));
    this.festivals = festivals(city.theme, area, date);
    const props = makeProps({ area, data, graph: this.graph, footprints: fp, theme, trees: treeLook(city.theme, date), festivals: this.festivals, toyHeight });
    this.layer.setOrigin(area.lng, area.lat);
    this.layer.setShowSites(this.sites, centre);
    this.layer.setTheme(theme);
    this.layer.setProps(props);
    const { landmarks, hidden } = landmarksFor(area, data, this.graph, fp);
    this.moments = new Moments(this.graph, { ...centre, radius: area.radius, id: area.id }, data, this.places, landmarks, outdoors, wet, toyHeight, seeded(29 + area.id.length), performance.now() / 1000);
    const day = date.toISOString().slice(0, 10);
    this.pets = new PetLife(this.graph, { ...centre, radius: area.radius }, data, this.places, landmarks, outdoors, wet, FOLK_KERB, seeded(11 + area.id.length), performance.now() / 1000, straysFor(city.theme, area.id), day);
    this.layer.setLandmarks(landmarks, bridgesFrom(data, theme));
    // Miniature-model buildings: each footprint gets the facade, colours and shopfronts that suit it.
    this.layer.setBuildings(
      data.buildings.flatMap((b, i) => {
        if (hidden.has(i)) return [];
        // Sheds and kiosks would only add clutter.
        const footprint = ringArea(b.ring);
        if (footprint < 25) return [];
        const height = toyHeight(b.height, footprint);
        return [{ ring: b.ring, height, base: Math.min(height - 1, Math.min(b.base, 90) * 0.8), choice: chooseFacade(b, this.uses[i], theme, area, b.colour), seed: seedOf(b), index: i }];
      }),
    );
    showArea(this.map, area);
    this.fresh = true;
    this.sinceRetarget = Infinity;
    this.windowKey = '';
    this.lastMomentKey = '';
  }

  /** Beaches (spots on the sand) and, where the city has the custom, plazas in its parks. */
  private extraPlaces(data: AreaData, theme: Theme, outdoors: (lng: number, lat: number) => boolean): Place[] {
    const out: Place[] = [];
    const rand = seeded(5);
    for (const ring of data.sand) {
      const n = Math.min(10, Math.floor(ringArea(ring) / 2000));
      for (let i = 0; i < n; i++) {
        const p = randomInRing(ring, rand);
        if (p) out.push({ ...p, category: 'beach', weight: 16 });
      }
    }
    if (theme.plazas) {
      // A clear patch of park beside a path, where people can gather.
      const paths = new NodeIndex(this.graph);
      const parks = data.parks.filter((r) => ringArea(r) > 2000).sort((a, b) => ringArea(b) - ringArea(a)).slice(0, 5);
      for (const ring of parks) {
        for (let i = 0; i < 30; i++) {
          const p = randomInRing(ring, rand);
          if (!p || !outdoors(p.lng, p.lat) || metres(p, { lng: this.area!.lng, lat: this.area!.lat }) > this.area!.radius) continue;
          const near = paths.nearest(p.lng, p.lat, 1);
          if (near !== null && metres(p, this.graph.nodes[near]) < 30) {
            out.push({ ...p, category: 'plaza', weight: 36 });
            break;
          }
        }
      }
    }
    return out;
  }

  /** Share of the circle covered by something (sampled on a grid). */
  private share(test: (lng: number, lat: number) => boolean, bounds?: { w: number; s: number; e: number; n: number }): number {
    const a = this.area;
    if (!a) return 0;
    const k = 111_320 * Math.cos((a.lat * Math.PI) / 180);
    const b = bounds ?? { w: a.lng - a.radius / k, e: a.lng + a.radius / k, s: a.lat - a.radius / 110_540, n: a.lat + a.radius / 110_540 };
    let hit = 0;
    let n = 0;
    for (let i = 0; i <= 6; i++) {
      for (let j = 0; j <= 6; j++) {
        const lng = b.w + ((b.e - b.w) * i) / 6;
        const lat = b.s + ((b.n - b.s) * j) / 6;
        if (metres({ lng, lat }, a) > a.radius) continue;
        n++;
        if (test(lng, lat)) hit++;
      }
    }
    return n ? hit / n : 0;
  }

  /** Recompute how busy every place is, and what that means for people, cars and car parks. */
  private retarget(m: Moment, dark: number, date = this.showDate): void {
    // Beaches follow the season too (southern summer is November to March).
    const month = this.month;
    const summer = this.area && this.area.lat < 0 ? [10, 11, 0, 1, 2].includes(month) : [5, 6, 7, 8].includes(month);
    // Show night: the viewing spots fill through the evening (hours after midnight count on from 24).
    const tonight = this.area && showsOn(this.theme.id, this.area.id, date.month, date.day).length > 0;
    const viewing = this.sites.length ? viewingCrowd(this.theme.id, tonight ? m.hour : m.hour + 24) * (1 - 0.8 * m.wet) : 0;
    this.act = this.places.map((p) => (p.event ? viewing : activity(p.category, m) * (p.category === 'beach' ? (summer ? 1 : 0.35) : 1)));
    this.field.build(this.places, this.act);
    if (this.crowd) {
      const walkKm = this.graph.length('person') / 1000;
      this.crowd.hour = m.hour;
      this.crowd.setTargets(this.act, PER_WEIGHT, MAX_PEOPLE, Math.round(walkKm * 4 * streetLife(m)));
    }
    const beach = this.places.map((p, i) => (p.category === 'beach' ? this.act[i] : 0)).reduce((a, b) => Math.max(a, b), 0);
    this.beachOut = m.wet > 0.2 || dark > 0.6 ? 0 : beach;

    // Roads near busy places get more of the traffic.
    const ids: number[] = [];
    const cum: number[] = [];
    this.graph.edges.forEach((e, id) => {
      if (!this.graph.allows('car', e)) return;
      const mid = this.graph.nodes[e.a];
      ids.push(id);
      cum.push((cum.at(-1) ?? 0) + e.len * (1 + 2 * this.field.at(mid.lng, mid.lat)));
    });
    this.carEdges = { ids, cum };
    this.wantCars = Math.min(MAX_CARS, Math.round((this.graph.length('car') / 1000) * 4 * (0.12 + 0.88 * traffic(m))));

    // Car parks fill with whatever is busy nearby (zoo by day, bars by night).
    this.parked = parkedCars(this.lots, (i) => 0.06 + this.field.raw(this.lots[i].lng, this.lots[i].lat) / 25, this.carColours);

    if (this.birds) {
      const daylight = Math.max(0, 1 - dark * 1.6);
      this.birds.setCount(Math.round(Math.min(220, 8 * this.birds.parkCount) * daylight * (1 - 0.7 * m.wet)));
    }
    const nightBoats = dark > 0.7 ? 0.6 : 1;
    if (this.boats) this.boats.setCount(Math.min(16, Math.round((this.boats.length() / 250) * nightBoats)));
    if (this.harbour) this.harbour.setCount(Math.round(Math.min(14, this.waterShare * 30) * nightBoats));
    // Trains run from early morning to around midnight.
    const hour = m.hour % 24;
    this.trains?.setCount(hour > 0.5 && hour < 5 ? 0 : Math.min(4, (this.trains?.runs.length ?? 0) + 1));
  }

  private pickCarEdge(): number | undefined {
    const { ids, cum } = this.carEdges;
    if (!ids.length) return undefined;
    const t = this.rand() * cum[cum.length - 1];
    let lo = 0;
    let hi = cum.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (cum[mid] < t) lo = mid + 1;
      else hi = mid;
    }
    return ids[lo];
  }

  /** Keep a list of road agents near a target size: a few join or leave each frame. */
  private ease(list: Agent[], want: number, colours: string[], pace: number): void {
    for (let i = 0; i < 3 && list.length < want; i++) {
      const ag = spawn(this.graph, 'car', colours, this.rand, this.pickCarEdge());
      if (ag) list.push(ag);
    }
    if (list.length > want) list.splice(0, Math.min(list.length - want, Math.ceil(pace)));
  }

  /* ---------- following someone ---------- */

  /** Where someone is this frame (on their pavement), which way they're facing, and whether they're walking. */
  whereIs(p: Person): { lng: number; lat: number; heading: number; walking: boolean } | null {
    if (!this.crowd || p.alpha <= 0 || !this.crowd.people.includes(p)) return null;
    const v = this.crowd.view(p);
    const at = v.lateral ? offset(v.lng, v.lat, -Math.sin(v.heading) * v.lateral, Math.cos(v.heading) * v.lateral) : v;
    return { lng: at.lng, lat: at.lat, heading: v.heading, walking: v.pose === 'walk' };
  }

  /** The person drawn nearest a point on screen (within `radius` px), if any. */
  pickPerson(x: number, y: number, radius = 28): Person | null {
    if (!this.crowd) return null;
    const zoom = this.map.getZoom();
    if (zoom < 16.5) return null;
    const c = this.map.getCenter();
    const mpp = metresPerPixel(c.lat, zoom);
    const folkScale = folkScaleAt(mpp);
    // Aim at the middle of the figure, not their feet.
    const lift = ((0.8 * folkScale) / mpp) * Math.sin((this.map.getPitch() * Math.PI) / 180);
    let best: Person | null = null;
    let bd = radius;
    for (const p of this.crowd.people) {
      if (p.alpha < 0.5) continue;
      const w = this.whereIs(p);
      if (!w) continue;
      const s = this.map.project([w.lng, w.lat]);
      const d = Math.hypot(s.x - x, s.y - lift - y);
      if (d < bd) {
        bd = d;
        best = p;
      }
    }
    return best;
  }

  /** What someone is up to, for their caption. */
  doing(p: Person): Doing {
    const lead = p.leader ?? p;
    const other = p.leader ?? p.friend;
    return {
      walking: !!lead.straight || !this.crowd?.arrived(lead),
      leaving: lead.leaving,
      goal: lead.goal,
      pose: p.pose,
      dog: !!p.dog,
      balloon: !!p.balloon,
      kid: p.kid || !!other?.kid,
      together: !!other,
    };
  }

  /* ---------- cats, dogs and rare moments ---------- */

  /** Let one of the neighbourhood's cats or dogs wander by if it's time; returns its id if one did. */
  petTick(now: number): string | null {
    return this.pets?.maybeVisit(now)?.id ?? null;
  }

  /** Maybe begin a rare moment (returns its kind if one began). */
  momentTick(now: number, ctx: { hour: number; weekday: number; wet: number }): MomentKind | null {
    return this.moments?.maybeStart(now, ctx) ?? null;
  }

  /** The pet drawn nearest a point on screen (within `radius` px), if any. */
  pickPet(x: number, y: number, radius = 36): PetView | null {
    const zoom = this.map.getZoom();
    if (zoom < 16.5) return null;
    const mpp = metresPerPixel(this.map.getCenter().lat, zoom);
    const folkScale = folkScaleAt(mpp);
    const pitch = Math.sin((this.map.getPitch() * Math.PI) / 180);
    let best: PetView | null = null;
    let bd = radius;
    for (const p of this.petViews) {
      if (p.alpha < 0.4) continue;
      const s = this.map.project([p.lng, p.lat]);
      // Aim at the middle of the pet (and up on the windowsill).
      const lift = ((p.y + 0.6 * folkScale) / mpp) * pitch;
      const d = Math.hypot(s.x - x, s.y - lift - y);
      if (d < bd) {
        bd = d;
        best = p;
      }
    }
    return best;
  }

  /** Fireworks bursts since the last call (for their booms). */
  takeBangs(): { lng: number; lat: number; size: number }[] {
    const out = this.bangs;
    this.bangs = [];
    return out;
  }

  /** The places people go (for captions). */
  get placeList(): readonly Place[] {
    return this.places;
  }

  /**
   * Whether a camera looking along `bearing` (degrees from north), `view.back`
   * metres behind someone and `view.up` metres up, can see them over the roofs
   * in between.
   */
  seen(at: { lng: number; lat: number }, bearing: number, view: { back: number; up: number }): boolean {
    const b = (bearing * Math.PI) / 180;
    const [dx, dy] = [-Math.sin(b), -Math.cos(b)];
    // The line of sight to their head (in the model look, to their hips: the figures are larger, and a
    // head or an umbrella peeking over a roof edge isn't seeing them), rising towards the camera; past the
    // tallest roof it's clear. Every 2 m: a roof edge can fall between wider steps.
    const head = MODEL ? 1.5 : 2.5;
    const rise = (view.up - head) / Math.max(1, view.back);
    const until = Math.min(view.back, (TALLEST - head) / Math.max(0.05, rise));
    for (let s = 3; s <= until; s += 2) {
      const q = offset(at.lng, at.lat, dx * s, dy * s);
      if (this.footprints.tallest(q.lng, q.lat, this.toyHeights) > head + rise * s) return false;
    }
    return true;
  }

  /** Everyone within `within` metres the drift camera could watch next (not fading out, not `except` or their company). */
  peopleNear(lng: number, lat: number, within: number, except: Person | null, view?: { back: number; up: number }): Watchable[] {
    const out: Watchable[] = [];
    for (const p of this.crowd?.people ?? []) {
      if (p === except || p.alpha < 0.8 || p === except?.friend || p === except?.leader || (except && p.leader === except)) continue;
      const w = this.whereIs(p);
      if (!w) continue;
      const d = metres(w, { lng, lat });
      if (d > within) continue;
      const doing = this.doing(p);
      // Out in the open: the camera can see them from behind, from either side, or from in front.
      const heading = 90 - (w.heading * 180) / Math.PI;
      const open = !view || [0, 90, -90, 180].some((o) => this.seen(w, heading + o, view));
      out.push({ person: p, metres: d, walking: w.walking, leaving: doing.leaving, together: doing.together, extra: doing.dog || doing.kid || doing.balloon, open });
    }
    return out;
  }

  /** Someone nearby who isn't heading home, to follow next. */
  nearestPerson(lng: number, lat: number, except: Person | null, within = 150): Person | null {
    let best: Person | null = null;
    let bd = within;
    for (const p of this.crowd?.people ?? []) {
      if (p === except || p.leaving || p.alpha < 0.8 || p === except?.friend || p === except?.leader) continue;
      const w = this.whereIs(p);
      const d = w ? metres(w, { lng, lat }) : Infinity;
      if (d < bd) {
        bd = d;
        best = p;
      }
    }
    return best;
  }

  frame(dt: number, env: Env): void {
    const { ctx, canvas, dpr } = this;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const w = canvas.width / dpr;
    const h = canvas.height / dpr;
    ctx.clearRect(0, 0, w, h);
    if (!this.area || !this.crowd) return;
    const m = env.moment;

    // Retarget every few seconds, or at once when the time or weather changes.
    const key = `${Math.floor(m.hour * 4)}:${m.weekday}:${m.wet.toFixed(1)}`;
    this.sinceRetarget += dt * env.pace;
    if (this.sinceRetarget > 4 || key !== this.lastMomentKey) {
      this.sinceRetarget = 0;
      this.lastMomentKey = key;
      this.retarget(m, env.dark, env.date);
      if (this.fresh) {
        // Arriving: places are already busy, and traffic is already on the roads.
        this.fresh = false;
        this.crowd.prefill();
        const want = Math.round(this.wantCars * (1 - this.theme.scooters));
        for (let i = 0; i < want * 2 && this.cars.length < want; i++) {
          const ag = spawn(this.graph, 'car', this.carColours, this.rand, this.pickCarEdge());
          if (ag) this.cars.push(ag);
        }
      }
    }
    // Fireworks (or confetti) on New Year's Eve.
    const show = showAt(this.theme.id, this.area.id, env.date ?? this.showDate, m.hour);
    const t = show?.t ?? 0;
    // A strong opening, a steady middle and a big finale.
    const rate = !show ? 0 : show.show.kind === 'confetti' ? (t < 0.5 ? 2.5 : 1) : t > 0.85 ? 4 : t < 0.06 ? 3 : 1.4;
    const zoomNow = this.map.getZoom();
    this.layer.fireworks.update(dt, show?.show.kind ?? null, rate * (env.pace > 1 ? 0 : 1), 1 / metresPerPixel(this.area.lat, zoomNow), this.dpr);
    for (const b of this.layer.fireworks.takeBangs()) this.bangs.push({ ...this.layer.toLngLat(b.x, b.z), size: b.size });

    // Snow settles while it snows and slowly melts after (rain melts it faster).
    this.snow = settleSnow(this.snow, dt, env.precipitation, env.intensity, env.pace);
    snowCover.value = this.snow;
    nightUniforms.uSnow.value = this.snow;

    // Lit windows change every half hour.
    const wkey = `${Math.floor(m.hour * 2)}:${m.weekday}`;
    if (wkey !== this.windowKey) {
      this.windowKey = wkey;
      // Fewer windows lit than strictly "in use" keeps the night calm rather than speckled.
      this.layer.setWindowShares(windowShare(this.uses, m).map((s) => s * 0.65));
    }

    const scooterShare = this.theme.scooters;
    this.ease(this.cars, Math.round(this.wantCars * (1 - scooterShare)), this.carColours, env.pace);
    this.ease(this.scooters, Math.round(this.wantCars * scooterShare), PEOPLE_COLOURS, env.pace);
    if (this.cars.length) step(this.graph, this.cars, dt, this.rand);
    if (this.scooters.length) step(this.graph, this.scooters, dt, this.rand);
    this.crowd.setPace(env.pace);
    this.crowd.step(dt);
    this.birds?.step(dt, this.birds.birds.length);
    this.boats?.step(dt);
    this.harbour?.step(dt);
    this.trains?.step(dt);

    const zoom = this.map.getZoom();
    const centre = this.map.getCenter();
    const mpp = metresPerPixel(centre.lat, zoom);
    // Toy scale: things stay readable when zoomed out, and come back to near life size close up.
    const carScale = Math.min(4, Math.max(1.2, (16 * mpp) / 4.2));
    const folkScale = folkScaleAt(mpp);
    const side = this.left ? 1 : -1;

    // Only what's on screen is drawn.
    const b = this.map.getBounds();
    const padX = (b.getEast() - b.getWest()) * 0.08;
    const padY = (b.getNorth() - b.getSouth()) * 0.08;
    const vw = b.getWest() - padX;
    const ve = b.getEast() + padX;
    const vs = b.getSouth() - padY;
    const vn = b.getNorth() + padY;
    const seen = (p: { lng: number; lat: number }) => p.lng > vw && p.lng < ve && p.lat > vs && p.lat < vn;

    const road = (list: Agent[], lateral: number) =>
      list
        .map((ag) => {
          const p = locate(this.graph, ag);
          const k = Math.cos((p.from.lat * Math.PI) / 180);
          const heading = Math.atan2(p.to.lat - p.from.lat, (p.to.lng - p.from.lng) * k);
          // A road agent's phase never changes: it doubles as a steady seed for the rider's look.
          return { lng: p.lng, lat: p.lat, heading, lateral: lateral * side, colour: ag.colour, alpha: ag.alpha, look: ag.phase / (Math.PI * 2) };
        })
        .filter(seen);
    const cars = road(this.cars, 1.6);
    const scooters = road(this.scooters, 2.6);
    const folk = [];
    for (const p of this.crowd.people) {
      const v = this.crowd.view(p);
      if (!seen(v)) continue;
      const place = p.goal >= 0 ? this.places[p.goal] : null;
      // Beachgoers sit on towels and hawker diners on stools: no bench needed.
      folk.push({ ...v, bench: !(place && (place.category === 'beach' || place.category === 'foodcourt' || place.category === 'cafe')) });
    }
    const birds = (this.birds?.birds ?? [])
      .filter(seen)
      .map((bd) => ({ lng: bd.lng, lat: bd.lat, heading: bd.heading, alt: bd.alt, flying: bd.state !== 'ground', phase: bd.phase, colour: bd.colour, alpha: bd.alpha }));
    const roofs = this.theme.boatColours.roof;
    const boats = [
      ...(this.boats?.boats ?? []).map((bt, i) => ({ ...this.boats!.view(bt), colour: bt.colour, roof: roofs[i % roofs.length], alpha: bt.alpha })),
      ...(this.harbour?.boats ?? []).map((bt, i) => ({ lng: bt.lng, lat: bt.lat, heading: bt.heading, colour: bt.colour, roof: roofs[i % roofs.length], alpha: bt.alpha })),
    ].filter(seen);
    const carriages = (this.trains?.carriages() ?? []).filter(seen);

    // Zoomed out, busy spots glow so you can see where things are happening.
    const glows: Glow[] = [];
    if (zoom < GLOW_ZOOM) {
      const fade = Math.min(1, (GLOW_ZOOM - zoom) / 1.2);
      for (const hs of this.field.hotspots(2)) {
        glows.push({ lng: hs.lng, lat: hs.lat, radius: Math.min(220, 18 * Math.sqrt(hs.sum)) * fade, colour: GLOW[hs.top] ?? '#ffffff' });
      }
    }

    // Strays and moments run on real time (even in a time-lapse).
    this.pets?.step(dt);
    this.moments?.step(dt);
    this.petViews = [...(this.pets?.views() ?? []), ...(this.moments?.pets() ?? [])];
    for (const p of this.moments?.folk() ?? []) if (seen(p)) folk.push({ ...p, lateral: 0, dog: null, balloon: null, bench: false });
    const petals = this.moments?.petals();
    this.layer.fireworks.petals(dt, petals ? this.layer.localOf(petals.lng, petals.lat) : null);
    this.layer.update({
      pets: this.petViews.filter(seen),
      momentProps: this.moments?.props() ?? [],
      kites: this.moments?.kites() ?? [],
      cars,
      scooters,
      parked: this.parked.filter(seen),
      folk,
      birds,
      boats,
      carriages,
      lamps: this.lamps.filter(seen),
      glows,
      dark: env.dark,
      rain: env.precipitation === 'rain',
      beach: this.beachOut,
      carScale,
      folkScale,
      centre: { lng: centre.lng, lat: centre.lat },
      sun: env.sun,
    });
    this.map.triggerRepaint();
    this.stats = { cars: cars.length, people: folk.length };

    // Twice a second, work out what's on screen for the sound.
    this.sinceView += dt;
    if (this.sinceView > 0.5) {
      this.sinceView = 0;
      this.view = this.mix({ w: vw, e: ve, s: vs, n: vn }, cars.length, folk.length, carriages.length, boats.length, seen);
    }

    this.rain.update(ctx, w, h, dt, env.precipitation, env.intensity, env.dark, zoom >= 15);
  }

  private mix(bounds: { w: number; s: number; e: number; n: number }, cars: number, people: number, carriages: number, boats: number, seen: (p: { lng: number; lat: number }) => boolean): ViewMix {
    const d = this.data!;
    let night = 0;
    let food = 0;
    this.places.forEach((p, i) => {
      if (!seen(p)) return;
      const v = p.weight * (this.act[i] ?? 0);
      if (p.category === 'nightlife') night += v;
      if (p.category === 'foodcourt') food += v;
    });
    const clamp = (x: number) => Math.max(0, Math.min(1, x));
    return {
      traffic: clamp(cars / 60),
      people: clamp(people / 160),
      nature: clamp(this.share((lng, lat) => d.parks.some((r) => pointInRing(lng, lat, r)), bounds) * 1.6),
      water: clamp(this.share((lng, lat) => d.water.some((w) => inPolygon(lng, lat, w)), bounds) * 1.8),
      beach: clamp(this.share((lng, lat) => d.sand.some((r) => pointInRing(lng, lat, r)), bounds) * 3),
      nightlife: clamp(night / 40),
      hawker: this.theme.accents.includes('hawker') ? clamp(food / 15) : 0,
      trains: clamp(carriages / 4),
      boats: clamp(boats / 3),
    };
  }
}

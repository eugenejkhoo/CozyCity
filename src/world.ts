/**
 * Runs the little world: reads roads, places, parks and rivers from the map
 * tiles in view, decides how busy everything is for the local time, moves
 * cars, people, birds and boats, and hands their positions to the 3D layer.
 * The 2D canvas is now only for rain and snow.
 */
import type { Map as MlMap } from 'maplibre-gl';
import { ActivityField, Birds, Boats, Footprints, lampPositions, parkedCars, type Lamp, type ParkedCar } from './life/ambient.ts';
import { Crowd } from './life/crowd.ts';
import { toPlace, type Category, type Place } from './life/places.ts';
import { activity, streetLife, traffic, type Moment } from './life/schedule.ts';
import { CAR_COLOURS, PEOPLE_COLOURS } from './palette.ts';
import { metresPerPixel, Precipitation } from './render.ts';
import { SceneLayer, type Glow } from './scene/layer.ts';
import { drivesOnLeft, locate, RoadGraph, seeded, spawn, step, type Agent, type Line } from './sim.ts';

/** Below this zoom the city is a quiet overview with crowd glows only. */
const MIN_ZOOM = 12.5;
/** People, birds and benches appear when zoomed in close enough to see them. */
const PEOPLE_ZOOM = 15.6;
const LAMP_ZOOM = 15;
const MAX_CARS = 300;
const MAX_PEOPLE = 450;
/** People per unit of place weight at full activity. */
const PER_WEIGHT = 0.7;
const SMALL_ROADS = new Set(['service', 'track', 'path', 'pedestrian']);
/** Toy figures are drawn bigger than life, so their pavements sit further from the road's centre. */
const FOLK_KERB = 2;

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
  attraction: '#7cc6fe',
  museum: '#7cc6fe',
  office: '#9fb4ff',
  transit: '#9fb4ff',
};

export interface Env {
  dark: number;
  precipitation: 'rain' | 'snow' | 'none';
  intensity: number;
  moment: Moment;
}

type Ring = [number, number][];

export class World {
  readonly layer = new SceneLayer();
  private graph = RoadGraph.build([]);
  private cars: Agent[] = [];
  private crowd: Crowd | null = null;
  private birds: Birds | null = null;
  private boats: Boats | null = null;
  private lamps: Lamp[] = [];
  private places: Place[] = [];
  private lots: Place[] = [];
  /** Building footprints in view (kept for debugging from the console). */
  footprints = new Footprints([]);
  private parked: ParkedCar[] = [];
  private act: number[] = [];
  private field = new ActivityField();
  private carEdges: { ids: number[]; cum: number[] } = { ids: [], cum: [] };
  private rand = seeded(42);
  private rain = new Precipitation();
  private ctx: CanvasRenderingContext2D;
  private left = false;
  private builtAt = { lng: 0, lat: 0, zoom: -1 };
  private dpr = Math.min(2, window.devicePixelRatio || 1);
  private sinceRetarget = Infinity;
  private lastMomentKey = '';
  private wantCars = 0;
  /** Last counts, for the sound (busier streets, more traffic hum and murmur). */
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

  /** Re-read the map when the view has moved enough. */
  refresh(force = false): void {
    const c = this.map.getCenter();
    const zoom = this.map.getZoom();
    const moved = Math.hypot(c.lng - this.builtAt.lng, c.lat - this.builtAt.lat) / (360 / 2 ** zoom);
    if (!force && moved < 0.25 && Math.abs(zoom - this.builtAt.zoom) < 0.6) return;
    this.builtAt = { lng: c.lng, lat: c.lat, zoom };
    this.left = drivesOnLeft(c.lng, c.lat);
    this.layer.setOrigin(c.lng, c.lat);
    this.sinceRetarget = Infinity;

    const b = this.map.getBounds();
    const padX = (b.getEast() - b.getWest()) * 0.25;
    const padY = (b.getNorth() - b.getSouth()) * 0.25;
    const inView = ([lng, lat]: number[]) =>
      lng > b.getWest() - padX && lng < b.getEast() + padX && lat > b.getSouth() - padY && lat < b.getNorth() + padY;
    const query = (sourceLayer: string) => this.map.querySourceFeatures('openmaptiles', { sourceLayer });

    // Places (points of interest), de-duplicated across overlapping tiles.
    const seen = new Set<string>();
    this.places = [];
    this.lots = [];
    for (const f of query('poi')) {
      if (f.geometry.type !== 'Point') continue;
      const [lng, lat] = f.geometry.coordinates;
      if (!inView([lng, lat])) continue;
      const place = toPlace(lng, lat, String(f.properties.class ?? ''), String(f.properties.subclass ?? ''));
      if (!place) continue;
      const key = `${place.category}:${lng.toFixed(5)}:${lat.toFixed(5)}`;
      if (seen.has(key)) continue;
      seen.add(key);
      (place.category === 'parking' ? this.lots : this.places).push(place);
    }

    if (zoom < MIN_ZOOM) {
      this.graph = RoadGraph.build([]);
      this.cars = [];
      this.crowd = this.birds = this.boats = null;
      this.lamps = [];
      return;
    }

    const lines: Line[] = [];
    for (const f of query('transportation')) {
      const cls = String(f.properties.class ?? '');
      if (f.properties.brunnel === 'tunnel' || (zoom < 15 && SMALL_ROADS.has(cls))) continue;
      const g = f.geometry;
      const parts = g.type === 'LineString' ? [g.coordinates] : g.type === 'MultiLineString' ? g.coordinates : [];
      // Footpaths are tagged class "path" with subclass footway, pedestrian, steps…
      for (const coords of parts) if (coords.some(inView)) lines.push({ cls, coords: coords as [number, number][] });
    }
    this.graph = RoadGraph.build(lines);
    this.cars = [];

    const outer = (g: GeoJSON.Geometry): Ring[] =>
      (g.type === 'Polygon' ? [g.coordinates[0]] : g.type === 'MultiPolygon' ? g.coordinates.map((p) => p[0]) : []) as Ring[];
    // Green spaces for birds: parks, plus grass and woods (city parks are often only land cover).
    const parks: Ring[] = [];
    const green = [
      ...query('park'),
      ...query('landcover').filter((f) => ['grass', 'wood'].includes(String(f.properties.class))),
      ...query('landuse').filter((f) => ['park', 'garden', 'grass', 'recreation_ground'].includes(String(f.properties.class))),
    ];
    for (const f of green) for (const r of outer(f.geometry)) if (r.length > 3 && r.some(inView)) parks.push(r);
    // Footprints, so crowds gather outdoors where they can be seen.
    const footprints = new Footprints(query('building').flatMap((f) => outer(f.geometry)).filter((r) => r.some(inView)));
    this.footprints = footprints;
    const rivers: Ring[] = [];
    for (const f of query('waterway')) {
      const cls = String(f.properties.class ?? '');
      if (!['river', 'canal'].includes(cls) || f.properties.brunnel === 'tunnel') continue;
      const g = f.geometry;
      const parts = g.type === 'LineString' ? [g.coordinates] : g.type === 'MultiLineString' ? g.coordinates : [];
      for (const coords of parts) if (coords.some(inView)) rivers.push(coords as Ring);
    }

    // Car parks inside buildings (multi-storey) keep their cars out of sight.
    this.lots = this.lots.filter((l) => !footprints.indoors(l.lng, l.lat));
    const close = zoom >= PEOPLE_ZOOM;
    const outdoors = (lng: number, lat: number) => !footprints.indoors(lng, lat);
    this.crowd = close ? new Crowd(this.graph, this.places, PEOPLE_COLOURS, this.rand, outdoors, FOLK_KERB) : null;
    this.birds = close ? new Birds(parks, this.rand) : null;
    this.boats = zoom >= 14 ? new Boats(rivers, this.rand) : null;
    this.lamps = zoom >= LAMP_ZOOM ? lampPositions(this.graph, c) : [];
  }

  /** Recompute how busy every place is, and what that means for people, cars and car parks. */
  private retarget(m: Moment, dark: number): void {
    this.act = this.places.map((p) => activity(p.category, m));
    this.field.build(this.places, this.act);
    const zoom = this.map.getZoom();

    if (this.crowd) {
      const walkKm = this.graph.length('person') / 1000;
      this.crowd.setTargets(this.act, PER_WEIGHT, MAX_PEOPLE, Math.round(walkKm * 5 * streetLife(m)));
    }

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
    const carsPerKm = zoom >= 16 ? 5 : zoom >= 15 ? 3.5 : zoom >= 14 ? 2.2 : 1.2;
    this.wantCars = Math.min(MAX_CARS, Math.round((this.graph.length('car') / 1000) * carsPerKm * (0.12 + 0.88 * traffic(m))));

    // Car parks fill with whatever is busy nearby (zoo by day, bars by night).
    this.parked = zoom >= 15 ? parkedCars(this.lots, (i) => 0.06 + this.field.raw(this.lots[i].lng, this.lots[i].lat) / 25, CAR_COLOURS) : [];

    if (this.birds) {
      const daylight = Math.max(0, 1 - dark * 1.6);
      this.birds.setCount(Math.round(Math.min(160, 8 * this.birds.parkCount) * daylight * (1 - 0.7 * m.wet)));
    }
    if (this.boats) this.boats.setCount(Math.min(24, Math.round((this.boats.length() / 300) * (dark > 0.7 ? 0.6 : 1))));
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

  frame(dt: number, env: Env): void {
    const { ctx, canvas, dpr } = this;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const w = canvas.width / dpr;
    const h = canvas.height / dpr;
    ctx.clearRect(0, 0, w, h);

    // Retarget every few seconds, or at once when the time or weather changes.
    const key = `${Math.floor(env.moment.hour * 4)}:${env.moment.weekday}:${env.moment.wet.toFixed(1)}`;
    this.sinceRetarget += dt;
    if (this.sinceRetarget > 4 || key !== this.lastMomentKey) {
      this.sinceRetarget = 0;
      this.lastMomentKey = key;
      this.retarget(env.moment, env.dark);
    }

    // Ease car numbers towards the target: a few join or leave each frame.
    for (let i = 0; i < 3 && this.cars.length < this.wantCars; i++) {
      const ag = spawn(this.graph, 'car', CAR_COLOURS, this.rand, this.pickCarEdge());
      if (ag) this.cars.push(ag);
    }
    if (this.cars.length > this.wantCars) this.cars.splice(0, 1);
    if (this.cars.length) step(this.graph, this.cars, dt, this.rand);
    this.crowd?.step(dt);
    this.birds?.step(dt, this.birds.birds.length);
    this.boats?.step(dt);

    const zoom = this.map.getZoom();
    const centre = this.map.getCenter();
    const mpp = metresPerPixel(centre.lat, zoom);
    // Toy scale: at least ~16 px long cars and ~20 px tall folk; folk are chunky, about car height.
    const carScale = Math.max(1.8, (16 * mpp) / 4.2);
    const folkScale = Math.min(5, Math.max(2.6, (20 * mpp) / 2.1));
    const side = this.left ? 1 : -1;

    const cars = this.cars.map((ag) => {
      const p = locate(this.graph, ag);
      const k = Math.cos((p.from.lat * Math.PI) / 180);
      const heading = Math.atan2(p.to.lat - p.from.lat, (p.to.lng - p.from.lng) * k);
      return { lng: p.lng, lat: p.lat, heading, lateral: 1.6 * side, colour: ag.colour, alpha: ag.alpha };
    });
    const folk = this.crowd ? this.crowd.people.map((p) => this.crowd!.view(p)) : [];
    const birds = this.birds
      ? this.birds.birds.map((b) => ({ lng: b.lng, lat: b.lat, heading: b.heading, alt: b.alt, flying: b.state !== 'ground', phase: b.phase, colour: b.colour, alpha: b.alpha }))
      : [];
    const boats = this.boats ? this.boats.boats.map((b) => ({ ...this.boats!.view(b), colour: b.colour, alpha: b.alpha })) : [];

    // Zoomed out, busy spots glow so you can see where things are happening.
    const glows: Glow[] = [];
    if (zoom < PEOPLE_ZOOM + 0.6) {
      const fade = Math.min(1, (PEOPLE_ZOOM + 0.6 - zoom) / 1.2);
      for (const hs of this.field.hotspots(2)) {
        const colour = GLOW[hs.top] ?? '#ffffff';
        glows.push({ lng: hs.lng, lat: hs.lat, radius: Math.min(220, 18 * Math.sqrt(hs.sum)) * fade, colour });
      }
    }

    this.layer.update({
      cars,
      parked: this.parked.map((p) => ({ ...p })),
      folk,
      birds,
      boats,
      lamps: this.lamps,
      glows,
      dark: env.dark,
      rain: env.precipitation === 'rain',
      carScale,
      folkScale,
    });
    this.map.triggerRepaint();
    this.stats = { cars: cars.length, people: folk.length };

    this.rain.update(ctx, w, h, dt, env.precipitation, env.intensity, env.dark, zoom >= 15);
  }

  /** For tests and the info panel: what's busiest in view right now. */
  busiest(): { category: Category; level: number } | null {
    let best: { category: Category; level: number } | null = null;
    this.places.forEach((p, i) => {
      const v = p.weight * (this.act[i] ?? 0);
      if (!best || v > best.level) best = { category: p.category, level: v };
    });
    return best;
  }
}

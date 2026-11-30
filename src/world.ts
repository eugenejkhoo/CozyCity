/**
 * Connects the simulation to the map: reads the real roads currently loaded,
 * keeps the right number of cars and people for the view, and draws them.
 */
import type { Map as MlMap } from 'maplibre-gl';
import { CAR_COLOURS, PEOPLE_COLOURS } from './palette.ts';
import { carSize, drawCar, drawPerson, metresPerPixel, personSize, Precipitation } from './render.ts';
import { drivesOnLeft, locate, RoadGraph, seeded, spawn, step, type Agent, type Line } from './sim.ts';

/** Below this zoom the city is a quiet overview with no traffic. */
const MIN_ZOOM = 12.5;
/** People appear when zoomed in close enough to see them. */
const PEOPLE_ZOOM = 15.3;
const MAX_CARS = 260;
const MAX_PEOPLE = 220;
/** Roads that only exist at the highest zooms (tiny service lanes) aren't worth cars below z15. */
const SMALL_ROADS = new Set(['service', 'track', 'path', 'pedestrian']);

export interface Env {
  dark: number;
  precipitation: 'rain' | 'snow' | 'none';
  intensity: number;
}

export class World {
  private graph = RoadGraph.build([]);
  private agents: Agent[] = [];
  private rand = seeded(42);
  private rain = new Precipitation();
  private ctx: CanvasRenderingContext2D;
  private left = false;
  private builtAt = { lng: 0, lat: 0, zoom: -1 };
  private dpr = Math.min(2, window.devicePixelRatio || 1);
  /** Last counts, for the sound (busier streets, more traffic hum). */
  stats = { cars: 0, people: 0 };

  constructor(
    private map: MlMap,
    private canvas: HTMLCanvasElement,
  ) {
    this.ctx = canvas.getContext('2d')!;
    this.resize();
    new ResizeObserver(() => this.resize()).observe(canvas.parentElement!);
  }

  private resize(): void {
    const { clientWidth: w, clientHeight: h } = this.canvas.parentElement!;
    this.canvas.width = Math.round(w * this.dpr);
    this.canvas.height = Math.round(h * this.dpr);
    this.canvas.style.width = `${w}px`;
    this.canvas.style.height = `${h}px`;
  }

  /** Rebuild the road graph from loaded tiles when the view has moved enough. */
  refresh(force = false): void {
    const c = this.map.getCenter();
    const zoom = this.map.getZoom();
    const moved = Math.hypot(c.lng - this.builtAt.lng, c.lat - this.builtAt.lat) / (360 / 2 ** zoom);
    if (!force && moved < 0.25 && Math.abs(zoom - this.builtAt.zoom) < 0.6) return;
    this.builtAt = { lng: c.lng, lat: c.lat, zoom };
    this.left = drivesOnLeft(c.lng, c.lat);
    if (zoom < MIN_ZOOM) {
      this.graph = RoadGraph.build([]);
      this.agents = [];
      return;
    }

    const b = this.map.getBounds();
    const padX = (b.getEast() - b.getWest()) * 0.25;
    const padY = (b.getNorth() - b.getSouth()) * 0.25;
    const inView = ([lng, lat]: number[]) =>
      lng > b.getWest() - padX && lng < b.getEast() + padX && lat > b.getSouth() - padY && lat < b.getNorth() + padY;
    const lines: Line[] = [];
    for (const f of this.map.querySourceFeatures('openmaptiles', { sourceLayer: 'transportation' })) {
      const cls = String(f.properties.class ?? '');
      if (f.properties.brunnel === 'tunnel' || (zoom < 15 && SMALL_ROADS.has(cls))) continue;
      const g = f.geometry;
      const parts = g.type === 'LineString' ? [g.coordinates] : g.type === 'MultiLineString' ? g.coordinates : [];
      for (const coords of parts) if (coords.some(inView)) lines.push({ cls, coords: coords as [number, number][] });
    }
    this.graph = RoadGraph.build(lines);

    // Density: a calm number of cars per km of road, fewer when zoomed out.
    const carsPerKm = zoom >= 16 ? 5 : zoom >= 15 ? 3.5 : zoom >= 14 ? 2.2 : 1.2;
    const cars = Math.min(MAX_CARS, Math.round((this.graph.length('car') / 1000) * carsPerKm));
    const people = zoom >= PEOPLE_ZOOM ? Math.min(MAX_PEOPLE, Math.round((this.graph.length('person') / 1000) * 14)) : 0;
    this.agents = [];
    for (let i = 0; i < cars; i++) this.add('car');
    for (let i = 0; i < people; i++) this.add('person');
  }

  private add(kind: 'car' | 'person'): void {
    const ag = spawn(this.graph, kind, kind === 'car' ? CAR_COLOURS : PEOPLE_COLOURS, this.rand);
    if (ag) this.agents.push(ag);
  }

  frame(dt: number, env: Env): void {
    const { ctx, canvas, dpr } = this;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const w = canvas.width / dpr;
    const h = canvas.height / dpr;
    ctx.clearRect(0, 0, w, h);

    if (this.agents.length) step(this.graph, this.agents, dt, this.rand);

    const zoom = this.map.getZoom();
    const mpp = metresPerPixel(this.map.getCenter().lat, zoom);
    const car = carSize(mpp);
    const pr = personSize(mpp);
    const side = this.left ? -1 : 1;
    let cars = 0;
    let people = 0;

    // People first, so cars drive "over" the pavement edge rather than under it.
    const drawn: { y: number; draw: () => void }[] = [];
    this.agents.forEach((ag, i) => {
      const p = locate(this.graph, ag);
      const a = this.map.project([p.from.lng, p.from.lat]);
      const b = this.map.project([p.to.lng, p.to.lat]);
      const at = this.map.project([p.lng, p.lat]);
      if (at.x < -40 || at.y < -40 || at.x > w + 40 || at.y > h + 40) return;
      const angle = Math.atan2(b.y - a.y, b.x - a.x);
      // Offset into a lane (cars) or onto a pavement (people), perpendicular to travel.
      const off = ag.kind === 'car' ? car.wid * 0.7 * side : (car.wid * 1.6 + pr) * (i % 2 ? 1 : -1);
      const x = at.x - Math.sin(angle) * off;
      const y = at.y + Math.cos(angle) * off;
      if (ag.kind === 'car') {
        cars++;
        drawn.push({ y, draw: () => drawCar(ctx, x, y, angle, car.len, car.wid, ag.colour, env.dark, ag.alpha) });
      } else {
        people++;
        const bob = ag.pause > 0 ? 0 : Math.sin(ag.phase);
        drawn.push({ y, draw: () => drawPerson(ctx, x, y, pr, ag.colour, bob, ag.alpha) });
      }
    });
    // Draw back to front, so nearer things overlap farther ones when the map is tilted.
    drawn.sort((p, q) => p.y - q.y).forEach((d) => d.draw());
    this.stats = { cars, people };

    this.rain.update(ctx, w, h, dt, env.precipitation, env.intensity, env.dark, zoom >= 15);
  }
}

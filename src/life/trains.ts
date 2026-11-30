/**
 * Toy trains on the neighbourhood's real surface railways (Tokyo's lines
 * through Ueno and Shibuya, Sydney's into Circular Quay, the bridges in
 * DUMBO). Rail pieces are chained into long runs, following the straightest
 * way through junctions; a train rolls along a run and a new one sets off
 * when it has gone.
 */
import { metres, RoadGraph, type Line } from '../sim.ts';

export interface Run {
  pts: { lng: number; lat: number }[];
  cum: number[];
}

export interface Train {
  run: number;
  /** Metres along the run of the front of the train. */
  pos: number;
  dir: 1 | -1;
  speed: number;
  cars: number;
  alpha: number;
}

export interface CarriageView {
  lng: number;
  lat: number;
  heading: number;
  alpha: number;
}

/** Carriage length and gap, in metres. */
export const CARRIAGE = 16;
const GAP = 0.8;

/** Chain rail pieces into long runs (at most a few, the longest first). */
export function railRuns(rails: Line[], minLength = 250): Run[] {
  const g = RoadGraph.build(rails);
  const used = new Set<number>();
  const runs: Run[] = [];
  const heading = (a: { lng: number; lat: number }, b: { lng: number; lat: number }) =>
    Math.atan2(b.lat - a.lat, (b.lng - a.lng) * Math.cos((a.lat * Math.PI) / 180));
  // Start from line ends where possible, so runs go end to end.
  const starts = g.nodes.map((n, i) => [n.edges.length, i] as const).sort((a, b) => a[0] - b[0]);
  for (const [, start] of starts) {
    let node = start;
    let prev = -1;
    const pts = [g.nodes[node]];
    for (;;) {
      const here = g.nodes[node];
      const back = prev >= 0 ? heading(g.nodes[prev], here) : null;
      let best = -1;
      let bestTurn = Infinity;
      for (const ei of here.edges) {
        if (used.has(ei)) continue;
        const e = g.edges[ei];
        const next = e.a === node ? e.b : e.a;
        const turn = back === null ? 0 : Math.abs(Math.atan2(Math.sin(heading(here, g.nodes[next]) - back), Math.cos(heading(here, g.nodes[next]) - back)));
        // Trains don't take sharp turns.
        if (turn < 0.6 && turn < bestTurn) {
          best = ei;
          bestTurn = turn;
        }
      }
      if (best < 0) break;
      used.add(best);
      const e = g.edges[best];
      prev = node;
      node = e.a === node ? e.b : e.a;
      pts.push(g.nodes[node]);
    }
    if (pts.length < 2) continue;
    const cum = [0];
    for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + metres(pts[i - 1], pts[i]));
    if (cum.at(-1)! >= minLength) runs.push({ pts: pts.map(({ lng, lat }) => ({ lng, lat })), cum });
  }
  return runs.sort((a, b) => b.cum.at(-1)! - a.cum.at(-1)!).slice(0, 8);
}

export class Trains {
  trains: Train[] = [];
  private wanted = 0;
  constructor(
    readonly runs: Run[],
    private rand: () => number,
  ) {}

  setCount(n: number): void {
    this.wanted = this.runs.length ? n : 0;
  }

  private launch(): void {
    const run = Math.floor(this.rand() * this.runs.length);
    const dir = this.rand() < 0.5 ? 1 : -1;
    const len = this.runs[run].cum.at(-1)!;
    this.trains.push({ run, dir, pos: dir === 1 ? 0 : len, speed: 9 + this.rand() * 4, cars: 4 + Math.floor(this.rand() * 4), alpha: 1 });
  }

  step(dt: number): void {
    if (this.trains.length < this.wanted && this.rand() < dt * 0.15) this.launch();
    for (const t of this.trains) t.pos += t.speed * t.dir * dt;
    // A train is done once its last carriage has left the run.
    this.trains = this.trains.filter((t) => {
      const len = this.runs[t.run].cum.at(-1)!;
      const tail = t.cars * (CARRIAGE + GAP);
      return t.dir === 1 ? t.pos - tail < len : t.pos + tail > 0;
    });
  }

  /** Where each carriage is: along the run behind the front of the train. */
  carriages(): CarriageView[] {
    const out: CarriageView[] = [];
    for (const t of this.trains) {
      const run = this.runs[t.run];
      const len = run.cum.at(-1)!;
      for (let k = 0; k < t.cars; k++) {
        const s = t.pos - t.dir * (k * (CARRIAGE + GAP) + CARRIAGE / 2);
        if (s < 0 || s > len) continue;
        out.push({ ...at(run, s, t.dir), alpha: t.alpha });
      }
    }
    return out;
  }
}

function at(run: Run, s: number, dir: 1 | -1): { lng: number; lat: number; heading: number } {
  const { pts, cum } = run;
  let i = 1;
  while (i < cum.length - 1 && cum[i] < s) i++;
  const a = pts[i - 1];
  const b = pts[i];
  const t = (s - cum[i - 1]) / Math.max(0.01, cum[i] - cum[i - 1]);
  const heading = Math.atan2((b.lat - a.lat) * dir, (b.lng - a.lng) * dir * Math.cos((a.lat * Math.PI) / 180));
  return { lng: a.lng + (b.lng - a.lng) * t, lat: a.lat + (b.lat - a.lat) * t, heading };
}

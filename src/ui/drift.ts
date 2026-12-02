/**
 * The drift camera: with nothing to do, the camera picks someone out on the
 * street, follows them for a minute or so, then glides over to someone else
 * nearby. Take the camera (drag, turn or tilt) and it waits half a minute
 * before carrying on from wherever you left it; tap someone and it's yours
 * to follow for as long as you like.
 */
import type { Map as MlMap } from 'maplibre-gl';
import type { Person } from '../life/crowd.ts';
import type { Watchable, World } from '../world.ts';
import { DRIFT, viewAt, type Follower } from './follow.ts';

/** How long to stay with one person (seconds). */
export const HOLD: [number, number] = [45, 75];
/** How long to wait after you take the camera (seconds). */
export const PAUSE = 30;
/** How far to look for the next person: far enough to be a new scene, close enough to glide to. */
export const REACH = { near: 30, far: 200, wide: 400 };

/**
 * Who to watch next: someone in reach who isn't about to go inside, out in
 * the open where the camera can see them (not down a canyon of towers).
 * Walkers, pairs, dog walkers, kids and balloons are more fun to follow, and
 * nearer is better; a little chance keeps it from always being the same kind
 * of person.
 */
export function chooseSubject<P>(candidates: Watchable<P>[], rand: () => number, { near = REACH.near, far = REACH.far } = {}): P | null {
  const scored = candidates
    .filter((c) => !c.leaving && c.metres >= near && c.metres <= far)
    .map((c) => ({ c, w: (c.open ? 1 : 0.1) * (c.walking ? 2 : 1) * (c.together ? 1.5 : 1) * (c.extra ? 1.5 : 1) * (1 - (0.4 * c.metres) / far) }))
    .sort((a, b) => b.w - a.w)
    .slice(0, 6);
  if (!scored.length) return null;
  let r = rand() * scored.reduce((s, x) => s + x.w, 0);
  for (const x of scored) {
    r -= x.w;
    if (r <= 0) return x.c.person;
  }
  return scored[scored.length - 1].c.person;
}

export class Drift {
  on = false;
  /** When to move on from the current person (ms, performance clock). */
  private until = 0;
  private pausedUntil = 0;
  /** Nobody was around: when to look again. */
  private retryAt = 0;

  constructor(
    private follower: Follower,
    private world: World,
    private map: MlMap,
    private rand: () => number = Math.random,
  ) {}

  set(on: boolean): void {
    this.on = on;
    this.until = 0;
    this.pausedUntil = 0;
    this.retryAt = 0;
    if (!on && this.follower.auto) this.follower.follow(null);
  }

  /** You took the camera: wait a while before carrying on. */
  pause(now: number): void {
    this.pausedUntil = now + PAUSE * 1000;
  }

  /** Move on to someone else now. */
  next(): void {
    this.until = 0;
    this.retryAt = 0;
  }

  /** Each frame. Returns false when there's nobody to watch (so the caller can slowly turn the view instead). */
  frame(now: number): boolean {
    if (!this.on || now < this.pausedUntil) return true;
    const f = this.follower;
    // Someone you tapped: theirs for as long as you like.
    if (f.person && !f.auto) return true;
    // Out of sight behind buildings for a while: on to someone else.
    if (f.person && f.hiddenFor(now) > 4000) this.until = 0;
    if (f.person && now < this.until) return true;
    if (!f.person && now < this.retryAt) return false;
    const from = f.person ? this.world.whereIs(f.person) : null;
    const next = this.pick(from ?? this.map.getCenter(), f.person, !from);
    if (next) {
      f.follow(next, '', { auto: true, glide: true });
      this.until = now + (HOLD[0] + this.rand() * (HOLD[1] - HOLD[0])) * 1000;
      return true;
    }
    // Nobody else about: stay with this one a little longer, or look again in a moment.
    if (f.person) this.until = now + 10_000;
    else this.retryAt = now + 1500;
    return !!f.person;
  }

  private pick(at: { lng: number; lat: number }, except: Person | null, first: boolean): Person | null {
    // The first time, whoever's nearest the middle of the view will do.
    const near = first ? 0 : REACH.near;
    const view = viewAt(at.lat, DRIFT.zoom, DRIFT.pitch, this.map.getCanvas().clientHeight);
    for (const far of [REACH.far, REACH.wide]) {
      const p = chooseSubject(this.world.peopleNear(at.lng, at.lat, far, except, view), this.rand, { near, far });
      if (p) return p;
    }
    return null;
  }
}

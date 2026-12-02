/**
 * Following a townsperson: the camera glides after them, turning to look
 * where they're going, with a little caption of what they're up to. When
 * they go inside, it moves on to someone nearby (or, while drifting, leaves
 * it to the drift camera to choose).
 */
import type { Map as MlMap } from 'maplibre-gl';
import { caption } from '../life/captions.ts';
import type { Person } from '../life/crowd.ts';
import { metresPerPixel } from '../render.ts';
import { metres } from '../sim.ts';
import type { World } from '../world.ts';

const $ = (id: string) => document.getElementById(id)!;

/** Close enough to see faces, tilted enough to see the street ahead. */
const TAPPED = { zoom: 19.2, pitch: 48 };
export const DRIFT = { zoom: 19.5, pitch: 52 };

export interface FollowOptions {
  /** Chosen by the drift camera rather than tapped. */
  auto?: boolean;
  /** Glide over gently (seconds, by distance) rather than catch up at once. */
  glide?: boolean;
}

interface Glide {
  from: { lng: number; lat: number };
  zoom: number;
  pitch: number;
  /** Where the zoom settles. */
  toZoom: number;
  secs: number;
  /** How far the zoom dips halfway, for a gentle arc. */
  dip: number;
}

const smooth = (u: number) => u * u * (3 - 2 * u);

/**
 * Where the camera sits relative to the point it looks at (metres behind and
 * up), for a zoom and tilt. MapLibre's camera is 1.5 screen-heights from the
 * centre (its 36.87° field of view).
 */
export function viewAt(lat: number, zoom: number, pitch: number, screenHeight: number): { back: number; up: number } {
  const d = 1.5 * screenHeight * metresPerPixel(lat, zoom);
  const p = (pitch * Math.PI) / 180;
  return { back: d * Math.sin(p), up: d * Math.cos(p) };
}

/** Which ways round to try when a building is in the way (degrees from looking where they're going). */
const SWINGS = [35, -35, 70, -70, 110, -110, 150, -150, 180];

export class Follower {
  person: Person | null = null;
  /** The person was chosen by the drift camera. */
  auto = false;
  private since = 0;
  private glide: Glide | null = null;
  /** How far round from "where they're going" the camera looks, so a building isn't in the way. */
  private aim = 0;
  private checkAt = 0;
  /** Since when no way round could see them (0 = they can be seen). */
  private hiddenSince = 0;

  constructor(
    private map: MlMap,
    private world: World,
    private hour: () => number,
    private say: (text: string) => void,
    /** Called when you start following someone (to close any open panel). */
    private onStart: () => void,
    /** Whether the drift camera is on (it picks who's next when someone goes home). */
    private drifting: () => boolean = () => false,
  ) {}

  follow(p: Person | null, prefix = '', { auto = false, glide = false }: FollowOptions = {}): void {
    this.person = p;
    this.auto = !!p && auto;
    this.since = performance.now();
    this.glide = null;
    this.aim = 0;
    this.checkAt = 0;
    this.hiddenSince = 0;
    const at = p ? this.world.whereIs(p) : null;
    if (at && glide) {
      const c = this.map.getCenter();
      const zoom = this.map.getZoom();
      const away = metres(at, { lng: c.lng, lat: c.lat });
      const target = auto ? DRIFT : TAPPED;
      this.glide = {
        from: { lng: c.lng, lat: c.lat },
        zoom,
        pitch: this.map.getPitch(),
        // Your zoom stands if it's already close; otherwise in to the usual distance.
        toZoom: zoom >= target.zoom - 0.4 && zoom <= 20 ? zoom : target.zoom,
        secs: Math.min(6, Math.max(3, away / 30)),
        dip: Math.min(0.45, away / 300),
      };
    }
    document.body.classList.toggle('following', !!p);
    $('follow').hidden = !p;
    if (p) {
      // The drift camera moving on shouldn't close a panel you're using.
      if (!this.auto) this.onStart();
      this.render(prefix);
    }
  }

  /** How long (ms) they've been out of sight behind buildings whichever way the camera turns. */
  hiddenFor(now: number): number {
    return this.hiddenSince ? now - this.hiddenSince : 0;
  }

  /** The caption: what they're up to now. */
  render(prefix = ''): void {
    const p = this.person;
    if (!p) return;
    $('follow-dot').style.background = p.colour;
    const text = caption(this.world.doing(p), this.world.placeList, this.hour());
    $('follow-text').textContent = prefix ? `${prefix} ${text[0].toLowerCase()}${text.slice(1)}` : text;
  }

  /** Each frame: keep them in view. */
  frame(dt: number, now: number): void {
    const p = this.person;
    if (!p) return;
    const at = this.world.whereIs(p);
    const doing = this.world.doing(p);
    if (!at || (doing.leaving && p.alpha < 0.7)) {
      // Home. While drifting, the drift camera picks who's next.
      if (this.drifting()) return this.follow(null);
      const c = this.map.getCenter();
      const next = this.world.nearestPerson(c.lng, c.lat, p);
      this.follow(next, 'They went home. Now someone nearby:');
      if (!next) this.say('They went home.');
      return;
    }
    const c = this.map.getCenter();
    const target = this.auto ? DRIFT : TAPPED;
    // Look where they're going; once they stop, over their shoulder at what they're facing.
    // If a building between the camera and them is in the way, swing round until it isn't.
    let bearing = this.map.getBearing();
    const ahead = 90 - (at.heading * 180) / Math.PI;
    if (now >= this.checkAt) {
      this.checkAt = now + 400;
      const view = viewAt(at.lat, this.glide?.toZoom ?? this.map.getZoom(), this.map.getPitch(), this.map.getCanvas().clientHeight);
      const aim = [0, this.aim, ...SWINGS].find((o) => this.world.seen(at, ahead + o, view));
      if (aim === undefined) this.hiddenSince ||= now;
      else {
        this.aim = aim;
        this.hiddenSince = 0;
      }
    }
    const want = ahead + this.aim;
    const diff = ((want - bearing + 540) % 360) - 180;
    bearing += diff * (1 - Math.exp(-dt * (at.walking ? 0.7 : 0.5)));
    const t = (now - this.since) / 1000;
    const g = this.glide;
    if (g) {
      // Gliding over: ease out of the last place and into the new one, rising a little on the way.
      const u = Math.min(1, t / g.secs);
      const e = smooth(u);
      this.map.jumpTo({
        center: [g.from.lng + (at.lng - g.from.lng) * e, g.from.lat + (at.lat - g.from.lat) * e],
        bearing,
        zoom: g.zoom + (g.toZoom - g.zoom) * e - g.dip * Math.sin(Math.PI * u),
        pitch: g.pitch + (target.pitch - g.pitch) * e,
      });
      if (u >= 1) this.glide = null;
      return;
    }
    const k = 1 - Math.exp(-dt * 3);
    // Ease in close for the first couple of seconds; after that the zoom is yours.
    const easing = now - this.since < 2500;
    const zoom = this.map.getZoom();
    this.map.jumpTo({
      center: [c.lng + (at.lng - c.lng) * k, c.lat + (at.lat - c.lat) * k],
      bearing,
      ...(easing ? { zoom: zoom + (Math.max(target.zoom, Math.min(zoom, 20)) - zoom) * k, pitch: this.map.getPitch() + (target.pitch - this.map.getPitch()) * k } : {}),
    });
  }
}

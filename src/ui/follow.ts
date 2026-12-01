/**
 * Following a townsperson: the camera glides after them, turning to look
 * where they're going, with a little caption of what they're up to. When
 * they go inside, it moves on to someone nearby.
 */
import type { Map as MlMap } from 'maplibre-gl';
import { caption } from '../life/captions.ts';
import type { Person } from '../life/crowd.ts';
import type { World } from '../world.ts';

const $ = (id: string) => document.getElementById(id)!;

export class Follower {
  person: Person | null = null;
  private since = 0;

  constructor(
    private map: MlMap,
    private world: World,
    private hour: () => number,
    private say: (text: string) => void,
    /** Called when following starts (to close any open panel). */
    private onStart: () => void,
  ) {}

  follow(p: Person | null, prefix = ''): void {
    this.person = p;
    this.since = performance.now();
    document.body.classList.toggle('following', !!p);
    $('follow').hidden = !p;
    if (p) {
      this.onStart();
      this.render(prefix);
    }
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
      // Home: on to someone nearby.
      const c = this.map.getCenter();
      const next = this.world.nearestPerson(c.lng, c.lat, p);
      this.follow(next, 'They went home. Now someone nearby:');
      if (!next) this.say('They went home.');
      return;
    }
    const c = this.map.getCenter();
    const k = 1 - Math.exp(-dt * 3);
    // Look where they're going; once they stop, over their shoulder at what they're facing,
    // so they're never hidden behind the building in front of them.
    let bearing = this.map.getBearing();
    const want = 90 - (at.heading * 180) / Math.PI;
    const diff = ((want - bearing + 540) % 360) - 180;
    bearing += diff * (1 - Math.exp(-dt * (at.walking ? 0.7 : 0.5)));
    // Ease in close for the first couple of seconds; after that the zoom is yours.
    const easing = now - this.since < 2500;
    const zoom = this.map.getZoom();
    this.map.jumpTo({
      center: [c.lng + (at.lng - c.lng) * k, c.lat + (at.lat - c.lat) * k],
      bearing,
      ...(easing ? { zoom: zoom + (Math.max(19.2, Math.min(zoom, 20)) - zoom) * k, pitch: this.map.getPitch() + (48 - this.map.getPitch()) * k } : {}),
    });
  }
}

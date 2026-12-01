/**
 * Fireworks and confetti as glowing points: shells rise from launch sites
 * (over water, or from rooftops), burst into peonies, rings and golden
 * willows that drift down and fade. Confetti flutters down over a square.
 * Positions are in the layer's local metres (x east, y up, z south).
 */
import * as THREE from 'three';
import { glowTexture } from './models.ts';

const MAX = 9000;
const COLOURS = ['#ff8fab', '#ffd166', '#8fe3c8', '#9ad0ff', '#c9a7ff', '#ffffff', '#ffb38a'].map((c) => new THREE.Color(c));
const GOLD = new THREE.Color('#ffcf7a');
const CONFETTI = ['#ff6f91', '#ffd23f', '#5fd3a1', '#5fa8ff', '#b48cff', '#ffffff', '#ff9f5a'].map((c) => new THREE.Color(c));

const PETALS = ['#ffc2d1', '#ffffff', '#ffd6e0', '#fff0c2'].map((c) => new THREE.Color(c));

type Burst = 'peony' | 'ring' | 'willow';

interface Shell {
  x: number;
  y: number;
  z: number;
  vy: number;
  top: number;
  colour: THREE.Color;
  burst: Burst;
  /** Where its own (rising) spark is drawn. */
  slot: number;
}

export interface Site {
  x: number;
  z: number;
}

/** A burst this frame, so the sound can follow. */
export interface Bang {
  x: number;
  z: number;
  size: number;
}

class Particles {
  readonly points: THREE.Points;
  readonly pos = new Float32Array(MAX * 3);
  readonly vel = new Float32Array(MAX * 3);
  readonly col = new Float32Array(MAX * 3);
  readonly base = new Float32Array(MAX * 3);
  readonly life = new Float32Array(MAX);
  readonly span = new Float32Array(MAX);
  readonly drag = new Float32Array(MAX);
  readonly fall = new Float32Array(MAX);
  private next = 0;
  live = 0;

  constructor(material: THREE.PointsMaterial) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('color', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    this.points = new THREE.Points(g, material);
    this.points.frustumCulled = false;
    this.points.visible = false;
  }

  spawn(x: number, y: number, z: number, vx: number, vy: number, vz: number, c: THREE.Color, life: number, drag: number, fall: number): number {
    const i = this.next;
    this.next = (this.next + 1) % MAX;
    this.pos.set([x, y, z], i * 3);
    this.vel.set([vx, vy, vz], i * 3);
    this.base.set([c.r, c.g, c.b], i * 3);
    this.life[i] = life;
    this.span[i] = life;
    this.drag[i] = drag;
    this.fall[i] = fall;
    return i;
  }

  step(dt: number, flutter = 0, now = 0): void {
    let live = 0;
    for (let i = 0; i < MAX; i++) {
      if (this.life[i] <= 0) {
        if (this.col[i * 3] || this.col[i * 3 + 1] || this.col[i * 3 + 2]) this.col.fill(0, i * 3, i * 3 + 3);
        continue;
      }
      live++;
      this.life[i] -= dt;
      const k = Math.exp(-this.drag[i] * dt);
      const j = i * 3;
      this.vel[j] *= k;
      this.vel[j + 1] = this.vel[j + 1] * k - this.fall[i] * dt;
      this.vel[j + 2] *= k;
      const sway = flutter ? Math.sin(now * 3 + i) * flutter : 0;
      this.pos[j] += (this.vel[j] + sway) * dt;
      this.pos[j + 1] += this.vel[j + 1] * dt;
      this.pos[j + 2] += (this.vel[j + 2] + sway * 0.6) * dt;
      // Bright, then fading out (a little twinkle at the end).
      const t = Math.max(0, this.life[i] / this.span[i]);
      const f = flutter ? Math.min(1, t * 4) : t * t * (t < 0.3 ? 0.6 + 0.4 * Math.sin(i + now * 20) : 1);
      this.col[j] = this.base[j] * f;
      this.col[j + 1] = this.base[j + 1] * f;
      this.col[j + 2] = this.base[j + 2] * f;
      if (this.pos[j + 1] < 0) this.life[i] = 0;
    }
    this.live = live;
    this.points.visible = live > 0;
    if (live > 0) {
      this.points.geometry.attributes.position.needsUpdate = true;
      this.points.geometry.attributes.color.needsUpdate = true;
    }
  }
}

export class Fireworks {
  readonly group = new THREE.Group();
  private sparks: Particles;
  private confetti: Particles;
  private sparkMat = new THREE.PointsMaterial({ size: 6, sizeAttenuation: false, vertexColors: true, map: glowTexture, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  private confettiMat = new THREE.PointsMaterial({ size: 3, sizeAttenuation: false, vertexColors: true, depthWrite: false });
  private shells: Shell[] = [];
  private sites: Site[] = [];
  private square: Site = { x: 0, z: 0 };
  private due = 0;
  private bangs: Bang[] = [];

  constructor() {
    this.sparks = new Particles(this.sparkMat);
    this.confetti = new Particles(this.confettiMat);
    this.group.add(this.sparks.points, this.confetti.points);
  }

  /** Where shells go up from (and, for confetti, the square it falls on). */
  setSites(sites: Site[], square: Site = { x: 0, z: 0 }): void {
    this.sites = sites;
    this.square = square;
    this.shells = [];
  }

  /** Bursts since the last call. */
  takeBangs(): Bang[] {
    const out = this.bangs;
    this.bangs = [];
    return out;
  }

  get busy(): boolean {
    return this.shells.length > 0 || this.sparks.live > 0 || this.confetti.live > 0;
  }

  /**
   * Advance by dt seconds. `rate` is shells (or, for confetti, hundreds of
   * pieces) per second; 0 lets what's in the air finish. `pxPerMetre` sizes the points.
   */
  update(dt: number, kind: 'fireworks' | 'confetti' | null, rate: number, pxPerMetre: number, dpr: number): void {
    const now = performance.now() / 1000;
    this.sparkMat.size = Math.max(2.5, Math.min(22, 2.4 * pxPerMetre)) * dpr;
    this.confettiMat.size = Math.max(1.5, Math.min(7, 0.6 * pxPerMetre)) * dpr;
    if (kind === 'fireworks' && this.sites.length && rate > 0) {
      this.due += dt * rate;
      while (this.due >= 1) {
        this.due -= 1;
        this.launch();
      }
    }
    if (kind === 'confetti' && rate > 0) {
      for (let k = Math.floor(dt * rate * 100 + Math.random()); k > 0; k--) {
        const a = Math.random() * Math.PI * 2;
        const r = Math.sqrt(Math.random()) * 70;
        const c = CONFETTI[Math.floor(Math.random() * CONFETTI.length)];
        this.confetti.spawn(this.square.x + Math.cos(a) * r, 25 + Math.random() * 30, this.square.z + Math.sin(a) * r, 0, -1.2, 0, c, 14, 0.5, 0.15);
      }
    }
    // Rising shells, trailing sparks, then bursting at the top.
    this.shells = this.shells.filter((s) => {
      s.y += s.vy * dt;
      s.vy = Math.max(6, s.vy - 9 * dt);
      this.sparks.pos.set([s.x, s.y, s.z], s.slot * 3);
      this.sparks.life[s.slot] = 0.3;
      this.sparks.span[s.slot] = 0.3;
      if (Math.random() < dt * 25) this.sparks.spawn(s.x, s.y - 1, s.z, (Math.random() - 0.5) * 2, -2, (Math.random() - 0.5) * 2, GOLD, 0.5, 2, 3);
      if (s.y < s.top) return true;
      this.burst(s);
      return false;
    });
    this.sparks.step(dt, 0, now);
    this.confetti.step(dt, 0.8, now);
  }

  /** A little burst of golden sparkles at a spot (something new has grown). */
  sparkle(at: Site): void {
    for (let i = 0; i < 46; i++) {
      const a = Math.random() * Math.PI * 2;
      const v = 2 + Math.random() * 3;
      this.sparks.spawn(at.x, 1.5 + Math.random(), at.z, Math.cos(a) * v, 3 + Math.random() * 4, Math.sin(a) * v, i % 3 ? GOLD : PETALS[1], 1.6 + Math.random(), 1.2, 3);
    }
  }

  /** Petals drifting down over a spot (a wedding), for this frame. */
  petals(dt: number, at: Site | null): void {
    if (!at) return;
    for (let k = Math.floor(dt * 28 + Math.random()); k > 0; k--) {
      const a = Math.random() * Math.PI * 2;
      const r = Math.sqrt(Math.random()) * 7;
      const c = PETALS[Math.floor(Math.random() * PETALS.length)];
      this.confetti.spawn(at.x + Math.cos(a) * r, 7 + Math.random() * 4, at.z + Math.sin(a) * r, 0, -0.6, 0, c, 9, 0.6, 0.08);
    }
  }

  private launch(): void {
    const site = this.sites[Math.floor(Math.random() * this.sites.length)];
    const burst: Burst = Math.random() < 0.2 ? 'willow' : Math.random() < 0.25 ? 'ring' : 'peony';
    const x = site.x + (Math.random() - 0.5) * 40;
    const z = site.z + (Math.random() - 0.5) * 40;
    const slot = this.sparks.spawn(x, 0, z, 0, 0, 0, GOLD, 0.3, 0, 0);
    // Toy scale: bursts open a little above the rooftops, where the camera can see them.
    this.shells.push({ x, y: 2, z, vy: 34 + Math.random() * 8, top: 38 + Math.random() * 24, colour: burst === 'willow' ? GOLD : COLOURS[Math.floor(Math.random() * COLOURS.length)], burst, slot });
  }

  private burst(s: Shell): void {
    const n = s.burst === 'willow' ? 110 : 140;
    const speed = s.burst === 'willow' ? 24 : 30 + Math.random() * 8;
    // A random tilt for rings.
    const tilt = new THREE.Vector3(Math.random() - 0.5, 1, Math.random() - 0.5).normalize();
    const u = new THREE.Vector3(1, 0, 0).cross(tilt).normalize();
    const w = tilt.clone().cross(u);
    const second = Math.random() < 0.3 ? COLOURS[Math.floor(Math.random() * COLOURS.length)] : s.colour;
    for (let i = 0; i < n; i++) {
      let vx: number;
      let vy: number;
      let vz: number;
      if (s.burst === 'ring') {
        const a = (i / n) * Math.PI * 2;
        vx = (u.x * Math.cos(a) + w.x * Math.sin(a)) * speed;
        vy = (u.y * Math.cos(a) + w.y * Math.sin(a)) * speed;
        vz = (u.z * Math.cos(a) + w.z * Math.sin(a)) * speed;
      } else {
        // Even-ish directions on a sphere.
        const y = 1 - (2 * (i + 0.5)) / n;
        const r = Math.sqrt(1 - y * y);
        const a = i * 2.399963;
        const v = speed * (0.85 + Math.random() * 0.3);
        vx = Math.cos(a) * r * v;
        vy = y * v;
        vz = Math.sin(a) * r * v;
      }
      const willow = s.burst === 'willow';
      this.sparks.spawn(s.x, s.y, s.z, vx, vy, vz, i % 2 ? s.colour : second, willow ? 3.4 : 2.2 + Math.random() * 0.6, willow ? 1.6 : 1.4, willow ? 6 : 3);
    }
    this.bangs.push({ x: s.x, z: s.z, size: s.burst === 'willow' ? 0.8 : 1 });
  }
}

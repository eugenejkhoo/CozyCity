/**
 * The 3D layer: a three.js scene drawn inside MapLibre's own render pass,
 * sharing its depth buffer, so buildings hide whatever is behind them (no
 * more people on rooftops). Everything is instanced: one draw call per kind.
 *
 * Local coordinates are metres around an origin near the view centre
 * (x east, y up, z south), re-set when the view moves far, to keep precision.
 */
import * as maplibregl from 'maplibre-gl';
import type { CustomLayerInterface, CustomRenderMethodInput, Map as MlMap } from 'maplibre-gl';
import * as THREE from 'three';
import { bench, bird, boat, car, folk, lamp, lightMaterial, pool, toon, umbrella } from './models.ts';

export interface Placed {
  lng: number;
  lat: number;
  /** Radians, 0 = east, counter-clockwise (towards north). */
  heading: number;
  /** Metres to the left of the heading (negative: right). */
  lateral?: number;
  colour?: string;
  alpha?: number;
}

export interface FolkPlaced extends Placed {
  pose: 'walk' | 'stand' | 'sit' | 'dance' | 'peek';
  phase: number;
}

export interface BirdPlaced extends Placed {
  alt: number;
  flying: boolean;
  phase: number;
}

export interface Glow {
  lng: number;
  lat: number;
  radius: number;
  colour: string;
}

export interface Frame {
  cars: Placed[];
  parked: Placed[];
  folk: FolkPlaced[];
  birds: BirdPlaced[];
  boats: Placed[];
  lamps: { lng: number; lat: number }[];
  glows: Glow[];
  /** 0 day … 1 night. */
  dark: number;
  /** Raining: umbrellas up. */
  rain: boolean;
  /** Toy scales (multipliers on real size) for this zoom. */
  carScale: number;
  folkScale: number;
}

const MAX = { cars: 400, parked: 600, folk: 600, birds: 200, boats: 40, lamps: 600, glows: 120 };

function instanced(geometry: THREE.BufferGeometry, material: THREE.Material, max: number, colours = true): THREE.InstancedMesh {
  const m = new THREE.InstancedMesh(geometry, material, max);
  m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  if (colours) m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3);
  m.frustumCulled = false;
  m.count = 0;
  return m;
}

export class SceneLayer implements CustomLayerInterface {
  readonly id = 'life-3d';
  readonly type = 'custom' as const;
  readonly renderingMode = '3d' as const;

  private renderer!: THREE.WebGLRenderer;
  private camera = new THREE.Camera();
  private scene = new THREE.Scene();
  private origin = new maplibregl.MercatorCoordinate(0.5, 0.5, 0);
  private metre = 1;
  private base = new THREE.Matrix4();
  private hemi = new THREE.HemisphereLight('#ffffff', '#f2d9cc', 2.2);
  private sun = new THREE.DirectionalLight('#ffffff', 1.4);
  private glow = { value: 0 };

  private m = {} as Record<string, THREE.InstancedMesh>;
  private lampLights = { bulbs: new THREE.MeshBasicMaterial({ color: '#fff0b8', transparent: true, opacity: 0.4 }) };
  private pools = {
    car: lightMaterial('#ffe9a8'),
    lamp: lightMaterial('#ffd98a'),
    crowd: lightMaterial('#ffffff'),
  };
  private carLampMat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.5 });
  private lanternMat = new THREE.MeshBasicMaterial({ color: '#ffe3a1', transparent: true, opacity: 0.6 });

  // Scratch objects, reused every frame.
  private tm = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private v = new THREE.Vector3();
  private s = new THREE.Vector3();
  private c = new THREE.Color();
  private up = new THREE.Vector3(0, 1, 0);
  private xAxis = new THREE.Vector3(1, 0, 0);
  private tilt = new THREE.Quaternion();

  onAdd(map: MlMap, gl: WebGLRenderingContext | WebGL2RenderingContext): void {
    this.renderer = new THREE.WebGLRenderer({ canvas: map.getCanvas(), context: gl as WebGL2RenderingContext, antialias: true });
    this.renderer.autoClear = false;
    this.sun.position.set(0.6, 1, 0.4);
    this.scene.add(this.hemi, this.sun);

    const paint = toon();
    const glass = toon(undefined, '#e9f4ff');
    const m = this.m;
    m.carBody = instanced(car.body(), paint, MAX.cars + MAX.parked);
    m.carCabin = instanced(car.cabin(), glass, MAX.cars + MAX.parked, false);
    m.carLamps = instanced(car.lamps(), this.carLampMat, MAX.cars, false);
    m.carPools = instanced(pool(), this.pools.car, MAX.cars, false);
    m.folk = instanced(folk(), toon(this.glow), MAX.folk);
    m.umbrellas = instanced(umbrella(), toon(), MAX.folk);
    m.benches = instanced(bench(), toon(undefined, '#e2bf9a'), MAX.folk, false);
    m.birds = instanced(bird.body(), toon(), MAX.birds);
    m.wings = instanced(bird.wings(), toon(), MAX.birds);
    m.boatHull = instanced(boat.hull(), toon(), MAX.boats);
    m.boatCabin = instanced(boat.cabin(), toon(undefined, '#fffaf3'), MAX.boats, false);
    m.lanterns = instanced(boat.lantern(), this.lanternMat, MAX.boats, false);
    m.lampPosts = instanced(lamp.post(), toon(undefined, '#b9aed6'), MAX.lamps, false);
    m.lampBulbs = instanced(lamp.bulb(), this.lampLights.bulbs, MAX.lamps, false);
    m.lampPools = instanced(pool(), this.pools.lamp, MAX.lamps, false);
    m.crowdGlows = instanced(pool(), this.pools.crowd, MAX.glows);
    for (const mesh of Object.values(m)) this.scene.add(mesh);
  }

  /** Re-anchor local coordinates near the view centre. */
  setOrigin(lng: number, lat: number): void {
    this.origin = maplibregl.MercatorCoordinate.fromLngLat([lng, lat], 0);
    this.metre = this.origin.meterInMercatorCoordinateUnits();
    this.base
      .makeTranslation(this.origin.x, this.origin.y, this.origin.z)
      .scale(new THREE.Vector3(this.metre, -this.metre, this.metre))
      .multiply(new THREE.Matrix4().makeRotationX(Math.PI / 2));
  }

  /** Lng/lat to local metres: x east, z south (web-mercator maths inlined: this runs ~2,000×/frame). */
  private local(lng: number, lat: number): { x: number; z: number } {
    const mx = (180 + lng) / 360;
    const my = (180 - (180 / Math.PI) * Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360))) / 360;
    return { x: (mx - this.origin.x) / this.metre, z: (my - this.origin.y) / this.metre };
  }

  /** Place an instance: position, heading (yaw), uniform scale, optional extra lift/tilt/stretch. */
  private put(
    mesh: THREE.InstancedMesh,
    i: number,
    p: Placed,
    scale: number,
    extra: { y?: number; roll?: number; sy?: number; sz?: number; dx?: number; ls?: number } = {},
  ): void {
    const { x, z } = this.local(p.lng, p.lat);
    // Lateral offset to the left of travel (heading measured from east, counter-clockwise),
    // widened for toy-sized cars unless the caller already chose the final offset (`ls`).
    const lat = (p.lateral ?? 0) * (extra.ls ?? Math.min(scale, 2));
    const ex = -Math.sin(p.heading) * lat + Math.cos(p.heading) * (extra.dx ?? 0);
    const en = Math.cos(p.heading) * lat + Math.sin(p.heading) * (extra.dx ?? 0);
    this.v.set(x + ex, extra.y ?? 0, z - en);
    this.q.setFromAxisAngle(this.up, p.heading);
    if (extra.roll) this.q.multiply(this.tilt.setFromAxisAngle(this.xAxis, extra.roll));
    const fade = p.alpha ?? 1;
    this.s.set(scale * fade, scale * (extra.sy ?? 1) * fade, scale * (extra.sz ?? 1) * fade);
    mesh.setMatrixAt(i, this.tm.compose(this.v, this.q, this.s));
    if (mesh.instanceColor && p.colour) mesh.setColorAt(i, this.c.set(p.colour));
  }

  private finish(mesh: THREE.InstancedMesh, count: number): void {
    mesh.count = count;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }

  /** Write this frame's positions into the instanced meshes. */
  update(f: Frame): void {
    if (!this.renderer) return;
    const m = this.m;
    const night = Math.max(0, (f.dark - 0.4) / 0.6);

    // Light: bright soft day, warm low dusk, cool lavender night.
    this.hemi.color.set(f.dark < 0.5 ? '#ffffff' : '#cfc8ff');
    this.hemi.groundColor.set(f.dark < 0.5 ? '#f2d9cc' : '#3a3560');
    this.hemi.intensity = 2.3 - f.dark * 1.3;
    this.sun.intensity = 1.5 * (1 - f.dark);
    this.sun.color.set(f.dark > 0.2 ? '#ffd2b0' : '#ffffff');
    // Townsfolk glow softly after dark, like little night lights.
    this.glow.value = 0.75 * night;
    this.carLampMat.opacity = 0.25 + 0.75 * night;
    this.pools.car.opacity = 0.55 * night;
    this.pools.lamp.opacity = 0.7 * night;
    this.lampLights.bulbs.opacity = 0.25 + 0.75 * night;
    this.lanternMat.opacity = 0.4 + 0.6 * night;
    this.pools.crowd.opacity = 0.35 + 0.35 * night;

    // Cars: moving ones first, then parked ones share the body and cabin meshes.
    const all = [...f.cars.slice(0, MAX.cars), ...f.parked.slice(0, MAX.parked)];
    all.forEach((c, i) => {
      this.put(m.carBody, i, c, f.carScale);
      this.put(m.carCabin, i, c, f.carScale);
    });
    this.finish(m.carBody, all.length);
    this.finish(m.carCabin, all.length);
    const moving = Math.min(f.cars.length, MAX.cars);
    for (let i = 0; i < moving; i++) {
      this.put(m.carLamps, i, f.cars[i], f.carScale);
      // The headlight pool reaches out in front of the car.
      this.put(m.carPools, i, f.cars[i], f.carScale * 2.4, { dx: 4.5 * f.carScale, sz: 0.6 });
    }
    this.finish(m.carLamps, moving);
    this.finish(m.carPools, night > 0.05 ? moving : 0);

    // Townsfolk, with benches under sitters and umbrellas over walkers in the rain.
    let benches = 0;
    let umbrellas = 0;
    const folkN = Math.min(f.folk.length, MAX.folk);
    for (let i = 0; i < folkN; i++) {
      const p = f.folk[i];
      const s = f.folkScale;
      let y = 0;
      let roll = 0;
      let sy = 1;
      let heading = p.heading;
      if (p.pose === 'walk') {
        y = Math.abs(Math.sin(p.phase)) * 0.12 * s;
        roll = Math.sin(p.phase) * 0.08;
      } else if (p.pose === 'dance') {
        y = Math.abs(Math.sin(p.phase)) * 0.35 * s;
        heading += Math.sin(p.phase * 0.5) * 0.6;
        sy = 1 + Math.sin(p.phase * 2) * 0.06;
      } else if (p.pose === 'sit') {
        y = 0.28 * s;
        sy = 0.78;
      } else if (p.pose === 'peek') {
        roll = 0.32;
      } else {
        roll = Math.sin(p.phase * 0.25) * 0.04;
      }
      const placed = { ...p, heading };
      // The crowd already chose pavement offsets clear of buildings: don't widen them again.
      this.put(m.folk, i, placed, s, { y, roll, sy, ls: 1 });
      if (p.pose === 'sit') this.put(m.benches, benches++, { ...placed, heading: heading + Math.PI / 2 }, s, { y: 0, ls: 1 });
      if (f.rain && p.pose !== 'dance') this.put(m.umbrellas, umbrellas++, { ...placed, colour: p.colour }, s, { y, roll: roll * 0.5, ls: 1 });
    }
    this.finish(m.folk, folkN);
    this.finish(m.benches, benches);
    this.finish(m.umbrellas, umbrellas);

    // Birds: bodies always, wings only while flying (flapping).
    let wings = 0;
    const birdN = Math.min(f.birds.length, MAX.birds);
    for (let i = 0; i < birdN; i++) {
      const b = f.birds[i];
      const s = f.folkScale * 1.3;
      const peck = b.flying ? 0 : Math.max(0, Math.sin(b.phase)) * 0.4;
      this.put(m.birds, i, b, s, { y: b.alt, roll: 0, sy: 1 - peck * 0.15 });
      if (b.flying) this.put(m.wings, wings++, b, s, { y: b.alt, sz: 0.35 + Math.abs(Math.sin(b.phase)) * 0.9 });
    }
    this.finish(m.birds, birdN);
    this.finish(m.wings, wings);

    const boatN = Math.min(f.boats.length, MAX.boats);
    for (let i = 0; i < boatN; i++) {
      const b = f.boats[i];
      const bob = { y: Math.sin(performance.now() / 900 + i) * 0.12 };
      this.put(m.boatHull, i, b, f.carScale * 0.9, bob);
      this.put(m.boatCabin, i, b, f.carScale * 0.9, bob);
      this.put(m.lanterns, i, b, f.carScale * 0.9, bob);
    }
    this.finish(m.boatHull, boatN);
    this.finish(m.boatCabin, boatN);
    this.finish(m.lanterns, boatN);

    const lampN = Math.min(f.lamps.length, MAX.lamps);
    const lampScale = Math.max(1, f.carScale * 0.7);
    for (let i = 0; i < lampN; i++) {
      const l = { ...f.lamps[i], heading: 0 };
      this.put(m.lampPosts, i, l, lampScale);
      this.put(m.lampBulbs, i, l, lampScale);
      this.put(m.lampPools, i, l, 7 * lampScale);
    }
    this.finish(m.lampPosts, lampN);
    this.finish(m.lampBulbs, night > 0.02 ? lampN : 0);
    this.finish(m.lampPools, night > 0.02 ? lampN : 0);

    const glowN = Math.min(f.glows.length, MAX.glows);
    for (let i = 0; i < glowN; i++) {
      const g = f.glows[i];
      this.put(m.crowdGlows, i, { lng: g.lng, lat: g.lat, heading: 0, colour: g.colour }, g.radius);
    }
    this.finish(m.crowdGlows, glowN);
  }

  render(_gl: WebGLRenderingContext | WebGL2RenderingContext, args: CustomRenderMethodInput): void {
    // mainMatrix takes web-mercator 0…1 coordinates, which is what `base` produces.
    this.camera.projectionMatrix.fromArray(args.defaultProjectionData.mainMatrix as unknown as number[]).multiply(this.base);
    this.camera.projectionMatrixInverse.copy(this.camera.projectionMatrix).invert();
    this.renderer.resetState();
    this.renderer.render(this.scene, this.camera);
  }
}

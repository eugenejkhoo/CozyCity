/**
 * The 3D layer: a three.js scene drawn inside MapLibre's own render pass,
 * sharing its depth buffer, so buildings hide whatever is behind them.
 * Everything is instanced: one draw call per kind of thing.
 *
 * Local coordinates are metres around the neighbourhood's centre (x east,
 * y up, z south), set once per neighbourhood.
 */
import * as maplibregl from 'maplibre-gl';
import type { CustomLayerInterface, CustomRenderMethodInput, Map as MlMap } from 'maplibre-gl';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { BoatStyle, Theme } from '../culture/themes.ts';
import { HUMAN_SCALE, type Prop, type PropModel } from '../culture/props.ts';
import type { BridgeSpec, LandmarkSpec } from '../culture/landmarks.ts';
import { pointAt } from '../culture/landmarks.ts';
import { bridgeTower, chain, landmarkGeometry } from './landmarks.ts';
import { STRIPE } from '../culture/crossings.ts';
import { MATERIALS, MODEL } from '../look.ts';
import { mix } from '../palette.ts';
import { Mode, outfitFor, People, type Outfit } from './people.ts';
import { Fireworks } from './fireworks.ts';
import { PetRenderer } from './pets.ts';
import type { PetView } from '../life/pets.ts';
import type { KiteView, MomentProp } from '../life/moments.ts';
import { buildBuildings, nightUniforms, setLitShares, type BuildingSpec, type BuiltMeshes } from './buildings.ts';
import {
  acUnit,
  rooftopGarden,
  balloon,
  bench,
  bird,
  boat,
  boatEyes,
  bulb,
  cafe,
  car,
  carriage,
  cart,
  dog,
  folk,
  hawker,
  lamp,
  lantern,
  lightMaterial,
  palm,
  parasol,
  pool,
  toon,
  towel,
  tree,
  umbrella,
  vending,
  waterTower,
  bouquet,
  guitar,
  kite,
  tipHat,
} from './models.ts';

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
  pose: 'walk' | 'stand' | 'sit' | 'dance' | 'peek' | 'taichi';
  phase: number;
  kid?: boolean;
  dog?: string | null;
  balloon?: string | null;
  /** Sitting on a bench (not on a towel or a hawker stool). */
  bench?: boolean;
  /** Steady 0 … 1 per person: what they look like (People v2). */
  look?: number;
}

export interface BirdPlaced extends Placed {
  alt: number;
  flying: boolean;
  phase: number;
}

export interface BoatPlaced extends Placed {
  roof: string;
}

export interface Glow {
  lng: number;
  lat: number;
  radius: number;
  colour: string;
}

export interface Frame {
  cars: Placed[];
  scooters: Placed[];
  parked: Placed[];
  folk: FolkPlaced[];
  birds: BirdPlaced[];
  boats: BoatPlaced[];
  carriages: Placed[];
  lamps: { lng: number; lat: number }[];
  glows: Glow[];
  /** 0 day … 1 night. */
  dark: number;
  /** Raining: umbrellas up. */
  rain: boolean;
  /** Beach things out (0 … 1 of them). */
  beach: number;
  /** Toy scales (multipliers on real size) for this zoom. */
  carScale: number;
  folkScale: number;
  /** Where the camera is looking (shadows are drawn around it). */
  centre?: { lng: number; lat: number };
  /** The sun, in degrees: altitude above the horizon and azimuth clockwise from north. */
  sun?: { altitude: number; azimuth: number };
  /** The neighbourhood's cats and dogs. */
  pets?: PetView[];
  /** Rare moments: what people hold or set down, and kites. */
  momentProps?: MomentProp[];
  kites?: KiteView[];
}

type Extra = { y?: number; roll?: number; sx?: number; sy?: number; sz?: number; dx?: number; dz?: number; ls?: number };

const MAX = { cars: 400, scooters: 150, parked: 600, folk: 1300, birds: 240, boats: 40, lamps: 1600, glows: 120, carriages: 80, dogs: 300, balloons: 250 };

/** Boat proportions by city: hull, cabin and roof stretch (x, y, z) from one toy boat. */
const BOATS: Record<BoatStyle, { hull: [number, number, number]; cabin: [number, number, number]; roof: [number, number, number]; size: number }> = {
  bumboat: { hull: [1, 1, 1], cabin: [1.4, 0.9, 1.25], roof: [1.4, 1, 1.1], size: 1 },
  ferry: { hull: [3, 1.4, 1.6], cabin: [3.2, 1.6, 1.3], roof: [3.2, 1, 1.35], size: 1 },
  yakatabune: { hull: [2.4, 0.9, 1.3], cabin: [3.2, 1, 1.25], roof: [3, 1, 1.25], size: 1 },
  cruise: { hull: [3.6, 1.7, 1.9], cabin: [4, 1.8, 1.6], roof: [4, 1, 1.6], size: 1 },
  'water-taxi': { hull: [1.8, 1.1, 1.2], cabin: [1.6, 1.1, 1.1], roof: [1.6, 1, 1.15], size: 1 },
};

function mergeAll(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  return mergeGeometries(parts)!;
}

function instanced(geometry: THREE.BufferGeometry, material: THREE.Material, max: number, colours = true): THREE.InstancedMesh {
  const m = new THREE.InstancedMesh(geometry, material, Math.max(1, max));
  m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  if (colours) m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(Math.max(1, max) * 3), 3);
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
  /** New Year's Eve fireworks and confetti. */
  readonly fireworks = new Fireworks();
  private petRenderer: PetRenderer | null = null;
  private momentMeshes: Record<MomentProp['model'], THREE.InstancedMesh> | null = null;
  private kiteMesh: THREE.InstancedMesh | null = null;
  private kiteStrings: THREE.LineSegments | null = null;
  private metre = 1;
  private base = new THREE.Matrix4();
  private hemi = new THREE.HemisphereLight('#ffffff', '#f2d9cc', 2.2);
  private sun = new THREE.DirectionalLight('#ffffff', 1.4);
  /** Shared glow levels: townsfolk, lanterns and lit windows on boats and trains. */
  private glow = { value: 0 };
  private lanternGlow = { value: 0 };
  private cabinGlow = { value: 0 };
  private treeGlow = { value: 0 };
  /** Trees in festive lights: their canopies swap to the light colour after dark. */
  private litTrees: { mesh: THREE.InstancedMesh; day: string[]; night: string[] }[] = [];
  private litAtNight = false;

  private m = {} as Record<string, THREE.InstancedMesh>;
  /** The model look's townsfolk (People v2), and everyone's outfit once worked out. */
  private people: People | null = null;
  private outfits = new Map<string, Outfit>();
  private sky = new THREE.Color();
  /** Static props, rebuilt per neighbourhood: mesh, how many are always shown, how many beach extras. */
  private props: { mesh: THREE.InstancedMesh; fixed: number; beach: number; list: Prop[]; human: boolean; flat: boolean; scale: (p: Prop) => number }[] = [];
  /** Current toy scale of human-sized props (they grow with the townsfolk when zoomed out). */
  private propK = 1;
  /** Signs that are screens, and their mesh: their colours change every so often. */
  private screens: { mesh: THREE.InstancedMesh; index: number[] } | null = null;
  private signPools: THREE.InstancedMesh | null = null;
  private sinceScreens = 0;
  private landmarks = new THREE.Group();
  private animals: { mesh: THREE.Mesh; heading: number; phase: number }[] = [];
  private landmarkGlow = { value: 0 };
  private buildings = new THREE.Group();
  private built: BuiltMeshes | null = null;
  private theme: Theme | null = null;
  private lampLights = { bulbs: new THREE.MeshBasicMaterial({ color: '#fff0b8', transparent: true, opacity: 0.4 }) };
  private pools = {
    car: lightMaterial('#ffe9a8'),
    lamp: lightMaterial('#ffd98a'),
    crowd: lightMaterial('#ffffff'),
    store: lightMaterial('#eaf6ff'),
  };
  /** The model look: a real sun with shadows, caught on the ground by an invisible sheet. */
  private shadows = MODEL;
  private catcher: THREE.Mesh<THREE.PlaneGeometry, THREE.ShadowMaterial> | null = null;
  private sunDir = new THREE.Vector3(0.55, 0.75, 0.35).normalize();
  /** Sees nothing: rendering with it only brings the shadow map up to date. */
  private shadowPass = new THREE.Camera();
  private carLampMat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.5 });
  private lanternMat = new THREE.MeshBasicMaterial({ color: '#ffe3a1', transparent: true, opacity: 0.6 });
  private panelMat = new THREE.MeshBasicMaterial({ color: '#eef7ff' });
  private windowMat = new THREE.MeshBasicMaterial({ color: '#cfe6ff' });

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
    this.scene.add(this.fireworks.group);
    this.petRenderer = new PetRenderer(this.glow);
    this.scene.add(this.petRenderer.group);
    const propMat = toon(this.glow, '#ffffff', true);
    this.momentMeshes = { guitar: instanced(guitar(), propMat, 8, false), hat: instanced(tipHat(), propMat, 8, false), bouquet: instanced(bouquet(), propMat, 8, false) };
    this.kiteMesh = instanced(kite(), toon(this.glow, '#ffffff', true), 8);
    this.kiteStrings = new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(8 * 6), 3).setUsage(THREE.DynamicDrawUsage)), new THREE.LineBasicMaterial({ color: '#f4f0ff', transparent: true, opacity: 0.85 }));
    this.kiteStrings.frustumCulled = false;
    for (const mesh of Object.values(this.momentMeshes)) this.scene.add(mesh);
    this.scene.add(this.kiteMesh, this.kiteStrings);

    const paint = toon();
    const glass = toon(undefined, '#e9f4ff', false, true);
    const m = this.m;
    m.carBody = instanced(car.body(), paint, MAX.cars + MAX.parked);
    m.carCabin = instanced(car.cabin(), glass, MAX.cars + MAX.parked, false);
    m.carLamps = instanced(car.lamps(), this.carLampMat, MAX.cars, false);
    m.carPools = instanced(pool(), this.pools.car, MAX.cars, false);
    // Scooters: a little rounded body; the rider is one of the townsfolk.
    m.scooters = instanced(car.body().scale(0.38, 0.55, 0.32), paint, MAX.scooters);
    m.folk = instanced(folk(), toon(this.glow, '#ffffff', true), MODEL ? 1 : MAX.folk + MAX.scooters);
    if (MODEL) {
      this.people = new People(this.glow, MAX.folk);
      this.scene.add(this.people.group);
    }
    m.dogs = instanced(dog(), toon(undefined, '#ffffff', true), MAX.dogs);
    m.balloons = instanced(balloon(), toon(this.lanternGlow, '#ffffff', true), MAX.balloons);
    m.umbrellas = instanced(umbrella(), toon(), MAX.folk);
    m.benches = instanced(bench(), toon(undefined, '#e2bf9a'), MAX.folk, false);
    m.birds = instanced(bird.body(), toon(), MAX.birds);
    m.wings = instanced(bird.wings(), toon(), MAX.birds);
    m.boatHull = instanced(boat.hull(), toon(), MAX.boats);
    m.boatCabin = instanced(boat.cabin(), toon(this.cabinGlow, '#fffaf3'), MAX.boats, false);
    m.boatRoof = instanced(boat.hull().scale(0.55, 0.14, 0.92).translate(-0.3, 1.82, 0), toon(), MAX.boats);
    m.boatEyes = instanced(boatEyes(), new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }), MAX.boats, false);
    m.lanterns = instanced(boat.lantern(), this.lanternMat, MAX.boats, false);
    m.trainBody = instanced(carriage.body(), toon(), MAX.carriages);
    m.trainStripe = instanced(carriage.stripe(), toon(), MAX.carriages);
    m.trainWindows = instanced(carriage.windows(), this.windowMat, MAX.carriages, false);
    m.lampPosts = instanced(lamp.post(), toon(undefined, '#b9aed6'), MAX.lamps, false);
    m.lampBulbs = instanced(lamp.bulb(), this.lampLights.bulbs, MAX.lamps, false);
    m.lampPools = instanced(pool(), this.pools.lamp, MAX.lamps, false);
    m.crowdGlows = instanced(pool(), this.pools.crowd, MAX.glows);
    for (const mesh of Object.values(m)) this.scene.add(mesh);
    this.scene.add(this.landmarks);
    this.scene.add(this.buildings);
    if (MODEL) this.setupShadows();
  }

  /** One sun, its shadow following the camera, and a sheet on the ground that shows only shadow. */
  private setupShadows(): void {
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    // The shadow map is drawn in a pass of its own (see render), not by the main one.
    this.renderer.shadowMap.autoUpdate = false;
    this.shadowPass.layers.set(31);
    const sun = this.sun;
    sun.layers.enableAll();
    // Its own layers, so the shadow pass sees the town even though the pass camera sees nothing.
    sun.shadow.camera.layers.enableAll();
    sun.shadow.radius = 2;
    sun.castShadow = true;
    // Sharper on desktops; phones keep memory and battery.
    const size = matchMedia('(pointer: coarse)').matches ? 2048 : 4096;
    sun.shadow.mapSize.set(size, size);
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.35;
    sun.shadow.camera.near = 1;
    sun.shadow.camera.far = 1600;
    this.scene.add(sun.target);
    this.catcher = new THREE.Mesh(new THREE.PlaneGeometry(4000, 4000).rotateX(-Math.PI / 2), new THREE.ShadowMaterial({ color: '#5b4232', opacity: 0.24, depthWrite: false }));
    this.catcher.position.y = 0.04;
    this.catcher.receiveShadow = true;
    this.catcher.renderOrder = -1;
    this.catcher.frustumCulled = false;
    this.scene.add(this.catcher);
    this.castShadows(this.scene);
  }

  /** Everything solid casts and catches shadows; lights, glows and glass don't. */
  private castShadows(root: THREE.Object3D): void {
    if (!MODEL) return;
    root.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh || mesh === this.catcher) return;
      const solid = (mesh.material as THREE.Material).type === 'MeshToonMaterial';
      mesh.castShadow = solid;
      mesh.receiveShadow = solid;
    });
  }

  /** Turn shadows off (slow machines) or back on. */
  setShadows(on: boolean): void {
    this.shadows = MODEL && on;
  }

  /** The neighbourhood's buildings, once (walls with facades, shopfronts, roofs). */
  setBuildings(specs: BuildingSpec[]): void {
    for (const m of this.built?.meshes ?? []) {
      this.buildings.remove(m);
      m.geometry.dispose();
      (m.material as THREE.Material).dispose();
    }
    const materials = MODEL && this.theme ? MATERIALS[this.theme.id] : undefined;
    this.built = buildBuildings(specs, (lng, lat) => this.local(lng, lat), materials);
    for (const m of this.built.meshes) this.buildings.add(m);
    this.castShadows(this.buildings);
  }

  /** How many windows are lit in each building (0 … 1), by building index. */
  setWindowShares(shares: ArrayLike<number>): void {
    if (this.built) setLitShares(this.built, shares);
  }

  /** Anchor local coordinates at the neighbourhood's centre. */
  setOrigin(lng: number, lat: number): void {
    this.origin = maplibregl.MercatorCoordinate.fromLngLat([lng, lat], 0);
    this.metre = this.origin.meterInMercatorCoordinateUnits();
    this.base
      .makeTranslation(this.origin.x, this.origin.y, this.origin.z)
      .scale(new THREE.Vector3(this.metre, -this.metre, this.metre))
      .multiply(new THREE.Matrix4().makeRotationX(Math.PI / 2));
  }

  /** Where fireworks go up from (local to the neighbourhood), and the square confetti falls on. */
  setShowSites(sites: { lng: number; lat: number }[], square: { lng: number; lat: number }): void {
    this.fireworks.setSites(
      sites.map((s) => this.local(s.lng, s.lat)),
      this.local(square.lng, square.lat),
    );
  }

  /** A map position in local metres. */
  localOf(lng: number, lat: number): { x: number; z: number } {
    return this.local(lng, lat);
  }

  /** Local metres back to a map position. */
  toLngLat(x: number, z: number): { lng: number; lat: number } {
    const p = new maplibregl.MercatorCoordinate(this.origin.x + x * this.metre, this.origin.y + z * this.metre, 0).toLngLat();
    return { lng: p.lng, lat: p.lat };
  }

  setTheme(theme: Theme): void {
    this.theme = theme;
    this.outfits.clear();
  }

  /** Someone's outfit (worked out once, then remembered). */
  private outfit(p: { look?: number; colour?: string; kid?: boolean }, rider = false): Outfit {
    const colour = p.colour ?? '#ffb86b';
    const key = `${p.look ?? colour}|${p.kid ? 1 : 0}|${rider ? 1 : 0}`;
    let o = this.outfits.get(key);
    if (!o) {
      // Without a seed (rare moments), the colour stands in for one.
      const seed = p.look ?? parseInt(colour.slice(1), 16) / 0xffffff;
      o = outfitFor(seed, colour, !!p.kid, this.theme?.id ?? 'newyork', rider);
      if (this.outfits.size > 6000) this.outfits.clear();
      this.outfits.set(key, o);
    }
    return o;
  }

  /** Lay out the neighbourhood's props (trees, lanterns, tables…), once. */
  setProps(props: Prop[]): void {
    if (!this.renderer) return;
    for (const p of this.props) {
      this.scene.remove(p.mesh);
      p.mesh.dispose();
    }
    this.props = [];
    this.litTrees = [];
    this.litAtNight = false;
    if (MODEL && this.theme) {
      // Flocked trees in the city's soft greens (seasons still show through), and no air-con boxes.
      const flock = MATERIALS[this.theme.id].trees;
      props = props
        .filter((p) => p.model !== 'acunit')
        .map((p, i) => (p.model === 'tree' || p.model === 'palm' ? { ...p, colour: mix(p.colour, flock[i % flock.length], 0.6) } : p));
    }
    const byModel = new Map<PropModel, Prop[]>();
    for (const p of props) {
      const list = byModel.get(p.model);
      if (list) list.push(p);
      else byModel.set(p.model, [p]);
    }
    const add = (list: Prop[], geometry: THREE.BufferGeometry, material: THREE.Material, colours = true, scale = (p: Prop) => p.scale ?? 1, flat = false) => {
      // Beach things last, so showing "some of them" is just a count.
      const sorted = [...list.filter((p) => !p.group), ...list.filter((p) => p.group)];
      const mesh = instanced(geometry, material, sorted.length, colours);
      const human = HUMAN_SCALE.has(sorted[0].model);
      const entry = { mesh, fixed: sorted.filter((p) => !p.group).length, beach: 0, list: sorted, human: human && !flat, flat, scale };
      entry.beach = sorted.length - entry.fixed;
      this.props.push(entry);
      this.placeProps(entry, human ? this.propK : 1);
      this.finish(mesh, entry.fixed);
      this.scene.add(mesh);
      return mesh;
    };
    const pick = (k: PropModel) => byModel.get(k) ?? [];
    const lanternMaterial = toon(this.lanternGlow, '#ffffff', true);
    const trees = (list: Prop[], trunk: THREE.BufferGeometry, canopy: THREE.BufferGeometry) => {
      if (!list.length) return;
      add(list, trunk, toon(undefined, '#ffffff', true), false);
      const plain = list.filter((p) => !p.lights);
      const lit = list.filter((p) => p.lights);
      if (plain.length) add(plain, canopy, toon(undefined, '#ffffff', false, true));
      if (lit.length) {
        add(lit, canopy.clone(), toon(this.treeGlow, '#ffffff', false, true));
        const night = lit.map((p) => (MODEL ? mix(p.colour, p.lights!, 0.5) : p.lights!));
        this.litTrees.push({ mesh: this.props.at(-1)!.mesh, day: lit.map((p) => p.colour), night });
      }
    };
    trees(pick('tree'), tree.trunk(), tree.canopy());
    trees(pick('palm'), palm.trunk(), palm.leaves());
    if (pick('lantern').length) add(pick('lantern'), lantern(), lanternMaterial);
    if (pick('bulb').length) add(pick('bulb'), bulb(), toon(this.lanternGlow));
    if (pick('vending').length) {
      add(pick('vending'), vending.body(), toon());
      add(pick('vending'), vending.panel(), this.panelMat, false);
    }
    if (pick('storeglow').length) add(pick('storeglow'), pool(), this.pools.store, false);
    if (pick('hawker').length) add(pick('hawker'), hawker(), toon(undefined, '#ffffff', true));
    if (pick('cafe').length) add(pick('cafe'), cafe(), toon(undefined, '#ffffff', true));
    if (pick('watertower').length) add(pick('watertower'), waterTower(), toon(undefined, '#ffffff', true, true));
    if (pick('cart').length) add(pick('cart'), cart(), toon(undefined, '#ffffff', true));
    if (pick('parasol').length) add(pick('parasol'), parasol(), toon(undefined, '#ffffff', true));
    if (pick('towel').length) add(pick('towel'), towel(), toon());
    if (pick('string').length) add(pick('string'), new THREE.CylinderGeometry(0.05, 0.05, 1, 4).rotateZ(Math.PI / 2), toon());
    if (pick('acunit').length) add(pick('acunit'), acUnit(), toon(undefined, '#ffffff', true, true));
    if (pick('garden').length) add(pick('garden'), rooftopGarden(), toon(undefined, '#ffffff', true, true));
    if (pick('zebra').length) add(pick('zebra'), new THREE.PlaneGeometry(1, STRIPE.width).rotateX(-Math.PI / 2), toon(), false);
    this.screens = null;
    this.signPools = null;
    const signs = pick('sign');
    if (signs.length) {
      const mesh = add(signs, new THREE.BoxGeometry(1, 1, 0.3).translate(0, 0.5, 0), new THREE.MeshBasicMaterial());
      const sorted = this.props.at(-1)!.list;
      this.screens = { mesh, index: sorted.map((p, i) => (p.screen ? i : -1)).filter((i) => i >= 0) };
      // Coloured light spilling onto the street at night.
      this.signPools = add(signs, pool(), lightMaterial('#ffffff'), true, () => 9, true);
    }
    for (const p of this.props) this.castShadows(p.mesh);
  }

  /** Write a prop mesh's instances (human-sized props at toy scale `k`); strings and signs stretch to size. */
  private placeProps(e: SceneLayer['props'][number], k: number): void {
    e.list.forEach((p, i) => {
      const sx = p.model === 'string' || p.model === 'sign' || p.model === 'zebra' ? p.length ?? 1 : 1;
      const sy = p.model === 'sign' ? p.height ?? 1 : 1;
      // Pools under signs stay flat on the ground.
      this.put(e.mesh, i, p, e.scale(p) * (e.human ? k : 1), e.flat ? { y: 0.05 } : { y: p.y ?? 0, sx, sy });
    });
    e.mesh.instanceMatrix.needsUpdate = true;
  }

  /** Landmarks (temples, pagodas, towers, animals) and bridges, once per neighbourhood. */
  setLandmarks(landmarks: LandmarkSpec[], bridges: BridgeSpec[]): void {
    for (const c of [...this.landmarks.children]) {
      this.landmarks.remove(c);
      (c as THREE.Mesh).geometry.dispose();
    }
    this.animals = [];
    const material = toon(this.landmarkGlow, '#ffffff', true, true);
    for (const l of landmarks) {
      const mesh = new THREE.Mesh(landmarkGeometry(l.kind, l.size, l.height), material);
      const { x, z } = this.local(l.lng, l.lat);
      mesh.position.set(x, 0, z);
      mesh.rotation.y = l.heading ?? 0;
      mesh.frustumCulled = false;
      this.landmarks.add(mesh);
      if (l.alive) this.animals.push({ mesh, heading: l.heading ?? 0, phase: Math.random() * 6 });
    }
    for (const b of bridges) {
      const span = (b.to - b.from) * b.cum[b.cum.length - 1];
      const at = (f: number, side: number, y: number) => {
        const p = pointAt(b.pts, b.cum, f);
        const o = this.local(p.lng, p.lat);
        // Side offset to the left of the bridge's direction (local z points south).
        return new THREE.Vector3(o.x - Math.sin(p.heading) * side, y, o.z - Math.cos(p.heading) * side);
      };
      const parts: THREE.BufferGeometry[] = [];
      if (b.style === 'arch') {
        // A steel arch over the water, stone pylons at each end, hangers down to the deck.
        const rise = Math.min(90, span * 0.2);
        for (const side of [-b.halfWidth, b.halfWidth]) {
          const pts = Array.from({ length: 25 }, (_, i) => {
            const u = i / 24;
            return at(b.from + (b.to - b.from) * u, side, 3 + rise * 4 * u * (1 - u));
          });
          parts.push(chain(pts, 1.4, b.colour));
          for (let i = 3; i < 22; i += 3) parts.push(chain([pts[i], new THREE.Vector3(pts[i].x, 3, pts[i].z)], 0.3, b.colour));
        }
        for (const f of [b.from, b.to]) {
          const p = pointAt(b.pts, b.cum, f);
          const o = this.local(p.lng, p.lat);
          parts.push(bridgeTower(b.halfWidth, 28, '#d8cbb5').rotateY(p.heading).translate(o.x, 0, o.z));
        }
      } else {
        // Two towers and draped cables.
        const h = Math.min(85, Math.max(30, span * 0.14));
        const t1 = b.from + (b.to - b.from) * 0.15;
        const t2 = b.to - (b.to - b.from) * 0.15;
        for (const f of [t1, t2]) {
          const p = pointAt(b.pts, b.cum, f);
          const o = this.local(p.lng, p.lat);
          parts.push(bridgeTower(b.halfWidth, h, b.colour).rotateY(p.heading).translate(o.x, 0, o.z));
        }
        for (const side of [-b.halfWidth, b.halfWidth]) {
          const drape = (fa: number, fb: number, ya: number, yb: number, sag: number) =>
            Array.from({ length: 13 }, (_, i) => {
              const u = i / 12;
              return at(fa + (fb - fa) * u, side, ya + (yb - ya) * u - sag * 4 * u * (1 - u));
            });
          parts.push(chain(drape(b.from, t1, 3, h * 0.95, h * 0.1), 0.45, '#5f6b80'));
          parts.push(chain(drape(t1, t2, h * 0.95, h * 0.95, h * 0.65), 0.45, '#5f6b80'));
          parts.push(chain(drape(t2, b.to, h * 0.95, 3, h * 0.1), 0.45, '#5f6b80'));
        }
      }
      const mesh = new THREE.Mesh(mergeAll(parts), material);
      mesh.frustumCulled = false;
      this.landmarks.add(mesh);
    }
    this.castShadows(this.landmarks);
  }

  /** Lng/lat to local metres: x east, z south (web-mercator maths inlined: this runs thousands of times a frame). */
  private local(lng: number, lat: number): { x: number; z: number } {
    const mx = (180 + lng) / 360;
    const my = (180 - (180 / Math.PI) * Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360))) / 360;
    return { x: (mx - this.origin.x) / this.metre, z: (my - this.origin.y) / this.metre };
  }

  /** Place an instance: position, heading (yaw), scale, optional extra lift/tilt/stretch. */
  private put(mesh: THREE.InstancedMesh, i: number, p: Placed, scale: number, extra: Extra = {}): void {
    mesh.setMatrixAt(i, this.compose(p, scale, extra));
    if (mesh.instanceColor && p.colour) mesh.setColorAt(i, this.c.set(p.colour));
  }

  /** The matrix for an instance (reused scratch: copy it before composing another). */
  private compose(p: Placed, scale: number, extra: Extra = {}): THREE.Matrix4 {
    const { x, z } = this.local(p.lng, p.lat);
    // Lateral offset to the left of travel (heading measured from east, counter-clockwise),
    // widened for toy-sized cars unless the caller already chose the final offset (`ls`).
    const lat = (p.lateral ?? 0) * (extra.ls ?? Math.min(scale, 2)) + (extra.dz ?? 0);
    const ex = -Math.sin(p.heading) * lat + Math.cos(p.heading) * (extra.dx ?? 0);
    const en = Math.cos(p.heading) * lat + Math.sin(p.heading) * (extra.dx ?? 0);
    this.v.set(x + ex, extra.y ?? 0, z - en);
    this.q.setFromAxisAngle(this.up, p.heading);
    if (extra.roll) this.q.multiply(this.tilt.setFromAxisAngle(this.xAxis, extra.roll));
    const fade = p.alpha ?? 1;
    this.s.set(scale * (extra.sx ?? 1) * fade, scale * (extra.sy ?? 1) * fade, scale * (extra.sz ?? 1) * fade);
    return this.tm.compose(this.v, this.q, this.s);
  }

  private finish(mesh: THREE.InstancedMesh, count: number): void {
    mesh.count = count;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }

  /**
   * The model's light: a warm sun from the real direction, but kept fairly
   * high (like a lamp over a model on a table), so there's always some shape
   * and never rows of roofs or whole streets lost in long winter shadow; soft
   * bounce from the card ground; shadows that fade away as it gets dark.
   */
  private modelLight(f: Frame, citySky: string): void {
    const day = 1 - f.dark;
    // Night is a model in a dim room: cool light from above with a hint of the
    // city's own colour, so pale card reads blue-grey and lit windows glow warm.
    const n = Math.min(1, f.dark * 1.4);
    this.hemi.color.set('#ffffff').lerp(this.sky.set('#9aa3d6').lerp(this.c.set(citySky), 0.2), n);
    this.hemi.groundColor.set('#d8c8b6').lerp(this.c.set('#2e2a44'), n);
    this.hemi.intensity = 1.85 - f.dark * 0.6;
    this.sun.intensity = 1.45 * day;
    this.sun.color.set('#fff1e2').lerp(this.c.set('#ffc59a'), Math.min(1, f.dark * 2.2));
    if (f.sun && f.sun.altitude > -6) {
      const alt = (Math.min(65, Math.max(42, f.sun.altitude)) * Math.PI) / 180;
      const az = (f.sun.azimuth * Math.PI) / 180;
      // Local x east, z south.
      this.sunDir.set(Math.sin(az) * Math.cos(alt), Math.sin(alt), -Math.cos(az) * Math.cos(alt));
    }
    const at = f.centre ? this.local(f.centre.lng, f.centre.lat) : { x: 0, z: 0 };
    this.sun.target.position.set(at.x, 0, at.z);
    this.sun.position.set(at.x + this.sunDir.x * 700, this.sunDir.y * 700, at.z + this.sunDir.z * 700);
    this.sun.target.updateMatrixWorld();
    const on = this.shadows && f.dark < 0.75;
    this.sun.castShadow = on;
    if (this.catcher) {
      this.catcher.visible = on;
      this.catcher.material.opacity = 0.26 * Math.max(0, 1 - f.dark / 0.7);
      this.catcher.position.x = at.x;
      this.catcher.position.z = at.z;
    }
    if (on) {
      // Shadows cover what's on screen: wider when zoomed out.
      const reach = Math.min(420, Math.max(110, 70 * f.folkScale));
      const cam = this.sun.shadow.camera;
      if (cam.right !== reach) {
        cam.left = -reach;
        cam.right = reach;
        cam.top = reach;
        cam.bottom = -reach;
        cam.updateProjectionMatrix();
      }
    }
  }

  /**
   * One of the model look's figures: a stride while walking (with a small
   * bob), a dance with arms up, slow tai chi, sitting with legs out on a bench.
   */
  private figure(p: FolkPlaced, s: number): void {
    const o = this.outfit(p);
    let y = 0;
    let roll = 0;
    let walk = 0;
    let phase = p.phase;
    let mode = Mode.Normal;
    let heading = p.heading;
    if (p.pose === 'walk') {
      walk = p.kid ? 1.1 : 1;
      y = Math.abs(Math.cos(p.phase)) * 0.05 * s;
    } else if (p.pose === 'dance') {
      walk = 1.2;
      phase = p.phase * 1.4;
      mode = Mode.ArmsUp;
      y = Math.abs(Math.sin(p.phase)) * 0.25 * s;
    } else if (p.pose === 'taichi') {
      walk = 0.25;
      mode = Mode.ArmsUp;
      roll = Math.sin(p.phase * 0.5) * 0.06;
    } else if (p.pose === 'sit') {
      mode = Mode.Sit;
      // Hips on the seat (about knee height), legs out in front.
      y = (0.46 - 0.82) * s;
      heading = p.heading;
    } else if (p.pose === 'peek') {
      roll = 0.22;
    } else {
      // Standing about: a slow shift of weight.
      walk = 0.08;
      phase = p.phase * 0.3;
    }
    this.people!.add(o, this.compose({ ...p, heading }, s, { y, roll, ls: 1 }), phase, walk, mode);
  }

  /** Write this frame's positions into the instanced meshes. */
  update(f: Frame): void {
    if (!this.renderer) return;
    const m = this.m;
    const night = Math.max(0, (f.dark - 0.4) / 0.6);
    const now = performance.now();

    // Light: bright soft day, warm low dusk, cool lavender night.
    // Each city has its own night light: warm amber Singapore, violet Tokyo, teal Sydney…
    const nightSky = this.theme?.night.light ?? '#cfc8ff';
    const nightBounce = this.theme?.night.bounce ?? '#3a3560';
    this.hemi.color.set('#ffffff').lerp(this.c.set(nightSky), Math.min(1, f.dark * 1.4));
    this.hemi.groundColor.set('#f2d9cc').lerp(this.c.set(nightBounce), Math.min(1, f.dark * 1.4));
    nightUniforms.uNight.value = night;
    nightUniforms.uWinColour.value.set(this.theme?.night.window ?? '#ffd98a');
    if (MODEL) this.modelLight(f, nightSky);
    else {
      this.hemi.intensity = 2.3 - f.dark * 1.3;
      this.sun.intensity = 1.5 * (1 - f.dark);
      this.sun.color.set(f.dark > 0.2 ? '#ffd2b0' : '#ffffff');
    }
    // Townsfolk glow softly after dark, like little night lights (painted model figures need less); lanterns light up.
    this.glow.value = (MODEL ? 0.45 : 0.75) * night;
    this.lanternGlow.value = 0.08 + 0.9 * night;
    this.cabinGlow.value = 0.8 * night;
    this.treeGlow.value = (MODEL ? 0.4 : 0.85) * night;
    // Festive trees switch from leaves to lights as it gets dark (on the model, leaves strung with lights).
    if (night > 0.35 !== this.litAtNight) {
      this.litAtNight = night > 0.35;
      for (const t of this.litTrees) {
        (this.litAtNight ? t.night : t.day).forEach((c, i) => t.mesh.setColorAt(i, this.c.set(c)));
        if (t.mesh.instanceColor) t.mesh.instanceColor.needsUpdate = true;
      }
    }
    this.carLampMat.opacity = 0.25 + 0.75 * night;
    this.pools.car.opacity = 0.55 * night;
    this.pools.lamp.opacity = 0.7 * night;
    this.pools.store.opacity = 0.2 + 0.6 * night;
    this.lampLights.bulbs.opacity = 0.25 + 0.75 * night;
    this.lanternMat.opacity = 0.4 + 0.6 * night;
    this.pools.crowd.opacity = 0.35 + 0.35 * night;
    this.windowMat.color.set(night > 0.3 ? '#ffe3a6' : '#cfe6ff');
    this.panelMat.color.set(night > 0.3 ? '#ffffff' : '#e3f0ff');
    // Beach things come out with the beachgoers.
    for (const p of this.props) if (p.beach) this.finish(p.mesh, p.fixed + Math.round(p.beach * f.beach));
    // Human-sized props grow with the townsfolk when zoomed out.
    const k = Math.min(1.5, Math.max(1, f.folkScale / 2));
    if (Math.abs(k - this.propK) > 0.05) {
      this.propK = k;
      for (const e of this.props) if (e.human) this.placeProps(e, k);
    }
    // Screens change what they show every so often; signs light the street at night.
    this.sinceScreens += 1 / 60;
    if (this.screens && this.sinceScreens > 1.4) {
      this.sinceScreens = 0;
      const neon = ['#ff4fa3', '#36e0ff', '#ffe14f', '#7dff7a', '#b46bff', '#ff7a3d', '#ffffff'];
      for (const i of this.screens.index) if (Math.random() < 0.5) this.screens.mesh.setColorAt(i, this.c.set(neon[Math.floor(Math.random() * neon.length)]));
      if (this.screens.mesh.instanceColor) this.screens.mesh.instanceColor.needsUpdate = true;
    }
    if (this.signPools) (this.signPools.material as THREE.MeshBasicMaterial).opacity = 0.5 * night;
    this.landmarkGlow.value = 0.22 * night;
    for (const a of this.animals) a.mesh.rotation.y = a.heading + Math.sin(now / 2600 + a.phase) * 0.25;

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

    // Townsfolk, with benches under sitters, umbrellas in the rain, dogs and balloons.
    this.people?.begin();
    let benches = 0;
    let umbrellas = 0;
    let dogs = 0;
    let balloons = 0;
    const folkN = Math.min(f.folk.length, MAX.folk);
    for (let i = 0; i < folkN; i++) {
      const p = f.folk[i];
      const s = f.folkScale * (p.kid ? 0.68 : 1);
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
      } else if (p.pose === 'taichi') {
        // Slow, flowing turns.
        heading += Math.sin(p.phase) * 0.5;
        roll = Math.sin(p.phase * 0.5) * 0.1;
        sy = 1 - Math.abs(Math.sin(p.phase)) * 0.06;
      } else if (p.pose === 'sit') {
        y = (p.bench === false ? 0.05 : 0.28) * s;
        sy = 0.78;
      } else if (p.pose === 'peek') {
        roll = 0.32;
      } else {
        roll = Math.sin(p.phase * 0.25) * 0.04;
      }
      const placed = { ...p, heading };
      // The crowd already chose pavement offsets clear of buildings: don't widen them again.
      if (this.people) this.figure(placed, s);
      else this.put(m.folk, i, placed, s, { y, roll, sy, ls: 1 });
      if (p.pose === 'sit' && p.bench !== false) this.put(m.benches, benches++, { ...placed, heading: heading + Math.PI / 2 }, f.folkScale, { y: 0, ls: 1 });
      if (f.rain && p.pose !== 'dance' && !p.kid) this.put(m.umbrellas, umbrellas++, { ...placed, colour: p.colour }, s, { y, roll: roll * 0.5, ls: 1 });
      if (p.balloon && balloons < MAX.balloons) {
        this.put(m.balloons, balloons++, { ...placed, colour: p.balloon }, s, { y: y + Math.sin(now / 700 + i) * 0.08 * s, ls: 1 });
      }
      if (p.dog && dogs < MAX.dogs) {
        // Trotting behind on the lead, or sitting beside them while they stop.
        const walking = p.pose === 'walk';
        const hop = walking ? Math.abs(Math.sin(p.phase * 1.3)) * 0.1 * s : 0;
        this.put(m.dogs, dogs++, { ...p, colour: p.dog }, f.folkScale * 0.95, { y: hop, dx: walking ? -1.1 * f.folkScale : 0.2 * f.folkScale, dz: 0.9 * f.folkScale, ls: 1 });
      }
    }

    // Scooters and their riders.
    const scooterN = Math.min(f.scooters.length, MAX.scooters);
    for (let i = 0; i < scooterN; i++) {
      const sc = f.scooters[i];
      this.put(m.scooters, i, sc, f.carScale);
      if (this.people) {
        // Sitting astride, legs forward, a little back from the front of the scooter.
        const k = f.folkScale * 0.85;
        this.people.add(this.outfit({ look: (i * 0.618) % 1, colour: sc.colour }, true), this.compose(sc, k, { y: 0.62 * f.carScale - 0.5 * k, dx: -0.25 * f.carScale }), 0, 0, Mode.Sit);
      } else this.put(m.folk, folkN + i, { ...sc, colour: sc.colour }, f.folkScale * 0.85, { y: 0.35 * f.carScale, sy: 0.85 });
    }
    this.finish(m.scooters, scooterN);
    this.finish(m.folk, this.people ? 0 : folkN + scooterN);
    this.people?.finish();
    this.finish(m.benches, benches);
    this.finish(m.umbrellas, umbrellas);
    this.finish(m.dogs, dogs);
    this.finish(m.balloons, balloons);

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

    // Boats in the city's style (bumboats, ferries, houseboats, cruise boats, water taxis).
    const style = BOATS[this.theme?.boat ?? 'bumboat'];
    const boatN = Math.min(f.boats.length, MAX.boats);
    const bs = Math.max(1, f.carScale * 0.6);
    for (let i = 0; i < boatN; i++) {
      const b = f.boats[i];
      const bob = Math.sin(now / 900 + i) * 0.12;
      const [hx, hy, hz] = style.hull;
      this.put(m.boatHull, i, b, bs, { y: bob, sx: hx, sy: hy, sz: hz });
      this.put(m.boatCabin, i, b, bs, { y: bob, sx: style.cabin[0], sy: style.cabin[1], sz: style.cabin[2] });
      this.put(m.boatRoof, i, { ...b, colour: b.roof }, bs, { y: bob * hy, sx: style.roof[0], sy: style.roof[1], sz: style.roof[2] });
      this.put(m.lanterns, i, b, bs, { y: bob, sx: hx, sy: hy });
      this.put(m.boatEyes, i, b, bs, { y: bob });
    }
    this.finish(m.boatHull, boatN);
    this.finish(m.boatCabin, boatN);
    this.finish(m.boatRoof, boatN);
    this.finish(m.lanterns, boatN);
    this.finish(m.boatEyes, this.theme?.boat === 'bumboat' ? boatN : 0);

    // Trains.
    const carN = Math.min(f.carriages.length, MAX.carriages);
    const body = this.theme?.train.body ?? '#eeeeee';
    const stripe = this.theme?.train.stripe ?? '#a9b8ff';
    for (let i = 0; i < carN; i++) {
      const c = f.carriages[i];
      // Toy trains: real length (so carriages stay coupled), but chunkier, so they read from afar.
      this.put(m.trainBody, i, { ...c, colour: body }, 0.95, { sy: 1.5, sz: 1.5 });
      this.put(m.trainStripe, i, { ...c, colour: stripe }, 0.95, { sy: 1.5, sz: 1.5 });
      this.put(m.trainWindows, i, c, 0.95, { sy: 1.5, sz: 1.5 });
    }
    this.finish(m.trainBody, carN);
    this.finish(m.trainStripe, carN);
    this.finish(m.trainWindows, carN);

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
    this.petRenderer?.update(f.pets ?? [], f.folkScale * 1.55, (lng, lat) => this.local(lng, lat));

    // Rare moments: a guitar, a hat for coins, a bouquet (at the townsfolk's scale), and kites on strings.
    if (this.momentMeshes) {
      const counts = { guitar: 0, hat: 0, bouquet: 0 };
      for (const p of f.momentProps ?? []) {
        const mesh = this.momentMeshes[p.model];
        const i = counts[p.model]++;
        if (i >= 8) continue;
        const k = f.folkScale;
        this.put(mesh, i, { ...p, lateral: 0 }, k, { y: p.y * k, dx: p.dx * k, dz: p.dz * k });
      }
      for (const [model, n] of Object.entries(counts)) this.finish(this.momentMeshes[model as MomentProp['model']], Math.min(8, n));
    }
    if (this.kiteMesh && this.kiteStrings) {
      const kites = (f.kites ?? []).slice(0, 8);
      const pos = this.kiteStrings.geometry.attributes.position as THREE.BufferAttribute;
      kites.forEach((kt, i) => {
        // Facing back towards whoever's flying it, tipped a little, swaying.
        this.put(this.kiteMesh!, i, { lng: kt.lng, lat: kt.lat, heading: kt.heading + Math.PI, colour: kt.colour, alpha: kt.alpha }, 2.6, { y: kt.y, roll: Math.sin(kt.phase * 1.7) * 0.25 });
        const a = this.local(kt.hand.lng, kt.hand.lat);
        const b = this.local(kt.lng, kt.lat);
        pos.setXYZ(i * 2, a.x, 1.1 * f.folkScale, a.z);
        pos.setXYZ(i * 2 + 1, b.x, kt.y - 1.8, b.z);
      });
      this.finish(this.kiteMesh, kites.length);
      this.kiteStrings.geometry.setDrawRange(0, kites.length * 2);
      pos.needsUpdate = true;
    }
  }

  render(_gl: WebGLRenderingContext | WebGL2RenderingContext, args: CustomRenderMethodInput): void {
    // mainMatrix takes web-mercator 0…1 coordinates, which is what `base` produces.
    this.camera.projectionMatrix.fromArray(args.defaultProjectionData.mainMatrix as unknown as number[]).multiply(this.base);
    this.camera.projectionMatrixInverse.copy(this.camera.projectionMatrix).invert();
    const gl = this.renderer.getContext();
    if (this.sun.castShadow) {
      // MapLibre narrows the depth range for its layers; the shadow map needs all of it,
      // or every depth in it lands metres closer to the sun than it is (and roofs stripe).
      const range = gl.getParameter(gl.DEPTH_RANGE) as Float32Array;
      gl.depthRange(0, 1);
      this.renderer.resetState();
      this.renderer.shadowMap.needsUpdate = true;
      this.renderer.render(this.scene, this.shadowPass);
      gl.depthRange(range[0], range[1]);
    }
    this.renderer.resetState();
    this.renderer.render(this.scene, this.camera);
  }
}

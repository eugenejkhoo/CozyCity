/**
 * People v2 (the model look): painted figures with legs that stride, arms
 * that swing, faces, hair and something to carry. Eight builds (short hair
 * with a tote, long hair with a satchel, a bun, a cap and backpack, on the
 * phone, an older person with a cane, a child, a rider in a helmet), each one
 * instanced mesh. Every figure gets its own outfit (top, trousers, skin, hair)
 * from a steady seed, so the same person looks the same all day.
 *
 * Colours are chosen per vertex by part (top, legs, skin, hair, or fixed
 * paint for eyes, shoes and things carried), and the walk is done in the
 * vertex shader: legs turn about the hip and arms about the shoulder.
 * Figures face +x, in metres, feet at y = 0, about 1.8 m tall.
 */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { ThemeId } from '../cities.ts';
import { ramp } from './models.ts';

export const BUILDS = ['short', 'long', 'bun', 'cap', 'phone', 'elder', 'kid', 'rider'] as const;
export type Build = (typeof BUILDS)[number];

/** What a vertex takes its colour from. */
const enum Part {
  Top = 0,
  Legs = 1,
  Skin = 2,
  Hair = 3,
  Fixed = 4,
}
/** Which limb a vertex belongs to (and turns with). */
const enum Limb {
  None = 0,
  LeftLeg = 1,
  RightLeg = -1,
  LeftArm = 2,
  RightArm = -2,
  /** Held up (to an ear, a phone): doesn't swing. */
  Raised = 3,
}

const HIP = 0.82;
const SHOULDER = 1.36;

interface Piece {
  g: THREE.BufferGeometry;
  part: Part;
  limb?: Limb;
  paint?: string;
}

const piece = (g: THREE.BufferGeometry, part: Part, limb: Limb = Limb.None, paint = '#ffffff'): Piece => ({ g, part, limb, paint });

/** Heads are drawn a little large, as painted model figures are: it reads as friendly from above. */
const HEAD = 1.15;
const NECK = 1.45;

function bake(pieces: Piece[]): THREE.BufferGeometry {
  const box = new THREE.Box3();
  const mid = new THREE.Vector3();
  for (const p of pieces) {
    if ((p.limb ?? Limb.None) !== Limb.None) continue;
    p.g.computeBoundingBox();
    box.copy(p.g.boundingBox!).getCenter(mid);
    if (mid.y < NECK) continue;
    p.g.translate(0, -NECK, 0).scale(HEAD, HEAD, HEAD).translate(0, NECK, 0);
  }
  const parts = pieces.map(({ g, part, limb = Limb.None, paint = '#ffffff' }) => {
    const geo = g.index ? g.toNonIndexed() : g;
    geo.deleteAttribute('uv');
    const n = geo.attributes.position.count;
    const c = new THREE.Color(paint);
    const colour = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) colour.set([c.r, c.g, c.b], i * 3);
    geo.setAttribute('color', new THREE.BufferAttribute(colour, 3));
    geo.setAttribute('aPart', new THREE.BufferAttribute(new Float32Array(n).fill(part), 1));
    geo.setAttribute('aLimb', new THREE.BufferAttribute(new Float32Array(n).fill(limb), 1));
    return geo;
  });
  return mergeGeometries(parts)!;
}

const at = (g: THREE.BufferGeometry, x: number, y: number, z: number) => g.translate(x, y, z);

/**
 * The body every build shares: legs, shoes, torso, arms, hands, head, eyes.
 * Kept low in triangles (about 900 a figure): a busy street draws a hundred
 * of them twice a frame (once for the shadows), and they are rarely more than
 * 60 pixels tall, so shoes are plain blocks and the small round parts are coarse.
 */
function body(o: { kid?: boolean; raise?: boolean; stoop?: number } = {}): Piece[] {
  const out: Piece[] = [];
  for (const [side, limb] of [[1, Limb.LeftLeg], [-1, Limb.RightLeg]] as const) {
    out.push(piece(at(new THREE.CapsuleGeometry(0.085, 0.6, 2, 7), 0, 0.44, side * 0.1), Part.Legs, limb));
    out.push(piece(at(new THREE.BoxGeometry(0.26, 0.09, 0.13), 0.04, 0.05, side * 0.1), Part.Fixed, limb, '#3a3238'));
  }
  out.push(piece(at(new RoundedBoxGeometry(0.3, 0.62, 0.44, 1, 0.12), 0, 1.12, 0), Part.Top));
  const arms: [number, Limb][] = [[1, Limb.LeftArm], [-1, o.raise ? Limb.Raised : Limb.RightArm]];
  for (const [side, limb] of arms) {
    out.push(piece(at(new THREE.CapsuleGeometry(0.06, 0.4, 2, 6), 0, SHOULDER - 0.24, side * 0.27), Part.Top, limb));
    out.push(piece(at(new THREE.SphereGeometry(0.065, 5, 4), 0, SHOULDER - 0.52, side * 0.27), Part.Skin, limb));
  }
  out.push(piece(at(new THREE.CylinderGeometry(0.07, 0.08, 0.1, 7, 1, true), 0, 1.47, 0), Part.Skin));
  out.push(piece(at(new THREE.SphereGeometry(0.2, 12, 9), 0.01, 1.66, 0), Part.Skin));
  for (const side of [1, -1]) out.push(piece(at(new THREE.SphereGeometry(0.028, 4, 3), 0.19, 1.68, side * 0.075), Part.Fixed, Limb.None, '#2a2230'));
  // Rosy cheeks, as on the old townsfolk.
  for (const side of [1, -1]) out.push(piece(at(new THREE.SphereGeometry(0.035, 4, 3).scale(0.4, 0.7, 1), 0.185, 1.6, side * 0.12), Part.Fixed, Limb.None, '#f2a3a0'));
  return out;
}

const hair = {
  // A cap of hair tipped back, so it frames the face rather than covering the eyes.
  short: () => [piece(at(new THREE.SphereGeometry(0.215, 11, 7, 0, Math.PI * 2, 0, Math.PI * 0.6).rotateZ(0.6).scale(1.02, 0.95, 1.04), -0.02, 1.69, 0), Part.Hair)],
  long: () => [
    ...hair.short(),
    piece(at(new RoundedBoxGeometry(0.12, 0.42, 0.4, 1, 0.06), -0.14, 1.5, 0), Part.Hair),
  ],
  bun: () => [...hair.short(), piece(at(new THREE.SphereGeometry(0.1, 8, 6), -0.12, 1.9, 0), Part.Hair)],
  cap: () => [
    piece(at(new THREE.SphereGeometry(0.215, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.5).scale(1, 0.85, 1), -0.02, 1.76, 0), Part.Legs),
    piece(at(new RoundedBoxGeometry(0.13, 0.025, 0.26, 1, 0.01).rotateZ(0.25), 0.21, 1.78, 0), Part.Legs),
  ],
  helmet: () => [
    piece(at(new THREE.SphereGeometry(0.24, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.58), -0.01, 1.68, 0), Part.Fixed, Limb.None, '#f4f1ea'),
    piece(at(new THREE.BoxGeometry(0.03, 0.08, 0.3), 0.21, 1.72, 0), Part.Fixed, Limb.None, '#4b5363'),
  ],
};

/** Each build's geometry. */
export function buildGeometry(build: Build): THREE.BufferGeometry {
  switch (build) {
    case 'short':
      // With a canvas tote on the shoulder.
      return bake([
        ...body(),
        ...hair.short(),
        piece(at(new THREE.BoxGeometry(0.04, 0.4, 0.04).rotateX(0.25), 0, 1.15, 0.24), Part.Fixed, Limb.None, '#c9a56a'),
        piece(at(new RoundedBoxGeometry(0.3, 0.32, 0.08, 1, 0.03), 0, 0.92, 0.32), Part.Fixed, Limb.None, '#ead7b0'),
      ]);
    case 'long':
      // A small satchel across the body.
      return bake([
        ...body(),
        ...hair.long(),
        piece(at(new RoundedBoxGeometry(0.2, 0.18, 0.08, 1, 0.03), 0.06, 0.92, -0.27), Part.Fixed, Limb.None, '#8a5a3c'),
      ]);
    case 'bun':
      return bake([...body(), ...hair.bun()]);
    case 'cap':
      // A backpack.
      return bake([...body(), ...hair.cap(), piece(at(new RoundedBoxGeometry(0.2, 0.42, 0.36, 2, 0.07), -0.24, 1.1, 0), Part.Fixed, Limb.None, '#5f8a74')]);
    case 'phone':
      // Looking at their phone, held in front; headphones round the neck.
      return bake([
        ...body({ raise: true }),
        ...hair.short(),
        piece(at(new RoundedBoxGeometry(0.04, 0.16, 0.09, 1, 0.015), 0.03, SHOULDER - 0.55, -0.27), Part.Fixed, Limb.Raised, '#2d2a35'),
        piece(at(new THREE.TorusGeometry(0.13, 0.025, 5, 12).rotateX(Math.PI / 2), 0, 1.47, 0), Part.Fixed, Limb.None, '#3b3f4f'),
      ]);
    case 'elder':
      // Grey hair, a tweed flat cap and a walking stick.
      return bake([
        ...body(),
        ...hair.short(),
        piece(at(new THREE.SphereGeometry(0.24, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.45).scale(1.1, 0.8, 1.05).rotateZ(-0.08), 0.0, 1.75, 0), Part.Fixed, Limb.None, '#8a7b6b'),
        piece(at(new RoundedBoxGeometry(0.14, 0.03, 0.3, 1, 0.012).rotateZ(-0.15), 0.22, 1.79, 0), Part.Fixed, Limb.None, '#7a6b5d'),
        piece(at(new THREE.CylinderGeometry(0.02, 0.02, 0.85, 5), 0.06, SHOULDER - 0.95, -0.29), Part.Fixed, Limb.RightArm, '#7a5235'),
      ]);
    case 'kid':
      // A bigger head for the body, and a little backpack.
      return bake([
        ...body({ kid: true }).map((p) => {
          // Heads (y > 1.45) grow; everything is later scaled down by the layer.
          const pos = p.g.attributes.position;
          for (let i = 0; i < pos.count; i++) {
            const y = pos.getY(i);
            if (y > 1.45) pos.setXYZ(i, pos.getX(i) * 1.12, 1.45 + (y - 1.45) * 1.12, pos.getZ(i) * 1.12);
          }
          return p;
        }),
        ...hair.short().map((p) => {
          const pos = p.g.attributes.position;
          for (let i = 0; i < pos.count; i++) pos.setXYZ(i, pos.getX(i) * 1.12, 1.45 + (pos.getY(i) - 1.45) * 1.12, pos.getZ(i) * 1.12);
          return p;
        }),
        piece(at(new RoundedBoxGeometry(0.18, 0.34, 0.32, 2, 0.06), -0.23, 1.12, 0), Part.Fixed, Limb.None, '#ffb347'),
      ]);
    case 'rider':
      return bake([...body(), ...hair.helmet()]);
  }
}

/** How each figure moves this frame: stride phase, how much (0 still … 1 walking), and a pose. */
export const enum Mode {
  Normal = 0,
  Sit = 1,
  ArmsUp = 2,
}

/**
 * Toon material with per-figure outfit colours and the walk in the vertex
 * shader. `glow` lifts the figures a little after dark.
 */
export function peopleMaterial(glow: { value: number }): THREE.MeshToonMaterial {
  const m = new THREE.MeshToonMaterial({ color: '#ffffff', gradientMap: ramp, vertexColors: true });
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uGlow = glow;
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        attribute float aPart;
        attribute float aLimb;
        attribute vec3 aLegs;
        attribute vec3 aSkin;
        attribute vec3 aHair;
        attribute vec3 aWalk;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        {
          float side = sign(aLimb);
          float limb = abs(aLimb);
          float isLeg = step(0.5, limb) * step(limb, 1.5);
          float isArm = step(1.5, limb) * step(limb, 2.5);
          float raised = step(2.5, limb);
          float sit = step(0.5, aWalk.z) * step(aWalk.z, 1.5);
          float up = step(1.5, aWalk.z);
          float sw = sin(aWalk.x) * 0.55 * aWalk.y;
          // Arms up: high for dancing (lots of movement), forward at chest height for tai chi (a little).
          float ang = isLeg * (side * sw * (1.0 - sit) + sit * 1.0)
                    + isArm * (-side * sw * 0.85 + up * (1.2 + 0.75 * min(aWalk.y, 1.2) + 0.4 * sin(aWalk.x * 0.5 + side)) + sit * 0.35)
                    + raised * 1.2;
          float pivot = isLeg * ${HIP.toFixed(2)} + (isArm + raised) * ${SHOULDER.toFixed(2)};
          vec2 p = transformed.xy - vec2(0.0, pivot);
          float c = cos(ang);
          float s = sin(ang);
          transformed.xy = vec2(c * p.x - s * p.y, s * p.x + c * p.y) + vec2(0.0, pivot);
          // A raised arm comes in towards the middle, holding the phone in front.
          transformed.z *= 1.0 - raised * 0.5;
        }`,
      )
      .replace(
        '#include <color_vertex>',
        `vec3 tint = aPart < 0.5 ? instanceColor.rgb : aPart < 1.5 ? aLegs : aPart < 2.5 ? aSkin : aPart < 3.5 ? aHair : vec3(1.0);
        vColor = vec4(color.rgb * tint, 1.0);`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uGlow;')
      .replace('vec3 totalEmissiveRadiance = emissive;', 'vec3 totalEmissiveRadiance = emissive + vColor.rgb * uGlow;');
  };
  return m;
}

/* ---------- outfits ---------- */

const SKIN: Record<ThemeId, string[]> = {
  singapore: ['#f3d2b8', '#e8bb98', '#d9a37c', '#b9805a', '#8d5a3b', '#f0c9a8'],
  tokyo: ['#f5d9c4', '#efcfb5', '#e6bf9f', '#f2d3bb', '#dcb08d'],
  sydney: ['#f6d9c6', '#efc6a6', '#d9a47c', '#b97c55', '#8a5737', '#6a4130'],
  newyork: ['#f6d9c6', '#eec1a0', '#d39b72', '#a86f4c', '#7d4f33', '#5e3a26'],
  shanghai: ['#f5d9c4', '#eccdb2', '#e2ba98', '#f1d1b6'],
};
/** Every place is busy with visitors: some of each crowd comes from the whole range. */
const WORLD_SKIN = ['#f6d9c6', '#eec1a0', '#d9a47c', '#b97c55', '#8a5737', '#5e3a26'];
const VISITORS = 0.15;
const HAIR = {
  dark: ['#1f1a1a', '#2b211d', '#33261f'],
  any: ['#1f1a1a', '#2e2420', '#4a3426', '#6b4a2f', '#a5774a', '#c9a16b', '#8a4a2c'],
  grey: ['#bdb8b2', '#d9d6d0', '#9d9893'],
};
const DARK_HAIRED = new Set<ThemeId>(['singapore', 'tokyo', 'shanghai']);
const LEGS = ['#41608f', '#3d3a45', '#b59a6d', '#e7dccb', '#2f3e5c', '#2a2730', '#6b7350', '#8b5e4a', '#5a6f8f'];
/** Builds for grown-ups, with how common each is. */
const ADULT: [Build, number][] = [['short', 0.25], ['long', 0.21], ['bun', 0.17], ['cap', 0.14], ['phone', 0.12], ['elder', 0.11]];

export interface Outfit {
  build: Build;
  top: THREE.Color;
  legs: THREE.Color;
  skin: THREE.Color;
  hair: THREE.Color;
}

/** A steady number in 0 … 1 from another (so outfits don't change from frame to frame). */
const hash = (x: number) => {
  const s = Math.sin(x * 12.9898 + 78.233) * 43758.5453;
  return s - Math.floor(s);
};

/** Someone's outfit: their own colour as the top (a little richer than the old pastel), the rest from their seed. */
export function outfitFor(seed: number, colour: string, kid: boolean, theme: ThemeId, rider = false): Outfit {
  const pick = <T,>(list: readonly T[], k: number) => list[Math.floor(hash(seed * 31.7 + k) * list.length) % list.length];
  let build: Build = rider ? 'rider' : kid ? 'kid' : 'short';
  if (!rider && !kid) {
    let r = hash(seed * 17.3 + 1);
    for (const [b, w] of ADULT) {
      r -= w;
      if (r <= 0) {
        build = b;
        break;
      }
    }
  }
  const top = new THREE.Color(colour);
  top.offsetHSL(0, 0.05, -0.05);
  const hairList = build === 'elder' ? HAIR.grey : DARK_HAIRED.has(theme) && hash(seed * 5.1 + 9) < 0.85 ? HAIR.dark : HAIR.any;
  return {
    build,
    top,
    legs: new THREE.Color(pick(LEGS, 2)),
    skin: new THREE.Color(hash(seed * 7.7 + 5) < VISITORS ? pick(WORLD_SKIN, 6) : pick(SKIN[theme], 3)),
    hair: new THREE.Color(pick(hairList, 4)),
  };
}

/* ---------- the instanced figures ---------- */

/**
 * Send this frame's first `count` instances to the GPU, and only those: the
 * buffers are sized for a crowd, and re-sending all of them every frame was
 * most of the cost of drawing people.
 */
export function upload(attr: THREE.BufferAttribute, count: number): void {
  if (count <= 0) return;
  attr.clearUpdateRanges();
  attr.addUpdateRange(0, count * attr.itemSize);
  attr.needsUpdate = true;
}

/** One instanced mesh per build, with outfit and walk attributes; filled each frame. */
export class People {
  readonly group = new THREE.Group();
  private meshes = {} as Record<Build, THREE.InstancedMesh>;
  private counts = {} as Record<Build, number>;
  private attrs = {} as Record<Build, { legs: THREE.InstancedBufferAttribute; skin: THREE.InstancedBufferAttribute; hair: THREE.InstancedBufferAttribute; walk: THREE.InstancedBufferAttribute }>;

  constructor(glow: { value: number }, max: number) {
    const material = peopleMaterial(glow);
    for (const b of BUILDS) {
      // Riders and children are fewer; everyone else could all be one build in a busy street.
      const n = b === 'rider' ? 160 : max;
      const geometry = buildGeometry(b);
      const attr = (size: number) => new THREE.InstancedBufferAttribute(new Float32Array(n * size), size).setUsage(THREE.DynamicDrawUsage) as THREE.InstancedBufferAttribute;
      const a = { legs: attr(3), skin: attr(3), hair: attr(3), walk: attr(3) };
      geometry.setAttribute('aLegs', a.legs);
      geometry.setAttribute('aSkin', a.skin);
      geometry.setAttribute('aHair', a.hair);
      geometry.setAttribute('aWalk', a.walk);
      const mesh = new THREE.InstancedMesh(geometry, material, n);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3);
      mesh.frustumCulled = false;
      mesh.count = 0;
      mesh.castShadow = true;
      this.meshes[b] = mesh;
      this.attrs[b] = a;
      this.counts[b] = 0;
      this.group.add(mesh);
    }
  }

  begin(): void {
    for (const b of BUILDS) this.counts[b] = 0;
  }

  /** Add a figure: where (matrix), what they wear, and how they move. */
  add(o: Outfit, matrix: THREE.Matrix4, phase: number, walk: number, mode: Mode): void {
    const mesh = this.meshes[o.build];
    const i = this.counts[o.build];
    if (i >= mesh.instanceMatrix.count) return;
    this.counts[o.build] = i + 1;
    mesh.setMatrixAt(i, matrix);
    mesh.setColorAt(i, o.top);
    const a = this.attrs[o.build];
    a.legs.setXYZ(i, o.legs.r, o.legs.g, o.legs.b);
    a.skin.setXYZ(i, o.skin.r, o.skin.g, o.skin.b);
    a.hair.setXYZ(i, o.hair.r, o.hair.g, o.hair.b);
    a.walk.setXYZ(i, phase, walk, mode);
  }

  finish(): void {
    for (const b of BUILDS) {
      const mesh = this.meshes[b];
      const n = (mesh.count = this.counts[b]);
      upload(mesh.instanceMatrix, n);
      if (mesh.instanceColor) upload(mesh.instanceColor, n);
      for (const a of Object.values(this.attrs[b])) upload(a, n);
    }
  }

  /** How many figures of each build were drawn (for checks). */
  get drawn(): Record<Build, number> {
    return { ...this.counts };
  }
}

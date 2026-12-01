/**
 * Miniature-model buildings: each footprint extruded into walls with a real
 * facade (glass, brick, shuttered shophouse, tiled concrete, shikumen brick,
 * sandstone, render, concrete balconies), a shopfront band with awnings at
 * street level where there are shops, and a roof of its own colour. Windows
 * light up one by one at night: each window cell is lit if a per-window hash
 * falls under the building's share of lit windows for the hour.
 *
 * Facade textures are drawn on canvases at start-up (no downloads), white
 * where the wall is, so each building's colour tints them.
 */
import * as THREE from 'three';
import { FACADES, type Facade, type FacadeChoice } from '../culture/facades.ts';
import { ramp } from './models.ts';

export interface BuildingSpec {
  ring: [number, number][];
  /** Toy heights (m). */
  height: number;
  base: number;
  choice: FacadeChoice;
  /** 0 … 1, varies which windows are lit. */
  seed: number;
  /** Index into the neighbourhood's buildings (for window shares). */
  index: number;
  /** The year it went up ("Watch it grow"); always standing if left out. */
  birth?: number;
}

type Style = Facade | 'shop';

/** Real size of one texture tile (one bay wide, one floor high) and where its window is (u0, v0, u1, v1). */
export const STYLES: Record<Style, { bay: number; floor: number; win: [number, number, number, number] }> = {
  glass: { bay: 3, floor: 3.2, win: [0.06, 0.14, 0.94, 0.95] },
  brick: { bay: 3.2, floor: 3.2, win: [0.3, 0.22, 0.7, 0.82] },
  shophouse: { bay: 4.5, floor: 3.6, win: [0.34, 0.2, 0.66, 0.82] },
  tiled: { bay: 3.5, floor: 3, win: [0.14, 0.36, 0.86, 0.88] },
  shikumen: { bay: 4, floor: 3.4, win: [0.32, 0.24, 0.68, 0.8] },
  sandstone: { bay: 3.6, floor: 3.6, win: [0.32, 0.2, 0.68, 0.84] },
  rendered: { bay: 3.4, floor: 3, win: [0.3, 0.28, 0.7, 0.8] },
  concrete: { bay: 3, floor: 3, win: [0.08, 0.3, 0.92, 0.9] },
  // The shopfront texture spans four shops (each with its own awning colour).
  shop: { bay: 20, floor: 4.2, win: [0.0, 0.06, 1, 0.68] },
};
/** Height of the shopfront band (m). */
export const SHOP_HEIGHT = 4.2;

const PX = 128;

/** Draw one facade tile: white wall (tinted per building), dark windows, frames and details. */
function drawFacade(style: Style): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = style === 'shop' ? PX * 4 : PX;
  c.height = PX;
  const g = c.getContext('2d')!;
  const W = c.width;
  const H = PX;
  // Canvas y runs down; texture v runs up. Helpers take v from the bottom.
  const rect = (u0: number, v0: number, u1: number, v1: number, fill: string) => {
    g.fillStyle = fill;
    g.fillRect(u0 * W, (1 - v1) * H, (u1 - u0) * W, (v1 - v0) * H);
  };
  const glassFill = (u0: number, v0: number, u1: number, v1: number, top = '#8fa6c4', bottom = '#5d6f8f') => {
    const grad = g.createLinearGradient(0, (1 - v1) * H, 0, (1 - v0) * H);
    grad.addColorStop(0, top);
    grad.addColorStop(1, bottom);
    g.fillStyle = grad;
    g.fillRect(u0 * W, (1 - v1) * H, (u1 - u0) * W, (v1 - v0) * H);
  };
  const lines = (every: number, colour: string, offsetRows = false) => {
    g.fillStyle = colour;
    for (let y = 0; y < H; y += every) {
      g.fillRect(0, y, W, 1);
      const shift = offsetRows && (y / every) % 2 ? every : 0;
      for (let x = shift; x < W; x += every * 2) g.fillRect(x, y, 1, every);
    }
  };
  rect(0, 0, 1, 1, '#ffffff');
  const [u0, v0, u1, v1] = STYLES[style].win;
  switch (style) {
    case 'glass':
      glassFill(0, 0, 1, 1, '#c9dbee', '#7f97b8');
      rect(0, 0, 1, 0.12, '#e8edf4'); // floor slab
      rect(0, 0, 0.04, 1, '#eef2f7');
      rect(0.96, 0, 1, 1, '#eef2f7');
      g.fillStyle = 'rgba(255,255,255,0.35)';
      g.beginPath();
      g.moveTo(W * 0.2, H * 0.1);
      g.lineTo(W * 0.45, H * 0.1);
      g.lineTo(W * 0.15, H * 0.85);
      g.lineTo(W * 0.05, H * 0.85);
      g.fill();
      break;
    case 'brick':
      lines(8, 'rgba(120,80,70,0.18)', true);
      rect(u0 - 0.05, v0 - 0.05, u1 + 0.05, v1 + 0.04, '#f7f4f0'); // stone surround
      glassFill(u0, v0, u1, v1);
      rect(u0, (v0 + v1) / 2 - 0.015, u1, (v0 + v1) / 2 + 0.015, '#f7f4f0'); // sash
      rect(u0 - 0.07, v1 + 0.04, u1 + 0.07, v1 + 0.09, '#e8ddd6'); // lintel
      break;
    case 'shophouse':
      rect(0, 0.88, 1, 1, '#fff6e6'); // cornice band
      rect(0, 0.88, 1, 0.9, '#d9cbbd');
      rect(0.04, 0, 0.08, 1, '#f3ece2'); // pilasters
      rect(0.92, 0, 0.96, 1, '#f3ece2');
      glassFill(u0, v0, u1, v1, '#7d8fa8', '#55627e');
      rect(u0 - 0.13, v0, u0 - 0.01, v1, '#7fae95'); // shutters
      rect(u1 + 0.01, v0, u1 + 0.13, v1, '#7fae95');
      for (let k = 0; k < 6; k++) {
        rect(u0 - 0.13, v0 + (k * (v1 - v0)) / 6, u0 - 0.01, v0 + (k * (v1 - v0)) / 6 + 0.01, '#5f8d76');
        rect(u1 + 0.01, v0 + (k * (v1 - v0)) / 6, u1 + 0.13, v0 + (k * (v1 - v0)) / 6 + 0.01, '#5f8d76');
      }
      rect(u0 - 0.02, v1, u1 + 0.02, v1 + 0.05, '#f7f2ea');
      break;
    case 'tiled':
      lines(10, 'rgba(90,90,110,0.12)');
      rect(0, 0, 1, 0.3, '#eef0f4'); // balcony slab
      rect(0.04, 0.3, 0.96, 0.33, '#c8ccd6'); // railing top
      for (let x = 0.06; x < 0.95; x += 0.06) rect(x, 0.05, x + 0.01, 0.3, '#d6d9e1');
      glassFill(u0, v0, u1, v1, '#9fb2cb', '#6a7b98');
      rect((u0 + u1) / 2 - 0.01, v0, (u0 + u1) / 2 + 0.01, v1, '#e6e8ee');
      break;
    case 'shikumen':
      lines(7, 'rgba(80,80,90,0.2)', true);
      rect(0, 0, 1, 0.08, '#c98a7e'); // red trim band
      rect(u0 - 0.05, v0 - 0.04, u1 + 0.05, v1 + 0.05, '#b5776c');
      glassFill(u0, v0, u1, v1, '#8a95a8', '#5b6479');
      rect(u0, (v0 + v1) / 2 - 0.012, u1, (v0 + v1) / 2 + 0.012, '#b5776c');
      break;
    case 'sandstone':
      lines(16, 'rgba(150,120,90,0.18)', true);
      rect(u0 - 0.05, v0 - 0.04, u1 + 0.05, v1, '#fbf3e6');
      glassFill(u0, v0, u1, v1 - 0.08);
      g.fillStyle = '#5d6f8f';
      g.beginPath();
      g.arc(((u0 + u1) / 2) * W, (1 - (v1 - 0.08)) * H, ((u1 - u0) / 2) * W, Math.PI, 0);
      g.fill();
      break;
    case 'rendered':
      rect(u0 - 0.03, v0 - 0.03, u1 + 0.03, v1 + 0.03, '#fbfaf8');
      glassFill(u0, v0, u1, v1);
      rect(u0 - 0.06, v0 - 0.06, u1 + 0.06, v0 - 0.02, '#e9e5e0'); // sill
      rect((u0 + u1) / 2 - 0.012, v0, (u0 + u1) / 2 + 0.012, v1, '#f4f2ef');
      break;
    case 'concrete':
      rect(0, 0, 1, 0.24, '#f3f2f0'); // balcony slab
      rect(0, 0.24, 1, 0.27, '#d7d5d2');
      glassFill(u0, v0, u1, v1, '#a6b6cc', '#6e7f9b');
      for (let x = 0.2; x < 0.9; x += 0.25) rect(x, v0, x + 0.015, v1, '#e9e8e6');
      break;
    case 'shop': {
      // Four shops: glass fronts, doors, and striped awnings in different colours.
      const awnings = ['#ff8f8f', '#7cc6fe', '#ffd166', '#8fdc9a'];
      for (let k = 0; k < 4; k++) {
        const a = k / 4;
        const b = (k + 1) / 4;
        rect(a, 0, b, 1, '#f4efe8');
        glassFill(a + 0.02, 0.06, b - 0.02, 0.68, '#cfe0ef', '#8ea6c2');
        rect(a + 0.09, 0.06, a + 0.14, 0.62, '#e8e2da'); // door frame
        for (let s = 0; s < 8; s++) rect(a + ((b - a) * s) / 8, 0.7, a + ((b - a) * (s + 0.5)) / 8, 0.9, awnings[k]);
        for (let s = 0; s < 8; s++) rect(a + ((b - a) * (s + 0.5)) / 8, 0.7, a + ((b - a) * (s + 1)) / 8, 0.9, '#ffffff');
        rect(a, 0.9, b, 1, '#e6ddd2'); // sign band
      }
      break;
    }
  }
  return c;
}

const textures = new Map<Style, THREE.CanvasTexture>();
/** Each facade texture's average colour (linear), what it settles to from far away. */
const means = new Map<Style, THREE.Color>();
const toLinear = (c: number) => {
  const v = c / 255;
  return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
};
function meanOf(canvas: HTMLCanvasElement): THREE.Color {
  const d = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height).data;
  let r = 0;
  let g = 0;
  let b = 0;
  for (let i = 0; i < d.length; i += 4) {
    r += toLinear(d[i]);
    g += toLinear(d[i + 1]);
    b += toLinear(d[i + 2]);
  }
  const n = d.length / 4;
  return new THREE.Color(r / n, g / n, b / n);
}
function texture(style: Style): THREE.CanvasTexture {
  let t = textures.get(style);
  if (!t) {
    const canvas = drawFacade(style);
    means.set(style, meanOf(canvas));
    t = new THREE.CanvasTexture(canvas);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    textures.set(style, t);
  }
  return t;
}

/** Shared night uniforms for every building material. */
export const nightUniforms = { uNight: { value: 0 }, uWinColour: { value: new THREE.Color('#ffd98a') }, uSnow: { value: 0 }, uYear: { value: 100_000 } };

/** Buildings rise from their base over a second or so once their year comes (and aren't there before). */
const RISE_VERTEX = `float grow = clamp((uYear - aBirth) / 1.2, 0.0, 1.0);
grow = grow * grow * (3.0 - 2.0 * grow);
transformed.y = aBase + (transformed.y - aBase) * grow;
vGrow = grow;`;
const RISE_DECL = 'attribute float aBirth;\nattribute float aBase;\nuniform float uYear;\nvarying float vGrow;';

/** A facade material: toon-shaded, tinted per building, with windows that light one by one at night. */
function facadeMaterial(style: Style): THREE.MeshToonMaterial {
  const m = new THREE.MeshToonMaterial({ map: texture(style), vertexColors: style !== 'shop', gradientMap: ramp });
  const [u0, v0, u1, v1] = STYLES[style].win;
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, nightUniforms, { uWin: { value: new THREE.Vector4(u0, v0, u1, v1) }, uMean: { value: means.get(style) ?? new THREE.Color(1, 1, 1) } });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nattribute float aSeed;\nattribute float aLit;\nvarying float vSeed;\nvarying float vLit;\nvarying float vY;\n${RISE_DECL}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvSeed = aSeed;\nvLit = aLit;\nvY = position.y;\n${RISE_VERTEX}`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uNight;\nuniform vec3 uWinColour;\nuniform vec4 uWin;\nuniform vec3 uMean;\nvarying float vSeed;\nvarying float vLit;\nvarying float vY;\nvarying float vGrow;')
      .replace('#include <clipping_planes_fragment>', 'if (vGrow < 0.002) discard;\n#include <clipping_planes_fragment>')
      .replace(
        '#include <map_fragment>',
        `#ifdef USE_MAP
          vec4 sampledDiffuseColor = texture2D( map, vMapUv );
          sampledDiffuseColor.rgb = mix(uMean, sampledDiffuseColor.rgb, max(detail, 0.35));
          diffuseColor *= sampledDiffuseColor;
        #endif
        // A soft shade low on the walls gives the blocks weight.
        diffuseColor.rgb *= mix(0.8, 1.0, smoothstep(0.0, 7.0, vY));`,
      )
      .replace(
        'vec3 totalEmissiveRadiance = emissive;',
        `vec3 totalEmissiveRadiance = emissive;
        // How many pixels a window cell covers: close up, windows one by one; far off, a calm even wall.
        vec2 fw = fwidth(vMapUv);
        float cellPx = 1.0 / max(max(fw.x, fw.y), 1e-4);
        float detail = smoothstep(4.0, 10.0, cellPx);
        {
          // One decision per window: small, whole-number inputs keep the hash steady across the window.
          vec2 cell = mod(floor(vMapUv), 256.0);
          vec2 f = fract(vMapUv);
          float inWin = step(uWin.x, f.x) * step(f.x, uWin.z) * step(uWin.y, f.y) * step(f.y, uWin.w);
          float s = floor(vSeed * 997.0 + 0.5);
          float r = fract(sin(cell.x * 12.9898 + cell.y * 78.233 + s * 0.731) * 43758.5453);
          float each = inWin * step(r, vLit);
          // From afar: the same light, spread evenly (no speckle).
          float even = vLit * (uWin.z - uWin.x) * (uWin.w - uWin.y);
          totalEmissiveRadiance += uWinColour * mix(0.42, 0.75, detail) * mix(even, each, detail) * uNight;
        }`,
      );
  };
  return m;
}

/** Roofs: their own colour with soft tile ridges, and white when snow settles. */
function roofMaterial(): THREE.MeshToonMaterial {
  const m = new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: ramp });
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, nightUniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nvarying vec2 vRoof;\n${RISE_DECL}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvRoof = position.xz;\n${RISE_VERTEX}`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uSnow;\nvarying vec2 vRoof;\nvarying float vGrow;')
      .replace('#include <clipping_planes_fragment>', 'if (vGrow < 0.002) discard;\n#include <clipping_planes_fragment>')
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        diffuseColor.rgb *= 0.96 + 0.04 * smoothstep(0.3, 0.7, abs(fract(vRoof.x * 0.33 + vRoof.y * 0.12) - 0.5) * 2.0);
        // Roofs a touch lighter than the walls below them, so blocks read clearly from above.
        diffuseColor.rgb = min(vec3(1.0), diffuseColor.rgb * 1.12);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.97, 0.97, 1.0), uSnow);`,
      );
  };
  return m;
}

/** Collects one mesh's vertices, with which building each vertex belongs to. */
class Builder {
  pos: number[] = [];
  nor: number[] = [];
  uv: number[] = [];
  col: number[] = [];
  seed: number[] = [];
  owner: number[] = [];
  idx: number[] = [];
  births: number[] = [];
  bases: number[] = [];
  /** The building being added: the year it went up, and its base. */
  birth = -100_000;
  base = 0;

  vertex(x: number, y: number, z: number, n: [number, number, number], u: number, v: number, c: THREE.Color, seed: number, owner: number): number {
    this.pos.push(x, y, z);
    this.nor.push(...n);
    this.uv.push(u, v);
    this.col.push(c.r, c.g, c.b);
    this.seed.push(seed);
    this.owner.push(owner);
    this.births.push(this.birth);
    this.bases.push(this.base);
    return this.pos.length / 3 - 1;
  }

  geometry(): { geometry: THREE.BufferGeometry; owner: Int32Array } {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('aSeed', new THREE.Float32BufferAttribute(this.seed, 1));
    g.setAttribute('aBirth', new THREE.Float32BufferAttribute(this.births, 1));
    g.setAttribute('aBase', new THREE.Float32BufferAttribute(this.bases, 1));
    const lit = new THREE.Float32BufferAttribute(new Float32Array(this.seed.length), 1);
    lit.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('aLit', lit);
    g.setIndex(this.idx);
    return { geometry: g, owner: Int32Array.from(this.owner) };
  }
}

/** Signed area of a ring in the x–z plane (positive: the interior lies to +z of the first edge's left). */
export function signedArea(pts: { x: number; z: number }[]): number {
  let a = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    const q = pts[(i + 1) % pts.length];
    a += p.x * q.z - q.x * p.z;
  }
  return a / 2;
}

/** Walls for one stretch of height (from y0 to y1), with UVs in bays and floors. */
function walls(b: Builder, pts: { x: number; z: number }[], y0: number, y1: number, vStart: number, style: Style, c: THREE.Color, seed: number, owner: number): void {
  const { bay, floor } = STYLES[style];
  const outward = signedArea(pts) > 0 ? 1 : -1;
  let along = seed * 7 * bay; // start each building at a different bay so neighbours don't align
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const q = pts[(i + 1) % pts.length];
    const dx = q.x - a.x;
    const dz = q.z - a.z;
    const len = Math.hypot(dx, dz);
    if (len < 0.05) continue;
    const n: [number, number, number] = [(outward * dz) / len, 0, (-outward * dx) / len];
    const u0 = along / bay;
    const u1 = (along + len) / bay;
    const va = vStart;
    const vb = vStart + (y1 - y0) / floor;
    const i0 = b.vertex(a.x, y0, a.z, n, u0, va, c, seed, owner);
    const i1 = b.vertex(q.x, y0, q.z, n, u1, va, c, seed, owner);
    const i2 = b.vertex(q.x, y1, q.z, n, u1, vb, c, seed, owner);
    const i3 = b.vertex(a.x, y1, a.z, n, u0, vb, c, seed, owner);
    // Counter-clockwise seen from outside.
    if (outward > 0) b.idx.push(i0, i2, i1, i0, i3, i2);
    else b.idx.push(i0, i1, i2, i0, i2, i3);
    along += len;
  }
}

/** A flat roof, triangulated, facing up. */
function roof(b: Builder, pts: { x: number; z: number }[], y: number, c: THREE.Color, owner: number): void {
  const contour = pts.map((p) => new THREE.Vector2(p.x, p.z));
  const tris = THREE.ShapeUtils.triangulateShape(contour, []);
  const base = pts.map((p) => b.vertex(p.x, y, p.z, [0, 1, 0], 0, 0, c, 0, owner));
  for (const [i, j, k] of tris) {
    const a = pts[i];
    const p = pts[j];
    const q = pts[k];
    // Upward-facing: (p − a) × (q − a) must point to +y.
    const up = (p.z - a.z) * (q.x - a.x) - (p.x - a.x) * (q.z - a.z);
    if (up >= 0) b.idx.push(base[i], base[j], base[k]);
    else b.idx.push(base[i], base[k], base[j]);
  }
}

export interface BuiltMeshes {
  meshes: THREE.Mesh[];
  /** Per mesh: which building each vertex belongs to (to update lit windows). */
  owners: Int32Array[];
}

/** Each facade style's (and the roofs') merged geometry, and which building each vertex belongs to. */
export function buildingGeometry(
  specs: BuildingSpec[],
  toLocal: (lng: number, lat: number) => { x: number; z: number },
): { style: Style | 'roof'; geometry: THREE.BufferGeometry; owner: Int32Array }[] {
  const byStyle = new Map<Style, Builder>();
  const get = (s: Style) => {
    let b = byStyle.get(s);
    if (!b) byStyle.set(s, (b = new Builder()));
    return b;
  };
  const roofs = new Builder();
  const colour = new THREE.Color();
  const white = new THREE.Color('#ffffff');
  for (const s of specs) {
    const ring = s.ring[0][0] === s.ring.at(-1)![0] && s.ring[0][1] === s.ring.at(-1)![1] ? s.ring.slice(0, -1) : s.ring;
    if (ring.length < 3) continue;
    const pts = ring.map(([lng, lat]) => toLocal(lng, lat));
    if (Math.abs(signedArea(pts)) < 1) continue;
    colour.set(s.choice.colour);
    const shop = s.choice.shopfront && s.base < 1 && s.height > SHOP_HEIGHT + 2;
    for (const b of [get('shop'), get(s.choice.facade), roofs]) {
      b.birth = s.birth ?? -100_000;
      b.base = s.base;
    }
    if (shop) {
      walls(get('shop'), pts, s.base, SHOP_HEIGHT, 0, 'shop', white, s.seed, s.index);
      walls(get(s.choice.facade), pts, SHOP_HEIGHT, s.height, 0, s.choice.facade, colour, s.seed, s.index);
    } else {
      walls(get(s.choice.facade), pts, s.base, s.height, 0, s.choice.facade, colour, s.seed, s.index);
    }
    roof(roofs, pts, s.height, colour.set(s.choice.roof), s.index);
  }
  const out: { style: Style | 'roof'; geometry: THREE.BufferGeometry; owner: Int32Array }[] = [];
  for (const style of [...FACADES, 'shop'] as Style[]) {
    const b = byStyle.get(style);
    if (b?.idx.length) out.push({ style, ...b.geometry() });
  }
  if (roofs.idx.length) out.push({ style: 'roof', ...roofs.geometry() });
  return out;
}

/** Build every building of a neighbourhood into a handful of meshes (one per facade style, shops, roofs). */
export function buildBuildings(specs: BuildingSpec[], toLocal: (lng: number, lat: number) => { x: number; z: number }): BuiltMeshes {
  const meshes: THREE.Mesh[] = [];
  const owners: Int32Array[] = [];
  for (const { style, geometry, owner } of buildingGeometry(specs, toLocal)) {
    const mesh = new THREE.Mesh(geometry, style === 'roof' ? roofMaterial() : facadeMaterial(style));
    mesh.frustumCulled = false;
    meshes.push(mesh);
    owners.push(owner);
  }
  return { meshes, owners };
}

/** Light each building's windows to its share (0 … 1), in the order of the specs' `index`. */
export function setLitShares(built: BuiltMeshes, shares: ArrayLike<number>): void {
  built.meshes.forEach((mesh, k) => {
    const lit = mesh.geometry.getAttribute('aLit') as THREE.BufferAttribute;
    const owner = built.owners[k];
    const arr = lit.array as Float32Array;
    for (let i = 0; i < owner.length; i++) arr[i] = shares[owner[i]] ?? 0;
    lit.needsUpdate = true;
  });
}

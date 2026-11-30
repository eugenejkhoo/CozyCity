/**
 * Toy models, all original: soft rounded cars, chubby townsfolk with a little
 * sprout on their heads, park benches, umbrellas, pigeons, boats and lamps.
 * Built from primitives (no downloaded assets), in metres, y up, base at y = 0.
 */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const at = (g: THREE.BufferGeometry, x: number, y: number, z: number) => g.translate(x, y, z);
/** mergeGeometries needs all parts indexed or none; make them all non-indexed. */
const flat = (g: THREE.BufferGeometry) => (g.index ? g.toNonIndexed() : g);

/** Cel-shading ramp: three soft bands make everything look like painted toys. */
const ramp = (() => {
  const t = new THREE.DataTexture(new Uint8Array([150, 205, 255]), 3, 1, THREE.RedFormat);
  t.minFilter = THREE.NearestFilter;
  t.magFilter = THREE.NearestFilter;
  t.needsUpdate = true;
  return t;
})();

/**
 * A toon material whose per-instance colour can also glow (used for townsfolk
 * and lanterns after dark). `glow` is a shared uniform, 0 … 1.
 */
export function toon(glow?: { value: number }, base = '#ffffff'): THREE.MeshToonMaterial {
  const m = new THREE.MeshToonMaterial({ color: base, gradientMap: ramp });
  if (glow) {
    m.onBeforeCompile = (shader) => {
      shader.uniforms.uGlow = glow;
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform float uGlow;')
        .replace('vec3 totalEmissiveRadiance = emissive;', 'vec3 totalEmissiveRadiance = emissive;\n#ifdef USE_INSTANCING_COLOR\ntotalEmissiveRadiance += vColor * uGlow;\n#endif');
    };
  }
  return m;
}

/** Soft round glow texture for light pools and crowd glows. */
export const glowTexture = (() => {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.45, 'rgba(255,255,255,0.45)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
})();

/** Additive, depth-tested but not depth-writing: light that pools on the ground. */
export function lightMaterial(color: string): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({
    color,
    map: glowTexture,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
}

/** A flat disc on the ground, radius 1 (scaled per instance). */
export const pool = () => new THREE.CircleGeometry(1, 24).rotateX(-Math.PI / 2).translate(0, 0.08, 0);

export const car = {
  body: () => at(new RoundedBoxGeometry(4.2, 1.3, 2.0, 2, 0.5), 0, 0.75, 0),
  cabin: () => at(new RoundedBoxGeometry(2.3, 0.95, 1.75, 2, 0.42), -0.35, 1.72, 0),
  /** Headlamps (warm) and tail lamps (red), coloured per vertex. */
  lamps: () => {
    const parts: THREE.BufferGeometry[] = [];
    for (const [x, colour] of [
      [2.12, new THREE.Color('#fff2b8')],
      [-2.12, new THREE.Color('#ff5a6e')],
    ] as [number, THREE.Color][]) {
      for (const z of [-0.6, 0.6]) {
        const g = at(new THREE.BoxGeometry(0.1, 0.24, 0.36), x, 0.85, z);
        const n = g.attributes.position.count;
        g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(Array.from({ length: n }, () => [colour.r, colour.g, colour.b]).flat()), 3));
        parts.push(g);
      }
    }
    return mergeGeometries(parts)!;
  },
};

/** Townsfolk: a chubby rounded body, a big round head, stubby arms and a tiny sprout. */
export function folk(): THREE.BufferGeometry {
  // Modest polygon counts: hundreds of these are drawn at once.
  const body = at(new THREE.CapsuleGeometry(0.42, 0.36, 4, 10), 0, 0.62, 0);
  const head = at(new THREE.SphereGeometry(0.46, 12, 9), 0, 1.5, 0);
  const armL = at(new THREE.SphereGeometry(0.15, 6, 5), 0, 0.86, 0.47);
  const armR = at(new THREE.SphereGeometry(0.15, 6, 5), 0, 0.86, -0.47);
  const sprout = at(new THREE.SphereGeometry(0.11, 6, 4).scale(0.7, 1.4, 0.7), 0.04, 2.02, 0);
  return mergeGeometries([body, head, armL, armR, sprout].map(flat))!;
}

export function umbrella(): THREE.BufferGeometry {
  const canopy = at(new THREE.ConeGeometry(0.8, 0.4, 12, 1), 0, 2.6, 0);
  const handle = at(new THREE.CylinderGeometry(0.03, 0.03, 0.85, 6), 0, 2.05, 0);
  return mergeGeometries([flat(canopy), flat(handle)])!;
}

export function bench(): THREE.BufferGeometry {
  const seat = at(new RoundedBoxGeometry(1.7, 0.16, 0.6, 1, 0.06), 0, 0.46, 0);
  const back = at(new RoundedBoxGeometry(1.7, 0.5, 0.12, 1, 0.05), 0, 0.8, -0.3);
  const legL = at(new THREE.BoxGeometry(0.12, 0.46, 0.5), -0.7, 0.23, 0);
  const legR = at(new THREE.BoxGeometry(0.12, 0.46, 0.5), 0.7, 0.23, 0);
  return mergeGeometries([seat, back, legL, legR].map(flat))!;
}

export const bird = {
  body: () => {
    const b = at(new THREE.SphereGeometry(0.2, 10, 8).scale(1.35, 0.95, 0.95), 0, 0.26, 0);
    const head = at(new THREE.SphereGeometry(0.12, 8, 6), 0.24, 0.44, 0);
    const beak = at(new THREE.ConeGeometry(0.035, 0.1, 5).rotateZ(-Math.PI / 2), 0.38, 0.43, 0);
    return mergeGeometries([b, head, beak].map(flat))!;
  },
  /** Wings, only drawn while flying (flapped by scaling). */
  wings: () => {
    const l = at(new THREE.BoxGeometry(0.22, 0.02, 0.42), 0, 0.3, 0.3);
    const r = at(new THREE.BoxGeometry(0.22, 0.02, 0.42), 0, 0.3, -0.3);
    return mergeGeometries([l, r])!;
  },
};

export const boat = {
  hull: () => at(new RoundedBoxGeometry(6, 1.1, 2.6, 2, 0.45), 0, 0.25, 0),
  cabin: () => at(new RoundedBoxGeometry(2.4, 1.1, 1.9, 2, 0.35), -0.5, 1.3, 0),
  lantern: () => at(new THREE.SphereGeometry(0.28, 10, 8), 1.1, 1.9, 0),
};

export const lamp = {
  post: () => {
    const post = at(new THREE.CylinderGeometry(0.07, 0.1, 4.4, 6), 0, 2.2, 0);
    const cap = at(new THREE.SphereGeometry(0.34, 10, 8).scale(1, 0.6, 1), 0, 4.62, 0);
    return mergeGeometries([flat(post), flat(cap)])!;
  },
  bulb: () => at(new THREE.SphereGeometry(0.26, 10, 8), 0, 4.45, 0),
};

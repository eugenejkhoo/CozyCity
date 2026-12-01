/**
 * Toy models, all original: soft rounded cars, chubby townsfolk with a little
 * sprout on their heads, park benches, umbrellas, pigeons, boats and lamps.
 * Built from primitives (no downloaded assets), in metres, y up, base at y = 0.
 */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export const at = (g: THREE.BufferGeometry, x: number, y: number, z: number) => g.translate(x, y, z);
/** mergeGeometries needs all parts indexed or none; make them all non-indexed. */
const flat = (g: THREE.BufferGeometry) => (g.index ? g.toNonIndexed() : g);

/** Cel-shading ramp: three soft bands make everything look like painted toys. */
export const ramp = (() => {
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
/** Snow cover (0 … 1) for everything that can hold snow: tree tops, roofs, parked cars, landmarks. */
export const snowCover = { value: 0 };

export function toon(glow?: { value: number }, base = '#ffffff', vertexColors = false, snow = false): THREE.MeshToonMaterial {
  const m = new THREE.MeshToonMaterial({ color: base, gradientMap: ramp, vertexColors });
  if (snow && !glow) {
    m.onBeforeCompile = (shader) => {
      shader.uniforms.uSnow = snowCover;
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform float uSnow;')
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${SNOW_GLSL}`);
    };
  }
  if (glow) {
    m.onBeforeCompile = (shader) => {
      shader.uniforms.uGlow = glow;
      shader.uniforms.uSnow = snowCover;
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform float uGlow;\nuniform float uSnow;')
        .replace('#include <normal_fragment_maps>', snow ? `#include <normal_fragment_maps>\n${SNOW_GLSL}` : '#include <normal_fragment_maps>')
        // USE_COLOR is what reaches the fragment shader (for vertex or per-instance colours);
        // meshes with neither glow in their material colour.
        .replace(
          'vec3 totalEmissiveRadiance = emissive;',
          'vec3 totalEmissiveRadiance = emissive;\n#if defined( USE_COLOR ) || defined( USE_COLOR_ALPHA )\ntotalEmissiveRadiance += vColor.rgb * uGlow;\n#else\ntotalEmissiveRadiance += diffuse * uGlow;\n#endif',
        );
    };
  }
  return m;
}

/** Upward-facing surfaces whiten with snow (the layer's view space has y up). */
const SNOW_GLSL = 'diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.96, 0.97, 1.0), uSnow * smoothstep(0.45, 0.85, normal.y));';

/** Soft round glow texture for light pools and crowd glows. */
export const glowTexture = (() => {
  // (Outside a browser, as in unit tests, there's nothing to draw on.)
  if (typeof document === 'undefined') return new THREE.Texture();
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

/** Paint every vertex of a geometry one colour (multiplied with the instance colour). */
export function paint(g: THREE.BufferGeometry, hex: string): THREE.BufferGeometry {
  const c = new THREE.Color(hex);
  const n = g.attributes.position.count;
  const arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) arr.set([c.r, c.g, c.b], i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return g;
}

export const merge = (parts: THREE.BufferGeometry[]) => mergeGeometries(parts.map(flat))!;

/**
 * Townsfolk: a chubby rounded body, a big round head with two dot eyes and
 * rosy cheeks, stubby arms and a tiny sprout. Faces look along +x (forward).
 * Vertex colours: white takes the person's colour; eyes stay dark.
 */
export function folk(): THREE.BufferGeometry {
  // Modest polygon counts: hundreds of these are drawn at once.
  const body = paint(at(new THREE.CapsuleGeometry(0.4, 0.3, 4, 10), 0, 0.58, 0), '#ffffff');
  const head = paint(at(new THREE.SphereGeometry(0.52, 14, 10), 0, 1.42, 0), '#ffffff');
  const armL = paint(at(new THREE.SphereGeometry(0.14, 6, 5), 0, 0.82, 0.45), '#ffffff');
  const armR = paint(at(new THREE.SphereGeometry(0.14, 6, 5), 0, 0.82, -0.45), '#ffffff');
  const sprout = paint(at(new THREE.SphereGeometry(0.1, 6, 4).scale(0.7, 1.4, 0.7), 0.04, 1.98, 0), '#e9ffe9');
  const eyeL = paint(at(new THREE.SphereGeometry(0.065, 6, 5), 0.47, 1.48, 0.16), '#2a2238');
  const eyeR = paint(at(new THREE.SphereGeometry(0.065, 6, 5), 0.47, 1.48, -0.16), '#2a2238');
  const cheekL = paint(at(new THREE.SphereGeometry(0.075, 6, 4).scale(0.4, 0.7, 1), 0.46, 1.36, 0.29), '#ff9fb2');
  const cheekR = paint(at(new THREE.SphereGeometry(0.075, 6, 4).scale(0.4, 0.7, 1), 0.46, 1.36, -0.29), '#ff9fb2');
  return merge([body, head, armL, armR, sprout, eyeL, eyeR, cheekL, cheekR]);
}

/** A round little dog: body, head, floppy ears, tail; a dark nose. Faces +x. */
export function dog(): THREE.BufferGeometry {
  const body = paint(at(new THREE.CapsuleGeometry(0.22, 0.45, 3, 8).rotateZ(Math.PI / 2), 0, 0.42, 0), '#ffffff');
  const head = paint(at(new THREE.SphereGeometry(0.24, 10, 8), 0.45, 0.62, 0), '#ffffff');
  const earL = paint(at(new THREE.SphereGeometry(0.09, 6, 4).scale(0.6, 1.4, 0.8), 0.42, 0.66, 0.2), '#d9c7b8');
  const earR = paint(at(new THREE.SphereGeometry(0.09, 6, 4).scale(0.6, 1.4, 0.8), 0.42, 0.66, -0.2), '#d9c7b8');
  const nose = paint(at(new THREE.SphereGeometry(0.05, 5, 4), 0.68, 0.62, 0), '#2a2238');
  const tail = paint(at(new THREE.CylinderGeometry(0.03, 0.05, 0.28, 5).rotateZ(-0.7), -0.45, 0.6, 0), '#ffffff');
  const legs = [-0.2, 0.2].flatMap((x) => [-0.1, 0.1].map((z) => paint(at(new THREE.CylinderGeometry(0.06, 0.06, 0.25, 5), x, 0.13, z), '#ffffff')));
  return merge([body, head, earL, earR, nose, tail, ...legs]);
}

/** A balloon on a string, held at the hand. */
export function balloon(): THREE.BufferGeometry {
  const ball = paint(at(new THREE.SphereGeometry(0.32, 10, 8).scale(1, 1.15, 1), 0.1, 3.05, -0.5), '#ffffff');
  const string = paint(at(new THREE.CylinderGeometry(0.012, 0.012, 1.95, 3), 0.05, 1.8, -0.48), '#f4f0ff');
  return merge([ball, string]);
}

export const tree = {
  trunk: () => paint(at(new THREE.CylinderGeometry(0.18, 0.26, 2.6, 6), 0, 1.3, 0), '#b08968'),
  /** A soft, slightly lumpy round canopy. */
  canopy: () => {
    const main = at(new THREE.IcosahedronGeometry(1.9, 1).scale(1, 0.85, 1), 0, 3.7, 0);
    const side = at(new THREE.IcosahedronGeometry(1.2, 1), 0.9, 3.2, 0.5);
    const top = at(new THREE.IcosahedronGeometry(1.1, 1), -0.5, 4.5, -0.3);
    return merge([main, side, top]);
  },
};

export const palm = {
  trunk: () => paint(at(new THREE.CylinderGeometry(0.14, 0.22, 5.2, 6).rotateZ(0.08), 0.2, 2.6, 0), '#c9a27a'),
  leaves: () => {
    const parts: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2;
      parts.push(at(new THREE.ConeGeometry(0.35, 2.6, 4).scale(1, 1, 0.25).rotateZ(Math.PI / 2 + 0.5).rotateY(a), 0.4 + Math.cos(a) * 1.1, 5.1, -Math.sin(a) * 1.1));
    }
    return merge(parts);
  },
};

/** A paper lantern with darker caps, hanging from y = 0 down (placed at its height). */
export function lantern(): THREE.BufferGeometry {
  const body = paint(new THREE.SphereGeometry(0.34, 10, 8).scale(1, 1.25, 1), '#ffffff');
  const top = paint(at(new THREE.CylinderGeometry(0.16, 0.16, 0.08, 8), 0, 0.42, 0), '#5a3a3a');
  const bottom = paint(at(new THREE.CylinderGeometry(0.16, 0.16, 0.08, 8), 0, -0.42, 0), '#5a3a3a');
  return merge([body, top, bottom]);
}

export const bulb = () => new THREE.SphereGeometry(0.13, 6, 5);

export const vending = {
  body: () => at(new RoundedBoxGeometry(0.75, 1.85, 1.0, 1, 0.08), 0, 0.93, 0),
  /** The glowing front (faces +x). */
  panel: () => at(new THREE.BoxGeometry(0.04, 1.3, 0.8), 0.39, 1.05, 0),
};

/** A round hawker table with four stools. */
export function hawker(): THREE.BufferGeometry {
  const top = paint(at(new THREE.CylinderGeometry(0.62, 0.62, 0.06, 14), 0, 0.76, 0), '#ffffff');
  const leg = paint(at(new THREE.CylinderGeometry(0.07, 0.12, 0.74, 6), 0, 0.37, 0), '#d8d4e4');
  const stools = [0, 1, 2, 3].map((i) => {
    const a = (i / 4) * Math.PI * 2 + 0.4;
    return paint(at(new THREE.CylinderGeometry(0.19, 0.17, 0.46, 8), Math.cos(a) * 1.0, 0.23, Math.sin(a) * 1.0), '#ffd6a5');
  });
  return merge([top, leg, ...stools]);
}

/** A little pavement café table with two chairs and a parasol. */
export function cafe(): THREE.BufferGeometry {
  const top = paint(at(new THREE.CylinderGeometry(0.42, 0.42, 0.05, 12), 0, 0.74, 0), '#ffffff');
  const leg = paint(at(new THREE.CylinderGeometry(0.04, 0.06, 0.72, 5), 0, 0.36, 0), '#e6e1ef');
  const chairs = [-1, 1].map((s) => paint(at(new RoundedBoxGeometry(0.42, 0.45, 0.42, 1, 0.06), 0, 0.23, s * 0.75), '#ffffff'));
  const pole = paint(at(new THREE.CylinderGeometry(0.03, 0.03, 2.1, 4), 0, 1.05, 0), '#efeaf5');
  const shade = paint(at(new THREE.ConeGeometry(1.05, 0.42, 10), 0, 2.2, 0), '#ffffff');
  return merge([top, leg, ...chairs, pole, shade]);
}

/** A New York rooftop water tower: wooden tank on legs with a pointy hat. */
export function waterTower(): THREE.BufferGeometry {
  const tank = paint(at(new THREE.CylinderGeometry(1.3, 1.3, 2.6, 12), 0, 2.6, 0), '#ffffff');
  const hat = paint(at(new THREE.ConeGeometry(1.45, 1.0, 12), 0, 4.4, 0), '#8a6b55');
  const bands = [1.9, 3.2].map((y) => paint(at(new THREE.CylinderGeometry(1.33, 1.33, 0.08, 12), 0, y, 0), '#5c4a40'));
  const legs = [-0.8, 0.8].flatMap((x) => [-0.8, 0.8].map((z) => paint(at(new THREE.CylinderGeometry(0.07, 0.07, 1.3, 4), x, 0.65, z), '#6b5a52')));
  return merge([tank, hat, ...bands, ...legs]);
}

/** A food cart with a striped umbrella. */
export function cart(): THREE.BufferGeometry {
  const box = paint(at(new RoundedBoxGeometry(1.6, 0.95, 0.9, 1, 0.1), 0, 0.75, 0), '#f4f6fa');
  const wheels = [-0.55, 0.55].map((x) => paint(at(new THREE.CylinderGeometry(0.22, 0.22, 0.95, 10).rotateX(Math.PI / 2), x, 0.22, 0), '#4a4458'));
  const pole = paint(at(new THREE.CylinderGeometry(0.03, 0.03, 1.4, 4), 0, 1.9, 0), '#efeaf5');
  const shade = paint(at(new THREE.ConeGeometry(1.1, 0.45, 8), 0, 2.65, 0), '#ffffff');
  return merge([box, ...wheels, pole, shade]);
}

export function parasol(): THREE.BufferGeometry {
  const pole = paint(at(new THREE.CylinderGeometry(0.03, 0.03, 2.1, 4).rotateZ(0.15), 0, 1.05, 0), '#efeaf5');
  const shade = paint(at(new THREE.ConeGeometry(1.25, 0.45, 10).rotateZ(0.15), -0.15, 2.15, 0), '#ffffff');
  return merge([pole, shade]);
}

/** A rooftop air-conditioning unit with its fan. */
export function acUnit(): THREE.BufferGeometry {
  const box = paint(at(new RoundedBoxGeometry(1.4, 0.9, 1.0, 1, 0.08), 0, 0.45, 0), '#ffffff');
  const fan = paint(at(new THREE.CylinderGeometry(0.32, 0.32, 0.05, 12), 0, 0.92, 0), '#8f8c99');
  return merge([box, fan]);
}

/** A little rooftop garden: a planter bed with a few round bushes. */
export function rooftopGarden(): THREE.BufferGeometry {
  const bed = paint(at(new THREE.BoxGeometry(5, 0.35, 4), 0, 0.17, 0), '#c9a98a');
  const grass = paint(at(new THREE.BoxGeometry(4.6, 0.06, 3.6), 0, 0.37, 0), '#ffffff');
  const bushes = [[-1.4, -0.9], [0.2, 0.8], [1.5, -0.6], [-0.6, 1.1]].map(([x, z]) => paint(at(new THREE.IcosahedronGeometry(0.6, 1), x, 0.8, z), '#ffffff'));
  return merge([bed, grass, ...bushes]);
}

export const towel = () => at(new RoundedBoxGeometry(1.8, 0.05, 0.95, 1, 0.02), 0, 0.03, 0);

/** Train carriages: a rounded body, a coloured band, and a strip of windows that glow at night. */
export const carriage = {
  body: () => at(new RoundedBoxGeometry(16, 3.2, 2.9, 2, 0.6), 0, 1.9, 0),
  stripe: () => at(new THREE.BoxGeometry(15.6, 0.32, 2.96), 0, 1.15, 0),
  windows: () => at(new THREE.BoxGeometry(14.4, 0.8, 2.94), 0, 2.4, 0),
};

/** Painted eyes on a bumboat's bow, a Singapore River tradition. */
export function boatEyes(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  for (const z of [-1.31, 1.31]) {
    parts.push(paint(at(new THREE.CircleGeometry(0.22, 10).rotateY(z > 0 ? 0 : Math.PI), 2.1, 0.55, z), '#ffffff'));
    parts.push(paint(at(new THREE.CircleGeometry(0.11, 8).rotateY(z > 0 ? 0 : Math.PI), 2.16, 0.55, z + Math.sign(z) * 0.01), '#2a2238'));
  }
  return merge(parts);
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

/* ---------- rare moments ---------- */

/** A little guitar, held across the body (neck along z). Faces +x. */
export function guitar(): THREE.BufferGeometry {
  return merge([
    paint(at(new THREE.SphereGeometry(0.2, 10, 8).scale(0.45, 1, 1), 0, 0, 0.12), '#e0a463'),
    paint(at(new THREE.SphereGeometry(0.15, 10, 8).scale(0.45, 1, 1), 0, 0.02, -0.12), '#e0a463'),
    paint(at(new THREE.CylinderGeometry(0.05, 0.05, 0.04, 10).rotateZ(Math.PI / 2), 0.08, 0.02, 0.02), '#5a3a2c'),
    paint(at(new THREE.BoxGeometry(0.05, 0.05, 0.5), 0, 0.05, -0.45), '#8a5a3c'),
    paint(at(new THREE.BoxGeometry(0.07, 0.07, 0.1), 0, 0.05, -0.72), '#5a3a2c'),
  ]);
}

/** A hat set down on the ground, brim up, for coins. */
export function tipHat(): THREE.BufferGeometry {
  return merge([
    paint(at(new THREE.CylinderGeometry(0.24, 0.24, 0.03, 14), 0, 0.12, 0), '#4a4656'),
    paint(at(new THREE.CylinderGeometry(0.15, 0.13, 0.12, 14), 0, 0.06, 0), '#4a4656'),
    paint(at(new THREE.SphereGeometry(0.03, 5, 4), 0.06, 0.15, 0.04), '#f2c14e'),
    paint(at(new THREE.SphereGeometry(0.03, 5, 4), -0.04, 0.15, -0.05), '#f2c14e'),
  ]);
}

/** A bouquet: a few blooms on green stems. */
export function bouquet(): THREE.BufferGeometry {
  const blooms = [
    [0, 0.2, 0, '#ffb3c7'],
    [0.07, 0.17, 0.07, '#ffffff'],
    [-0.07, 0.17, 0.05, '#ffd88a'],
    [0.05, 0.18, -0.07, '#ff8fab'],
    [-0.05, 0.19, -0.06, '#ffffff'],
  ] as const;
  return merge([paint(at(new THREE.CylinderGeometry(0.03, 0.05, 0.22, 6), 0, 0.05, 0), '#7db37a'), ...blooms.map(([x, y, z, c]) => paint(at(new THREE.SphereGeometry(0.07, 7, 6), x, y, z), c))]);
}

/** A diamond kite with a ribboned tail, flat in the y–z plane, facing +x. */
export function kite(): THREE.BufferGeometry {
  const shape = new THREE.BufferGeometry();
  shape.setAttribute('position', new THREE.Float32BufferAttribute([0, 0.7, 0, 0, 0, 0.45, 0, -0.9, 0, 0, 0.7, 0, 0, -0.9, 0, 0, 0, -0.45], 3));
  shape.computeVertexNormals();
  shape.setAttribute('uv', new THREE.Float32BufferAttribute(new Array(12).fill(0), 2));
  const back = shape.clone();
  back.setIndex(null);
  const pos = back.attributes.position.array as Float32Array;
  for (let i = 0; i < pos.length; i += 9) [pos[i + 3], pos[i + 4], pos[i + 5], pos[i + 6], pos[i + 7], pos[i + 8]] = [pos[i + 6], pos[i + 7], pos[i + 8], pos[i + 3], pos[i + 4], pos[i + 5]];
  back.computeVertexNormals();
  const tail = [0, 1, 2].map((i) => paint(at(new THREE.SphereGeometry(0.08, 5, 4).scale(1, 0.6, 1.6), 0, -1.2 - i * 0.4, (i % 2 ? 1 : -1) * 0.08), '#ffffff'));
  return merge([paint(shape, '#ffffff'), paint(back, '#ffffff'), ...tail]);
}

/** A little floating heart (above your resident). */
export function heart(): THREE.BufferGeometry {
  const lobe = (z: number) => paint(at(new THREE.SphereGeometry(0.16, 10, 8), 0, 0.06, z), '#ff6f91');
  return merge([lobe(-0.11), lobe(0.11), paint(at(new THREE.ConeGeometry(0.26, 0.32, 4).rotateX(Math.PI).rotateY(Math.PI / 4).scale(0.6, 1, 1), 0, -0.14, 0), '#ff6f91')]);
}

/** A wooden planter box of flowers (the instance colour is the flowers'). */
export function planter(): THREE.BufferGeometry {
  const box = paint(at(new THREE.BoxGeometry(1.2, 0.45, 0.55), 0, 0.225, 0), '#c9a27a');
  const soil = paint(at(new THREE.BoxGeometry(1.1, 0.05, 0.45), 0, 0.46, 0), '#7a5a48');
  const leaves = paint(at(new THREE.SphereGeometry(0.32, 8, 6).scale(1.8, 0.6, 0.8), 0, 0.55, 0), '#8cc28a');
  const blooms = [-0.42, -0.2, 0.02, 0.24, 0.44].map((x, i) => at(new THREE.SphereGeometry(0.1, 7, 5), x, 0.72 + (i % 2) * 0.06, (i % 2 ? 1 : -1) * 0.08));
  // Box and leaves keep their own colours (painted), the blooms take the instance colour (white).
  return merge([box, soil, leaves, ...blooms.map((b) => paint(b, '#ffffff'))]);
}

/** A horse and carriage (before cars), about a car's length, facing +x. The carriage takes the instance colour. */
export const horseCart = {
  horse: () => {
    const brown = '#9a6b4f';
    const legs = [0.55, 1.15].flatMap((x) => [-0.18, 0.18].map((z) => paint(at(new THREE.CylinderGeometry(0.07, 0.07, 0.9, 5), x + 0.9, 0.45, z), '#7a5240')));
    return merge([
      paint(at(new RoundedBoxGeometry(1.0, 0.55, 0.5, 2, 0.2), 1.75, 1.15, 0), brown),
      paint(at(new RoundedBoxGeometry(0.55, 0.3, 0.3, 2, 0.12).rotateZ(0.6), 2.35, 1.6, 0), brown),
      paint(at(new THREE.BoxGeometry(0.4, 0.1, 0.12), 2.1, 1.85, 0), '#4a3428'),
      ...legs,
    ]);
  },
  body: () =>
    merge([
      paint(at(new RoundedBoxGeometry(1.7, 1.1, 1.5, 2, 0.25), -0.55, 1.15, 0), '#ffffff'),
      paint(at(new RoundedBoxGeometry(1.9, 0.12, 1.6, 2, 0.05), -0.55, 1.75, 0), '#3d3a45'),
      ...[-1.1, 0.0].flatMap((x) => [-0.8, 0.8].map((z) => paint(at(new THREE.CylinderGeometry(0.42, 0.42, 0.08, 12).rotateX(Math.PI / 2), x, 0.42, z), '#5a4030'))),
      paint(at(new THREE.BoxGeometry(1.4, 0.05, 0.05), 0.75, 0.95, 0.25), '#5a4030'),
      paint(at(new THREE.BoxGeometry(1.4, 0.05, 0.05), 0.75, 0.95, -0.25), '#5a4030'),
    ]),
};

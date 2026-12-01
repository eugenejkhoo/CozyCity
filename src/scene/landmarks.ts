/**
 * Toy landmarks, stylised from simple shapes (no downloaded models): temple
 * halls, pagodas, a gate with a giant lantern, a stepped temple tower, a
 * lakeside teahouse and its zigzag bridge, a pond hall, an ocean pool, red
 * steps, a carousel pavilion, a skyline of towers, bridges, and a few zoo animals.
 * Each is one merged, vertex-coloured geometry in metres, y up, base at
 * y = 0, facing +x.
 */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export type LandmarkKind =
  | 'temple'
  | 'pagoda'
  | 'gate'
  | 'gopuram'
  | 'pavilion'
  | 'pearl-tower'
  | 'twist-tower'
  | 'tiered-tower'
  | 'slim-tower'
  | 'zigzag-bridge'
  | 'pond-hall'
  | 'ocean-pool'
  | 'red-steps'
  | 'carousel'
  | 'giraffe'
  | 'elephant'
  | 'panda';

function paint(g: THREE.BufferGeometry, hex: string): THREE.BufferGeometry {
  const geo = g.index ? g.toNonIndexed() : g;
  const c = new THREE.Color(hex);
  const n = geo.attributes.position.count;
  const arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) arr.set([c.r, c.g, c.b], i * 3);
  geo.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  geo.deleteAttribute('uv');
  return geo;
}
const box = (w: number, h: number, d: number, x: number, y: number, z: number, c: string) => paint(new THREE.BoxGeometry(w, h, d).translate(x, y + h / 2, z), c);
const rbox = (w: number, h: number, d: number, x: number, y: number, z: number, c: string, r = 0.2) =>
  paint(new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2, h / 2, d / 2)).translate(x, y + h / 2, z), c);
const cyl = (rt: number, rb: number, h: number, x: number, y: number, z: number, c: string, seg = 12) => paint(new THREE.CylinderGeometry(rt, rb, h, seg).translate(x, y + h / 2, z), c);
const ball = (r: number, x: number, y: number, z: number, c: string, sx = 1, sy = 1, sz = 1) => paint(new THREE.SphereGeometry(r, 14, 10).scale(sx, sy, sz).translate(x, y, z), c);
/** A hipped roof: a four-sided pyramid, flattened, w × d at its eaves. */
const roof = (w: number, d: number, h: number, y: number, c: string) =>
  paint(new THREE.ConeGeometry(Math.SQRT1_2, 1, 4).rotateY(Math.PI / 4).scale(w, h, d).translate(0, y + h / 2, 0), c);
const merge = (parts: THREE.BufferGeometry[]) => mergeGeometries(parts)!;

const ROOF = '#4d5566';
const VERMILION = '#e2574c';
const GOLD = '#e8b94a';
const STONE = '#d8cdbd';

/** Size: footprint width (m); height: overall toy height (m). */
export function landmarkGeometry(kind: LandmarkKind, size: number, height: number): THREE.BufferGeometry {
  const w = size;
  const h = height;
  switch (kind) {
    case 'temple': {
      // A great hall: stone platform, vermilion walls showing between three tiers of roof,
      // and little golden ornaments at the ridge ends.
      const tiers: [number, number, number][] = [
        // [width share, wall height share, roof height share]
        [0.8, 0.26, 0.15],
        [0.58, 0.13, 0.13],
        [0.36, 0.1, 0.11],
      ];
      const parts: THREE.BufferGeometry[] = [box(w * 1.05, h * 0.07, w * 0.85, 0, 0, 0, STONE)];
      let y = h * 0.07;
      tiers.forEach(([ws, wh, rh], i) => {
        parts.push(box(w * ws, h * wh, w * ws * 0.75, 0, y, 0, VERMILION));
        if (i === 0) for (const x of [-0.3, -0.1, 0.1, 0.3]) parts.push(box(w * 0.035, h * wh, w * 0.035, x * w, y, w * ws * 0.39, '#b8433a'));
        y += h * wh;
        parts.push(roof(w * (ws + 0.24), w * (ws + 0.24) * 0.78, h * rh, y, i % 2 ? '#6a7690' : '#5c6880'));
        y += h * rh * 0.55;
      });
      for (const x of [-1, 1]) parts.push(ball(w * 0.025, x * w * 0.17, y + h * 0.04, 0, GOLD, 1, 1.6, 1));
      return merge(parts);
    }
    case 'pagoda': {
      // Five storeys, each a little smaller, with wide eaves and a golden spire.
      const tiers = 5;
      const parts: THREE.BufferGeometry[] = [box(w * 0.9, h * 0.04, w * 0.9, 0, 0, 0, STONE)];
      const storey = (h * 0.78) / tiers;
      for (let i = 0; i < tiers; i++) {
        const y = h * 0.04 + i * storey;
        const s = 1 - i * 0.09;
        parts.push(box(w * 0.55 * s, storey * 0.6, w * 0.55 * s, 0, y, 0, VERMILION));
        parts.push(roof(w * 1.05 * s, w * 1.05 * s, storey * 0.4, y + storey * 0.6, ROOF));
      }
      parts.push(cyl(w * 0.03, w * 0.05, h * 0.18, 0, h * 0.82, 0, GOLD, 6));
      for (let r = 0; r < 5; r++) parts.push(cyl(w * 0.07, w * 0.07, h * 0.008, 0, h * (0.85 + r * 0.025), 0, GOLD, 8));
      return merge(parts);
    }
    case 'gate': {
      // A big red gate with a roof, and a giant paper lantern hanging in the middle.
      return merge([
        box(w * 0.12, h * 0.62, w * 0.12, -w * 0.38, 0, -w * 0.2, VERMILION),
        box(w * 0.12, h * 0.62, w * 0.12, w * 0.38, 0, -w * 0.2, VERMILION),
        box(w * 0.12, h * 0.62, w * 0.12, -w * 0.38, 0, w * 0.2, VERMILION),
        box(w * 0.12, h * 0.62, w * 0.12, w * 0.38, 0, w * 0.2, VERMILION),
        box(w * 1.0, h * 0.1, w * 0.6, 0, h * 0.6, 0, '#c4473f'),
        roof(w * 1.25, w * 0.8, h * 0.3, h * 0.7, ROOF),
        ball(h * 0.17, 0, h * 0.38, 0, '#d8323a', 1, 1.25, 1),
        cyl(h * 0.12, h * 0.12, h * 0.05, 0, h * 0.56, 0, '#2d2a33'),
        cyl(h * 0.12, h * 0.12, h * 0.05, 0, h * 0.15, 0, '#2d2a33'),
      ]);
    }
    case 'gopuram': {
      // A stepped temple tower in bright bands, topped with a golden barrel roof.
      const tiers = 7;
      const parts: THREE.BufferGeometry[] = [box(w, h * 0.12, w * 0.75, 0, 0, 0, '#f3e3c3')];
      const colours = ['#f6b26b', '#93c47d', '#6fa8dc', '#e06666', '#ffd966', '#c27ba0', '#76a5af'];
      const t = (h * 0.72) / tiers;
      for (let i = 0; i < tiers; i++) {
        const s = 1 - i * 0.1;
        parts.push(box(w * 0.9 * s, t * 0.8, w * 0.6 * s, 0, h * 0.12 + i * t, 0, colours[i]));
        parts.push(box(w * 0.95 * s, t * 0.2, w * 0.65 * s, 0, h * 0.12 + i * t + t * 0.8, 0, '#fff3d6'));
      }
      parts.push(paint(new THREE.CylinderGeometry(w * 0.14, w * 0.14, w * 0.3, 12, 1, false, 0, Math.PI).rotateZ(Math.PI / 2).translate(0, h * 0.86, 0), GOLD));
      for (const x of [-0.12, 0, 0.12]) parts.push(cyl(w * 0.015, w * 0.03, h * 0.08, x * w, h * 0.9, 0, GOLD, 6));
      return merge(parts);
    }
    case 'pavilion': {
      // A two-storey teahouse with upturned double roofs.
      return merge([
        box(w * 1.05, h * 0.08, w * 0.75, 0, 0, 0, STONE),
        box(w * 0.75, h * 0.25, w * 0.5, 0, h * 0.08, 0, '#a8473a'),
        roof(w * 1.1, w * 0.8, h * 0.18, h * 0.33, ROOF),
        box(w * 0.5, h * 0.2, w * 0.34, 0, h * 0.5, 0, '#a8473a'),
        roof(w * 0.8, w * 0.58, h * 0.22, h * 0.7, ROOF),
        cyl(w * 0.02, w * 0.03, h * 0.12, 0, h * 0.9, 0, GOLD, 6),
      ]);
    }
    case 'pearl-tower': {
      // Columns rising through a big pink sphere and a small one, with a spire.
      const parts: THREE.BufferGeometry[] = [];
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2;
        parts.push(cyl(h * 0.012, h * 0.016, h * 0.62, Math.cos(a) * h * 0.035, 0, Math.sin(a) * h * 0.035, '#dfe3ee', 8));
      }
      parts.push(ball(h * 0.09, 0, h * 0.24, 0, '#ff8fb8'));
      parts.push(ball(h * 0.05, 0, h * 0.6, 0, '#ff8fb8'));
      parts.push(cyl(h * 0.006, h * 0.012, h * 0.32, 0, h * 0.64, 0, '#dfe3ee', 6));
      parts.push(ball(h * 0.02, 0, h * 0.8, 0, '#ff8fb8'));
      return merge(parts);
    }
    case 'twist-tower': {
      // A softly twisting glass tower.
      const parts: THREE.BufferGeometry[] = [];
      const n = 14;
      for (let i = 0; i < n; i++) {
        const s = 1 - (i / n) * 0.55;
        parts.push(paint(new THREE.CylinderGeometry(w * 0.5 * s * 0.97, w * 0.5 * s, h / n, 3).rotateY(i * 0.12).translate(0, (i + 0.5) * (h / n), 0), i % 2 ? '#b8d4ee' : '#c7def3'));
      }
      return merge(parts);
    }
    case 'tiered-tower': {
      // A pagoda-like skyscraper of stepped tiers and a spire.
      const parts: THREE.BufferGeometry[] = [];
      const tiers = 8;
      for (let i = 0; i < tiers; i++) {
        const s = 1 - i * 0.09;
        parts.push(box(w * s, (h * 0.8) / tiers, w * s, 0, (i * h * 0.8) / tiers, 0, i % 2 ? '#cbd5df' : '#d8e0e8'));
      }
      parts.push(cyl(w * 0.02, w * 0.08, h * 0.2, 0, h * 0.8, 0, '#cbd5df', 6));
      return merge(parts);
    }
    case 'slim-tower': {
      return merge([paint(new THREE.CylinderGeometry(w * 0.3, w * 0.55, h, 4).rotateY(Math.PI / 4).translate(0, h / 2, 0), '#a9c4dd')]);
    }
    case 'zigzag-bridge': {
      // A small lotus pond with a stone bridge zigzagging across it (length w, along x).
      const parts: THREE.BufferGeometry[] = [
        paint(new THREE.CircleGeometry(1, 28).rotateX(-Math.PI / 2).scale(w * 0.62, 1, w * 0.4).translate(0, 0.12, 0), '#cfc6b4'),
        paint(new THREE.CircleGeometry(1, 28).rotateX(-Math.PI / 2).scale(w * 0.57, 1, w * 0.35).translate(0, 0.18, 0), '#9fd0c4'),
      ];
      // Lotus pads.
      for (let i = 0; i < 14; i++) {
        const a = i * 2.4;
        const r = 0.35 + ((i * 37) % 10) / 20;
        parts.push(cyl(w * 0.025, w * 0.025, 0.06, Math.cos(a) * r * w * 0.5, 0.2, Math.sin(a) * r * w * 0.3, i % 4 ? '#8cc28a' : '#f3b6c8', 8));
      }
      // Nine short spans, alternating left and right, on a low deck with railings.
      const n = 9;
      const span = w / n;
      let z0 = 0;
      for (let i = 0; i < n; i++) {
        const z1 = i === n - 1 ? 0 : (i % 2 ? -1 : 1) * w * 0.07;
        const x0 = -w / 2 + i * span;
        const len = Math.hypot(span, z1 - z0);
        const g = new THREE.BoxGeometry(len + 1.4, h * 0.25, 2.6).rotateY(-Math.atan2(z1 - z0, span)).translate(x0 + span / 2, h * 0.125, (z0 + z1) / 2);
        parts.push(paint(g, STONE));
        for (const side of [-1.2, 1.2]) {
          const r = new THREE.BoxGeometry(len + 1.2, h * 0.35, 0.25).translate(0, 0, side).rotateY(-Math.atan2(z1 - z0, span)).translate(x0 + span / 2, h * 0.25 + h * 0.175, (z0 + z1) / 2);
          parts.push(paint(r, '#ece4d6'));
        }
        z0 = z1;
      }
      return merge(parts);
    }
    case 'pond-hall': {
      // An octagonal vermilion hall on a stone base, with a dark tiled roof and a golden finial.
      const oct = (rt: number, rb: number, hh: number, y: number, c: string) => paint(new THREE.CylinderGeometry(rt, rb, hh, 8).rotateY(Math.PI / 8).translate(0, y + hh / 2, 0), c);
      return merge([
        oct(w * 0.52, w * 0.56, h * 0.1, 0, STONE),
        oct(w * 0.36, w * 0.36, h * 0.32, h * 0.1, VERMILION),
        ...Array.from({ length: 8 }, (_, i) => {
          const a = (i / 8) * Math.PI * 2;
          return box(w * 0.05, h * 0.32, w * 0.05, Math.cos(a) * w * 0.4, h * 0.1, Math.sin(a) * w * 0.4, '#b8433a');
        }),
        oct(w * 0.5, w * 0.5, h * 0.04, h * 0.42, '#5c6880'),
        paint(new THREE.ConeGeometry(w * 0.48, h * 0.24, 8).rotateY(Math.PI / 8).translate(0, h * 0.46 + h * 0.12, 0), '#566179'),
        oct(w * 0.14, w * 0.14, h * 0.1, h * 0.64, VERMILION),
        paint(new THREE.ConeGeometry(w * 0.22, h * 0.14, 8).rotateY(Math.PI / 8).translate(0, h * 0.74 + h * 0.07, 0), '#566179'),
        ball(w * 0.05, 0, h * 0.94, 0, GOLD, 1, 1.4, 1),
      ]);
    }
    case 'ocean-pool': {
      // A sea pool cut into the rocks: a concrete rim, lanes and a little clubhouse deck (length w, along x).
      const wd = w * 0.34;
      const parts: THREE.BufferGeometry[] = [
        box(w + 3, h * 0.7, wd + 3, 0, 0, 0, '#e4e1da'),
        box(w, h * 0.06, wd, 0, h * 0.68, 0, '#7fd6dc'),
        box(w + 3, h * 0.9, 1.5, 0, 0, wd / 2 + 2.2, '#d6d2ca'),
      ];
      for (let i = 1; i < 6; i++) parts.push(box(w * 0.98, 0.12, 0.18, 0, h * 0.75, -wd / 2 + (i * wd) / 6, i % 2 ? '#ffffff' : '#f6c64f'));
      // A few foamy splashes over the seaward wall.
      for (let i = 0; i < 5; i++) parts.push(ball(1.1, -w / 2 + (i + 0.5) * (w / 5), h * 0.85, wd / 2 + 2.6, '#ffffff', 1.6, 0.55, 0.8));
      return merge(parts);
    }
    case 'red-steps': {
      // A flight of glowing red steps (rising along +x) on a glass booth.
      const steps = 12;
      const len = w;
      const wd = w * 0.5;
      const parts: THREE.BufferGeometry[] = [box(len, h * 0.08, wd, 0, 0, 0, '#c9c6d4')];
      for (let i = 0; i < steps; i++) {
        const sh = ((i + 1) / steps) * h * 0.9;
        parts.push(box(len / steps, sh, wd, -len / 2 + (i + 0.5) * (len / steps), h * 0.08, 0, i % 2 ? '#f2554f' : '#e8403f'));
      }
      // The booth's glass front under the top of the steps.
      parts.push(box(0.3, h * 0.5, wd * 0.8, len / 2 + 0.2, h * 0.08, 0, '#bfe3f2'));
      for (const z of [-1, 1]) parts.push(box(len, h * 0.12, 0.3, 0, h * 0.08, z * (wd / 2 + 0.2), '#d9d4e2'));
      return merge(parts);
    }
    case 'carousel': {
      // A glass box pavilion (just its frame) with a striped carousel inside.
      // The roof is glass too: only its rim and a few glazing bars, so the carousel shows from above.
      const parts: THREE.BufferGeometry[] = [box(w, h * 0.06, w, 0, 0, 0, '#e8e2d6')];
      for (const z of [-1, 1]) parts.push(box(w * 1.04, h * 0.07, 0.7, 0, h * 0.93, (z * w) / 2, '#f4f1ea'), box(0.7, h * 0.07, w * 1.04, (z * w) / 2, h * 0.93, 0, '#f4f1ea'));
      for (const x of [-1, 0, 1]) parts.push(box(0.2, 0.2, w, (x * w) / 3, h * 0.96, 0, '#e6eef2'));
      for (const x of [-1, 1]) for (const z of [-1, 1]) parts.push(box(0.5, h * 0.88, 0.5, (x * w) / 2, h * 0.06, (z * w) / 2, '#f4f1ea'));
      for (const x of [-1, 0, 1]) for (const z of [-1, 1]) parts.push(box(0.18, h * 0.88, 0.18, (x * w) / 3, h * 0.06, (z * w) / 2, '#f4f1ea'));
      const r = w * 0.32;
      parts.push(cyl(r, r, h * 0.08, 0, h * 0.06, 0, '#f6e2b8', 24));
      parts.push(cyl(r * 0.18, r * 0.18, h * 0.55, 0, h * 0.14, 0, GOLD, 10));
      // Striped canopy.
      for (let i = 0; i < 12; i++) {
        const g = new THREE.ConeGeometry(r * 1.08, h * 0.2, 12, 1, true, (i / 12) * Math.PI * 2, Math.PI / 6);
        parts.push(paint(g.translate(0, h * 0.68 + h * 0.1, 0), i % 2 ? '#ffffff' : '#ef6f6c'));
      }
      parts.push(cyl(r * 1.08, r * 1.08, h * 0.05, 0, h * 0.63, 0, GOLD, 24));
      // Horses on poles.
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2;
        const x = Math.cos(a) * r * 0.78;
        const z = Math.sin(a) * r * 0.78;
        parts.push(cyl(0.08, 0.08, h * 0.49, x, h * 0.14, z, GOLD, 5));
        parts.push(paint(new RoundedBoxGeometry(1.3, 0.7, 0.4, 2, 0.15).rotateY(-a).translate(x, h * 0.3 + (i % 2) * 0.4, z), ['#ffffff', '#f6c64f', '#a9c8ef', '#f4b2c6'][i % 4]));
      }
      return merge(parts);
    }
    case 'giraffe': {
      const s = h / 5;
      const spot = '#f2c14e';
      return merge([
        ...[-0.45, 0.45].flatMap((x) => [-0.25, 0.25].map((z) => cyl(0.08 * s, 0.1 * s, 1.7 * s, x * s, 0, z * s, spot, 6))),
        rbox(1.6 * s, 0.8 * s, 0.75 * s, 0, 1.6 * s, 0, spot, 0.35 * s),
        paint(new THREE.CylinderGeometry(0.13 * s, 0.2 * s, 2 * s, 8).rotateZ(-0.35).translate(0.95 * s, 3.1 * s, 0), spot),
        rbox(0.6 * s, 0.32 * s, 0.32 * s, 1.45 * s, 4.1 * s, 0, spot, 0.14 * s),
        ...[-0.08, 0.08].map((z) => cyl(0.03 * s, 0.03 * s, 0.25 * s, 1.3 * s, 4.25 * s, z * s, '#8a6a55', 5)),
        ...[[-0.3, 1.95, 0.38], [0.3, 1.8, 0.38], [0.1, 2.1, -0.38], [-0.5, 1.75, -0.38]].map(([x, y, z]) => ball(0.14 * s, x * s, y * s, z * s, '#c98a3c', 1, 1, 0.3)),
      ]);
    }
    case 'elephant': {
      const s = h / 3.2;
      const grey = '#a9a6bb';
      return merge([
        ...[-0.6, 0.6].flatMap((x) => [-0.4, 0.4].map((z) => cyl(0.28 * s, 0.3 * s, 1.3 * s, x * s, 0, z * s, grey, 8))),
        rbox(2.4 * s, 1.6 * s, 1.5 * s, 0, 1.1 * s, 0, grey, 0.6 * s),
        ball(0.75 * s, 1.35 * s, 2.15 * s, 0, grey),
        ...[-0.72, 0.72].map((z) => ball(0.6 * s, 1.15 * s, 2.25 * s, z * s, '#b9b4ca', 0.25, 1, 0.9)),
        paint(new THREE.CylinderGeometry(0.12 * s, 0.22 * s, 1.5 * s, 8).rotateZ(-0.15).translate(1.9 * s, 1.35 * s, 0), grey),
        ...[-0.25, 0.25].map((z) => ball(0.08 * s, 1.95 * s, 2.35 * s, z * s, '#2a2238')),
      ]);
    }
    case 'panda': {
      const s = h / 1.4;
      return merge([
        ball(0.6 * s, 0, 0.55 * s, 0, '#ffffff', 1.15, 0.95, 1),
        ball(0.45 * s, 0.55 * s, 1.05 * s, 0, '#ffffff'),
        ...[-0.25, 0.25].map((z) => ball(0.14 * s, 0.5 * s, 1.45 * s, z * s, '#2d2a33')),
        ...[-0.15, 0.15].map((z) => ball(0.1 * s, 0.93 * s, 1.1 * s, z * s, '#2d2a33', 0.4, 1.2, 1)),
        ...[-0.35, 0.35].flatMap((x) => [-0.35, 0.35].map((z) => ball(0.22 * s, x * s, 0.2 * s, z * s, '#2d2a33'))),
      ]);
    }
  }
}

/** Bridge towers: two legs either side of the deck and cross-beams. */
export function bridgeTower(deckHalfWidth: number, height: number, colour: string): THREE.BufferGeometry {
  const leg = Math.max(2.5, height * 0.06);
  return merge([
    box(leg, height, leg * 1.4, 0, 0, -deckHalfWidth - leg / 2, colour),
    box(leg, height, leg * 1.4, 0, 0, deckHalfWidth + leg / 2, colour),
    box(leg * 0.8, height * 0.06, deckHalfWidth * 2 + leg * 2, 0, height * 0.55, 0, colour),
    box(leg * 0.8, height * 0.06, deckHalfWidth * 2 + leg * 2, 0, height * 0.92, 0, colour),
  ]);
}

/** A cable or arch as a chain of thin cylinders through points in local metres. */
export function chain(points: THREE.Vector3[], radius: number, colour: string): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const up = new THREE.Vector3(0, 1, 0);
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i];
    const b = points[i + 1];
    const len = a.distanceTo(b);
    if (len < 0.01) continue;
    const g = new THREE.CylinderGeometry(radius, radius, len, 5);
    const q = new THREE.Quaternion().setFromUnitVectors(up, b.clone().sub(a).normalize());
    g.applyQuaternion(q);
    g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
    parts.push(paint(g, colour));
  }
  return merge(parts);
}

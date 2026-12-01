/**
 * Pets as little toys, in the townsfolk's style: a chubby cat (pointed ears,
 * a curling tail, a round face) and a round dog (floppy ears). Each is made
 * of parts that take the pattern's colours: body, patches (a saddle and a
 * spot), points (ears and tail), bib (chest and muzzle), plus a face that
 * stays as painted and, for pets with a home, a collar. Strays look a little
 * dusty and have no collar. Models face +x, base at y = 0, ~1 m long at scale 1.
 */
import * as THREE from 'three';
import type { PetKind } from '../culture/strays.ts';
import type { PetView } from '../life/pets.ts';
import { mix } from '../palette.ts';
import { at, merge, paint, toon } from './models.ts';

type Part = 'base' | 'patch' | 'points' | 'bib' | 'face' | 'collar';
const PARTS: Part[] = ['base', 'patch', 'points', 'bib', 'face', 'collar'];

const white = (g: THREE.BufferGeometry) => paint(g, '#ffffff');
const sphere = (r: number, x: number, y: number, z: number, sx = 1, sy = 1, sz = 1, seg = 10) => white(at(new THREE.SphereGeometry(r, seg, Math.max(6, seg - 2)).scale(sx, sy, sz), x, y, z));

/** A curling tail as a chain of short cylinders through points. */
function tail(points: [number, number, number][], r0: number, r1: number): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const up = new THREE.Vector3(0, 1, 0);
  for (let i = 0; i < points.length - 1; i++) {
    const a = new THREE.Vector3(...points[i]);
    const b = new THREE.Vector3(...points[i + 1]);
    const r = r0 + ((r1 - r0) * i) / (points.length - 1);
    const g = new THREE.CylinderGeometry(r * 0.9, r, a.distanceTo(b) + r, 6);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(up, b.clone().sub(a).normalize()));
    g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
    parts.push(white(g));
  }
  parts.push(sphere(r1 * 1.05, ...points[points.length - 1], 1, 1, 1, 6));
  return merge(parts);
}

function catParts(): Record<Part, THREE.BufferGeometry> {
  const legs = [-0.17, 0.17].flatMap((x) => [-0.1, 0.1].map((z) => white(at(new THREE.CylinderGeometry(0.055, 0.06, 0.2, 6), x, 0.1, z))));
  return {
    base: merge([
      white(at(new THREE.CapsuleGeometry(0.2, 0.36, 4, 10).rotateZ(Math.PI / 2), 0, 0.33, 0)),
      sphere(0.22, 0.36, 0.55, 0, 1, 0.92, 1.05, 12),
      ...legs,
    ]),
    patch: merge([sphere(0.19, -0.04, 0.47, 0, 1.45, 0.42, 0.95), sphere(0.09, 0.42, 0.7, 0.09, 0.9, 0.6, 1)]),
    points: merge([
      ...[-0.12, 0.12].map((z) => white(at(new THREE.ConeGeometry(0.08, 0.16, 6).rotateX(z > 0 ? -0.25 : 0.25), 0.33, 0.78, z))),
      tail(
        [
          [-0.36, 0.36, 0],
          [-0.5, 0.48, 0],
          [-0.54, 0.66, 0.02],
          [-0.47, 0.8, 0.05],
        ],
        0.045,
        0.04,
      ),
    ]),
    bib: merge([sphere(0.12, 0.24, 0.36, 0, 0.6, 1.05, 0.95), sphere(0.08, 0.55, 0.49, 0, 0.55, 0.62, 1.25)]),
    face: merge([
      paint(at(new THREE.SphereGeometry(0.032, 6, 5), 0.54, 0.6, 0.085), '#2a2238'),
      paint(at(new THREE.SphereGeometry(0.032, 6, 5), 0.54, 0.6, -0.085), '#2a2238'),
      paint(at(new THREE.SphereGeometry(0.024, 6, 4), 0.585, 0.52, 0), '#f08aa0'),
      ...[-0.13, 0.13].map((z) => paint(at(new THREE.ConeGeometry(0.045, 0.09, 5).rotateX(z > 0 ? -0.25 : 0.25), 0.345, 0.775, z), '#f6b7c3')),
    ]),
    collar: merge([white(at(new THREE.TorusGeometry(0.15, 0.028, 6, 14).rotateY(Math.PI / 2).rotateZ(0.35), 0.27, 0.46, 0))]),
  };
}

function dogParts(): Record<Part, THREE.BufferGeometry> {
  const legs = [-0.2, 0.2].flatMap((x) => [-0.11, 0.11].map((z) => white(at(new THREE.CylinderGeometry(0.065, 0.07, 0.24, 6), x, 0.12, z))));
  return {
    base: merge([
      white(at(new THREE.CapsuleGeometry(0.23, 0.42, 4, 10).rotateZ(Math.PI / 2), 0, 0.42, 0)),
      sphere(0.25, 0.43, 0.64, 0, 1, 0.95, 1, 12),
      ...legs,
    ]),
    patch: merge([sphere(0.22, -0.06, 0.58, 0, 1.4, 0.4, 0.95), sphere(0.1, 0.52, 0.72, 0.11, 0.7, 0.75, 0.8)]),
    points: merge([
      ...[-0.21, 0.21].map((z) => sphere(0.1, 0.4, 0.66, z, 0.55, 1.4, 0.75, 8)),
      tail(
        [
          [-0.42, 0.52, 0],
          [-0.55, 0.66, 0],
          [-0.6, 0.78, 0],
        ],
        0.05,
        0.04,
      ),
    ]),
    bib: merge([sphere(0.14, 0.28, 0.44, 0, 0.6, 1.05, 0.95), sphere(0.11, 0.65, 0.57, 0, 0.8, 0.7, 1)]),
    face: merge([
      paint(at(new THREE.SphereGeometry(0.035, 6, 5), 0.62, 0.7, 0.1), '#2a2238'),
      paint(at(new THREE.SphereGeometry(0.035, 6, 5), 0.62, 0.7, -0.1), '#2a2238'),
      paint(at(new THREE.SphereGeometry(0.05, 6, 5), 0.75, 0.6, 0), '#2a2238'),
    ]),
    collar: merge([white(at(new THREE.TorusGeometry(0.17, 0.032, 6, 14).rotateY(Math.PI / 2).rotateZ(0.3), 0.3, 0.55, 0))]),
  };
}

const MAX = 32;
/** Strays are a little dusty. */
const DUST = '#a39488';

export class PetRenderer {
  readonly group = new THREE.Group();
  private meshes = {} as Record<PetKind, Record<Part, THREE.InstancedMesh>>;
  private m = new THREE.Matrix4();
  private t = new THREE.Matrix4();
  private c = new THREE.Color();

  constructor(glow: { value: number }) {
    const colourMat = toon(glow, '#ffffff', true);
    const faceMat = toon(undefined, '#ffffff', true);
    for (const [kind, parts] of [
      ['cat', catParts()],
      ['dog', dogParts()],
    ] as [PetKind, Record<Part, THREE.BufferGeometry>][]) {
      this.meshes[kind] = {} as Record<Part, THREE.InstancedMesh>;
      for (const part of PARTS) {
        const mesh = new THREE.InstancedMesh(parts[part], part === 'face' ? faceMat : colourMat, MAX);
        mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 3), 3);
        mesh.frustumCulled = false;
        mesh.count = 0;
        this.meshes[kind][part] = mesh;
        this.group.add(mesh);
      }
    }
  }

  /** Draw this frame's pets at toy scale `k`; `local` maps a map position to the layer's metres. */
  update(pets: PetView[], k: number, local: (lng: number, lat: number) => { x: number; z: number }): void {
    const counts: Record<PetKind, Record<Part, number>> = {
      cat: { base: 0, patch: 0, points: 0, bib: 0, face: 0, collar: 0 },
      dog: { base: 0, patch: 0, points: 0, bib: 0, face: 0, collar: 0 },
    };
    for (const p of pets) {
      if (p.alpha <= 0.01) continue;
      const { x, z } = local(p.lng, p.lat);
      const s = k * (p.kind === 'cat' ? 0.95 : 1) * p.alpha;
      // Poses: a bob while walking, sitting up on the back legs, curled up for a nap (gently breathing).
      const bob = p.pose === 'walk' ? Math.abs(Math.sin(p.phase * 1.6)) * 0.05 * k : 0;
      const breathe = p.pose === 'nap' ? 1 + Math.sin(p.phase * 1.4) * 0.03 : 1;
      const pitch = p.pose === 'sit' ? 0.42 : 0;
      const [sx, sy, sz] = p.pose === 'nap' ? [0.92, 0.6 * breathe, 1.18] : [1, 1, 1];
      this.m.makeTranslation(x, p.y + bob, z).multiply(this.t.makeRotationY(p.heading));
      if (pitch) {
        // Sit back on the hind legs: tip up around them.
        const pivot = -0.2 * s;
        this.m.multiply(this.t.makeTranslation(pivot, 0, 0)).multiply(this.t.makeRotationZ(pitch)).multiply(this.t.makeTranslation(-pivot, 0, 0));
      }
      this.m.multiply(this.t.makeScale(s * sx, s * sy, s * sz));
      const pat = p.pattern;
      const colours: Record<Part, string | null> = {
        base: pat.base,
        patch: pat.patch,
        points: pat.points,
        bib: pat.bib,
        face: '#ffffff',
        collar: p.stray ? null : p.collar ?? '#e8505b',
      };
      for (const part of PARTS) {
        const colour = colours[part];
        if (!colour) continue;
        const mesh = this.meshes[p.kind][part];
        const i = counts[p.kind][part]++;
        if (i >= MAX) continue;
        mesh.setMatrixAt(i, this.m);
        mesh.setColorAt(i, this.c.set(p.stray && part !== 'face' ? mix(colour, DUST, 0.18) : colour));
      }
    }
    for (const kind of ['cat', 'dog'] as PetKind[]) {
      for (const part of PARTS) {
        const mesh = this.meshes[kind][part];
        mesh.count = Math.min(MAX, counts[kind][part]);
        mesh.instanceMatrix.needsUpdate = true;
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      }
    }
  }
}

// Geometry helpers shared by the scenes. Every part is modelled in code: no model downloads.
import {
  BufferGeometry,
  CylinderGeometry,
  ExtrudeGeometry,
  InstancedMesh,
  Object3D,
  Path,
  Shape,
  TorusGeometry,
  Vector2,
  type Material,
} from 'three';
import { mergeGeometries, toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export const TAU = Math.PI * 2;

/** Closed outline from a radius function r(angle). */
export function polar(radius: (angle: number) => number, steps: number): Vector2[] {
  return Array.from({ length: steps }, (_, i) => {
    const a = (i / steps) * TAU;
    const r = radius(a);
    return new Vector2(Math.cos(a) * r, Math.sin(a) * r);
  });
}

export const circle = (r: number, steps = 72) => polar(() => r, steps);

/** Extrude an outline (with holes) along z, centred on z = 0, with a small machined chamfer. */
export function plate(outline: Vector2[], holes: Vector2[][], depth: number, bevel = 0.015): BufferGeometry {
  const shape = new Shape(outline);
  shape.holes = holes.map((points) => new Path(points));
  const geometry = new ExtrudeGeometry(shape, {
    depth: depth - bevel * 2,
    bevelEnabled: bevel > 0,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelOffset: -bevel,
    bevelSegments: 2,
    curveSegments: 1,
  });
  geometry.translate(0, 0, -(depth - bevel * 2) / 2);
  // Smooth shading around curves, crisp edges at corners.
  return toCreasedNormals(geometry, 0.36);
}

/** Spur gear outline with flat-topped teeth. */
export function gearOutline(teeth: number, root: number, tip: number): Vector2[] {
  const points: Vector2[] = [];
  const pitch = TAU / teeth;
  const profile: [number, number][] = [
    [0, root],
    [0.2, root],
    [0.36, tip],
    [0.64, tip],
    [0.8, root],
  ];
  for (let i = 0; i < teeth; i++) {
    for (const [f, r] of profile) {
      const a = (i + f) * pitch;
      points.push(new Vector2(Math.cos(a) * r, Math.sin(a) * r));
    }
  }
  return points;
}

/** n small round holes on a bolt circle. */
export function boltCircle(count: number, at: number, r: number, offset = 0): Vector2[][] {
  return Array.from({ length: count }, (_, i) => {
    const a = (i / count) * TAU + offset;
    return circle(r, 20).map((p) => new Vector2(p.x + Math.cos(a) * at, p.y + Math.sin(a) * at));
  });
}

/** Instances placed by a callback (one draw call for many copies). */
export function scatter(
  geometry: BufferGeometry,
  material: Material,
  count: number,
  place: (item: Object3D, index: number) => void,
): InstancedMesh {
  const mesh = new InstancedMesh(geometry, material, count);
  const item = new Object3D();
  for (let i = 0; i < count; i++) {
    item.position.set(0, 0, 0);
    item.rotation.set(0, 0, 0);
    item.scale.set(1, 1, 1);
    place(item, i);
    item.updateMatrix();
    mesh.setMatrixAt(i, item.matrix);
  }
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}

/** Socket-head bolt, axis along z, head facing +z. */
export function boltHead(r: number, h: number): BufferGeometry {
  const hex = polar((a) => (r * 0.52) / Math.cos(((a + Math.PI / 6) % (Math.PI / 3)) - Math.PI / 6), 36);
  const head = plate(circle(r, 28), [hex], h, r * 0.08);
  const floor = new CylinderGeometry(r * 0.6, r * 0.6, h * 0.3, 16).toNonIndexed();
  floor.rotateX(Math.PI / 2).translate(0, 0, -h * 0.3);
  return mergeGeometries([head, floor])!;
}

/** Ball bearing, axis along z: two races (the balls are separate instances). */
export function bearingRaces(outer: number, inner: number, width: number): BufferGeometry {
  const t = (outer - inner) * 0.3;
  const races = [
    plate(circle(outer, 64), [circle(outer - t, 64)], width, 0.012),
    plate(circle(inner + t, 48), [circle(inner, 48)], width, 0.012),
  ];
  const cage = new TorusGeometry((outer + inner) / 2, (outer - inner) * 0.06, 8, 64).toNonIndexed();
  return mergeGeometries([...races, cage])!;
}

export const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export const smooth = (v: number) => {
  const t = clamp01(v);
  return t * t * t * (t * (t * 6 - 15) + 10);
};

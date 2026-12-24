// 陰りの計算を、手分けして行う（build.ts から呼ぶ）。点と法線の列をもらい、明るさと、空が見えるかを返す。
import { parentPort, workerData } from 'node:worker_threads';
import * as THREE from 'three';
import { MeshBVH } from 'three-mesh-bvh';

const { position, index, points, normals, rays, reach, from, to, result } = workerData;
const solid = new THREE.BufferGeometry();
solid.setAttribute('position', new THREE.BufferAttribute(new Float32Array(position), 3));
solid.setIndex(new THREE.BufferAttribute(new Uint32Array(index), 1));
const bvh = new MeshBVH(solid, { maxLeafTris: 6 });
const golden = Math.PI * (3 - Math.sqrt(5));
const directions = Array.from({ length: rays }, (_, i) => {
  const y = Math.sqrt(1 - (i + 0.5) / rays);
  const r = Math.sqrt(1 - y * y);
  return new THREE.Vector3(Math.cos(i * golden) * r, y, Math.sin(i * golden) * r);
});
const p = new Float32Array(points);
const n = new Float32Array(normals);
const out = new Float32Array(result);
const ray = new THREE.Ray();
const at = new THREE.Vector3();
const normal = new THREE.Vector3();
const turn = new THREE.Quaternion();
const up = new THREE.Vector3(0, 1, 0);
for (let i = from; i < to; i++) {
  at.fromArray(p, i * 3);
  normal.fromArray(n, i * 3);
  turn.setFromUnitVectors(up, normal);
  let dark = 0;
  for (const direction of directions) {
    ray.origin.copy(at).addScaledVector(normal, 0.012);
    ray.direction.copy(direction).applyQuaternion(turn);
    const hit = bvh.raycastFirst(ray, THREE.DoubleSide, 0, reach);
    if (hit) dark += (1 - hit.distance / reach) ** 0.7;
  }
  ray.origin.copy(at).addScaledVector(normal, 0.02);
  ray.direction.set(0.12, 1, 0.08).normalize();
  out[i * 2] = 1 - dark / rays;
  out[i * 2 + 1] = bvh.raycastFirst(ray, THREE.DoubleSide, 0, 6) ? 0 : 1;
}
parentPort.postMessage('done');

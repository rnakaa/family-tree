import {
  groundHeight,
  onPath,
  PLAZA_RADIUS,
  portals,
  seededRandom,
  trees,
} from '@family-tree/plaza';
import { useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { PlazaPalette } from '../palette';
import { withWind } from '../wind';

const STEM = 0.46;

/** 茎と葉（すべての花で共通）。頂点を少なくして、何千本も描けるようにする。 */
function stemGeometry(): THREE.BufferGeometry {
  const stem = new THREE.CylinderGeometry(0.012, 0.017, STEM, 3, 1)
    .translate(0, STEM / 2, 0)
    .toNonIndexed();
  const leaf = new THREE.BufferGeometry();
  leaf.setAttribute(
    'position',
    new THREE.BufferAttribute(
      new Float32Array([0, 0.08, 0, 0.11, 0.17, 0.025, 0.03, 0.2, -0.01]),
      3,
    ),
  );
  leaf.setAttribute(
    'normal',
    new THREE.BufferAttribute(new Float32Array([0, 1, 0, 0, 1, 0, 0, 1, 0]), 3),
  );
  leaf.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(6), 2));
  return mergeGeometries([stem, leaf])!;
}

/** ひなぎくのような6枚の花びら（平たい花形を1枚で描く）。 */
function daisyGeometry(): THREE.BufferGeometry {
  const petals = 6;
  const shape = new THREE.Shape();
  const outer = 0.13;
  const inner = 0.045;
  for (let i = 0; i <= petals; i++) {
    const a0 = (i / petals) * Math.PI * 2;
    const a2 = ((i + 1) / petals) * Math.PI * 2;
    if (i === 0) shape.moveTo(Math.cos(a0) * inner, Math.sin(a0) * inner);
    if (i === petals) break;
    shape.bezierCurveTo(
      Math.cos(a0 + 0.15) * outer * 1.05,
      Math.sin(a0 + 0.15) * outer * 1.05,
      Math.cos(a2 - 0.15) * outer * 1.05,
      Math.sin(a2 - 0.15) * outer * 1.05,
      Math.cos(a2) * inner,
      Math.sin(a2) * inner,
    );
  }
  const geometry = new THREE.ShapeGeometry(shape, 3);
  // 横に寝かせ、少しだけお椀のように反らせる。
  geometry.rotateX(-Math.PI / 2);
  const position = geometry.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < position.count; i++) {
    const r = Math.hypot(position.getX(i), position.getZ(i));
    position.setY(i, STEM + 0.01 + r * r * 1.6);
  }
  geometry.computeVertexNormals();
  return geometry;
}

function centerGeometry(): THREE.BufferGeometry {
  return new THREE.IcosahedronGeometry(0.042, 0).scale(1, 0.6, 1).translate(0, STEM + 0.035, 0);
}

/** チューリップのような、ふっくらした杯。 */
function tulipGeometry(): THREE.BufferGeometry {
  const profile = [
    new THREE.Vector2(0.0, 0),
    new THREE.Vector2(0.052, 0.016),
    new THREE.Vector2(0.08, 0.07),
    new THREE.Vector2(0.075, 0.13),
    new THREE.Vector2(0.046, 0.175),
  ];
  return new THREE.LatheGeometry(profile, 6).translate(0, STEM - 0.02, 0);
}

/** 3枚の葉が開いた草のひとむら。先ほど明るい。 */
function grassGeometry(tip: THREE.Color, base: THREE.Color): THREE.BufferGeometry {
  const blades: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 3; i++) {
    const blade = new THREE.BufferGeometry();
    const h = 0.26 + i * 0.05;
    blade.setAttribute(
      'position',
      new THREE.BufferAttribute(new Float32Array([-0.022, 0, 0, 0.022, 0, 0, 0.012, h, 0.03]), 3),
    );
    blade.setAttribute(
      'color',
      new THREE.BufferAttribute(
        new Float32Array([base.r, base.g, base.b, base.r, base.g, base.b, tip.r, tip.g, tip.b]),
        3,
      ),
    );
    blade.setAttribute(
      'normal',
      new THREE.BufferAttribute(new Float32Array([0, 1, 0, 0, 1, 0, 0, 1, 0]), 3),
    );
    blades.push(blade.rotateY((i / 3) * Math.PI * 2 + 0.3));
  }
  return mergeGeometries(blades)!;
}

interface Placement {
  x: number;
  z: number;
  y: number;
  scale: number;
  yaw: number;
  color: number;
  tulip: boolean;
}

function blocked(x: number, z: number): boolean {
  if (Math.hypot(x, z) < PLAZA_RADIUS + 1.2) return true;
  if (onPath(x, z)) return true;
  if (portals.some((spec) => Math.hypot(spec.x - x, spec.z - z) < 4.5)) return true;
  return trees.some((tree) => Math.hypot(tree.x - x, tree.z - z) < 1.1 * tree.scale);
}

/** 花の置き場所。歩く所はまばらに、丘の上は色の帯になるほど一面に。 */
function placeFlowers(count: number, colors: number): Placement[] {
  const random = seededRandom(77);
  const out: Placement[] = [];
  const inner = PLAZA_RADIUS + 1.2;
  const outer = 150;
  let guard = 0;
  while (out.length < count && guard < count * 6) {
    guard++;
    const r = Math.sqrt(random() * (outer * outer - inner * inner) + inner * inner);
    const angle = random() * Math.PI * 2;
    const x = Math.cos(angle) * r;
    const z = Math.sin(angle) * r;
    // 歩く辺りは、ところどころに花のかたまりができるように。
    if (r < 36) {
      const clump =
        Math.sin(x * 0.35 + Math.cos(z * 0.21) * 2) * Math.cos(z * 0.31 - Math.sin(x * 0.17) * 2);
      if (random() > 0.18 + Math.max(0, clump) * 0.9) continue;
    }
    if (blocked(x, z)) continue;
    const striped = r > 40;
    const band = Math.floor((x * 0.55 + z * 0.84) / 10 + Math.sin(x * 0.04) * 1.3);
    const color = striped ? ((band % colors) + colors) % colors : Math.floor(random() * colors);
    out.push({
      x,
      z,
      y: groundHeight(x, z),
      scale: 0.85 + random() * 0.5 + (striped ? 0.25 : 0),
      yaw: random() * Math.PI * 2,
      color,
      tulip: random() < 0.35,
    });
  }
  return out;
}

function placeGrass(
  count: number,
): { x: number; z: number; y: number; scale: number; yaw: number }[] {
  const random = seededRandom(91);
  const out = [];
  let guard = 0;
  while (out.length < count && guard < count * 4) {
    guard++;
    const r = Math.sqrt(random()) * 120 + PLAZA_RADIUS + 0.6;
    const angle = random() * Math.PI * 2;
    const x = Math.cos(angle) * r;
    const z = Math.sin(angle) * r;
    if (Math.hypot(x, z) < PLAZA_RADIUS + 0.6 || onPath(x, z, 1.1)) continue;
    out.push({ x, z, y: groundHeight(x, z), scale: 0.7 + random() * 0.8, yaw: random() * 6.28 });
  }
  return out;
}

export function Meadow({
  palette,
  flowerCount,
  grassCount,
}: {
  palette: PlazaPalette;
  flowerCount: number;
  grassCount: number;
}) {
  const parts = useMemo(() => {
    const flowers = placeFlowers(flowerCount, palette.flowers.length);
    const grass = placeGrass(grassCount);
    return {
      flowers,
      daisies: flowers.filter((flower) => !flower.tulip),
      tulips: flowers.filter((flower) => flower.tulip),
      grass,
    };
  }, [flowerCount, grassCount, palette.flowers.length]);

  const assets = useMemo(() => {
    const tip = new THREE.Color(palette.grassTip);
    const base = new THREE.Color(palette.grass[2]);
    return {
      stem: stemGeometry(),
      daisy: daisyGeometry(),
      center: centerGeometry(),
      tulip: tulipGeometry(),
      grass: grassGeometry(tip, base),
      stemMaterial: withWind(new THREE.MeshLambertMaterial({ color: palette.grass[2] }), STEM),
      petalMaterial: withWind(
        new THREE.MeshLambertMaterial({ color: '#ffffff', side: THREE.DoubleSide }),
        STEM,
      ),
      centerMaterial: withWind(new THREE.MeshLambertMaterial({ color: '#ffd23f' }), STEM),
      grassMaterial: withWind(
        new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }),
        0.3,
        0.08,
      ),
    };
  }, [palette]);

  const stems = useRef<THREE.InstancedMesh>(null);
  const daisies = useRef<THREE.InstancedMesh>(null);
  const centers = useRef<THREE.InstancedMesh>(null);
  const tulips = useRef<THREE.InstancedMesh>(null);
  const grass = useRef<THREE.InstancedMesh>(null);

  useLayoutEffect(() => {
    const matrix = new THREE.Matrix4();
    const rotation = new THREE.Quaternion();
    const euler = new THREE.Euler();
    const scale = new THREE.Vector3();
    const position = new THREE.Vector3();
    const color = new THREE.Color();
    const colors = palette.flowers.map((value) => new THREE.Color(value));

    const place = (item: { x: number; y: number; z: number; scale: number; yaw: number }) => {
      euler.set(Math.sin(item.yaw * 3) * 0.12, item.yaw, Math.cos(item.yaw * 5) * 0.12);
      rotation.setFromEuler(euler);
      scale.setScalar(item.scale);
      position.set(item.x, item.y, item.z);
      return matrix.compose(position, rotation, scale);
    };

    parts.flowers.forEach((flower, index) => {
      stems.current?.setMatrixAt(index, place(flower));
    });
    parts.daisies.forEach((flower, index) => {
      daisies.current?.setMatrixAt(index, place(flower));
      centers.current?.setMatrixAt(index, place(flower));
      daisies.current?.setColorAt(index, colors[flower.color]!);
    });
    parts.tulips.forEach((flower, index) => {
      tulips.current?.setMatrixAt(index, place(flower));
      color.copy(colors[flower.color]!).offsetHSL(0, 0.05, -0.04);
      tulips.current?.setColorAt(index, color);
    });
    const tint = new THREE.Color();
    parts.grass.forEach((tuft, index) => {
      grass.current?.setMatrixAt(index, place(tuft));
      tint.setHSL(0, 0, 0.85 + ((index * 7919) % 100) / 650);
      grass.current?.setColorAt(index, tint);
    });
    for (const mesh of [stems, daisies, centers, tulips, grass]) {
      const instanced = mesh.current;
      if (!instanced) continue;
      instanced.instanceMatrix.needsUpdate = true;
      if (instanced.instanceColor) instanced.instanceColor.needsUpdate = true;
      instanced.computeBoundingSphere();
    }
  }, [parts, palette]);

  return (
    <group>
      <instancedMesh
        ref={stems}
        args={[assets.stem, assets.stemMaterial, parts.flowers.length]}
        frustumCulled={false}
      />
      <instancedMesh
        ref={daisies}
        args={[assets.daisy, assets.petalMaterial, parts.daisies.length]}
        frustumCulled={false}
      />
      <instancedMesh
        ref={centers}
        args={[assets.center, assets.centerMaterial, parts.daisies.length]}
        frustumCulled={false}
      />
      <instancedMesh
        ref={tulips}
        args={[assets.tulip, assets.petalMaterial, parts.tulips.length]}
        frustumCulled={false}
      />
      <instancedMesh
        ref={grass}
        args={[assets.grass, assets.grassMaterial, parts.grass.length]}
        frustumCulled={false}
      />
    </group>
  );
}

import { groundHeight, seededRandom, trees } from '@family-tree/plaza';
import { useFrame } from '@react-three/fiber';
import { useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { type PlazaPalette, toon } from '../palette';

const blobs = [
  { x: 0, y: 2.3, z: 0, r: 1.35 },
  { x: 0.75, y: 2.85, z: 0.25, r: 0.95 },
  { x: -0.65, y: 2.75, z: -0.3, r: 0.9 },
  { x: 0.1, y: 3.35, z: -0.1, r: 0.75 },
];

/** 広場を遠巻きに囲む、まるい木ととんがりの木。 */
export function Trees({ palette }: { palette: PlazaPalette }) {
  const round = trees.filter((tree) => tree.kind !== 1);
  const pointy = trees.filter((tree) => tree.kind === 1);
  const trunk = useRef<THREE.InstancedMesh>(null);
  const canopy = useRef<THREE.InstancedMesh>(null);
  const cones = useRef<THREE.InstancedMesh>(null);

  const assets = useMemo(
    () => ({
      trunk: new THREE.CylinderGeometry(0.16, 0.26, 2.2, 7).translate(0, 1.1, 0),
      blob: new THREE.IcosahedronGeometry(1, 2),
      cone: new THREE.ConeGeometry(1.2, 2.2, 9),
      trunkMaterial: toon(palette.trunk),
      leafMaterial: toon('#ffffff'),
    }),
    [palette],
  );

  useLayoutEffect(() => {
    const matrix = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const color = new THREE.Color();
    const leaves = palette.treeLeaves.map((value) => new THREE.Color(value));
    trees.forEach((tree, index) => {
      const y = groundHeight(tree.x, tree.z);
      matrix.compose(
        new THREE.Vector3(tree.x, y, tree.z),
        q.identity(),
        new THREE.Vector3(tree.scale, tree.scale, tree.scale),
      );
      trunk.current?.setMatrixAt(index, matrix);
    });
    let b = 0;
    round.forEach((tree) => {
      const y = groundHeight(tree.x, tree.z);
      for (const blob of blobs) {
        matrix.compose(
          new THREE.Vector3(
            tree.x + blob.x * tree.scale,
            y + blob.y * tree.scale,
            tree.z + blob.z * tree.scale,
          ),
          q.identity(),
          new THREE.Vector3(1, 0.92, 1).multiplyScalar(blob.r * tree.scale),
        );
        canopy.current?.setMatrixAt(b, matrix);
        color.copy(leaves[tree.kind === 2 ? 2 : 0]!).offsetHSL(0, 0, (blob.y - 2.8) * 0.05);
        canopy.current?.setColorAt(b, color);
        b++;
      }
    });
    pointy.forEach((tree, index) => {
      const y = groundHeight(tree.x, tree.z);
      for (let level = 0; level < 2; level++) {
        matrix.compose(
          new THREE.Vector3(tree.x, y + (2.4 + level * 1.1) * tree.scale, tree.z),
          q.identity(),
          new THREE.Vector3(1 - level * 0.25, 1, 1 - level * 0.25).multiplyScalar(tree.scale),
        );
        cones.current?.setMatrixAt(index * 2 + level, matrix);
        cones.current?.setColorAt(index * 2 + level, leaves[1]!);
      }
    });
    for (const mesh of [trunk, canopy, cones]) {
      if (!mesh.current) continue;
      mesh.current.instanceMatrix.needsUpdate = true;
      if (mesh.current.instanceColor) mesh.current.instanceColor.needsUpdate = true;
      mesh.current.computeBoundingSphere();
    }
  }, [palette, round, pointy]);

  return (
    <group>
      <instancedMesh ref={trunk} args={[assets.trunk, assets.trunkMaterial, trees.length]} />
      <instancedMesh
        ref={canopy}
        args={[assets.blob, assets.leafMaterial, round.length * blobs.length]}
      />
      <instancedMesh ref={cones} args={[assets.cone, assets.leafMaterial, pointy.length * 2]} />
    </group>
  );
}

/** 高いところをゆっくり流れる、もこもこの雲。 */
export function Clouds({ night }: { night: boolean }) {
  const group = useRef<THREE.Group>(null);
  const mesh = useRef<THREE.InstancedMesh>(null);
  const puffs = useMemo(() => {
    const random = seededRandom(5);
    const list: { x: number; y: number; z: number; r: number }[] = [];
    for (let c = 0; c < 11; c++) {
      const angle = random() * Math.PI * 2;
      const distance = 90 + random() * 120;
      const cx = Math.cos(angle) * distance;
      const cz = Math.sin(angle) * distance;
      const cy = 38 + random() * 26;
      const size = 5 + random() * 5;
      for (let p = 0; p < 6; p++) {
        list.push({
          x: cx + (p - 2.5) * size * 0.55 + (random() - 0.5) * size * 0.4,
          y: cy + Math.sin((p / 5) * Math.PI) * size * 0.35,
          z: cz + (random() - 0.5) * size * 0.6,
          r: size * (0.45 + Math.sin((p / 5) * Math.PI) * 0.35),
        });
      }
    }
    return list;
  }, []);
  const material = useMemo(
    () =>
      new THREE.MeshLambertMaterial({
        color: night ? '#5d6390' : '#ffffff',
        emissive: night ? '#20244a' : '#f4f0ea',
        emissiveIntensity: night ? 0.4 : 0.55,
        fog: false,
      }),
    [night],
  );
  useLayoutEffect(() => {
    const matrix = new THREE.Matrix4();
    puffs.forEach((puff, index) => {
      matrix.makeScale(puff.r, puff.r * 0.7, puff.r).setPosition(puff.x, puff.y, puff.z);
      mesh.current?.setMatrixAt(index, matrix);
    });
    if (mesh.current) {
      mesh.current.instanceMatrix.needsUpdate = true;
      mesh.current.computeBoundingSphere();
    }
  }, [puffs]);
  useFrame((_, dt) => {
    if (group.current) group.current.rotation.y += dt * 0.004;
  });
  return (
    <group ref={group}>
      <instancedMesh
        ref={mesh}
        args={[new THREE.SphereGeometry(1, 14, 10), material, puffs.length]}
      />
    </group>
  );
}

function wingGeometry(): THREE.ShapeGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(0, 0);
  shape.bezierCurveTo(0.05, 0.14, 0.2, 0.16, 0.19, 0.04);
  shape.bezierCurveTo(0.2, -0.04, 0.12, -0.12, 0, 0);
  return new THREE.ShapeGeometry(shape, 6);
}

/** 花のあいだをふわふわ飛ぶちょうちょ。 */
export function Butterflies({ count = 9 }: { count?: number }) {
  const flyers = useMemo(() => {
    const random = seededRandom(404);
    const colors = ['#ffd166', '#ff9ec4', '#a0c4ff', '#ffffff', '#caffbf'];
    return Array.from({ length: count }, (_, index) => {
      const angle = random() * Math.PI * 2;
      const r = 15 + random() * 18;
      return {
        homeX: Math.cos(angle) * r,
        homeZ: Math.sin(angle) * r,
        speed: 0.25 + random() * 0.25,
        phase: random() * 100,
        color: colors[index % colors.length]!,
      };
    });
  }, [count]);
  const wing = useMemo(() => wingGeometry(), []);
  const refs = useRef<(THREE.Group | null)[]>([]);

  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    flyers.forEach((flyer, index) => {
      const group = refs.current[index];
      if (!group) return;
      const s = t * flyer.speed + flyer.phase;
      const x = flyer.homeX + Math.sin(s) * 3.2 + Math.sin(s * 2.3) * 0.8;
      const z = flyer.homeZ + Math.cos(s * 0.8) * 3.2;
      const y = groundHeight(x, z) + 0.8 + Math.sin(s * 3.1) * 0.35 + Math.sin(t * 7) * 0.05;
      const dx = Math.cos(s) * 3.2 + Math.cos(s * 2.3) * 1.84;
      const dz = -Math.sin(s * 0.8) * 2.56;
      group.position.set(x, y, z);
      group.rotation.y = Math.atan2(dx, dz);
      const flap = Math.sin(t * 16 + flyer.phase) * 0.9;
      const left = group.children[0];
      const right = group.children[1];
      if (left) left.rotation.z = flap;
      if (right) right.rotation.z = -flap;
    });
  });

  return (
    <group>
      {flyers.map((flyer, index) => (
        <group
          key={flyer.phase}
          ref={(node) => {
            refs.current[index] = node;
          }}
        >
          {[1, -1].map((side) => (
            <group key={side}>
              <mesh
                geometry={wing}
                rotation={[-Math.PI / 2, 0, side === 1 ? 0 : Math.PI]}
                scale={1.3}
              >
                <meshBasicMaterial color={flyer.color} side={THREE.DoubleSide} />
              </mesh>
            </group>
          ))}
        </group>
      ))}
    </group>
  );
}

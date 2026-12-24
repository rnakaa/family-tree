import { type ThreeEvent, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { vaseSpots } from './flora';
import { BED_D, BED_W, type PlacedBed, SOIL_TOP, seeded } from './layout';
import { gardenTextures, softDot } from './textures';

/** 花壇の木の枠・土・花びんの台（#45）。 */

/** 木目が板の大きさに合う、かどを少し落とした板。 */
export function plank(
  size: readonly [number, number, number],
  at: readonly [number, number, number],
  shade = 1,
): THREE.BufferGeometry {
  const [w, h, d] = size;
  const bevel = Math.min(0.012, Math.min(w, h, d) * 0.3);
  const shape = new THREE.Shape();
  const [x, y] = [w / 2 - bevel, h / 2 - bevel];
  shape.moveTo(-x, -y);
  shape.lineTo(x, -y);
  shape.lineTo(x, y);
  shape.lineTo(-x, y);
  shape.closePath();
  const made = new THREE.ExtrudeGeometry(shape, {
    depth: d - bevel * 2,
    bevelSize: bevel,
    bevelThickness: bevel,
    bevelSegments: 1,
  });
  made.translate(0, 0, -(d - bevel * 2) / 2);
  const position = made.getAttribute('position');
  const normal = made.getAttribute('normal');
  const uv = made.getAttribute('uv');
  const color = new Float32Array(position.count * 3);
  const shift = at[0] * 0.37 + at[1] * 1.7 + at[2] * 0.73;
  for (let i = 0; i < position.count; i++) {
    const [px, py, pz] = [position.getX(i), position.getY(i), position.getZ(i)];
    // 長い方に木目を流す。
    const along = w >= d ? px : pz;
    const across = Math.abs(normal.getY(i)) > 0.6 ? (w >= d ? pz : px) : py;
    uv.setXY(i, along * 0.8 + shift, across * 1.6 + shift);
    // 下の方は、地面に近いので暗く。
    const light = shade * (0.78 + 0.22 * Math.min(1, (py + at[1]) / 0.2));
    color.set([light, light, light], i * 3);
  }
  made.setAttribute('color', new THREE.BufferAttribute(color, 3));
  made.translate(...at);
  return made;
}

function merged(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const made = mergeGeometries(parts)!;
  for (const part of parts) part.dispose();
  return made;
}

function frameShape(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const [x, z] = [BED_W / 2 - 0.035, BED_D / 2 - 0.035];
  for (const [y, shade] of [
    [0.07, 0.9],
    [0.195, 1],
  ] as const) {
    parts.push(plank([BED_W - 0.06, 0.118, 0.05], [0, y, z], shade));
    parts.push(plank([BED_W - 0.06, 0.118, 0.05], [0, y, -z], shade * 0.9));
    parts.push(plank([0.05, 0.118, BED_D - 0.06], [x, y, 0], shade * 0.94));
    parts.push(plank([0.05, 0.118, BED_D - 0.06], [-x, y, 0], shade * 0.94));
  }
  // 上のふち。
  parts.push(plank([BED_W + 0.06, 0.028, 0.095], [0, 0.268, z], 1.12));
  parts.push(plank([BED_W + 0.06, 0.028, 0.095], [0, 0.268, -z], 1.05));
  parts.push(plank([0.095, 0.028, BED_D - 0.13], [x, 0.268, 0], 1.08));
  parts.push(plank([0.095, 0.028, BED_D - 0.13], [-x, 0.268, 0], 1.08));
  return merged(parts);
}

/** でこぼこの土。真ん中が少し高い。 */
function soilShape(): THREE.BufferGeometry {
  const made = new THREE.PlaneGeometry(BED_W - 0.1, BED_D - 0.1, 26, 16);
  made.rotateX(-Math.PI / 2);
  const random = seeded('soil');
  const position = made.getAttribute('position');
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i) / (BED_W / 2);
    const z = position.getZ(i) / (BED_D / 2);
    const crown = (1 - x ** 4) * (1 - z ** 4) * 0.026;
    const furrow = Math.sin(z * 15) * 0.006;
    position.setY(i, SOIL_TOP - 0.018 + crown + furrow + (random() - 0.5) * 0.016);
  }
  const uv = made.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 2.4, uv.getY(i) * 1.5);
  made.computeVertexNormals();
  return made;
}

/** 花びんと、それを置く切り株。 */
function vaseShape(): THREE.BufferGeometry {
  const colored = (
    geometry: THREE.BufferGeometry,
    pick: (y: number, normalY: number) => THREE.Color,
  ) => {
    const made = geometry.index ? geometry.toNonIndexed() : geometry;
    if (made !== geometry) geometry.dispose();
    const position = made.getAttribute('position');
    const normal = made.getAttribute('normal');
    const color = new Float32Array(position.count * 3);
    for (let i = 0; i < position.count; i++) {
      const c = pick(position.getY(i), normal.getY(i));
      color.set([c.r, c.g, c.b], i * 3);
    }
    made.setAttribute('color', new THREE.BufferAttribute(color, 3));
    return made;
  };
  const bark = new THREE.Color('#7a5a40');
  const cut = new THREE.Color('#d9b98c');
  const stump = new THREE.CylinderGeometry(0.13, 0.15, 0.2, 14);
  stump.translate(0, 0.1, 0);
  const glaze = new THREE.Color('#f3efe6');
  const band = new THREE.Color('#7fa3b8');
  const profile = [
    [0.001, 0],
    [0.05, 0],
    [0.066, 0.04],
    [0.072, 0.1],
    [0.06, 0.16],
    [0.038, 0.21],
    [0.036, 0.235],
    [0.05, 0.265],
    [0.044, 0.266],
    [0.03, 0.235],
  ].map(([r, y]) => new THREE.Vector2(r, y));
  const pot = new THREE.LatheGeometry(profile, 18);
  pot.translate(0, 0.2, 0);
  return merged([
    colored(stump, (_, up) => (up > 0.9 ? cut : bark)),
    colored(pot, (y) => (y > 0.29 && y < 0.34 ? band : glaze)),
  ]);
}

const DRY = new THREE.Color('#a87650');
const WET = new THREE.Color('#5b3823');

function fill(
  mesh: THREE.InstancedMesh | null,
  count: number,
  at: (index: number, matrix: THREE.Matrix4) => THREE.Color | null,
): void {
  if (!mesh) return;
  const matrix = new THREE.Matrix4();
  for (let i = 0; i < count; i++) {
    const color = at(i, matrix.identity());
    mesh.setMatrixAt(i, matrix);
    if (color) mesh.setColorAt(i, color);
  }
  mesh.count = count;
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.computeBoundingSphere();
}

export function GardenBeds({
  placed,
  shadows,
  onBed,
}: {
  placed: PlacedBed[];
  shadows: boolean;
  onBed: (personId: string) => void;
}) {
  const invalidateShadow = useThree((state) => state.gl.shadowMap);
  const assets = useMemo(() => {
    const maps = { wood: gardenTextures.wood(), soil: gardenTextures.soil(), dot: softDot() };
    const ground = new THREE.PlaneGeometry(BED_W + 0.75, BED_D + 0.75);
    ground.rotateX(-Math.PI / 2);
    // 押すための、花の高さまである見えない箱。
    const hit = new THREE.BoxGeometry(BED_W + 0.1, 0.85, BED_D + 0.1);
    hit.translate(0, 0.42, 0);
    return {
      maps,
      frame: frameShape(),
      soil: soilShape(),
      vase: vaseShape(),
      ground,
      hit,
      wood: new THREE.MeshLambertMaterial({ color: '#b98657', map: maps.wood, vertexColors: true }),
      earth: new THREE.MeshLambertMaterial({ map: maps.soil }),
      china: new THREE.MeshLambertMaterial({ vertexColors: true }),
      shade: new THREE.MeshBasicMaterial({
        map: maps.dot,
        color: '#1d2a12',
        transparent: true,
        opacity: 0.5,
        depthWrite: false,
      }),
      none: new THREE.MeshBasicMaterial({ visible: false }),
    };
  }, []);
  useEffect(
    () => () => {
      for (const map of Object.values(assets.maps)) map.dispose();
      for (const part of [assets.frame, assets.soil, assets.vase, assets.ground, assets.hit])
        part.dispose();
      for (const look of [assets.wood, assets.earth, assets.china, assets.shade, assets.none])
        look.dispose();
    },
    [assets],
  );
  const frames = useRef<THREE.InstancedMesh>(null);
  const soils = useRef<THREE.InstancedMesh>(null);
  const shades = useRef<THREE.InstancedMesh>(null);
  const hits = useRef<THREE.InstancedMesh>(null);
  const vases = useRef<THREE.InstancedMesh>(null);
  const spots = useMemo(() => placed.flatMap(vaseSpots), [placed]);
  // 数が変わっても作り直さないよう、多めに用意する（3ページ × 6）。
  const capacity = 18;
  useEffect(() => {
    const at = (index: number, matrix: THREE.Matrix4) => {
      const entry = placed[index]!;
      matrix.makeTranslation(entry.x, 0, entry.z);
      return entry;
    };
    const plain = (index: number, matrix: THREE.Matrix4) => {
      at(index, matrix);
      return null;
    };
    fill(frames.current, placed.length, plain);
    fill(hits.current, placed.length, plain);
    fill(shades.current, placed.length, (index, matrix) => {
      const entry = placed[index]!;
      matrix.makeTranslation(entry.x, 0.012, entry.z + 0.04);
      return null;
    });
    fill(soils.current, placed.length, (index, matrix) =>
      at(index, matrix).bed.wateredToday.length > 0 ? WET : DRY,
    );
    fill(vases.current, Math.min(spots.length, capacity * 3), (index, matrix) => {
      matrix.makeTranslation(spots[index]!.x, 0, spots[index]!.z);
      return null;
    });
    invalidateShadow.needsUpdate = true;
  }, [placed, spots, invalidateShadow]);

  // ドラッグ（ページめくり）のあとは押したことにしない。
  const tap = (event: ThreeEvent<MouseEvent>) => {
    if (event.delta > 8 || event.instanceId === undefined) return;
    const entry = placed[event.instanceId];
    if (!entry) return;
    event.stopPropagation();
    onBed(entry.bed.personId);
  };
  return (
    <group>
      <instancedMesh ref={shades} args={[assets.ground, assets.shade, capacity]} />
      <instancedMesh
        ref={frames}
        args={[assets.frame, assets.wood, capacity]}
        castShadow={shadows}
        receiveShadow={shadows}
      />
      <instancedMesh
        ref={soils}
        args={[assets.soil, assets.earth, capacity]}
        receiveShadow={shadows}
      />
      <instancedMesh
        ref={vases}
        args={[assets.vase, assets.china, capacity * 3]}
        castShadow={shadows}
      />
      {/* 花壇（3Dの物）を押して選ぶ。キーボードや読み上げでは、名札（HTML のボタン）から選べる。 */}
      {/* biome-ignore lint/a11y/noStaticElementInteractions: 3Dの物。名札のボタンでも選べる */}
      <instancedMesh ref={hits} args={[assets.hit, assets.none, capacity]} onClick={tap} />
    </group>
  );
}

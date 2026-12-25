import {
  type FlowerId,
  flowerIds,
  flowers,
  type VisitorId,
  varietyKey,
  visitorIds,
} from '@family-tree/plaza';
import { useEffect, useState } from 'react';
import * as THREE from 'three';
import { arrange, FloraShapes } from './flora';
import { FloraField } from './flora-field';
import { floraMaterial, floraUniforms } from './flora-material';
import { creatureFigure } from './GardenVisitors';

/**
 * 図鑑・かご・花束に出す、花と生き物の絵（#45）。庭と同じ3Dの形から、開いたときに一度だけ作る。
 * 画面が止まらないよう、少しずつ作っては次のコマへゆずる。
 */

const SIZE = 144;
const made = new Map<string, string>();
const waiting = new Set<() => void>();
let running = false;

/** 花の向き（横から見た方がきれいな花と、上から見た方がきれいな花がある）。 */
const view: Record<FlowerId, { tilt: number; up: number; size: number }> = {
  wild: { tilt: 0.95, up: 0.17, size: 0.081 },
  cosmos: { tilt: 0.95, up: 0.17, size: 0.102 },
  tulip: { tilt: 0.12, up: 0.22, size: 0.118 },
  sunflower: { tilt: 1.15, up: 0.17, size: 0.118 },
  hydrangea: { tilt: 0.5, up: 0.19, size: 0.093 },
  rose: { tilt: 0.75, up: 0.18, size: 0.102 },
  moonflower: { tilt: 0.95, up: 0.17, size: 0.118 },
};

async function makeAll(): Promise<void> {
  if (running) return;
  running = true;
  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({
      alpha: true,
      antialias: true,
      preserveDrawingBuffer: true,
    });
  } catch {
    return;
  }
  renderer.setSize(SIZE, SIZE, false);
  renderer.toneMapping = THREE.NeutralToneMapping;
  const scene = new THREE.Scene();
  const sun = new THREE.DirectionalLight('#fff6e0', 2.7);
  sun.position.set(-1.2, 2, 2.2);
  scene.add(sun, new THREE.HemisphereLight('#f2f6ff', '#cbd8a8', 1.9));
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 10);
  const shoot = (key: string) => {
    renderer.render(scene, camera);
    made.set(key, renderer.domElement.toDataURL('image/webp', 0.9));
  };
  const rest = () =>
    new Promise<void>((resolve) => {
      for (const wake of waiting) wake();
      setTimeout(resolve, 8);
    });
  const aim = (at: THREE.Vector3, size: number, from: THREE.Vector3) => {
    camera.left = camera.bottom = -size;
    camera.right = camera.top = size;
    camera.updateProjectionMatrix();
    camera.position.copy(at).addScaledVector(from.normalize(), 3);
    camera.lookAt(at);
  };

  const uniforms = floraUniforms();
  uniforms.uWind.value = 0;
  const shapes = new FloraShapes(1);
  const material = floraMaterial(uniforms);
  const field = new FloraField(shapes, material, false);
  scene.add(field.group);
  for (const flower of flowerIds) {
    const { tilt, up, size } = view[flower];
    aim(new THREE.Vector3(0, up, 0), size, new THREE.Vector3(0, Math.sin(0.12), Math.cos(0.12)));
    for (const variety of flowers[flower].varieties) {
      const [stem] = arrange([{ flower, variety: variety.id }], { x: 0, y: 0, z: 0 }, 'thumb');
      if (!stem) continue;
      // 花の真ん中を中心に、こちらへ向ける。
      stem.yaw = 0;
      stem.pitch = tilt;
      stem.y = up - Math.cos(tilt) * 0.17 * stem.scale;
      stem.z = -Math.sin(tilt) * 0.17 * stem.scale;
      field.set([stem]);
      shoot(varietyKey(flower, variety.id));
    }
    await rest();
  }
  scene.remove(field.group);
  field.dispose();
  material.dispose();
  shapes.dispose();

  for (const id of visitorIds) {
    const figure = creatureFigure(id);
    scene.add(figure.group);
    const box = new THREE.Box3().setFromObject(figure.group);
    const round = box.getBoundingSphere(new THREE.Sphere());
    aim(round.center, round.radius * 0.95, new THREE.Vector3(0.6, 0.55, 1));
    shoot(id);
    scene.remove(figure.group);
    figure.dispose();
    await rest();
  }
  renderer.dispose();
  renderer.forceContextLoss();
  for (const wake of waiting) wake();
}

/** 絵の一覧（まだできていない絵は undefined）。enabled になったら作りはじめる。 */
export function useGardenThumbs(enabled: boolean): (key: string) => string | undefined {
  const [, setTick] = useState(0);
  useEffect(() => {
    if (!enabled) return;
    const wake = () => setTick((tick) => tick + 1);
    waiting.add(wake);
    void makeAll();
    return () => {
      waiting.delete(wake);
    };
  }, [enabled]);
  return (key) => made.get(key);
}

export const flowerThumb = (flower: FlowerId, variety: string) => varietyKey(flower, variety);
export const visitorThumb = (id: VisitorId): string => id;

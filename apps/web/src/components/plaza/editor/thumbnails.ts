import { type AvatarConfig, hairColors, skinColors } from '@family-tree/plaza';
import * as THREE from 'three';
import { drawFacePart, FaceCanvas, type FacePart, faceLayout } from '../avatar/face';
import { hairAsset } from '../avatar/hair';
import { headGeometry, headScale } from '../avatar/head';
import { soft } from '../look/surface';

/** 見本で見せる範囲（顔の座標で、真ん中と一辺の長さ）。 */
function region(part: FacePart, config: AvatarConfig): { cx: number; cy: number; span: number } {
  const layout = faceLayout(config);
  switch (part) {
    case 'eyes':
      return { cx: 128, cy: layout.eyeY + 2, span: 160 };
    case 'brows':
      return { cx: 128, cy: layout.browY + 4, span: 150 };
    case 'nose':
      return { cx: 128, cy: layout.noseY - 3, span: 64 };
    case 'mouth':
      return { cx: 128, cy: layout.mouthY + 6, span: 84 };
    case 'cheeks':
      return { cx: 128, cy: layout.eyeY + 40, span: 220 };
    case 'beard':
      return { cx: 128, cy: layout.mouthY + 8, span: 190 };
    case 'glasses':
      return { cx: 128, cy: layout.eyeY, span: 200 };
    case 'mark':
      return { cx: 128, cy: 128, span: 210 };
  }
}

/** 顔のパーツ1つぶんの見本を、肌の色の上に大きく描く。 */
export function drawThumbnail(
  canvas: HTMLCanvasElement,
  config: AvatarConfig,
  part: FacePart,
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const size = canvas.width;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, size, size);
  ctx.fillStyle = skinColors[config.parts.skin] ?? skinColors[0];
  ctx.fillRect(0, 0, size, size);
  const { cx, cy, span } = region(part, config);
  const scale = size / span;
  ctx.setTransform(scale, 0, 0, scale, size / 2 - cx * scale, size / 2 - cy * scale);
  // 位置が分かるよう、ほくろやメガネなどの見本には目鼻口をうすく添える。
  if (part === 'mark' || part === 'cheeks' || part === 'beard' || part === 'glasses') {
    ctx.globalAlpha = 0.3;
    for (const context of ['eyes', 'nose', 'mouth'] as const) drawFacePart(ctx, config, context);
    ctx.globalAlpha = 1;
  }
  drawFacePart(ctx, config, part);
}

/**
 * 髪型と輪郭の見本（3D）。見えないところに小さな描画を1つ作り、順に撮って画像にする。
 * 撮り終えたら描画を片付ける（WebGL をいくつも抱えないように）。
 */
export function renderHeadThumbnails(
  kind: 'hair' | 'face',
  config: AvatarConfig,
  count: number,
  size = 160,
): string[] {
  const renderer = new THREE.WebGLRenderer({
    antialias: true,
    alpha: true,
    preserveDrawingBuffer: true,
  });
  renderer.setPixelRatio(1);
  renderer.setSize(size, size, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NoToneMapping;

  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight('#ffffff', '#d9c9b8', 1.3));
  const sun = new THREE.DirectionalLight('#ffffff', 1.2);
  sun.position.set(1, 2, 3);
  scene.add(sun);
  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 20);
  camera.position.set(0, 0.22, 2.45);
  camera.lookAt(0, -0.04, 0);

  const skin = soft(skinColors[config.parts.skin] ?? skinColors[0]);
  const hairMaterial = soft(hairColors[config.parts.hairColor] ?? hairColors[0], {
    side: THREE.DoubleSide,
  });
  const face = new FaceCanvas(config, 256);
  const faceMaterial = soft('#ffffff', { map: face.texture, transparent: true, depthWrite: false });
  faceMaterial.polygonOffset = true;
  faceMaterial.polygonOffsetFactor = -2;

  const head = new THREE.Mesh(undefined, skin);
  const facePatch = new THREE.Mesh(undefined, faceMaterial);
  facePatch.renderOrder = 2;
  const hair = new THREE.Mesh(undefined, hairMaterial);
  const hairGroup = new THREE.Group();
  hairGroup.add(hair);
  const group = new THREE.Group();
  group.add(head, facePatch, hairGroup);
  group.rotation.y = -0.35;
  scene.add(group);

  const urls: string[] = [];
  for (let index = 0; index < count; index++) {
    const shape = kind === 'face' ? index : config.parts.face;
    const geometries = headGeometry(shape);
    head.geometry = geometries.head;
    facePatch.geometry = geometries.face;
    // 輪郭の見本は、形が分かるよう髪をかぶせない。
    const asset = kind === 'hair' ? hairAsset(index) : null;
    hair.visible = !!asset?.geometry;
    if (asset?.geometry) hair.geometry = asset.geometry;
    hairGroup.scale.set(...headScale(shape));
    renderer.render(scene, camera);
    urls.push(renderer.domElement.toDataURL('image/png'));
  }

  face.dispose();
  faceMaterial.dispose();
  skin.dispose();
  hairMaterial.dispose();
  renderer.dispose();
  renderer.forceContextLoss();
  return urls;
}

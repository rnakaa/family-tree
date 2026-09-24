import {
  type AvatarConfig,
  avatarKey,
  eyeColors,
  glassesColors,
  hairColors,
  skinColors,
  wearItem,
} from '@family-tree/plaza';
import * as THREE from 'three';
import { drawBrow } from './parts/brows';
import { type Expression, INK, mix, pair } from './parts/common';
import {
  beardPresets,
  cheekPresets,
  eyewearPresets,
  glassesPresets,
  markPresets,
  nosePresets,
} from './parts/decorations';
import { drawEye } from './parts/eyes';
import { drawMouth } from './parts/mouths';

export type { Expression } from './parts/common';

/** 顔の絵の座標の大きさ。大きな絵のときは拡大して描く。 */
export const FACE_SIZE = 256;

/** 顔の中での各パーツの位置（微調整を反映したもの）。 */
export function faceLayout(config: AvatarConfig) {
  const a = config.adjust;
  const eyeY = 100 + a.eyeY * 2.2;
  const eyeGap = 46 + a.eyeGap * 1.8;
  return {
    eyeY,
    eyeGap,
    eyeScale: 1.22 * (1 + a.eyeSize * 0.045),
    eyeTilt: a.eyeTilt * 0.04,
    browY: eyeY - 41 + a.browY * 2.2,
    browGap: eyeGap + 2 + a.browGap * 1.8,
    browScale: 1.12,
    noseY: 136 + a.noseY * 2,
    noseScale: 1.12 * (1 + a.noseSize * 0.06),
    mouthY: 160 + a.mouthY * 2,
    mouthScale: 1.15 * (1 + a.mouthSize * 0.06),
    /** メガネはレンズを大きくした目に合わせる。 */
    glassesScale: 1.14,
  };
}

export type FacePart =
  | 'cheeks'
  | 'mark'
  | 'beard'
  | 'mouth'
  | 'nose'
  | 'eyes'
  | 'brows'
  | 'glasses';

/** 描く順番（下から上へ）。メガネは目と眉の上に重ねる。 */
const order: FacePart[] = ['cheeks', 'mark', 'beard', 'mouth', 'nose', 'eyes', 'brows', 'glasses'];

/** 顔のパーツを1つだけ描く（アバター作りの見本にも使う）。 */
export function drawFacePart(
  ctx: CanvasRenderingContext2D,
  config: AvatarConfig,
  part: FacePart,
  expression: Expression = 'open',
): void {
  const p = config.parts;
  const layout = faceLayout(config);
  const skin = skinColors[p.skin] ?? skinColors[0];
  const hair = hairColors[p.hairColor] ?? hairColors[0];
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  switch (part) {
    case 'cheeks':
      pair(ctx, 128, layout.eyeY + 42, layout.eyeGap + 26, 0, () =>
        cheekPresets[p.cheeks]?.(ctx, skin),
      );
      return;
    case 'mark':
      markPresets[p.mark]?.(ctx, layout);
      return;
    case 'beard':
      beardPresets[p.beard]?.(ctx, mix(hair, INK, 0.15), layout.mouthY);
      return;
    case 'mouth':
      ctx.save();
      ctx.translate(128, layout.mouthY);
      ctx.scale(layout.mouthScale, layout.mouthScale);
      drawMouth(ctx, p.mouth, expression);
      ctx.restore();
      return;
    case 'nose':
      ctx.save();
      ctx.translate(128, layout.noseY);
      ctx.scale(layout.noseScale, layout.noseScale);
      nosePresets[p.nose]?.(ctx, mix(skin, '#6b3f2f', 0.45));
      ctx.restore();
      return;
    case 'eyes': {
      const eye = eyeColors[p.eyeColor] ?? eyeColors[0];
      pair(ctx, 128, layout.eyeY, layout.eyeGap, layout.eyeTilt, (side) => {
        ctx.scale(layout.eyeScale, layout.eyeScale);
        drawEye(ctx, p.eyes, eye, expression, side);
      });
      return;
    }
    case 'brows':
      pair(ctx, 128, layout.browY, layout.browGap, 0, () => {
        ctx.scale(layout.browScale, layout.browScale);
        drawBrow(ctx, p.brows, mix(hair, INK, 0.3));
      });
      return;
    case 'glasses': {
      const frame = glassesColors[p.glassesColor] ?? glassesColors[0];
      // きせかえのメガネを着ていれば、そちらを描く。
      const worn = wearItem(config.outfit?.glasses);
      ctx.save();
      ctx.translate(128, layout.eyeY);
      ctx.scale(layout.glassesScale, layout.glassesScale);
      ctx.translate(-128, -layout.eyeY);
      const anchor = { eyeY: layout.eyeY, eyeGap: layout.eyeGap / layout.glassesScale };
      if (worn && eyewearPresets[worn.style]) eyewearPresets[worn.style]!(ctx, worn, anchor);
      else glassesPresets[p.glasses]?.(ctx, frame, anchor);
      ctx.restore();
      return;
    }
  }
}

/** 顔をまるごと描く（ctx は 256 四方の座標にそろえておく）。背景は透明。 */
export function drawFace(
  ctx: CanvasRenderingContext2D,
  config: AvatarConfig,
  expression: Expression,
): void {
  ctx.clearRect(0, 0, FACE_SIZE, FACE_SIZE);
  for (const part of order) drawFacePart(ctx, config, part, expression);
}

/**
 * アバター1人ぶんの顔の絵。表情が変わったときだけ描き直す（まばたきは 0.1 秒ほど）。
 */
export class FaceCanvas {
  readonly texture: THREE.CanvasTexture;
  private readonly ctx: CanvasRenderingContext2D;
  private expression: Expression | null = null;
  private key = '';

  constructor(
    private config: AvatarConfig,
    private readonly resolution = FACE_SIZE,
  ) {
    const canvas = document.createElement('canvas');
    canvas.width = resolution;
    canvas.height = resolution;
    this.ctx = canvas.getContext('2d')!;
    this.texture = new THREE.CanvasTexture(canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.anisotropy = 4;
    this.setExpression('open');
  }

  setConfig(config: AvatarConfig): void {
    const key = avatarKey(config);
    if (key === this.key) return;
    this.config = config;
    this.key = key;
    const current = this.expression ?? 'open';
    this.expression = null;
    this.setExpression(current);
  }

  setExpression(expression: Expression): void {
    if (expression === this.expression) return;
    this.expression = expression;
    this.key = avatarKey(this.config);
    const scale = this.resolution / FACE_SIZE;
    this.ctx.setTransform(scale, 0, 0, scale, 0, 0);
    drawFace(this.ctx, this.config, expression);
    this.texture.needsUpdate = true;
  }

  dispose(): void {
    this.texture.dispose();
  }
}

let shadowTexture: THREE.CanvasTexture | null = null;

/** 足元のまるい影（光の計算をしない軽い影）。 */
export function blobShadowTexture(): THREE.CanvasTexture {
  if (shadowTexture) return shadowTexture;
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  const gradient = ctx.createRadialGradient(32, 32, 2, 32, 32, 31);
  gradient.addColorStop(0, 'rgba(40, 50, 40, 0.42)');
  gradient.addColorStop(0.6, 'rgba(40, 50, 40, 0.2)');
  gradient.addColorStop(1, 'rgba(40, 50, 40, 0)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 64, 64);
  shadowTexture = new THREE.CanvasTexture(canvas);
  return shadowTexture;
}

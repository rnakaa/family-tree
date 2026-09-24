import * as THREE from 'three';

export const FACE_SIZE = 256;

export type Expression = 'open' | 'blink';

/**
 * 顔を1枚の透明な絵に描き、頭の前に貼る。
 * まばたきは「開いた目」と「閉じた目」の2枚を用意して差し替える（描き直さないので軽い）。
 * M2 でパーツを選べるようにする。
 */
function drawDefaultFace(ctx: CanvasRenderingContext2D, expression: Expression): void {
  const s = FACE_SIZE;
  ctx.clearRect(0, 0, s, s);
  // ほっぺ
  ctx.fillStyle = 'rgba(255, 120, 140, 0.34)';
  for (const x of [52, 204]) {
    ctx.beginPath();
    ctx.ellipse(x, 158, 26, 15, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  // 目
  ctx.fillStyle = '#2b2233';
  ctx.strokeStyle = '#2b2233';
  ctx.lineCap = 'round';
  for (const x of [84, 172]) {
    if (expression === 'blink') {
      ctx.lineWidth = 9;
      ctx.beginPath();
      ctx.arc(x, 112, 18, Math.PI * 0.15, Math.PI * 0.85);
      ctx.stroke();
      continue;
    }
    ctx.beginPath();
    ctx.ellipse(x, 116, 19, 27, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(x + 6, 104, 7.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(x - 6, 127, 3.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#2b2233';
  }
  // 口
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.arc(128, 162, 16, Math.PI * 0.2, Math.PI * 0.8);
  ctx.stroke();
}

export function faceTexture(
  draw: (ctx: CanvasRenderingContext2D, expression: Expression) => void,
  expression: Expression,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = FACE_SIZE;
  canvas.height = FACE_SIZE;
  const ctx = canvas.getContext('2d')!;
  draw(ctx, expression);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

export function defaultFaceTextures(): Record<Expression, THREE.CanvasTexture> {
  return {
    open: faceTexture(drawDefaultFace, 'open'),
    blink: faceTexture(drawDefaultFace, 'blink'),
  };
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

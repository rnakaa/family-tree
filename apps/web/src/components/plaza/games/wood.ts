import * as THREE from 'three';

/** 毎回おなじ木目になる乱数。 */
function randomizer(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 16807) % 2147483647;
    return state / 2147483647;
  };
}

/** 四角の中に、木目（ゆるく曲がる年輪の線と、色のむら）を描く。 */
function plank(
  ctx: CanvasRenderingContext2D,
  [x, y, w, h]: [number, number, number, number],
  color: string,
  random: () => number,
  /** 木目の向きが縦。 */
  upright = false,
): void {
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  ctx.fillStyle = color;
  ctx.fillRect(x, y, w, h);
  ctx.translate(x + w / 2, y + h / 2);
  if (upright) ctx.rotate(Math.PI / 2);
  const long = Math.max(w, h) * 1.1;
  const wide = Math.max(w, h) * 1.1;
  // 板ごとの明るさの違い。
  ctx.fillStyle = random() < 0.5 ? '#ffffff' : '#2a1206';
  ctx.globalAlpha = random() * 0.09;
  ctx.fillRect(-long, -wide, long * 2, wide * 2);
  // 年輪：一方の端に寄った中心から、ゆるい山なりに広がる。
  const heart = (random() - 0.5) * wide * 1.4;
  const bend = (random() - 0.5) * 0.5;
  for (let line = -wide / 2; line < wide / 2; line += 1.5 + random() * 5) {
    ctx.globalAlpha = 0.04 + random() * 0.13;
    ctx.strokeStyle = random() < 0.75 ? '#3c1a08' : '#fff0d0';
    ctx.lineWidth = 0.6 + random() * 1.8;
    const swell = Math.exp(-(((line - heart) / (wide * 0.3)) ** 2)) * wide * 0.14 * Math.sign(bend);
    ctx.beginPath();
    ctx.moveTo(-long / 2, line);
    ctx.bezierCurveTo(-long / 6, line + swell, long / 6, line + swell + bend * 8, long / 2, line);
    ctx.stroke();
  }
  // 導管の、短い筋。
  ctx.strokeStyle = '#2a1206';
  ctx.lineWidth = 1;
  for (let i = 0; i < (w * h) / 420; i++) {
    ctx.globalAlpha = 0.05 + random() * 0.12;
    const px = (random() - 0.5) * long;
    const py = (random() - 0.5) * wide;
    ctx.beginPath();
    ctx.moveTo(px, py);
    ctx.lineTo(px + 5 + random() * 14, py);
    ctx.stroke();
  }
  ctx.restore();
}

function finish(canvas: HTMLCanvasElement): THREE.CanvasTexture {
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

function sheet(size: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  return [canvas, canvas.getContext('2d')!];
}

/** 2色の木を1マスずつ組んだ、寄せ木の盤の面。 */
export function parquet(pale: string, deep: string): THREE.CanvasTexture {
  const [canvas, ctx] = sheet(1024);
  const random = randomizer(8128);
  const size = 128;
  for (let row = 0; row < 8; row++) {
    for (let col = 0; col < 8; col++) {
      const dark = (row + col) % 2 === 1;
      const [x, y] = [col * size, row * size];
      plank(ctx, [x, y, size, size], dark ? deep : pale, random, dark);
      // 継ぎ目：細い溝と、光を受ける角。
      ctx.fillStyle = 'rgba(40, 18, 6, 0.42)';
      ctx.fillRect(x, y, size, 1.5);
      ctx.fillRect(x, y, 1.5, size);
      ctx.fillStyle = 'rgba(255, 244, 220, 0.2)';
      ctx.fillRect(x + 1.5, y + 1.5, size - 1.5, 1.5);
      ctx.fillRect(x + 1.5, y + 1.5, 1.5, size - 1.5);
    }
  }
  return finish(canvas);
}

/** 盤の枠の、長い1枚板。 */
export function rail(color: string): THREE.CanvasTexture {
  const [canvas, ctx] = sheet(512);
  plank(ctx, [0, 0, 512, 512], color, randomizer(77));
  return finish(canvas);
}

/** 部屋の床板。中ほどが明るく、遠くは部屋の色にとける。 */
export function floorboards(): THREE.CanvasTexture {
  const [canvas, ctx] = sheet(1024);
  const random = randomizer(4242);
  const wide = 64;
  for (let row = 0; row < 16; row++) {
    const start = random() * 380;
    for (let x = start; x < start + 1024; ) {
      const rest = start + 1024 - x;
      const length = rest < 620 ? rest : 300 + random() * 260;
      const seed = 1 + Math.floor(random() * 1e6);
      // 右端をまたぐ板は、左端にも同じ板を描く（並べたとき、継ぎ目が見えないように）。
      for (const at of [x, x - 1024]) {
        if (at + length <= 0 || at >= 1024) continue;
        plank(ctx, [at, row * wide, length, wide], '#b0845a', randomizer(seed));
        ctx.fillStyle = 'rgba(45, 20, 6, 0.5)';
        ctx.fillRect(at, row * wide, 2, wide);
      }
      x += length;
    }
    ctx.fillStyle = 'rgba(45, 20, 6, 0.5)';
    ctx.fillRect(0, row * wide, 1024, 2);
  }
  const texture = finish(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  return texture;
}

/** 盤の下に敷く、丸い敷物。織りの目と、ふちの帯。 */
export function rug(): THREE.CanvasTexture {
  const [canvas, ctx] = sheet(1024);
  const ring = (r: number, color: string) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(512, 512, r * 512, 0, Math.PI * 2);
    ctx.fill();
  };
  for (const [r, color] of [
    [1, '#d8c9aa'],
    [0.965, '#8f4a3c'],
    [0.93, '#d8c9aa'],
    [0.915, '#3d5650'],
    [0.8, '#d8c9aa'],
    [0.785, '#465f58'],
  ] as const)
    ring(r, color);
  // 帯の中の、小さなひし形。
  for (let i = 0; i < 44; i++) {
    ctx.save();
    ctx.translate(512, 512);
    ctx.rotate((i / 44) * Math.PI * 2);
    ctx.translate(439, 0);
    ctx.rotate(Math.PI / 4);
    ctx.fillStyle = i % 2 ? '#b98d4c' : '#cfc0a2';
    ctx.fillRect(-9, -9, 18, 18);
    ctx.restore();
  }
  // 織りの目：円に沿った、細い筋。
  const random = randomizer(99);
  for (let r = 4; r < 512; r += 3) {
    ctx.strokeStyle = random() < 0.5 ? 'rgba(20, 20, 20, 0.07)' : 'rgba(255, 250, 235, 0.05)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(512, 512, r, 0, Math.PI * 2);
    ctx.stroke();
  }
  return finish(canvas);
}

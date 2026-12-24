import * as THREE from 'three';
import { seeded } from './layout';

/** 庭の質感（芝・土・木・葉・石）。画像は使わず、その場で描く（#45）。 */

type Paint = (context: CanvasRenderingContext2D, size: number, random: () => number) => void;

function texture(name: string, size: number, paint: Paint): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const context = canvas.getContext('2d')!;
  paint(context, size, seeded(name));
  const made = new THREE.CanvasTexture(canvas);
  made.colorSpace = THREE.SRGBColorSpace;
  made.wrapS = THREE.RepeatWrapping;
  made.wrapT = THREE.RepeatWrapping;
  made.anisotropy = 4;
  return made;
}

/** はしがつながるように、はみ出した分を反対側にも描く。 */
function wrapped(
  size: number,
  x: number,
  y: number,
  reach: number,
  draw: (x: number, y: number) => void,
) {
  for (const dx of [0, x < reach ? size : x > size - reach ? -size : Number.NaN]) {
    for (const dy of [0, y < reach ? size : y > size - reach ? -size : Number.NaN]) {
      if (!Number.isNaN(dx) && !Number.isNaN(dy)) draw(x + dx, y + dy);
    }
  }
}

const gray = (value: number, alpha = 1) => `rgba(${value},${value},${value},${alpha})`;

/** 白黒の濃淡で描き、色は material の色で決める（季節で変わるので）。 */
export const gardenTextures = {
  grass: () =>
    texture('grass', 512, (c, size, random) => {
      c.fillStyle = gray(214);
      c.fillRect(0, 0, size, size);
      for (let i = 0; i < 90; i++) {
        const [x, y, r] = [random() * size, random() * size, 30 + random() * 70];
        const value = random() < 0.5 ? 180 : 245;
        wrapped(size, x, y, r, (px, py) => {
          const glow = c.createRadialGradient(px, py, 0, px, py, r);
          glow.addColorStop(0, gray(value, 0.22));
          glow.addColorStop(1, gray(value, 0));
          c.fillStyle = glow;
          c.fillRect(px - r, py - r, r * 2, r * 2);
        });
      }
      c.lineWidth = 1.5;
      for (let i = 0; i < 5200; i++) {
        const [x, y] = [random() * size, random() * size];
        const length = 6 + random() * 11;
        const lean = (random() - 0.5) * 7;
        c.strokeStyle = gray(150 + random() * 105, 0.42);
        wrapped(size, x, y, 18, (px, py) => {
          c.beginPath();
          c.moveTo(px, py);
          c.lineTo(px + lean, py - length);
          c.stroke();
        });
      }
    }),
  soil: () =>
    texture('soil', 256, (c, size, random) => {
      c.fillStyle = gray(190);
      c.fillRect(0, 0, size, size);
      for (let i = 0; i < 1500; i++) {
        const [x, y, r] = [random() * size, random() * size, 1 + random() ** 3 * 8];
        const value = 110 + random() * 145;
        wrapped(size, x, y, 12, (px, py) => {
          c.fillStyle = gray(60, 0.4);
          c.beginPath();
          c.ellipse(px + 1, py + 1.5, r, r * 0.8, 0, 0, 7);
          c.fill();
          c.fillStyle = gray(value, 0.75);
          c.beginPath();
          c.ellipse(px, py, r * 0.9, r * 0.7, 0, 0, 7);
          c.fill();
        });
      }
    }),
  wood: () =>
    texture('wood', 256, (c, size, random) => {
      c.fillStyle = gray(222);
      c.fillRect(0, 0, size, size);
      for (let i = 0; i < 150; i++) {
        const y = random() * size;
        const sway = 2 + random() * 5;
        const phase = random() * 7;
        c.strokeStyle = gray(random() < 0.6 ? 150 : 250, 0.1 + random() * 0.3);
        c.lineWidth = 0.6 + random() * 2;
        c.beginPath();
        for (let x = 0; x <= size; x += 8) {
          const at = y + Math.sin((x / size) * Math.PI * 2 + phase) * sway;
          if (x === 0) c.moveTo(x, at);
          else c.lineTo(x, at);
        }
        c.stroke();
      }
      for (let i = 0; i < 3; i++) {
        const [x, y] = [30 + random() * 196, 30 + random() * 196];
        for (let ring = 7; ring > 0; ring--) {
          c.strokeStyle = gray(120, 0.35);
          c.lineWidth = 1.2;
          c.beginPath();
          c.ellipse(x, y, ring * 2.6, ring * 1.3, 0, 0, 7);
          c.stroke();
        }
      }
    }),
  leaves: () =>
    texture('leaves', 256, (c, size, random) => {
      c.fillStyle = gray(105);
      c.fillRect(0, 0, size, size);
      for (let i = 0; i < 1100; i++) {
        const [x, y] = [random() * size, random() * size];
        const depth = i / 1100;
        const angle = random() * 7;
        const length = 7 + random() * 6;
        wrapped(size, x, y, 14, (px, py) => {
          c.save();
          c.translate(px, py);
          c.rotate(angle);
          c.fillStyle = gray(105 + depth * 130 + random() * 20);
          c.beginPath();
          c.ellipse(0, 0, length, length * 0.42, 0, 0, 7);
          c.fill();
          c.strokeStyle = gray(90, 0.25);
          c.beginPath();
          c.moveTo(-length, 0);
          c.lineTo(length, 0);
          c.stroke();
          c.restore();
        });
      }
    }),
  stone: () =>
    texture('stone', 128, (c, size, random) => {
      c.fillStyle = gray(225);
      c.fillRect(0, 0, size, size);
      for (let i = 0; i < 1400; i++) {
        c.fillStyle = gray(random() < 0.5 ? 160 : 255, 0.25);
        c.fillRect(random() * size, random() * size, 1 + random() * 2.5, 1 + random() * 2);
      }
    }),
} as const;

/** ふちのぼけた丸（影・灯りのにじみ）。 */
export function softDot(): THREE.CanvasTexture {
  return texture('dot', 64, (c, size) => {
    const glow = c.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    glow.addColorStop(0, 'rgba(255,255,255,1)');
    glow.addColorStop(0.45, 'rgba(255,255,255,0.45)');
    glow.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = glow;
    c.fillRect(0, 0, size, size);
  });
}

/** 空（上から地平線へ）。 */
export function skyTexture(top: string, horizon: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 4;
  canvas.height = 256;
  const context = canvas.getContext('2d')!;
  const fade = context.createLinearGradient(0, 0, 0, 256);
  fade.addColorStop(0, top);
  fade.addColorStop(0.42, horizon);
  fade.addColorStop(1, horizon);
  context.fillStyle = fade;
  context.fillRect(0, 0, 4, 256);
  const made = new THREE.CanvasTexture(canvas);
  made.colorSpace = THREE.SRGBColorSpace;
  return made;
}

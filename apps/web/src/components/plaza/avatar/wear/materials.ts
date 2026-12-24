import type { WearItem } from '@family-tree/plaza';
import * as THREE from 'three';
import { type SoftMaterial, soft } from '../../look/surface';

/**
 * 服の布地（上着とズボン）。模様は小さな絵をくり返して貼る。
 * 体（回転体）の uv は、横がぐるり一周・縦が下から上。
 */

const RAINBOW = ['#ff6b6b', '#ffa94d', '#ffd43b', '#69db7c', '#4dabf7', '#9775fa'];

function heart(ctx: CanvasRenderingContext2D, x: number, y: number, size: number): void {
  ctx.beginPath();
  ctx.moveTo(x, y + size * 0.35);
  ctx.bezierCurveTo(x - size, y - size * 0.4, x - size * 0.3, y - size, x, y - size * 0.35);
  ctx.bezierCurveTo(x + size * 0.3, y - size, x + size, y - size * 0.4, x, y + size * 0.35);
  ctx.fill();
}

function star(ctx: CanvasRenderingContext2D, x: number, y: number, size: number): void {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? size : size * 0.45;
    const angle = (i / 10) * Math.PI * 2 - Math.PI / 2;
    ctx.lineTo(x + Math.cos(angle) * r, y + Math.sin(angle) * r);
  }
  ctx.closePath();
  ctx.fill();
}

/** 模様の絵と、何回くり返すか。 */
function pattern(item: WearItem): { canvas: HTMLCanvasElement; repeat: [number, number] } | null {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  const accent = item.accent ?? '#ffffff';
  ctx.fillStyle = item.color;
  ctx.fillRect(0, 0, 64, 64);
  switch (item.style) {
    case 'stripes':
      ctx.fillStyle = accent;
      ctx.fillRect(0, 0, 64, 22);
      return { canvas, repeat: [1, 5] };
    case 'dots':
      ctx.fillStyle = accent;
      for (const [x, y] of [
        [16, 16],
        [48, 48],
      ]) {
        ctx.beginPath();
        ctx.arc(x!, y!, 8, 0, Math.PI * 2);
        ctx.fill();
      }
      return { canvas, repeat: [6, 3] };
    case 'checks':
      ctx.fillStyle = accent;
      ctx.globalAlpha = 0.45;
      ctx.fillRect(0, 0, 32, 64);
      ctx.fillRect(0, 0, 64, 32);
      return { canvas, repeat: [6, 3] };
    case 'hearts':
      ctx.fillStyle = accent;
      heart(ctx, 18, 22, 10);
      heart(ctx, 48, 50, 10);
      return { canvas, repeat: [6, 3] };
    case 'stars':
      ctx.fillStyle = accent;
      star(ctx, 16, 18, 8);
      star(ctx, 46, 44, 6);
      ctx.fillRect(40, 12, 3, 3);
      ctx.fillRect(12, 48, 2, 2);
      return { canvas, repeat: [6, 3] };
    case 'rainbow':
      RAINBOW.forEach((color, index) => {
        ctx.fillStyle = color;
        ctx.fillRect(0, (index * 64) / RAINBOW.length, 64, 64 / RAINBOW.length + 1);
      });
      return { canvas, repeat: [1, 1] };
    case 'shiny': {
      const gradient = ctx.createLinearGradient(0, 0, 64, 64);
      gradient.addColorStop(0, item.color);
      gradient.addColorStop(0.45, accent);
      gradient.addColorStop(0.55, item.color);
      gradient.addColorStop(1, item.color);
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, 64, 64);
      return { canvas, repeat: [4, 2] };
    }
    default:
      return null;
  }
}

/** 布地の色と模様。着ていなければ、いつもの色。 */
export function clothMaterial(item: WearItem | undefined, fallback: string): SoftMaterial {
  if (!item) return soft(fallback, { weave: true, roughness: 0.85 });
  const drawn = pattern(item);
  if (!drawn) return soft(item.color, { weave: true, roughness: 0.85 });
  const texture = new THREE.CanvasTexture(drawn.canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(...drawn.repeat);
  return soft('#ffffff', {
    map: texture,
    weave: item.style !== 'shiny',
    roughness: item.style === 'shiny' ? 0.35 : 0.85,
    ...(item.style === 'shiny'
      ? { emissive: new THREE.Color('#5a4312'), emissiveIntensity: 0.35 }
      : {}),
  });
}

export function disposeCloth(material: SoftMaterial): void {
  material.map?.dispose();
  material.dispose();
}

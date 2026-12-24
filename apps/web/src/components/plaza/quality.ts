import { drawnByCpu } from '@/lib/gpu';

/**
 * 描く量の目安。高い：PC、ふつう：スマホ、軽い：GPUのない端末（ソフトウェア描画）。
 * 花の本数や解像度をここで決め、重い端末でもカクつかないようにする。
 */
export type Quality = 'high' | 'medium' | 'low';

export interface QualitySettings {
  quality: Quality;
  flowers: number;
  grass: number;
  butterflies: number;
  dpr: [number, number];
}

/** GPU を使わず、計算だけで描く端末か。 */
function software(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = (canvas.getContext('webgl2') ??
      canvas.getContext('webgl')) as WebGLRenderingContext | null;
    if (!gl) return false;
    const slow = drawnByCpu(gl);
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return slow;
  } catch {
    return false;
  }
}

/**
 * GPU のない端末で描く点の数の上限。描く手間が点の数に比例するので、大きな画面では粗く描いて、いっぱいに伸ばす
 * （スマホの大きさなら、そのまま描ける）。
 */
const CPU_PIXELS = 4e5;

export function cpuRatio(width: number, height: number): number {
  const ratio = Math.sqrt(CPU_PIXELS / Math.max(1, width * height));
  return Math.min(1, Math.max(0.5, ratio));
}

let detected: QualitySettings | null = null;

/** この端末の段階。何度聞いても同じ答えになるように、一度だけ調べる。 */
export function detectQuality(): QualitySettings {
  detected ??= detect();
  return detected;
}

function detect(): QualitySettings {
  const coarse = matchMedia('(pointer: coarse)').matches;
  const cores = navigator.hardwareConcurrency ?? 4;
  const quality: Quality = software() ? 'low' : coarse || cores < 4 ? 'medium' : 'high';
  switch (quality) {
    case 'high':
      return { quality, flowers: 6000, grass: 9000, butterflies: 12, dpr: [1, 1.75] };
    case 'medium':
      return { quality, flowers: 3400, grass: 4500, butterflies: 8, dpr: [1, 1.5] };
    case 'low': {
      const ratio = cpuRatio(window.innerWidth, window.innerHeight);
      return { quality, flowers: 1100, grass: 900, butterflies: 0, dpr: [ratio, ratio] };
    }
  }
}

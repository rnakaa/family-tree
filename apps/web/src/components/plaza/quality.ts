/**
 * 描く量の目安。高い：PC、ふつう：スマホ、軽い：GPUのない端末（ソフトウェア描画）。
 * 花の本数や解像度をここで決め、重い端末でもカクつかないようにする。
 * GPU のない端末では、描く手間が点の数に比例するので、少し粗く描いて画面いっぱいに伸ばす。
 */
export type Quality = 'high' | 'medium' | 'low';

export interface QualitySettings {
  quality: Quality;
  flowers: number;
  grass: number;
  butterflies: number;
  dpr: [number, number];
}

function rendererName(): string {
  try {
    const canvas = document.createElement('canvas');
    const gl = (canvas.getContext('webgl2') ??
      canvas.getContext('webgl')) as WebGLRenderingContext | null;
    if (!gl) return '';
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    const name = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER) ?? '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return name;
  } catch {
    return '';
  }
}

let detected: QualitySettings | null = null;

/** この端末の段階。何度聞いても同じ答えになるように、一度だけ調べる。 */
export function detectQuality(): QualitySettings {
  detected ??= detect();
  return detected;
}

function detect(): QualitySettings {
  const software = /swiftshader|llvmpipe|software|basic render/i.test(rendererName());
  const coarse = matchMedia('(pointer: coarse)').matches;
  const cores = navigator.hardwareConcurrency ?? 4;
  const quality: Quality = software ? 'low' : coarse || cores < 4 ? 'medium' : 'high';
  switch (quality) {
    case 'high':
      return { quality, flowers: 6000, grass: 9000, butterflies: 12, dpr: [1, 1.75] };
    case 'medium':
      return { quality, flowers: 3400, grass: 4500, butterflies: 8, dpr: [1, 1.5] };
    case 'low':
      return { quality, flowers: 1100, grass: 900, butterflies: 0, dpr: [0.6, 0.6] };
  }
}

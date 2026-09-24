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

export function detectQuality(): QualitySettings {
  const software = /swiftshader|llvmpipe|software|basic render/i.test(rendererName());
  const coarse = matchMedia('(pointer: coarse)').matches;
  const cores = navigator.hardwareConcurrency ?? 4;
  const quality: Quality = software ? 'low' : coarse || cores < 4 ? 'medium' : 'high';
  switch (quality) {
    case 'high':
      return { quality, flowers: 11000, grass: 9000, butterflies: 12, dpr: [1, 1.75] };
    case 'medium':
      return { quality, flowers: 6500, grass: 4500, butterflies: 8, dpr: [1, 1.5] };
    case 'low':
      return { quality, flowers: 1600, grass: 900, butterflies: 0, dpr: [1, 1] };
  }
}

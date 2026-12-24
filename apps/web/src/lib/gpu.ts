/** 計算だけで描く部品の名前（GPU のない端末・仮想の画面・CI）。 */
const CPU_NAMES = /swiftshader|llvmpipe|software|basic render/i;

type Context = Pick<WebGLRenderingContext, 'getExtension' | 'getParameter' | 'RENDERER'>;

/**
 * その描画の部品が、GPU を使わず計算だけで描いているか。名前で見分ける。
 * 名前が隠されている・取れないブラウザでは、GPU があるとみなす。
 *
 * getContextAttributes().failIfMajorPerformanceCaveat は使わない。Firefox は、GPU で描けていても
 * false と答える。
 */
export function drawnByCpu(gl: Context): boolean {
  try {
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    return CPU_NAMES.test(
      String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER) ?? ''),
    );
  } catch {
    return false;
  }
}

/**
 * WebGL2 の部品を用意する。slow は、GPU を使えず、計算だけで描いていること。
 * まず「遅いなら断る」と頼み、断られたとき（null）と、名前が計算の部品のときに slow とする。
 */
export function openWebgl2(
  canvas: Pick<HTMLCanvasElement, 'getContext'>,
  options: WebGLContextAttributes,
): { gl: WebGL2RenderingContext; slow: boolean } | null {
  const open = (extra?: WebGLContextAttributes) =>
    canvas.getContext('webgl2', { ...options, ...extra }) as WebGL2RenderingContext | null;
  const quick = open({ failIfMajorPerformanceCaveat: true });
  const gl = quick ?? open();
  return gl && { gl, slow: !quick || drawnByCpu(gl) };
}

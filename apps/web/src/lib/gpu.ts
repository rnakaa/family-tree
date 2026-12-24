/** 計算だけで描く部品の名前（GPU のない端末・仮想の画面・CI）。 */
const CPU_NAMES = /swiftshader|llvmpipe|software|basic render/i;

/**
 * その描画の部品が、GPU を使わず計算だけで描いているか。
 * ブラウザに「遅いなら断る」と頼んでも教えてくれないことがあるので、名前でも見分ける。
 */
export function drawnByCpu(gl: WebGL2RenderingContext): boolean {
  if (!gl.getContextAttributes()?.failIfMajorPerformanceCaveat) return true;
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  return CPU_NAMES.test(
    String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER) ?? ''),
  );
}

let known: boolean | null = null;

/** この端末に、使える GPU があるか。はじめて聞かれたときに1回だけ調べる。 */
export function hasGpu(): boolean {
  if (known !== null) return known;
  const gl = document
    .createElement('canvas')
    .getContext('webgl2', { failIfMajorPerformanceCaveat: true });
  known = !!gl && !drawnByCpu(gl);
  gl?.getExtension('WEBGL_lose_context')?.loseContext();
  return known;
}

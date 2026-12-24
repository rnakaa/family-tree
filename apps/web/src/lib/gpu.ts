/** 計算だけで描く部品の名前（GPU のない端末・仮想の画面・CI）。 */
const CPU_NAMES = /swiftshader|llvmpipe|software|basic render/i;

let known: boolean | null = null;

/**
 * その描画の部品が、GPU を使わず計算だけで描いているか。
 * ブラウザに「遅いなら断る」と頼んでも教えてくれないことがあるので、名前でも見分ける。
 */
export function drawnByCpu(gl: WebGL2RenderingContext): boolean {
  known = !!gl.getContextAttributes()?.failIfMajorPerformanceCaveat && !namedCpu(gl);
  return !known;
}

function namedCpu(gl: WebGL2RenderingContext): boolean {
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  return CPU_NAMES.test(
    String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER) ?? ''),
  );
}

/**
 * この端末に、使える GPU があるか。はじめて聞かれたときに1回だけ調べる（最初の演出で分かっていれば、それを使う）。
 * 調べるには描画の部品を作るので、ほかの絵を描いている最中だと順番待ちで画面が止まる。描画の途中では呼ばない。
 */
export function hasGpu(): boolean {
  if (known !== null) return known;
  const gl = document
    .createElement('canvas')
    .getContext('webgl2', { failIfMajorPerformanceCaveat: true });
  known = !!gl && !drawnByCpu(gl);
  gl?.getExtension('WEBGL_lose_context')?.loseContext();
  return known;
}

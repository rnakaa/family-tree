import { describe, expect, it } from 'vitest';
import { drawnByCpu, openWebgl2 } from './gpu';

const RENDERER = 0x1f01;
const UNMASKED = 0x9246;

/** name は本当の名前、masked は隠された名前。hidden なら、本当の名前を教えない。 */
function browser({
  name = '',
  masked = 'WebKit WebGL',
  hidden = false,
  refuses = false,
  saysCaveat = true,
}: {
  name?: string;
  masked?: string | null;
  hidden?: boolean;
  /** 「遅いなら断る」と頼まれたとき、断る（null を返す）か。 */
  refuses?: boolean;
  /** getContextAttributes の failIfMajorPerformanceCaveat の答え。 */
  saysCaveat?: boolean;
}) {
  const gl = {
    RENDERER,
    getContextAttributes: () => ({ failIfMajorPerformanceCaveat: saysCaveat }),
    getExtension: () => (hidden ? null : { UNMASKED_RENDERER_WEBGL: UNMASKED }),
    getParameter: (key: number) => (key === UNMASKED ? name : masked),
  } as unknown as WebGL2RenderingContext;
  const getContext = (_kind: string, options?: WebGLContextAttributes) =>
    refuses && options?.failIfMajorPerformanceCaveat ? null : gl;
  return { getContext } as unknown as HTMLCanvasElement;
}
const slow = (canvas: HTMLCanvasElement) => openWebgl2(canvas, {})?.slow;

describe('GPU で描けているかの見分け', () => {
  it('Firefox は、GPU があっても属性に false と答える。それでも GPU ありとみなす', () => {
    const name = 'ANGLE (NVIDIA, NVIDIA GeForce GTX 980 Direct3D11 vs_5_0 ps_5_0), or similar';
    expect(slow(browser({ name, saysCaveat: false }))).toBe(false);
    // 本当の名前を教える拡張をやめた版では、ふつうの名前に同じものが入る。
    expect(slow(browser({ masked: name, hidden: true, saysCaveat: false }))).toBe(false);
  });

  it('Chrome は、GPU があれば「あり」、SwiftShader なら「なし」', () => {
    expect(slow(browser({ name: 'ANGLE (Intel, Mesa Intel(R) UHD Graphics 620)' }))).toBe(false);
    const name = 'ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero)), SwiftShader driver)';
    expect(slow(browser({ name }))).toBe(true);
    expect(slow(browser({ name, refuses: true }))).toBe(true);
  });

  it('「遅いなら断る」に断られたら、名前にかかわらず「なし」', () => {
    expect(slow(browser({ name: 'Mozilla', refuses: true }))).toBe(true);
    expect(slow(browser({ name: 'llvmpipe (LLVM 19.1.7, 256 bits)' }))).toBe(true);
  });

  it('名前が隠されている・取れないときは「あり」（Safari・追跡を防ぐ設定）', () => {
    expect(slow(browser({ name: 'Apple GPU' }))).toBe(false);
    expect(slow(browser({ hidden: true }))).toBe(false);
    expect(slow(browser({ hidden: true, masked: null }))).toBe(false);
    const broken = {
      RENDERER,
      getExtension: () => {
        throw new Error('denied');
      },
      getParameter: () => null,
    } as unknown as WebGL2RenderingContext;
    expect(drawnByCpu(broken)).toBe(false);
  });

  it('WebGL2 が使えなければ null', () => {
    expect(openWebgl2({ getContext: () => null }, {})).toBeNull();
  });
});

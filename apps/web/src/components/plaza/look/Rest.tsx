import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useLayoutEffect, useRef } from 'react';
import type { QualitySettings } from '../quality';

/** 描き終えたかを見に行く間隔（ミリ秒）。 */
const PEEK = 8;
/** 印が返ってこないときに、待つのをやめるまで（ミリ秒）。 */
const PATIENCE = 5000;

/** 1こまを描いたあとに休む時間（ミリ秒）。軽く描けたら休まない。重いほど、描いたのと同じだけ休む。 */
export function restAfter(cost: number): number {
  return cost < 24 ? 0 : Math.min(cost, 400);
}

/** Canvas に渡す描き方。GPU のない端末では、Rest が頼んだときだけ描く。 */
export function frameloopOf({ quality }: QualitySettings): 'always' | 'demand' {
  return quality === 'low' ? 'demand' : 'always';
}

/**
 * GPU のない端末では、描く計算がボタンの反応や通信と同じ CPU を取り合う。
 * 描き続けると押しても返事が来なくなるので、こまのあいだに休みを入れて、そのあいだに返事をする。
 */
export function Rest({ quality }: { quality: QualitySettings }) {
  const invalidate = useThree((three) => three.invalidate);
  const gl = useThree((three) => three.gl);
  const low = frameloopOf(quality) === 'demand';
  const waiting = useRef<{ frame: number; timer: number; mark: WebGLSync | null }>({
    frame: 0,
    timer: 0,
    mark: null,
  });

  useLayoutEffect(() => {
    // シェーダーの誤りを調べるたびに、描画の列が空くまで画面全体が待つ。調べるのは、開発のときだけにする。
    gl.debug.checkShaderErrors = import.meta.env.DEV;
  }, [gl]);

  useEffect(() => {
    if (!low) return;
    const slot = waiting.current;
    invalidate();
    return () => {
      cancelAnimationFrame(slot.frame);
      clearTimeout(slot.timer);
    };
  }, [low, invalidate]);

  useFrame(() => {
    if (!low) return;
    const slot = waiting.current;
    // 画面を押したときなど、休みの途中で描かれることもある。予定はいつも1つだけにする。
    cancelAnimationFrame(slot.frame);
    clearTimeout(slot.timer);
    const start = performance.now();
    const context = gl.getContext() as WebGL2RenderingContext;
    context.deleteSync(slot.mark);
    slot.mark = null;
    // 描く命令は頼んだだけで返ってくる。描き終わりは、命令の列の最後に置いた印で知る。
    const peek = () => {
      const { mark } = slot;
      const done =
        !mark ||
        performance.now() - start > PATIENCE ||
        context.isContextLost() ||
        context.getSyncParameter(mark, context.SYNC_STATUS) === context.SIGNALED;
      if (done) slot.timer = window.setTimeout(invalidate, restAfter(performance.now() - start));
      else slot.timer = window.setTimeout(peek, PEEK);
    };
    // この関数は、three.js が描く前に呼ばれる。印を置くのは、描く命令を出したあと。
    slot.frame = requestAnimationFrame(() => {
      slot.mark = context.fenceSync(context.SYNC_GPU_COMMANDS_COMPLETE, 0);
      context.flush();
      peek();
    });
  });
  return null;
}

import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useLayoutEffect, useRef } from 'react';
import type { QualitySettings } from '../quality';

/** 人の動き・名前札・通信を進める間隔（ミリ秒）。絵を描いているあいだも、これで進める。 */
const TICK = 50;
/** 印が返ってこないときに、描き終わりを待つのをやめるまで（ミリ秒）。 */
const PATIENCE = 5000;

/** 1枚を描いたあとに休む時間（ミリ秒）。軽く描けたら休まない。重いほど、描いたのと同じだけ休む。 */
export function restAfter(cost: number): number {
  return cost < 24 ? 0 : Math.min(cost, 250);
}

/** Canvas に渡す描き方。GPU のない端末では、Rest が頼んだときだけ動く。 */
export function frameloopOf({ quality }: QualitySettings): 'always' | 'demand' {
  return quality === 'low' ? 'demand' : 'always';
}

/**
 * GPU のない端末では、描く計算がボタンの反応や通信と同じ CPU を取り合う。
 * 描き続けると押しても返事が来なくなるので、前の1枚を描き終えて、少し休むまで、次を描かない。
 * 待つあいだも、useFrame（人の動き・名前札・通信）は TICK ごとに進める。
 */
export function Rest({ quality }: { quality: QualitySettings }) {
  const invalidate = useThree((three) => three.invalidate);
  const gl = useThree((three) => three.gl);
  const low = frameloopOf(quality) === 'demand';
  const timer = useRef(0);
  /** 描いている1枚。mark は、描く命令の列の最後に置いた印。 */
  const drawing = useRef<{ mark: WebGLSync | null; start: number } | null>(null);
  const restUntil = useRef(0);

  useLayoutEffect(() => {
    // シェーダーの誤りを調べるたびに、描画の列が空くまで画面全体が待つ。調べるのは、開発のときだけにする。
    gl.debug.checkShaderErrors = import.meta.env.DEV;
  }, [gl]);

  useEffect(() => {
    if (!low) return;
    invalidate();
    return () => clearTimeout(timer.current);
  }, [low, invalidate]);

  // 順番を1にすると、ほかの useFrame のあとに呼ばれ、描くのもここの役目になる（three/fiber の決まり）。
  useFrame(
    ({ scene, camera }) => {
      if (!low) return;
      clearTimeout(timer.current);
      timer.current = window.setTimeout(invalidate, TICK);

      const context = gl.getContext() as WebGL2RenderingContext;
      const now = performance.now();
      const last = drawing.current;
      if (last) {
        // 描く命令は頼んだだけで返ってくる。描き終わりは、印で知る（画面は止まらない）。
        const done =
          !last.mark ||
          now - last.start > PATIENCE ||
          context.isContextLost() ||
          context.getSyncParameter(last.mark, context.SYNC_STATUS) === context.SIGNALED;
        if (!done) return;
        context.deleteSync(last.mark);
        drawing.current = null;
        restUntil.current = now + restAfter(now - last.start - TICK);
      }
      if (now < restUntil.current) return;
      gl.render(scene, camera);
      const mark = context.fenceSync(context.SYNC_GPU_COMMANDS_COMPLETE, 0);
      context.flush();
      drawing.current = { mark, start: now };
    },
    low ? 1 : 0,
  );
  return null;
}

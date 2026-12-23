import { type RefObject, useEffect, useRef } from 'react';
import { useReducedMotion } from '@/lib/media';
import {
  CYCLE,
  GATHER,
  HOLD,
  hash,
  type Shape,
  type Stage,
  splat,
  townShape,
  treeShape,
  wordShape,
} from './lattice';
import { createLatticeRenderer, type LatticeRenderer } from './lattice-gl';

const smooth = (from: number, to: number, value: number) => {
  const t = Math.min(1, Math.max(0, (value - from) / (to - from)));
  return t * t * (3 - 2 * t);
};

/**
 * 扉の灯り。小さな灯りがたくさん集まって、家系図・アプリの名前・家並みの形に並び、
 * しばらくそろって灯ったあと、横に流れてふわっと消える。まわりにはホタルが漂い、
 * 形がそろうときだけ、またたきの調子もそろう。
 *
 * stage は形を置く場所（この枠の中に、形がちょうど収まる）。入力中は光を弱める。
 */
export function LightsCanvas({
  stage,
  word,
  onUnavailable,
}: {
  stage: RefObject<HTMLElement | null>;
  word: string;
  onUnavailable: () => void;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const reduced = useReducedMotion();
  const unavailable = useRef(onUnavailable);
  unavailable.current = onUnavailable;

  useEffect(() => {
    const canvas = ref.current;
    const frameElement = stage.current;
    if (!canvas || !frameElement) return;
    let renderer: LatticeRenderer;
    try {
      renderer = createLatticeRenderer(canvas);
    } catch {
      unavailable.current();
      return;
    }

    // スマホでは画素の細かさとコマ数を抑える（電池と熱のため）。
    const light = window.matchMedia('(max-width: 1023px), (pointer: coarse)').matches;
    const maxRatio = light ? 1.5 : 2;
    const interval = light ? 1000 / 30 : 1000 / 60;
    const flyCount = light ? 26 : 54;
    const ballCount = light ? 5 : 10;

    let ratio = 1;
    let cell = 6;
    let cols = 1;
    let rows = 1;
    let level = 1;
    let calm = false;
    let grid = new Float32Array(1);
    let shapes: Shape[] = [];
    let center = { x: 0, y: 0, width: 1, height: 1 };
    const flies = new Float32Array((flyCount + ballCount) * 5);

    const layout = () => {
      const box = canvas.getBoundingClientRect();
      const inner = frameElement.getBoundingClientRect();
      if (box.width === 0 || inner.width === 0) return;
      ratio = Math.min(window.devicePixelRatio || 1, maxRatio);
      canvas.width = Math.round(box.width * ratio);
      canvas.height = Math.round(box.height * ratio);
      // 形の幅に、電球がだいたい100個前後並ぶ細かさにする。
      cell = Math.max(3.4, Math.min(7, inner.width / 104));
      cols = Math.ceil(box.width / cell);
      rows = Math.ceil(box.height / cell);
      grid = new Float32Array(cols * rows);
      const area: Stage = {
        x: Math.round((inner.left - box.left) / cell),
        y: Math.round((inner.top - box.top) / cell),
        width: Math.floor(inner.width / cell),
        height: Math.floor(inner.height / cell),
      };
      shapes = [treeShape(area), wordShape(area, word), townShape(area)];
      center = {
        x: inner.left - box.left + inner.width / 2,
        y: inner.top - box.top + inner.height / 2,
        width: inner.width,
        height: inner.height,
      };
    };

    const swarm = (t: number, order: number) => {
      const width = canvas.width / ratio;
      const height = canvas.height / ratio;
      for (let i = 0; i < flyCount + ballCount; i++) {
        const ball = i >= flyCount;
        const a = hash(i + 0.13);
        const b = hash(i + 0.57);
        const c = hash(i + 0.91);
        const pace = ball ? 0.35 : 1;
        // 形のまわりに多く集まり、画面の端にも少し漂う。
        const far = i % 3 === 0;
        const homeX = far ? a * width : center.x + (a - 0.5) * center.width * 1.35;
        const homeY = far ? b * height : center.y + (b - 0.5) * center.height * 1.5;
        const x =
          homeX +
          Math.sin(t * pace * (0.13 + a * 0.16) + b * 6.3) * 60 +
          Math.sin(t * pace * (0.41 + b * 0.3) + c * 6.3) * 16;
        const y =
          homeY +
          Math.cos(t * pace * (0.11 + c * 0.15) + a * 6.3) * 44 +
          Math.sin(t * pace * (0.37 + a * 0.3) + b * 6.3) * 14;
        // またたき。ふだんはばらばら、形がそろうと同じ拍になる。
        const own = Math.sin(t * (0.7 + c * 0.9) + a * 6.283);
        const together = Math.sin(t * 1.9);
        const beat = own + (together - own) * order;
        const glow = Math.max(0, beat * 0.62 + 0.38) ** 2;
        flies[i * 5] = x * ratio;
        flies[i * 5 + 1] = y * ratio;
        flies[i * 5 + 2] = (ball ? 16 + a * 34 : 15 + c * 17) * ratio;
        flies[i * 5 + 3] = ball ? 0.07 + 0.13 * (0.5 + 0.5 * own) * (1 - order * 0.7) : glow;
        flies[i * 5 + 4] = ball ? 1 : 0;
      }
    };

    const paint = (t: number) => {
      grid.fill(0);
      const turn = Math.floor(t / CYCLE);
      const local = t - turn * CYCLE;
      splat(shapes[turn % shapes.length]!, local, grid, cols, rows);
      if (turn > 0) splat(shapes[(turn - 1) % shapes.length]!, local + CYCLE, grid, cols, rows);
      const order =
        smooth(GATHER * 0.6, GATHER + 0.4, local) * (1 - smooth(GATHER + HOLD, CYCLE, local));
      swarm(t, order);
      renderer.draw({ light: grid, cols, rows, cell: cell * ratio, level, flies });
    };

    // 動きを減らす設定では、家系図がそろって灯った1枚だけを出す。
    const still = () => {
      level = 0.9;
      if (shapes.length > 0) paint(GATHER + 0.2);
    };

    let raf = 0;
    let last = 0;
    let clock = 0;
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      const passed = now - last;
      if (passed < interval - 2) return;
      last = now;
      // 裏に回っていたあいだの時間は進めない。
      const step = Math.min(passed, 100) / 1000;
      clock += step;
      level += ((calm ? 0.55 : 1) - level) * Math.min(1, step * 3);
      if (shapes.length > 0) paint(clock);
    };

    const start = () => {
      layout();
      if (reduced) still();
    };
    start();
    // 文字の形は、書体が届いてから取り直す。
    void document.fonts.ready.then(start);
    const observer = new ResizeObserver(start);
    observer.observe(canvas);
    observer.observe(frameElement);
    if (!reduced) raf = requestAnimationFrame(tick);

    const typing = () => {
      calm =
        document.activeElement?.matches('input:not([type=checkbox]):not([type=radio])') ?? false;
    };
    document.addEventListener('focusin', typing);
    document.addEventListener('focusout', typing);
    const lost = () => unavailable.current();
    canvas.addEventListener('webglcontextlost', lost);
    typing();

    return () => {
      cancelAnimationFrame(raf);
      observer.disconnect();
      document.removeEventListener('focusin', typing);
      document.removeEventListener('focusout', typing);
      canvas.removeEventListener('webglcontextlost', lost);
    };
  }, [reduced, stage, word]);

  return <canvas ref={ref} className="absolute inset-0 size-full" aria-hidden />;
}

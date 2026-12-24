import { useEffect, useRef } from 'react';
import { type Beats, gameShapes, onStage, type Shape } from '@/components/lights/lattice';
import {
  createLatticeRenderer,
  type LatticeRenderer,
  type Panel,
} from '@/components/lights/lattice-gl';
import { useReducedMotion } from '@/lib/media';

/** 遊び場の夜空の色。カードの地（--games-night）と同じにする。 */
const SKY = [11 / 255, 14 / 255, 32 / 255] as const;
const BEATS: Beats = { gather: 1.7, hold: 3.4, scatter: 1.4 };
const ORDER = ['knight', 'flower', 'fish', 'cup'] as const;
const TINTS = {
  knight: [0.78, 0.86, 1],
  flower: [1, 0.46, 0.62],
  fish: [0.3, 0.9, 0.95],
  cup: [1, 0.76, 0.26],
} as const;

/** 選ぶ画面の「ゲーム」の絵。色とりどりの灯りが、駒・花・魚・優勝カップに並びなおす。 */
export function GameLights({ lively }: { lively: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const reduced = useReducedMotion();
  const excited = useRef(lively);
  excited.current = lively;

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    let renderer: LatticeRenderer;
    try {
      renderer = createLatticeRenderer(canvas, SKY);
    } catch {
      canvas.style.display = 'none';
      return;
    }
    const frozen = reduced || renderer.slow;
    let panels: Panel[] = [];
    const none = new Float32Array(0);
    const layout = () => {
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      const width = canvas.clientWidth * ratio;
      const height = canvas.clientHeight * ratio;
      if (width === 0 || height === 0) return;
      canvas.width = Math.round(width);
      canvas.height = Math.round(height);
      for (const panel of panels) renderer.drop(panel);
      // 文字は下にあるので、絵は上寄りに置く。スマホの低いカードでは右に寄せる。
      const low = canvas.clientHeight < 340;
      const room = low ? height * 0.86 : Math.min(height * 0.52, width * 0.5);
      const cell = Math.max(3, Math.round(Math.max(3, room / ratio / 62) * ratio));
      const shapes = gameShapes(Math.floor(room / cell));
      const middle = low ? width * 0.7 : width * 0.5;
      panels = ORDER.map((name) => {
        const shape: Shape = shapes[name];
        const left = Math.round(middle - (shape.width * cell) / 2);
        return renderer.panel({
          shape,
          cell,
          left,
          top: Math.round(low ? height * 0.05 : height * 0.1),
          margin: {
            left: Math.ceil(left / cell),
            right: Math.ceil((width - left) / cell - shape.width),
            top: 16,
            bottom: 24,
          },
          fade: 10,
        });
      });
    };
    let level = 0.85;
    const paint = (t: number) =>
      renderer.draw({
        panels: onStage(
          t,
          ORDER.map(() => BEATS),
        ).flatMap(({ index, t: at }) => {
          const panel = panels[index];
          return panel
            ? [{ panel, t: at, beats: BEATS, level, reach: 46, tint: TINTS[ORDER[index]!] }]
            : [];
        }),
        flies: none,
      });
    layout();
    let raf = 0;
    let last = 0;
    let clock = 0.5;
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      const step = Math.min(now - last, 50) / 1000;
      last = now;
      clock += step;
      level += ((excited.current ? 1.12 : 0.85) - level) * Math.min(1, step * 5);
      paint(clock);
    };
    const still = () => paint(BEATS.gather + BEATS.hold * 0.9);
    if (frozen) still();
    else raf = requestAnimationFrame(tick);
    const observer = new ResizeObserver(() => {
      layout();
      if (frozen) still();
    });
    observer.observe(canvas);
    return () => {
      cancelAnimationFrame(raf);
      observer.disconnect();
      for (const panel of panels) renderer.drop(panel);
    };
  }, [reduced]);

  // カードの幅が動いても描き直さずに済むよう、幅はカードではなく画面から決める。
  return (
    <canvas
      ref={ref}
      className="absolute left-1/2 top-0 h-full w-full -translate-x-1/2 md:w-[62vw]"
      aria-hidden
    />
  );
}

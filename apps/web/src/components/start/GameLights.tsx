import { useEffect, useRef, useState } from 'react';
import { type Beats, GRAIN, gameShape, onStage } from '@/components/lights/lattice';
import {
  createLatticeRenderer,
  type LatticeRenderer,
  type Panel,
} from '@/components/lights/lattice-gl';
import { hasGpu } from '@/lib/gpu';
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

/** 絵の大きさ（目の数と1目の画素）と置き場所。文字は下にあるので上寄りに、低いカードでは右に寄せる。 */
function frame(canvas: HTMLCanvasElement) {
  const ratio = Math.min(window.devicePixelRatio || 1, 2);
  const width = Math.round(canvas.clientWidth * ratio);
  const height = Math.round(canvas.clientHeight * ratio);
  const low = canvas.clientHeight < 340;
  const room = low ? height * 0.86 : Math.min(height * 0.52, width * 0.5);
  const cell = Math.max(3, Math.round(Math.max(3, room / ratio / 62) * ratio));
  const middle = low ? width * 0.7 : width * 0.5;
  const top = Math.round(height * (low ? 0.05 : 0.1));
  return { width, height, cell, size: Math.floor(room / cell), middle, top };
}

const PLACE = 'absolute left-1/2 top-0 h-full w-full -translate-x-1/2 md:w-[62vw]';

/** 選ぶ画面の「ゲーム」の絵。描くのが追いつかない端末では、動かない1枚にする。 */
export function GameLights({ lively }: { lively: boolean }) {
  const [still, setStill] = useState(false);
  // 扉が出てくる動きが済んでから、描く用意をする（用意のあいだ、画面が少し止まるため）。
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setStill(!hasGpu());
      setReady(true);
    }, 800);
    return () => window.clearTimeout(timer);
  }, []);
  if (!ready) return null;
  return still ? <StillLights /> : <LivingLights lively={lively} onSlow={() => setStill(true)} />;
}

/** 灯った優勝カップを1枚だけ、ふつうの絵として描く（GPU のない端末でも一瞬で済む）。 */
function StillLights() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const draw = () => {
      const { width, height, cell, size, middle, top } = frame(canvas);
      canvas.width = width;
      canvas.height = height;
      if (size < 8) return;
      const { grains, count, width: cols } = gameShape('cup', size);
      const left = Math.round(middle - (cols * cell) / 2);
      ctx.fillStyle = 'rgb(255 202 92)';
      for (let i = 0; i < count * GRAIN; i += GRAIN) {
        ctx.globalAlpha = 0.3 + 0.7 * grains[i + 2]!;
        ctx.beginPath();
        ctx.arc(
          left + (grains[i]! + 0.5) * cell,
          top + (grains[i + 1]! + 0.5) * cell,
          cell * 0.4,
          0,
          Math.PI * 2,
        );
        ctx.fill();
      }
    };
    draw();
    const observer = new ResizeObserver(draw);
    observer.observe(canvas);
    return () => observer.disconnect();
  }, []);
  return <canvas ref={ref} className={PLACE} aria-hidden />;
}

/** 色とりどりの灯りが、駒・花・魚・優勝カップに並びなおす。 */
function LivingLights({ lively, onSlow }: { lively: boolean; onSlow: () => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const reduced = useReducedMotion();
  const excited = useRef(lively);
  excited.current = lively;
  const slow = useRef(onSlow);
  slow.current = onSlow;

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    let renderer: LatticeRenderer;
    try {
      renderer = createLatticeRenderer(canvas, SKY, true);
    } catch {
      slow.current();
      return;
    }
    let panels: (Panel | undefined)[] = [];
    let place: ReturnType<typeof frame> | null = null;
    const none = new Float32Array(0);
    /** 絵は、出番が近づいてから1枚ずつ作る（まとめて作ると、画面が止まる）。 */
    const panelOf = (index: number): Panel | undefined => {
      if (!place || place.size < 8 || panels[index]) return panels[index];
      const { width, cell, size, middle, top } = place;
      const shape = gameShape(ORDER[index]!, size);
      const left = Math.round(middle - (shape.width * cell) / 2);
      panels[index] = renderer.panel({
        shape,
        cell,
        left,
        top,
        margin: {
          left: Math.ceil(left / cell),
          right: Math.ceil((width - left) / cell - shape.width),
          top: 16,
          bottom: 24,
        },
        fade: 10,
      });
      return panels[index];
    };
    const clear = () => {
      for (const panel of panels) if (panel) renderer.drop(panel);
      panels = [];
    };
    const layout = () => {
      // 扉が開くあいだ、絵が引き伸ばされないように、測った高さで止めておく。
      canvas.style.height = '';
      const next = frame(canvas);
      canvas.style.height = `${canvas.clientHeight}px`;
      if (place && place.width === next.width && place.height === next.height) return;
      place = next;
      canvas.width = next.width;
      canvas.height = next.height;
      clear();
    };
    let level = 0.85;
    const paint = (t: number) =>
      renderer.draw({
        panels: onStage(
          t,
          ORDER.map(() => BEATS),
        ).flatMap(({ index, t: at }) => {
          const panel = panelOf(index);
          if (at > BEATS.gather + 1) panelOf((index + 1) % ORDER.length);
          return panel
            ? [{ panel, t: at, beats: BEATS, level, reach: 46, tint: TINTS[ORDER[index]!] }]
            : [];
        }),
        flies: none,
      });
    layout();
    let raf = 0;
    let last = 0;
    let late = 0;
    let clock = 0.5;
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      // 開いてしばらくしても追いつかないようなら、動かない絵に替える。
      if (clock > 1.5 && now - last > 55 && now - last < 1000) late++;
      else late = Math.max(0, late - 0.25);
      if (late > 12) return slow.current();
      const step = Math.min(now - last, 50) / 1000;
      last = now;
      clock += step;
      level += ((excited.current ? 1.12 : 0.85) - level) * Math.min(1, step * 5);
      paint(clock);
    };
    const still = () => paint(BEATS.gather + BEATS.hold * 0.9);
    if (reduced) still();
    else raf = requestAnimationFrame(tick);
    let settling = 0;
    const observer = new ResizeObserver(() => {
      window.clearTimeout(settling);
      settling = window.setTimeout(() => {
        layout();
        if (reduced) still();
      }, 700);
    });
    if (canvas.parentElement) observer.observe(canvas.parentElement);
    return () => {
      window.clearTimeout(settling);
      cancelAnimationFrame(raf);
      observer.disconnect();
      clear();
    };
  }, [reduced]);

  // カードの幅が動いても描き直さずに済むよう、幅はカードではなく画面から決める。
  return <canvas ref={ref} className={PLACE} aria-hidden />;
}

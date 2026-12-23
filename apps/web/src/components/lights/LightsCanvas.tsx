import { type RefObject, useEffect, useRef } from 'react';
import { useReducedMotion } from '@/lib/media';
import {
  CYCLE,
  GATHER,
  HOLD,
  hash,
  INTRO_HOLD,
  type Shape,
  type Sparks,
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
 * intro を渡すと、最初に題字を画面いっぱいに灯してからほどき、その粒を最初の形へつなぐ。
 * 画面を押すかキーを打つと、題字はすぐにほどける。スクロールや、Ctrl などの単独のキーではほどけない。
 */
export function LightsCanvas({
  stage,
  word,
  intro,
  onReveal,
  onUnavailable,
}: {
  stage: RefObject<HTMLElement | null>;
  word: string;
  intro: boolean;
  /** 題字がほどけはじめた（ここで入力欄などを出す）。 */
  onReveal: () => void;
  onUnavailable: () => void;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const reduced = useReducedMotion();
  const unavailable = useRef(onUnavailable);
  unavailable.current = onUnavailable;
  const reveal = useRef(onReveal);
  reveal.current = onReveal;
  // 題字は、この扉を開いたときの1回だけ。
  const opening = useRef(intro);

  useEffect(() => {
    const canvas = ref.current;
    const frameElement = stage.current;
    if (!canvas || !frameElement) return;
    let renderer: LatticeRenderer;
    /** 動かさず、そろって灯った1枚だけを出す（動きを減らす設定・描くのが追いつかない端末）。 */
    let frozen = reduced;
    try {
      renderer = createLatticeRenderer(canvas);
      frozen ||= renderer.slow;
    } catch {
      unavailable.current();
      return;
    }

    // スマホでは画素の細かさとコマ数を抑える（電池と熱のため）。
    const light = window.matchMedia('(max-width: 1023px), (pointer: coarse)').matches;
    let maxRatio = light ? 1.5 : 2;
    let interval = light ? 1000 / 30 : 1000 / 60;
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
    let title: Shape | null = null;
    /** 題字がほどけはじめる時刻。題字がなければ 0 より前。 */
    let introHold = opening.current && !frozen ? INTRO_HOLD : -1;
    let sparks: Sparks = { data: new Float32Array(3), count: 0 };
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
      const wide = Math.floor(Math.min(box.width * 0.9, 1100) / cell);
      const tall = Math.floor(Math.min(window.innerHeight * 0.62, 520) / cell);
      const opened: Stage = {
        x: Math.round((cols - wide) / 2),
        y: Math.round((window.innerHeight / cell - tall) / 2),
        width: wide,
        height: tall,
      };
      title = null;
      if (introHold >= 0) {
        title = wordShape(opened, word);
        title.drift = {
          x: area.x + area.width / 2 - opened.x - opened.width / 2,
          y: area.y + area.height / 2 - opened.y - opened.height / 2,
        };
      }
      const most = Math.max(...shapes.map((shape) => shape.grains.length));
      sparks = {
        data: new Float32Array((most * 2 + (title?.grains.length ?? 0)) * 3),
        count: 0,
      };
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

    const paint = (now: number) => {
      grid.fill(0);
      sparks.count = 0;
      let lens: [number, number, number] = [center.x * ratio, center.y * ratio, 1];
      let flash = 1;
      // 題字がある扉では、題字の帯が残っているうちに最初の形が集まりはじめる。
      const t = introHold < 0 ? now : now - introHold - 1.15;
      if (introHold >= 0 && title) {
        splat(title, GATHER + now, grid, cols, rows, sparks, introHold);
        // ドンと大きく出て止まり、そのあとゆっくり遠ざかる。
        const hit = Math.exp(-now * 9);
        const away = 1 - smooth(introHold, introHold + 2, now);
        lens = [
          canvas.width / 2,
          (window.innerHeight * ratio) / 2,
          1 + (0.22 * hit + 0.05 * Math.max(0, 1 - now / 3)) * away,
        ];
        flash = 1 + 0.9 * Math.exp(-now * 5);
        if (now > introHold + 3) title = null;
      }
      let order = 0;
      if (t >= 0) {
        const turn = Math.floor(t / CYCLE);
        const local = t - turn * CYCLE;
        splat(shapes[turn % shapes.length]!, local, grid, cols, rows, sparks);
        if (turn > 0)
          splat(shapes[(turn - 1) % shapes.length]!, local + CYCLE, grid, cols, rows, sparks);
        order =
          smooth(GATHER * 0.6, GATHER + 0.4, local) * (1 - smooth(GATHER + HOLD, CYCLE, local));
        // 形は、集まりながらごくゆっくり近づき、そろったあと遠ざかる。
        if (introHold < 0 || turn > 0)
          lens[2] = 1 + 0.02 * (1 - Math.cos((local / CYCLE) * Math.PI * 2));
      }
      swarm(now, order);
      renderer.draw({
        light: grid,
        cols,
        rows,
        cell: cell * ratio,
        level: level * flash,
        lens,
        sparks,
        flies,
      });
    };

    // 動きを減らす設定では、家系図がそろって灯った1枚だけを出す。
    const still = () => {
      level = 0.95;
      if (shapes.length > 0) paint(GATHER + HOLD - 0.4);
    };

    let raf = 0;
    let last = 0;
    let clock = 0;
    let late = 0;
    let lighter = false;
    /**
     * 題字は、書体が届いて、コマがなめらかに出はじめてから灯す（長くても0.9秒まで待つ）。
     * 読み込みで詰まっているあいだに、いちばんの見せ場が過ぎてしまわないように。
     */
    let waiting = opening.current && !frozen;
    let lettered = document.fonts.status === 'loaded';
    let steady = 0;
    const mounted = performance.now();
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      const passed = now - last;
      if (passed < interval - 2) return;
      last = now;
      // 描くのが追いつかない（毎秒12コマに届かない）ことが続いたら、動かすのをやめる。
      late = passed > 85 && passed < 2000 ? late + 1 : Math.max(0, late - 1);
      if (late > 6 && !lighter) {
        // まず、画素の細かさとコマ数を落として続ける。
        lighter = true;
        late = 0;
        maxRatio = 1;
        interval = 1000 / 30;
        layout();
      }
      if (late > 12) {
        cancelAnimationFrame(raf);
        frozen = true;
        begin();
        introHold = -1;
        title = null;
        still();
        return;
      }
      if (waiting) {
        steady = passed < 45 ? steady + 1 : 0;
        if ((lettered && steady >= 3) || now - mounted > 900) waiting = false;
        renderer.draw({
          light: grid.fill(0),
          cols,
          rows,
          cell: cell * ratio,
          level: 1,
          lens: [0, 0, 1],
          sparks: { data: sparks.data, count: 0 },
          flies: flies.fill(0),
        });
        return;
      }
      // 裏に回っていたあいだの時間は進めない。詰まったときも、コマを飛ばさずに待たせる。
      const step = Math.min(passed, 50) / 1000;
      clock += step;
      // しばらく開いたままなら、コマ数を半分にして電池と熱を抑える。
      if (clock > 30) interval = 1000 / 30;
      level += ((calm ? 0.55 : 1) - level) * Math.min(1, step * 3);
      if (shapes.length > 0) paint(clock);
      if (opening.current && clock >= introHold) begin();
    };
    /** 題字をほどきはじめ、扉の中身を出す。 */
    const begin = () => {
      if (!opening.current) return;
      opening.current = false;
      introHold = Math.min(introHold, clock);
      reveal.current();
    };
    if (opening.current && frozen) begin();
    // 「演出を見る」を押したクリックそのものでは、飛ばさない。
    const skip = (event: MouseEvent) => event.timeStamp > mounted && begin();
    const skipKey = (event: KeyboardEvent) => {
      // 音量・切り替え・ショートカットなど、文字を打つ・進めるつもりのないキーでは飛ばさない。
      if (event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.key.length > 1 && !['Enter', 'Escape', 'Tab', 'Process'].includes(event.key))
        return;
      begin();
    };
    window.addEventListener('click', skip);
    window.addEventListener('keydown', skipKey);

    const start = () => {
      layout();
      if (frozen) still();
    };
    start();
    // 文字の形は、書体が届いてから取り直す。
    void document.fonts.ready.then(() => {
      if (!lettered) start();
      lettered = true;
    });
    const observer = new ResizeObserver(start);
    observer.observe(canvas);
    observer.observe(frameElement);
    if (!frozen) raf = requestAnimationFrame(tick);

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
      window.removeEventListener('click', skip);
      window.removeEventListener('keydown', skipKey);
      observer.disconnect();
      document.removeEventListener('focusin', typing);
      document.removeEventListener('focusout', typing);
      canvas.removeEventListener('webglcontextlost', lost);
    };
  }, [reduced, stage, word]);

  return <canvas ref={ref} className="absolute inset-0 size-full" aria-hidden />;
}

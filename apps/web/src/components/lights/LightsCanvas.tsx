import { type RefObject, useEffect, useRef } from 'react';
import { useReducedMotion } from '@/lib/media';
import { BREATH } from './breath';
import globeUrl from './globe.png';
import {
  type Beats,
  type Cue,
  crestShape,
  globeShape,
  hash,
  LOOP,
  OPENING,
  OVERLAP,
  onStage,
  type Shape,
  spanOf,
  TITLE_FONT,
  tinyShape,
  treeShape,
  wordShape,
} from './lattice';
import { createLatticeRenderer, type LatticeRenderer, type Panel, type Scene } from './lattice-gl';
import { oakShape } from './oak';
import { createPace } from './pace';

const clamp01 = (value: number) => Math.min(1, Math.max(0, value));

/** どの言語でも、英語のまま出す。 */
export const CREDIT = 'made by rnaka';

/** 演出のひとまとまり。紋・題字・作者の名前は、出番の時刻が決まっている。 */
interface Act {
  panel: Panel;
  cue: Cue;
  drift: [number, number];
}

/**
 * 扉の灯り。電球の格子の上で、粒が集まって形になり、横に流れて帯になり、次の形が生まれる。
 *
 * stage は、かわるがわる灯る形（地球・家系図・大きな木）を置く場所。入力中は光を弱める。
 * intro を渡すと、その前に、真ん中で「紋 → 題字と作者の名前 → 帯」を1回だけ灯す。
 * 画面を押すかキーを打つと、すぐに終わる。スクロールや、Ctrl などの単独のキーでは飛ばさない。
 */
export function LightsCanvas({
  stage,
  word,
  intro,
  onReveal,
  onUnavailable,
  onStill,
}: {
  stage: RefObject<HTMLElement | null>;
  word: string;
  intro: boolean;
  /** 演出が終わった（ここで入力欄などを出す）。 */
  onReveal: () => void;
  onUnavailable: () => void;
  /** 動かさない1枚にした（描くのが追いつかない端末）か、また動かしはじめた。まわりの説明の文も、それに合わせる。 */
  onStill?: (still: boolean) => void;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const reduced = useReducedMotion();
  const unavailable = useRef(onUnavailable);
  unavailable.current = onUnavailable;
  const stop = useRef(onStill);
  stop.current = onStill;
  const reveal = useRef(onReveal);
  reveal.current = onReveal;
  // 最初の演出は、この扉を開いたときの1回だけ。
  const opening = useRef(intro);

  useEffect(() => {
    const canvas = ref.current;
    const frameElement = stage.current;
    if (!canvas || !frameElement) return;
    let renderer: LatticeRenderer;
    /** 動かさず、そろって灯った1枚だけを出す（描くのが追いつかない端末）。 */
    let frozen = false;
    /** 位置は動かさず、家系図の明るさだけを、ゆっくり変える（動きを減らす設定）。 */
    const gentle = reduced;
    try {
      renderer = createLatticeRenderer(canvas);
      frozen = renderer.slow;
      if (renderer.slow) stop.current?.(true);
    } catch {
      unavailable.current();
      return;
    }

    const small = window.matchMedia('(max-width: 1023px), (pointer: coarse)').matches;
    let maxRatio = 2;
    /** コマの間（ミリ秒）。そろって灯っているあいだは、毎秒30コマで足りる。 */
    let interval = 0;
    const flyCount = small ? 14 : 30;

    let ratio = 1;
    let calm = false;
    let level = 1;
    let acts: Partial<Record<'crest' | 'title' | 'credit', Act>> = {};
    let turns: { panel: Panel; beats: Beats }[] = [];
    let center = { x: 0, y: 0, width: 1, height: 1 };
    /** 形がまとまって動く、流れの幅（目）。 */
    let reach = 60;
    const flies = new Float32Array(flyCount * 5);
    const still = new Float32Array(0);

    /** 地球の絵。届くまでは家系図から始める。 */
    let globeReady = false;
    const globe = new Image();
    globe.src = globeUrl;
    void globe.decode().then(
      () => {
        renderer.setGlobe(globe);
        globeReady = true;
        if (clock < loopFrom || frozen) layoutLoop();
      },
      () => undefined,
    );

    /** 最初の演出が残っているあいだの、時計の針。 */
    let clock = 0;
    let loopFrom = opening.current && !frozen && !gentle ? OPENING.finale : 0;
    /** 飛ばされた時刻。演出を手早く消す。 */
    let skippedAt: number | null = null;

    const drop = (panel: Panel | undefined) => panel && renderer.drop(panel);

    const layoutLoop = () => {
      const box = canvas.getBoundingClientRect();
      const inner = frameElement.getBoundingClientRect();
      if (box.width === 0 || inner.width === 0) return;
      for (const turn of turns) drop(turn.panel);
      // 目の大きさを画素の整数倍にすると、電球がにじまず、くっきり並ぶ。
      const cell = Math.max(4, Math.round(Math.max(3.2, Math.min(6, inner.width / 112)) * ratio));
      const across = Math.floor((inner.width * ratio) / cell);
      const down = Math.floor((inner.height * ratio) / cell);
      const place = (shape: Shape): Panel => {
        const left = (inner.left - box.left + inner.width / 2) * ratio - (shape.width * cell) / 2;
        const top = (inner.top - box.top + inner.height / 2) * ratio - (shape.height * cell) / 2;
        // 帯が入力欄の下にもぐって切れて見えないよう、置き場所の外へは少ししか流さない。
        const room = Math.min(
          left / cell,
          (box.width * ratio) / cell - left / cell - shape.width,
          Math.max(8, (across - shape.width) / 2 + 10),
        );
        const side = Math.max(4, Math.floor(room));
        return renderer.panel({
          shape,
          cell,
          left: Math.round(left),
          top: Math.round(top),
          margin: { left: side, right: side, top: 18, bottom: 18 },
          fade: 14,
        });
      };
      const globeSize = Math.min(across, down, 104);
      const list: [Shape, Beats][] = [
        ...(globeReady ? [[globeShape(globeSize), LOOP.globe] as [Shape, Beats]] : []),
        [treeShape(across, down), LOOP.tree],
        [oakShape(across, down), LOOP.oak],
      ];
      turns = list.map(([shape, beats]) => ({ panel: place(shape), beats }));
      center = {
        x: inner.left - box.left + inner.width / 2,
        y: inner.top - box.top + inner.height / 2,
        width: inner.width,
        height: inner.height,
      };
    };

    /** 真ん中で灯る、紋・題字・作者の名前。題字は書体が届いてから作り直す。 */
    const layoutActs = () => {
      if (!opening.current || frozen || gentle) return;
      for (const act of Object.values(acts)) drop(act?.panel);
      const width = canvas.width;
      const height = window.innerHeight * ratio;
      const css = Math.min(
        6.4,
        Math.max(3.3, Math.min(window.innerWidth / 236, height / ratio / 118)),
      );
      const cell = Math.max(4, Math.round(css * ratio));
      const cols = Math.floor(width / cell);
      reach = Math.min(cols * 0.55, 130);
      const place = (shape: Shape, middle: number, size = cell): Panel => {
        const left = Math.round((width - shape.width * size) / 2);
        const side = Math.ceil(left / size);
        return renderer.panel({
          shape,
          cell: size,
          left,
          top: Math.round(middle - (shape.height * size) / 2),
          margin: { left: side, right: side, top: 24, bottom: 24 },
        });
      };
      const across = Math.min(82, Math.floor(cols * 0.7));
      const title = wordShape(word, across, Math.floor(across * 0.62));
      const middle = height * 0.47;
      const tiny = Math.max(4, Math.round(cell * 0.46));
      // 帯は、次の形の生まれるほうへ流れていく。
      const toward: [number, number] = [
        (center.x * ratio - width / 2) / cell,
        (center.y * ratio - middle) / cell,
      ];
      acts = {
        crest: {
          panel: place(crestShape(Math.min(61, Math.floor(cols * 0.5))), middle),
          cue: OPENING.crest,
          drift: [0, 0],
        },
        title: { panel: place(title, middle), cue: OPENING.title, drift: toward },
        credit: {
          panel: place(
            tinyShape(CREDIT),
            middle + (title.height * cell) / 2 + Math.max(26 * ratio, cell * 6),
            tiny,
          ),
          cue: OPENING.credit,
          drift: [0, 0],
        },
      };
    };

    const layout = () => {
      const box = canvas.getBoundingClientRect();
      if (box.width === 0) return;
      ratio = Math.min(window.devicePixelRatio || 1, maxRatio);
      canvas.width = Math.round(box.width * ratio);
      canvas.height = Math.round(box.height * ratio);
      layoutLoop();
      layoutActs();
    };

    const swarm = (t: number, glow: number) => {
      const width = canvas.width / ratio;
      const height = canvas.height / ratio;
      for (let i = 0; i < flyCount; i++) {
        const a = hash(i + 0.13);
        const b = hash(i + 0.57);
        const c = hash(i + 0.91);
        // 形のまわりに多く集まり、画面の端にも少し漂う。
        const far = i % 3 === 0;
        const homeX = far ? a * width : center.x + (a - 0.5) * center.width * 1.35;
        const homeY = far ? b * height : center.y + (b - 0.5) * center.height * 1.5;
        const x = homeX + Math.sin(t * (0.13 + a * 0.16) + b * 6.3) * 60;
        const y = homeY + Math.cos(t * (0.11 + c * 0.15) + a * 6.3) * 44;
        const beat = Math.max(0, Math.sin(t * (0.7 + c * 0.9) + a * 6.283) * 0.62 + 0.38) ** 2;
        flies[i * 5] = x * ratio;
        flies[i * 5 + 1] = y * ratio;
        flies[i * 5 + 2] = (13 + c * 15) * ratio;
        flies[i * 5 + 3] = beat * glow;
        flies[i * 5 + 4] = 0;
      }
    };

    /** 動きを減らす設定の絵。家系図のまま、ほどけず、漂わず、明るさだけがゆらぐ。 */
    const paintGentle = (now: number) => {
      const panel = turns.find((turn) => turn.beats === LOOP.tree)?.panel;
      if (!panel) return;
      const beats = { ...LOOP.tree, hold: 1e6 };
      const t = beats.gather + now;
      const breath = { glow: 1, sway: 0 };
      renderer.draw({ panels: [{ panel, t, beats, level, reach: 0, breath }], flies: still });
    };

    const paint = (now: number) => {
      const panels: Scene['panels'] = [];
      const gone = skippedAt === null ? 1 : 1 - clamp01((now - skippedAt) / 0.28);
      if (gone > 0)
        for (const act of Object.values(acts)) {
          if (!act) continue;
          const t = now - act.cue.start;
          if (t < 0 || t > spanOf(act.cue)) continue;
          // 集まりながら近づき、とどまるあいだに、ごくゆっくり遠ざかる。
          const away = 1.045 - 0.05 * clamp01(t / spanOf(act.cue));
          panels.push({
            panel: act.panel,
            t,
            beats: act.cue,
            level: gone,
            reach,
            drift: t > act.cue.gather ? act.drift : [0, 0],
            lens: [canvas.width / 2, window.innerHeight * ratio * 0.47, away],
          });
        }
      for (const { index, t } of onStage(
        now - loopFrom,
        turns.map((turn) => turn.beats),
      )) {
        const { panel, beats } = turns[index]!;
        const round = panel.shape.kind === 'globe';
        panels.push({
          panel,
          t,
          beats,
          level,
          reach: Math.min(70, panel.cols * 0.4),
          // 日本とロシアのあたりから、西へゆっくり回る。
          spin: 2.05 - t * 0.09,
          breath: { glow: round ? BREATH.globe : 1, sway: round ? 0 : BREATH.sway },
        });
      }
      // 最初の演出のあいだは、余計な光を出さない。
      swarm(now, clamp01((now - loopFrom - 1) / 2.5));
      renderer.draw({ panels, flies });
    };

    const paintStill = () => {
      const tree = turns.find((turn) => turn.beats === LOOP.tree);
      if (!tree) return;
      const { panel, beats } = tree;
      const t = beats.gather + beats.hold * 0.9;
      renderer.draw({ panels: [{ panel, t, beats, level: 0.95, reach: 0 }], flies: still });
    };

    /** 演出が終わっていて、形がそろっているか（集まる・ほどけるの途中でないか）。 */
    const settled = (now: number) =>
      gentle ||
      (!opening.current &&
        now > loopFrom &&
        onStage(
          now - loopFrom,
          turns.map((turn) => turn.beats),
        ).every(({ index, t }) => {
          const { gather, hold } = turns[index]!.beats;
          return t > gather && t < gather + hold;
        }));

    let raf = 0;
    let last = 0;
    const pace = createPace();
    let retry = 0;
    /** 描くのが追いつかないので、動かさない1枚にする。ときどき速さを見直して、足りていれば戻す。 */
    const halt = () => {
      cancelAnimationFrame(raf);
      frozen = true;
      stop.current?.(true);
      finish();
      skippedAt = Number.NEGATIVE_INFINITY;
      paintStill();
      window.clearTimeout(retry);
      retry = window.setTimeout(probe, pace.stopped());
    };
    /** 止めた絵のまま何コマか描いて、速さを測る（見た目は変わらない）。 */
    const probe = () => {
      cancelAnimationFrame(raf);
      last = performance.now();
      raf = requestAnimationFrame(measure);
    };
    const measure = (now: number) => {
      const enough = pace.probe(now - last, document.hidden);
      last = now;
      if (enough) {
        frozen = false;
        stop.current?.(false);
        // 止まっていたのと同じ絵（そろったばかりの家系図）から、つなぎ目なく動きだす。
        const tree = turns.findIndex((turn) => turn.beats === LOOP.tree);
        const before = turns.slice(0, tree).map(({ beats }) => spanOf(beats) - OVERLAP);
        loopFrom = clock - before.reduce((sum, step) => sum + step, 0) - LOOP.tree.gather;
        raf = requestAnimationFrame(tick);
        return;
      }
      if (enough === false) {
        retry = window.setTimeout(probe, pace.stopped());
        return;
      }
      paintStill();
      raf = requestAnimationFrame(measure);
    };
    /** 表に戻ったら、待たずに見直す。 */
    const shown = () => {
      if (document.hidden || !frozen || renderer.slow) return;
      window.clearTimeout(retry);
      probe();
    };
    document.addEventListener('visibilitychange', shown);
    /**
     * 演出は、コマがなめらかに出はじめてから始める（長くても0.9秒まで待つ）。
     * 読み込みで詰まっているあいだに、見せ場が過ぎてしまわないように。
     */
    let waiting = opening.current && !frozen && !gentle;
    let steady = 0;
    const mounted = performance.now();
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      const passed = now - last;
      if (passed < interval - 2) return;
      last = now;
      const pacing = pace.frame(passed, document.hidden);
      if (pacing === 'lighten') {
        // まず、画素の細かさを落として続ける。
        maxRatio = 1;
        layout();
      } else if (pacing === 'stop') {
        halt();
        return;
      }
      if (waiting) {
        steady = passed < 45 ? steady + 1 : 0;
        if (steady >= 3 || now - mounted > 900) waiting = false;
        renderer.draw({ panels: [], flies: still });
        return;
      }
      // 裏に回っていたあいだの時間は進めない。詰まったときも、コマを飛ばさずに待たせる。
      const step = Math.min(passed, 50) / 1000;
      clock += step;
      interval = settled(clock) ? 1000 / 30 : 0;
      level += ((calm ? 0.72 : 1) - level) * Math.min(1, step * 3);
      if (gentle) paintGentle(clock);
      else paint(clock);
      if (opening.current && clock >= OPENING.reveal) finish();
    };
    /** 演出を終えて、扉の中身を出す。 */
    const finish = () => {
      if (!opening.current) return;
      opening.current = false;
      if (clock < OPENING.reveal) {
        skippedAt = clock;
        loopFrom = Math.min(loopFrom, clock + 0.2);
      }
      reveal.current();
    };
    if (opening.current && (frozen || gentle)) finish();
    // 「演出をもう一度見る」を押したクリックそのものでは、飛ばさない。
    const skip = (event: MouseEvent) => event.timeStamp > mounted && finish();
    const skipKey = (event: KeyboardEvent) => {
      // 音量・切り替え・ショートカットなど、文字を打つ・進めるつもりのないキーでは飛ばさない。
      if (event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.key.length > 1 && !['Enter', 'Escape', 'Tab', 'Process'].includes(event.key))
        return;
      finish();
    };
    window.addEventListener('click', skip);
    window.addEventListener('keydown', skipKey);

    const start = () => {
      layout();
      if (frozen) paintStill();
    };
    start();
    // 題字の形は、書体が届いたら作り直す。紋が灯っているあいだに届けば、差し替えは見えない。
    if (opening.current)
      void document.fonts.load(`700 100px ${TITLE_FONT}`, word).then(
        () => clock < OPENING.title.start && layoutActs(),
        () => undefined,
      );
    let measured = `${canvas.clientWidth}x${frameElement.clientWidth}x${frameElement.clientHeight}`;
    const observer = new ResizeObserver(() => {
      const size = `${canvas.clientWidth}x${frameElement.clientWidth}x${frameElement.clientHeight}`;
      // 高さだけが変わったとき（スマホでアドレス欄が隠れるなど）は、形を作り直さない。
      if (size === measured && canvas.height === Math.round(canvas.clientHeight * ratio)) return;
      measured = size;
      start();
    });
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
      window.clearTimeout(retry);
      document.removeEventListener('visibilitychange', shown);
      window.removeEventListener('click', skip);
      window.removeEventListener('keydown', skipKey);
      observer.disconnect();
      document.removeEventListener('focusin', typing);
      document.removeEventListener('focusout', typing);
      canvas.removeEventListener('webglcontextlost', lost);
      for (const act of Object.values(acts)) drop(act?.panel);
      for (const turn of turns) drop(turn.panel);
    };
  }, [reduced, stage, word]);

  return <canvas ref={ref} className="absolute inset-0 size-full" aria-hidden />;
}

import { type RefObject, useEffect, useRef } from 'react';
import { useReducedMotion } from '@/lib/media';
import { BREATH } from './breath';
import globeUrl from './globe.png';
import {
  type Beats,
  type Cue,
  GRAIN,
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
import {
  boxShape,
  firShape,
  lidShape,
  sparkAt,
  sparksOf,
  starShape,
  trimShape,
  yardOf,
} from './yule';

const clamp01 = (value: number) => Math.min(1, Math.max(0, value));

/** あふれた光の、最後の1粒が着く時刻。 */
const SPARKS_END = OPENING.pour.start + OPENING.pour.lasts + 3;

/** どの言語でも、英語のまま出す。 */
export const CREDIT = 'made by rnaka';

/** 演出のひとまとまり。どれも、出番の時刻が決まっている（OPENING）。 */
interface Act {
  panel: Panel;
  cue: Cue;
  drift: [number, number];
  /** 開く箱の、本体とふた。ほかの形が消えたあとも残り、近づいて、開く。 */
  part?: 'box' | 'lid';
  /** 文字か。 */
  solid?: boolean;
}

const ease = (x: number) => {
  const c = clamp01(x);
  return c * c * (3 - 2 * c);
};

/**
 * 扉の灯り。電球の格子の上で、粒が集まって形になり、横に流れて帯になり、次の形が生まれる。
 *
 * stage は、かわるがわる灯る形（地球・家系図・大きな木）を置く場所。入力中は光を弱める。
 * intro を渡すと、その前に、真ん中で「ツリー → 題字と作者の名前 → 開く箱」を1回だけ灯す。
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
    let acts: Act[] = [];
    /** 開く箱の、まん中と幅・口の高さ（画素。寄る前）と、寄ったときの倍率・まん中。 */
    let gift = { x: 0, y: 0, width: 1, mouth: 0, zoom: 1, toX: 0, toY: 0, cell: 4 };
    /** 箱からあふれる光と、その行き先（画素）。 */
    const sparks = opening.current ? sparksOf(small ? 280 : 460) : [];
    let goals: { x: number; y: number }[] = [];
    let goalCell = 4;
    let turns: { panel: Panel; beats: Beats }[] = [];
    let center = { x: 0, y: 0, width: 1, height: 1 };
    /** 形がまとまって動く、流れの幅（目）。 */
    let reach = 60;
    const flies = new Float32Array((flyCount + sparks.length + 1) * 5);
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
      if (opening.current) aim(box);
    };

    /** あふれた光の行き先を決める。7割は最初の形の点へ、3割は題名と見出しの文字へ。 */
    const aim = (box: DOMRect) => {
      const panel = turns[0]?.panel;
      if (!panel) return;
      const words = [...(canvas.parentElement?.querySelectorAll('.led-text') ?? [])]
        .map((word) => word.getBoundingClientRect())
        .filter((word) => word.width > 0 && word.bottom < window.innerHeight);
      goalCell = panel.cell;
      goals = sparks.map(({ goal, h }, i) => {
        const word = words[i % Math.max(1, words.length)];
        if (word && goal < 0.3)
          return {
            x: (word.left - box.left + word.width * h) * ratio,
            y: (word.top - box.top + word.height * (0.25 + hash(i + 0.4) * 0.5)) * ratio,
          };
        const at = Math.floor(((goal * 7.31) % 1) * panel.shape.count) * GRAIN;
        return {
          x: panel.left + (panel.x + panel.shape.grains[at]! + 0.5) * panel.cell,
          y: panel.top + (panel.y + panel.shape.grains[at + 1]! + 0.5) * panel.cell,
        };
      });
    };

    /** 真ん中で灯る、ツリーと箱・題字・作者の名前。題字は書体が届いてから作り直す。 */
    const layoutActs = () => {
      if (!opening.current || frozen || gentle) return;
      for (const act of acts) drop(act.panel);
      const width = canvas.width;
      const height = window.innerHeight * ratio;
      const css = Math.min(
        6.4,
        Math.max(3.3, Math.min(window.innerWidth / 236, height / ratio / 118)),
      );
      const cell = Math.max(4, Math.round(css * ratio));
      const cols = Math.floor(width / cell);
      reach = Math.min(cols * 0.55, 130);
      const rows = Math.floor(height / cell);
      const place = (shape: Shape, left: number, top: number, size = cell, below = 24): Panel => {
        const side = Math.min(90, Math.ceil(left / size));
        return renderer.panel({
          shape,
          cell: size,
          left: Math.round(left),
          top: Math.round(top),
          margin: { left: side, right: side, top: 24, bottom: below },
        });
      };
      const between = (shape: Shape, size = cell) => (width - shape.width * size) / 2;

      // ツリーと箱。題字は、足元に残る箱の上に灯る。
      const yard = yardOf(
        Math.max(40, Math.min(76, Math.floor(rows * 0.62), Math.floor(cols * 0.68))),
      );
      const left = Math.round((width - yard.width * cell) / 2);
      const top = Math.round((rows * 0.49 - yard.height / 2) * cell);
      const box = boxShape(yard);
      const boxLeft = left + yard.gift.x * cell;
      const boxTop = top + (yard.gift.y + yard.gift.bow + yard.gift.lid + 1) * cell;
      const lidTop = top + yard.gift.y * cell;
      gift = {
        x: width / 2,
        y: boxTop + (box.height * cell) / 2,
        width: box.width * cell,
        mouth: boxTop,
        zoom: Math.min(2.4, (width * 0.5) / (box.width * cell), (rows * 0.36) / yard.gift.height),
        toX: width / 2,
        toY: height * 0.62,
        cell,
      };

      const across = Math.min(82, Math.floor(cols * 0.7));
      const tiny = Math.max(4, Math.round(cell * 0.46));
      const apart = Math.max(18 * ratio, cell * 4);
      const under = apart + 7 * tiny;
      const room = lidTop - cell * 9 - under;
      const title = wordShape(
        word,
        across,
        Math.min(Math.floor(across * 0.62), Math.floor(room / cell)),
      );
      const titleTop = Math.max(cell * 4, (lidTop - cell * 5 - under - title.height * cell) / 2);
      const credit = tinyShape(CREDIT);
      // 題字は、ほどけると、箱の中へ吸い込まれていく。
      const fall = Math.round((boxTop - titleTop) / cell - title.height / 2);
      acts = [
        { panel: place(firShape(yard), left, top), cue: OPENING.fir, drift: [0, 0] },
        { panel: place(trimShape(yard), left, top), cue: OPENING.trim, drift: [0, 0] },
        { panel: place(starShape(yard), left, top), cue: OPENING.star, drift: [0, 0] },
        { panel: place(box, boxLeft, boxTop), cue: OPENING.gift, drift: [0, 0], part: 'box' },
        {
          panel: place(lidShape(yard), boxLeft, lidTop),
          cue: OPENING.gift,
          drift: [0, 0],
          part: 'lid',
        },
        {
          panel: place(title, between(title), titleTop, cell, fall + 24),
          cue: OPENING.title,
          solid: true,
          drift: [0, fall],
        },
        {
          panel: place(credit, between(credit, tiny), titleTop + title.height * cell + apart, tiny),
          cue: OPENING.credit,
          solid: true,
          drift: [0, 0],
        },
      ];
    };

    /** 箱とふたの、いまの位置。寄って、小さく揺れて、ふたが持ち上がる。 */
    const pose = (now: number, lid: boolean): Partial<Scene['panels'][number]> => {
      const { approach, lift } = OPENING;
      const near = ease((now - approach.start) / approach.lasts);
      const zoom = 1 + (gift.zoom - 1) * near;
      const move: [number, number] = [(gift.toX - gift.x) * near, (gift.toY - gift.y) * near];
      const lens: [number, number, number] = [gift.x, gift.y, zoom];
      if (!lid) return { lens, move };
      const shiver = clamp01((now - lift.start + lift.shiver) / lift.shiver);
      const shake = Math.sin(shiver * Math.PI) * Math.sin(shiver * 26) * gift.cell * zoom * 0.35;
      const up = 1 - (1 - clamp01((now - lift.start) / lift.lasts)) ** 3;
      const float = up * Math.sin((now - lift.start) * 1.9) * 0.025;
      const width = gift.width * zoom;
      // ふたのまん中（寄ったあと、ずらす前）を軸に、傾ける。
      const axis: [number, number] = [gift.x, gift.y + (gift.mouth - gift.y) * zoom];
      return {
        lens,
        move: [move[0] + shake + up * width * 0.36, move[1] - up * width * (0.62 + float)],
        turn: [...axis, up * 0.36 + float],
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

    /** いま見えている、箱からあふれた光。描く数を返す。 */
    const pour = (now: number, level: number) => {
      const { pour: flow } = OPENING;
      let count = flyCount;
      const put = (x: number, y: number, size: number, v: number, soft: number) => {
        flies.set([x, y, size, v, soft], count * 5);
        count++;
      };
      if (sparks.length === 0 || level <= 0 || now > SPARKS_END) return count;
      const mouth = {
        x: gift.toX,
        y: gift.toY + (gift.mouth - gift.y) * gift.zoom,
        width: gift.width * gift.zoom,
      };
      // 口からもれる、やわらかな明かり。ふたが揺れるときに、かすかに見えはじめる。
      const { lift } = OPENING;
      const leak = ease((now - lift.start + lift.shiver) / lift.shiver) * 0.12;
      const open = ease((now - lift.start) / 1.4) * 0.42;
      const shut = 1 - ease((now - flow.start - flow.lasts + 0.3) / 1.3);
      const ball = (leak + open) * shut * level;
      if (ball > 0)
        put(mouth.x, mouth.y - mouth.width * 0.28, Math.min(1000, mouth.width * 3), ball, 1.2);
      for (const [i, spark] of sparks.entries()) {
        const k = (now - flow.start - spark.born * flow.lasts) / spark.life;
        const goal = goals[i];
        if (k <= 0 || k >= 1 || !goal) continue;
        const { x, y } = sparkAt(spark, k, mouth, goal);
        // 箱の中の大きな点から、着く先の点の大きさへ。
        const size = gift.cell * gift.zoom * (0.55 + spark.h * 0.25);
        const cell = size + (goalCell * 0.75 - size) * ease(k * 1.3);
        const v = Math.min(1, k / 0.05) * (1 - ease((k - 0.88) / 0.12)) * (0.8 + spark.h * 0.3);
        put(x, y, Math.max(3, cell), v * level, 2);
      }
      return count;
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
        for (const { panel, cue, drift, part, solid } of acts) {
          const t = now - cue.start;
          if (t < 0 || t > spanOf(cue)) continue;
          // はじめは少し近くから見て、ごくゆっくり遠ざかる。
          const away = 1.03 - 0.03 * ease(now / OPENING.title.start);
          panels.push({
            panel,
            t,
            beats: cue,
            level: gone,
            solid,
            reach,
            drift: t > cue.gather ? drift : [0, 0],
            lens: [canvas.width / 2, window.innerHeight * ratio * 0.49, away],
            ...(part && now > OPENING.title.start ? pose(now, part === 'lid') : {}),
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
      const shown = pour(now, gone);
      renderer.draw({ panels, flies: flies.subarray(0, shown * 5) });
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
        (sparks.length === 0 || skippedAt !== null || now > SPARKS_END) &&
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
    // 題字の形は、書体が届いたら作り直す。ツリーが灯っているあいだに届けば、差し替えは見えない。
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
      for (const act of acts) drop(act.panel);
      for (const turn of turns) drop(turn.panel);
    };
  }, [reduced, stage, word]);

  return <canvas ref={ref} className="absolute inset-0 size-full" aria-hidden />;
}

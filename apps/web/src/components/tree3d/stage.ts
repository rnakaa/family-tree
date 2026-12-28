/** 時計・カメラ・指とマウス・名前の札をまとめ、必要なときだけ描く。 */
import type { TreePayload } from '@family-tree/shared/pure';
import type { Arrangement } from './arrange';
import { createWatch, firstEffort } from './effort';
import { LIGHT, type Links, relativesOf } from './links';
import { pickTags, type Tag } from './names';
import { createRig, FOV, type Pose, personPose, project, wholePose } from './rig';
import { createTreeScene, type Drawn, type FaceSheet } from './scene';

export interface NameTag {
  /** 遠くでの短い名前、近くでの名前と生没年。 */
  short: string;
  full: string;
  years: string;
}

export interface Reading extends Drawn {
  fps: number;
  /** 毎秒30コマに抑えているか、描くのを休んでいるか。 */
  pace: 'full' | 'calm' | 'rest';
  /** 直近の、いちばん長いコマの間と、CPU の1コマの計算（ミリ秒）。 */
  worst: number;
  cpu: number;
  ratio: number;
  effort: number;
  names: number;
  gpu: string;
}

export interface StageOptions {
  canvas: HTMLCanvasElement;
  names: HTMLElement;
  payload: TreePayload;
  made: Arrangement;
  links: Links;
  /** 動きを減らす設定。伸びる演出・自動の回転・流れる粒をやめる。 */
  still: boolean;
  /** 描く量の段を決めておく（撮影と、重さくらべのため）。 */
  effort?: number;
  onSelect: (personId: string | null) => void;
  onIntro: (playing: boolean) => void;
  onTouch: () => void;
}

/** 人の、画面での位置・灯りの半径（画素）と、奥行き。 */
interface Seen {
  x: number;
  y: number;
  body: number;
  depth: number;
}

/** 伸びる演出の長さ（秒）。世代が多いほど少し長い。 */
const introLasts = (rows: number) => Math.min(10, Math.max(6, 3.4 + rows * 0.8));
/** 触れずにこれだけたったら、ゆっくり回りはじめる（秒）。さらに、毎秒30コマに抑え、最後は休む。 */
const IDLE = { turn: 7, calm: 75, rest: 240 };
const TURN = 0.045;
const NAMES_EVERY = 110;
const FONT = '"Shippori Mincho", "Noto Serif JP", "Noto Serif", serif';

export function createStage(options: StageOptions) {
  const { canvas, names, payload, made, links, still } = options;
  const scene = createTreeScene(canvas, {
    payload,
    made,
    links,
    exact: options.effort !== undefined,
  });
  if (!scene) return null;

  const at = new Map(made.seats.map((seat) => [seat.personId, seat]));
  const top = Math.min(...made.rings.map((ring) => ring.generation));
  const rows = made.rings.length;
  const full = rows - 1 + 0.9;
  const self = payload.selfPersonId && at.has(payload.selfPersonId) ? payload.selfPersonId : null;
  const coarse = matchMedia('(pointer: coarse)').matches;
  const watch = createWatch(
    options.effort ??
      firstEffort({ slow: scene.slow, coarse, cores: navigator.hardwareConcurrency ?? 4 }),
  );

  let width = 1;
  let height = 1;
  const shift = { x: 0, y: 0 };
  let shiftGoal = { x: 0, y: 0 };
  let selected: string | null = null;
  let kin: ReadonlySet<string> = new Set();
  let hovered: string | null = null;
  let texts = new Map<string, NameTag>();

  let time = 0;
  let grow = still ? full : -0.6;
  let intro: { at: number; lasts: number } | null = null;
  let ownPath = still ? 1 : 0;

  // 初めの向き。自分のいる側を、手前にする。
  const facing = () => {
    const seat = self ? at.get(self)! : made.seats[0];
    return seat ? Math.atan2(seat.x, seat.z) - 0.45 : 0;
  };
  const tilt = () => (width / height < 0.8 ? 0.42 : 0.3);
  const whole = (yaw: number, pitch = tilt()) =>
    wholePose(made, width / height, yaw, pitch, { x: 0.93, y: 0.8 });
  const rig = createRig(whole(facing()));

  // ---- 描く時計 ----
  let frame = 0;
  let last = 0;
  let touched = performance.now();
  let dirty = true;
  let easing = true;
  let disposed = false;
  let wasFull = false;
  let byHand = false;
  const reading = { gaps: [] as number[], cpu: 0, pace: 'full' as Reading['pace'] };

  const wake = () => {
    dirty = true;
    if (!frame && !disposed && !document.hidden && !byHand) {
      last = 0;
      frame = requestAnimationFrame(tick);
    }
  };
  const touch = () => {
    touched = performance.now();
    options.onTouch();
    wake();
  };

  function tick(now: number) {
    frame = 0;
    if (disposed || document.hidden) return;
    const idle = (now - touched) / 1000;
    const turning = !still && !intro && !selected && idle > IDLE.turn && fingers.size === 0;
    const moving = dirty || easing || intro !== null || !rig.settled() || turning;
    // 動きを減らす設定では、何も変わらないあいだは描かない。
    if (still && !moving) {
      reading.pace = 'rest';
      return;
    }
    if (!still && idle > IDLE.rest) {
      reading.pace = 'rest';
      return;
    }
    frame = requestAnimationFrame(tick);
    // 長く触れていないときと、粒が流れているだけのときは、毎秒30コマに抑える。
    const calm = !still && (idle > IDLE.calm || !moving);
    if (calm && last && now - last < 30) return;
    const gap = last ? now - last : 16.7;
    last = now;
    const dt = Math.min(0.05, gap / 1000);
    const began = performance.now();
    reading.pace = calm ? 'calm' : 'full';
    if (!calm && wasFull && options.effort === undefined) {
      const level = watch.frame(gap);
      if (level !== null) scene!.setEffort(level, devicePixelRatio);
    }
    wasFull = !calm;

    dirty = false;
    advance(dt, turning ? Math.min(1, (idle - IDLE.turn) / 3) : 0);
    paint(now);
    reading.cpu += (performance.now() - began - reading.cpu) * 0.1;
    reading.gaps.push(gap);
    if (reading.gaps.length > 90) reading.gaps.shift();
  }

  /** 時計を dt 秒だけ進める。turning は、ゆっくり回る強さ（0〜1）。 */
  function advance(dt: number, turning: number) {
    time += dt;
    if (intro) {
      intro.at += dt;
      const t = Math.min(1, intro.at / intro.lasts);
      grow = -0.6 + (full + 0.6) * (t < 0.1 ? t * 0.75 : 0.075 + ((t - 0.1) / 0.9) * 0.925);
      if (t >= 1) finishIntro();
    }
    if (turning > 0) rig.drift(TURN * dt * turning);
    rig.step(dt);
    const goalPath = grow >= full ? 1 : 0;
    if (ownPath !== goalPath) {
      const next = ownPath + Math.sign(goalPath - ownPath) * dt * 0.7;
      ownPath = Math.min(1, Math.max(0, next));
      scene!.focus(selected, kin, ownPath);
    }
    easing = scene!.ease(dt) || ownPath !== goalPath;
    const k = 1 - Math.exp(-dt * 6);
    for (const axis of ['x', 'y'] as const) {
      const rest = shiftGoal[axis] - shift[axis];
      if (Math.abs(rest) < 0.0005) shift[axis] = shiftGoal[axis];
      else {
        shift[axis] += rest * k;
        easing = true;
      }
    }
  }

  function paint(now: number) {
    scene!.render(rig.pose(), { time, grow, flow: !still, shift });
    placeNames(now);
  }

  // ---- 名前の札 ----
  const shown = new Map<
    string,
    { element: HTMLElement; near: boolean; width: number; height: number }
  >();
  const sizes = new Map<string, number>();
  const ruler = document.createElement('canvas').getContext('2d');
  let chosenAt = 0;
  let screen = new Map<string, Seen>();

  const measure = (text: string, size: number) => {
    const key = `${size}|${text}`;
    let value = sizes.get(key);
    if (value === undefined) {
      if (ruler) ruler.font = `500 ${size}px ${FONT}`;
      value = ruler?.measureText(text).width ?? text.length * size;
      sizes.set(key, value);
    }
    return value;
  };

  function look() {
    const pose = rig.pose();
    const aspect = width / height;
    const unit = height / 2 / Math.tan(FOV / 2);
    screen = new Map();
    for (const seat of made.seats) {
      const p = project(pose, seat, aspect);
      if (p.depth < 0.6) continue;
      const x = ((p.x + shift.x) * 0.5 + 0.5) * width;
      const y = (0.5 - (p.y + shift.y) * 0.5) * height;
      if (x < -80 || x > width + 80 || y < -60 || y > height + 40) continue;
      screen.set(seat.personId, { x, y, body: (LIGHT * unit) / p.depth, depth: p.depth });
    }
  }

  function placeNames(now: number) {
    look();
    if (now - chosenAt > NAMES_EVERY || !frame) {
      chosenAt = now;
      chooseNames();
    }
    const [near, far] = range();
    for (const [id, tag] of shown) {
      const p = screen.get(id);
      if (!p) {
        tag.element.style.visibility = 'hidden';
        continue;
      }
      const top_ = p.y + Math.max(6, p.body * 0.98) + 3;
      tag.element.style.visibility = 'visible';
      tag.element.style.transform = `translate3d(${p.x.toFixed(1)}px, ${top_.toFixed(1)}px, 0) translateX(-50%)`;
      const away = Math.min(1, Math.max(0, (p.depth - near) / Math.max(0.01, far - near)));
      const strong = selected ? kin.has(id) || id === selected : id === hovered || id === self;
      tag.element.style.opacity = strong ? '1' : (1 - away * 0.5).toFixed(2);
    }
  }

  /** せまい画面では、となりの名前と重ならないように、近くても名だけにする（姓は欄に出る）。 */
  const slim = () => width < 720;

  const range = (): [number, number] => {
    const { distance } = rig.pose();
    const reach = Math.max(made.radius, made.rise * 1.5);
    return [distance - reach * 0.6, distance + reach];
  };

  function covered(id: string, p: Seen, wide: number, tall: number): boolean {
    const y = p.y + Math.max(6, p.body * 0.98) + 3 + tall / 2;
    for (const [other, q] of screen) {
      if (other === id || q.depth > p.depth - 0.3) continue;
      const dx = Math.max(0, Math.abs(q.x - p.x) - wide / 2);
      const dy = Math.max(0, Math.abs(q.y - y) - tall / 2);
      if (Math.hypot(dx, dy) < q.body * 0.8) return true;
    }
    return false;
  }

  function chooseNames() {
    const [near, far] = range();
    const tags: (Tag & { near: boolean })[] = [];
    for (const [id, p] of screen) {
      const seat = at.get(id)!;
      const text = texts.get(id);
      if (!text || grow < seat.generation - top + 0.1) continue;
      const related = id === selected || kin.has(id);
      if (selected && !related && id !== hovered) continue;
      const close = p.body > 24 || id === hovered || id === selected;
      const size = close ? 15 : 13;
      const wide = Math.max(
        measure(close && !slim() ? text.full : text.short, size),
        close ? measure(text.years, 11) : 0,
      );
      const away = (p.depth - near) / Math.max(0.01, far - near);
      const tall = close && text.years ? 34 : size + 5;
      // 手前の人の灯りの上には、奥の人の名前を重ねない。
      if (!related && id !== hovered && id !== self && covered(id, p, wide, tall)) continue;
      tags.push({
        id,
        near: close,
        x: p.x,
        y: p.y + Math.max(6, p.body * 0.98) + 3,
        width: wide + 4,
        height: tall,
        score:
          1 -
          away +
          (related ? 4 : 0) +
          (id === self ? 2 : 0) +
          (seat.generation === top ? 0.8 : 0) +
          (links.own.has(id) ? 0.15 : 0),
        always: id === selected || id === hovered,
      });
    }
    const most = Math.round(Math.min(90, Math.max(16, (width * height) / 11000)));
    const chosen = pickTags(tags, new Set(shown.keys()), most) as typeof tags;
    const keep = new Set(chosen.map((tag) => tag.id));
    for (const [id, tag] of shown) {
      if (keep.has(id)) continue;
      shown.delete(id);
      tag.element.style.opacity = '0';
      setTimeout(() => tag.element.remove(), 180);
    }
    for (const tag of chosen) {
      let entry = shown.get(tag.id);
      if (!entry) {
        const element = document.createElement('div');
        element.className = 't3-name';
        element.translate = false;
        element.style.opacity = '0';
        names.append(element);
        entry = { element, near: !tag.near, width: 0, height: 0 };
        shown.set(tag.id, entry);
      }
      entry.width = tag.width;
      entry.height = tag.height;
      if (entry.near !== tag.near) {
        entry.near = tag.near;
        const text = texts.get(tag.id)!;
        entry.element.classList.toggle('is-near', tag.near);
        entry.element.textContent = tag.near && !slim() ? text.full : text.short;
        if (tag.near && text.years) {
          const years = document.createElement('span');
          years.textContent = text.years;
          entry.element.append(years);
        }
      }
      entry.element.classList.toggle('is-self', tag.id === self);
    }
  }

  // ---- 指とマウス ----
  const fingers = new Map<number, { x: number; y: number }>();
  let press: { x: number; y: number; at: number; moved: boolean; pan: boolean } | null = null;
  let speed = { x: 0, y: 0, at: 0 };

  const local = (event: { clientX: number; clientY: number }) => {
    const box = canvas.getBoundingClientRect();
    return { x: event.clientX - box.left, y: event.clientY - box.top };
  };
  /** 押した所にいる人。灯りか、名前の札。手前の人を優先する。 */
  function personAt(x: number, y: number): string | null {
    let best: { id: string; score: number } | null = null;
    const least = coarse ? 24 : 15;
    for (const [id, p] of screen) {
      if (grow < at.get(id)!.generation - top) continue;
      const reach = Math.max(least, p.body * 1.1);
      const away = Math.hypot(p.x - x, p.y - y) / reach;
      const tag = shown.get(id);
      const labelTop = p.y + Math.max(6, p.body * 0.98) + 3;
      const onName =
        tag &&
        Math.abs(p.x - x) < tag.width / 2 + 3 &&
        y > labelTop - 2 &&
        y < labelTop + tag.height + 2;
      if (away > 1 && !onName) continue;
      const score = (onName ? 0.35 : away) + (p.depth / rig.pose().distance) * 0.8;
      if (!best || score < best.score) best = { id, score };
    }
    return best?.id ?? null;
  }

  const down = (event: PointerEvent) => {
    if (intro) {
      finishIntro(true);
      return;
    }
    canvas.setPointerCapture(event.pointerId);
    const p = local(event);
    fingers.set(event.pointerId, p);
    press = {
      ...p,
      at: performance.now(),
      moved: fingers.size > 1,
      pan: event.button === 2 || event.button === 1 || event.shiftKey,
    };
    speed = { x: 0, y: 0, at: performance.now() };
    touch();
  };
  const move = (event: PointerEvent) => {
    const p = local(event);
    const before = fingers.get(event.pointerId);
    if (!before) {
      if (event.pointerType !== 'mouse' || intro) return;
      const id = personAt(p.x, p.y);
      if (id !== hovered) {
        hovered = id;
        chosenAt = 0;
        canvas.style.cursor = id ? 'pointer' : '';
        wake();
      }
      return;
    }
    const [dx, dy] = [p.x - before.x, p.y - before.y];
    if (fingers.size === 1) {
      if (press && !press.moved && Math.hypot(p.x - press.x, p.y - press.y) < (coarse ? 9 : 4))
        return;
      if (press) press.moved = true;
      if (press?.pan) rig.pan(dx / height, dy / height);
      else {
        const turn = 3.4 / Math.min(width, height);
        rig.turn(-dx * turn, dy * turn);
        const now = performance.now();
        const dt = Math.max(1, now - speed.at);
        speed = { x: (-dx * turn) / dt, y: (dy * turn) / dt, at: now };
      }
    } else {
      const other = [...fingers].find(([id]) => id !== event.pointerId)![1];
      const was = Math.hypot(before.x - other.x, before.y - other.y);
      const now = Math.hypot(p.x - other.x, p.y - other.y);
      const middle = { x: (p.x + other.x) / 2, y: (p.y + other.y) / 2 };
      rig.pan(dx / 2 / height, dy / 2 / height);
      if (was > 10 && now > 10) rig.zoom(was / now, ...fromCentre(middle));
      if (press) press.moved = true;
    }
    fingers.set(event.pointerId, p);
    touch();
  };
  const up = (event: PointerEvent) => {
    if (!fingers.delete(event.pointerId)) return;
    const now = performance.now();
    if (press && !press.moved && event.type === 'pointerup' && now - press.at < 700) {
      const id = personAt(press.x, press.y);
      options.onSelect(id);
    } else if (press?.moved && !press.pan && fingers.size === 0 && now - speed.at < 60) {
      // 離したあとも、少しだけ回り続ける。
      rig.turn(speed.x * 170, speed.y * 90);
    }
    if (fingers.size === 0) press = null;
    touch();
  };
  const fromCentre = (p: { x: number; y: number }): [number, number] => [
    (p.x - width / 2) / height - (shift.x * width) / 2 / height,
    (p.y - height / 2) / height + shift.y / 2,
  ];
  const wheel = (event: WheelEvent) => {
    event.preventDefault();
    if (intro) return;
    const step = event.deltaY * (event.deltaMode === 1 ? 24 : event.deltaMode === 2 ? 400 : 1);
    const factor = Math.exp(Math.max(-240, Math.min(240, step)) * (event.ctrlKey ? 0.008 : 0.0014));
    rig.zoom(factor, ...fromCentre(local(event)));
    touch();
  };
  const leave = () => {
    if (!hovered) return;
    hovered = null;
    chosenAt = 0;
    wake();
  };
  const menu = (event: Event) => event.preventDefault();
  const visible = () => {
    if (document.hidden) {
      cancelAnimationFrame(frame);
      frame = 0;
    } else wake();
  };
  const lost = (event: Event) => event.preventDefault();
  canvas.addEventListener('pointerdown', down);
  canvas.addEventListener('pointermove', move);
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', up);
  canvas.addEventListener('pointerleave', leave);
  canvas.addEventListener('wheel', wheel, { passive: false });
  canvas.addEventListener('contextmenu', menu);
  canvas.addEventListener('webglcontextlost', lost);
  canvas.addEventListener('webglcontextrestored', wake);
  document.addEventListener('visibilitychange', visible);

  // ---- 演出 ----
  function playIntro() {
    if (still) return;
    selected = null;
    kin = new Set();
    ownPath = 0;
    grow = -0.6;
    intro = { at: 0, lasts: introLasts(rows) };
    scene!.focus(null, kin, 0);
    scene!.settle();
    const end = whole(facing());
    const first = made.rings[0]!;
    const start: Pose = {
      target: { x: 0, y: first.y - made.rise * 0.25, z: 0 },
      yaw: end.yaw - 1.5,
      pitch: 0.1,
      distance: Math.max(5.5, made.rise * 3),
    };
    rig.jump(start);
    rig.fly(end, intro.lasts + 0.6);
    options.onIntro(true);
    touched = performance.now();
    wake();
  }
  function finishIntro(skipped = false) {
    if (!intro) return;
    intro = null;
    if (skipped) {
      grow = full;
      rig.fly(whole(facing()), 1.1);
    }
    touched = performance.now();
    options.onIntro(false);
    wake();
  }

  function select(personId: string | null, fly = true) {
    // 演出の途中で人を選んだら、演出はそこまで。
    if (intro && personId) finishIntro(true);
    const seat = personId ? at.get(personId) : undefined;
    selected = seat ? personId : null;
    const near = selected ? relativesOf(payload, selected) : null;
    kin = new Set(
      near
        ? [...near.parents, ...near.spouses, ...near.children].map((relative) => relative.id)
        : [],
    );
    scene!.focus(selected, kin, ownPath);
    easing = true;
    chosenAt = 0;
    if (seat && fly) {
      const pose = personPose(made, seat, width / height, rig.pose().yaw);
      rig.fly(pose, still ? 0.01 : 1.9);
    }
    touched = performance.now();
    wake();
  }

  return {
    slow: scene.slow,
    self,
    select,
    playIntro,
    skipIntro: () => finishIntro(true),
    seeWhole() {
      rig.fly(whole(rig.pose().yaw), still ? 0.01 : 1.8);
      touch();
    },
    /** カメラを、決まった見方に置く（撮影と確かめのため）。 */
    look(yaw: number, pitch: number) {
      rig.jump(whole(yaw, pitch));
      touch();
    },
    turn(yaw: number, pitch: number) {
      rig.turn(yaw, pitch);
      touch();
    },
    zoom(factor: number) {
      rig.zoom(factor, 0, 0);
      touch();
    },
    /** 絵の中心を、人の欄に隠れない所へずらす。x・y は、画面の幅・高さに対する割合（-1〜1）。 */
    aside(x: number, y: number) {
      shiftGoal = { x, y };
      wake();
    },
    setNames(next: Map<string, NameTag>) {
      texts = next;
      sizes.clear();
      for (const { element } of shown.values()) element.remove();
      shown.clear();
      chosenAt = 0;
      wake();
    },
    setFaces(sheet: FaceSheet) {
      scene.setFaces(sheet);
      wake();
    },
    refreshFaces() {
      scene.refreshFaces();
      wake();
    },
    resize(w: number, h: number) {
      if (w < 2 || h < 2) return;
      const first = width === 1;
      width = w;
      height = h;
      scene.resize(w, h, devicePixelRatio);
      const pose = whole(facing());
      rig.limit(1.7, pose.distance * 2.2);
      if (first) {
        scene.setEffort(watch.level(), devicePixelRatio);
        scene.focus(null, kin, ownPath);
        scene.settle();
        rig.jump(pose);
      } else if (!selected && !intro) rig.fly(whole(rig.pose().yaw, rig.pose().pitch), 0.5);
      wake();
    },
    read(): Reading {
      const gaps = reading.gaps;
      const mean = gaps.reduce((sum, gap) => sum + gap, 0) / Math.max(1, gaps.length);
      return {
        ...scene.drawn(),
        fps: mean > 0 ? 1000 / mean : 0,
        pace: reading.pace,
        worst: Math.max(0, ...gaps),
        cpu: reading.cpu,
        ratio: scene.ratio(),
        effort: scene.effort(),
        names: shown.size,
        gpu: scene.gpuName(),
      };
    },
    /** 撮影のため：時計を手で進め、その瞬間だけを描く。 */
    film(seconds: number, turning = 0) {
      byHand = true;
      cancelAnimationFrame(frame);
      frame = 0;
      for (let left = seconds; left > 1e-6; left -= 1 / 30)
        advance(Math.min(left, 1 / 30), turning);
      chosenAt = Number.NEGATIVE_INFINITY;
      paint(performance.now());
    },
    dispose() {
      disposed = true;
      cancelAnimationFrame(frame);
      document.removeEventListener('visibilitychange', visible);
      names.replaceChildren();
      scene.dispose();
    },
  };
}
export type Stage = NonNullable<ReturnType<typeof createStage>>;

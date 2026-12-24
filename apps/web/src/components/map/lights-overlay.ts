import type { Map as MapLibreMap } from 'maplibre-gl';
import { hash } from '../lights/lattice';
import { LED_GATHER } from '../lights/led-draw';
import { angularDistance, type LngLat } from './geo';
import type { FamilyGeography } from './model';
import {
  drawName,
  gatherAgain,
  type NameState,
  nameFont,
  newName,
  type PlaceNamePlan,
  planName,
  stepName,
} from './place-name';

/**
 * 地図の上に重ねる灯り。人のいる場所に灯りがともり、灯りから灯りへ光の線が伸びていく。
 *
 * 1. 小さな粒が集まって、いちばん人の多い場所の灯りになる。
 * 2. そこから線が伸び、届いた先で次の灯りがともって、散らばった点が集まって地名になる。近い場所から順に、全員がつながる。
 * 3. そのあとも、ときどき光が線の上を渡っていく。場所を選ぶと、そこからつながる全員へ光が走る。
 *
 * 生まれた場所は琥珀色、眠る場所は月のような青白い灯り。両方ある場所は、琥珀色の灯りに青白い輪が付く。
 * 遠くから見て灯りが重なるところでは、いちばん大きな灯りだけを残し、ほかは小さな点にする。
 *
 * 地名は、人のいる場所だけを灯りの粒の文字で出す。ほかの地名は出さない（寄ると、下の細かい地図の
 * ふつうの文字で読める）。
 *
 * 線は「いま生きている家族どうしのつながり」のデータだけを使う（データにない線は引かない）。
 */
interface Lamp {
  id: string;
  name: string;
  at: LngLat;
  births: number;
  graves: number;
  /** ともる時刻（秒）。 */
  lit: number;
  /** 最後に光が届いた時刻。 */
  flare: number;
  seed: number;
  /** 地名を出す側。一度決めたら、画面からはみ出すまで変えない。 */
  side?: number;
}

/** 画面に出ている（または、ほどけて消えていく）地名。灯りが先に消えても、ほどけきるまで残る。 */
interface Label extends NameState {
  at: LngLat;
  text: string;
  warm: boolean;
  plan?: PlaceNamePlan;
  /** 灯りから見た場所と、最後に描いたときの灯りの場所。 */
  dx: number;
  dy: number;
  x: number;
  y: number;
  alpha: number;
  shown: boolean;
  /** この時刻までは、あとからともった灯りや地名に場所をゆずらない（集まりきる前にほどけないように）。 */
  keep: number;
}

interface Link {
  key: string;
  a: string;
  b: string;
  points: LngLat[];
  /** 球の上の道（地球の半径を1とした x・y・z の並び。遠いほど高く持ち上げてある）。 */
  arc: Float32Array;
  angle: number;
  /** 伸びはじめる時刻と、届くまでの秒数。 */
  start: number;
  travel: number;
  /** 通りすぎたあとに消える線（つながりの骨組みではない線）は、消える時刻を持つ。 */
  end: number;
}

const clamp01 = (value: number) => (value < 0 ? 0 : value > 1 ? 1 : value);
const ease = (t: number) => t * t * (3 - 2 * t);

function unit([lng, lat]: LngLat): [number, number, number] {
  const a = (lng * Math.PI) / 180;
  const b = (lat * Math.PI) / 180;
  return [Math.cos(b) * Math.cos(a), Math.cos(b) * Math.sin(a), Math.sin(b)];
}

/** 地図に出す地名。「都道府県 市区町村」は、市区町村だけにして短くする。 */
export function shortName(name: string): string {
  return name.replace(/^\S+[都道府県州]\s+(?=\S)/, '');
}

function glowSprite(stops: [number, string][]): HTMLCanvasElement {
  const sprite = document.createElement('canvas');
  sprite.width = 128;
  sprite.height = 128;
  const ctx = sprite.getContext('2d');
  if (ctx) {
    const gradient = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    for (const [offset, color] of stops) gradient.addColorStop(offset, color);
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 128, 128);
  }
  return sprite;
}

/** 陽の向き。地球の中心から右上へ、半径の何倍か。ふちの光も、こちらの側が明るい。 */
const SUN = { right: 0.75, up: 0.6 };

/** 地球の後ろの夜空。まばらな星と、右上の縁からもれる陽の光。大きさが変わったときだけ描く。 */
function paintSpace(canvas: HTMLCanvasElement, width: number, height: number, ratio: number) {
  canvas.width = Math.round(width * ratio);
  canvas.height = Math.round(height * ratio);
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  const r = Math.min(width * 0.94, height * 0.76) / 2;
  const x = width / 2 + r * SUN.right;
  const y = height / 2 - r * SUN.up;
  const sun = ctx.createRadialGradient(x, y, 0, x, y, r * 1.15);
  sun.addColorStop(0, 'rgba(255,120,40,0.42)');
  sun.addColorStop(0.18, 'rgba(210,70,20,0.24)');
  sun.addColorStop(0.5, 'rgba(120,32,10,0.10)');
  sun.addColorStop(1, 'rgba(60,14,6,0)');
  ctx.fillStyle = sun;
  ctx.fillRect(0, 0, width, height);
  const count = Math.round((width * height) / 11000);
  for (let i = 0; i < count; i++) {
    const h = hash(i + 0.31);
    ctx.globalAlpha = 0.22 + 0.6 * h ** 3;
    ctx.fillStyle = h > 0.7 ? '#ffe9cf' : '#cfdcff';
    const size = 0.8 + h ** 5 * 1.3;
    ctx.fillRect(hash(i + 0.17) * width, hash(i + 0.73) * height, size, size);
  }
}

export class LightsOverlay {
  private space = document.createElement('canvas');
  private canvas = document.createElement('canvas');
  private ctx = this.canvas.getContext('2d');
  private lamps = new Map<string, Lamp>();
  private links: Link[] = [];
  private pairs: { a: string; b: string; points: LngLat[] }[] = [];
  private clock = 0;
  private last = 0;
  private drawnAt = 0;
  private raf = 0;
  private nextVisit = Number.POSITIVE_INFINITY;
  private showLinks = true;
  private first = true;
  /** 近くへ寄りはじめる時刻と場所。 */
  private begin: { at: number; home: LngLat } | null = null;
  private farAt = Number.POSITIVE_INFINITY;
  private doneAt = Number.POSITIVE_INFINITY;
  private calmAt = Number.POSITIVE_INFINITY;
  private globe = true;
  /** カメラの場所と向き（地球の半径を1とする）。球の上の点を、地図に聞かずに画面へ写す。 */
  private eye: [number, number, number] = [1, 0, 0];
  private right: [number, number, number] = [0, 1, 0];
  private up: [number, number, number] = [0, 0, 1];
  private ahead: [number, number, number] = [-1, 0, 0];
  private focal = 1;
  private size = { width: 1, height: 1 };
  private path = new Float32Array(0);
  private labels: { x: number; y: number; w: number }[] = [];
  private names = new Map<string, Label>();
  /** 地名が集まっている、またはほどけているあいだは、コマ数を落とさない。 */
  private gathering = false;
  /** 選んだばかりの場所。地名をいちばん先に置く。 */
  private picked: string | undefined;
  private pickedUntil = 0;
  private kinds = { birth: true, grave: true };
  /** このコマで描く灯りの、画面の上の場所と大きさ。 */
  private spots: {
    lamp: Lamp;
    x: number;
    y: number;
    size: number;
    apart: number;
    ring: boolean;
  }[] = [];
  private warm = glowSprite([
    [0, 'rgba(255,244,214,1)'],
    [0.08, 'rgba(255,205,120,0.85)'],
    [0.25, 'rgba(255,140,40,0.32)'],
    [0.6, 'rgba(255,90,10,0.08)'],
    [1, 'rgba(255,70,0,0)'],
  ]);
  private moon = glowSprite([
    [0, 'rgba(240,246,255,1)'],
    [0.08, 'rgba(176,204,255,0.85)'],
    [0.25, 'rgba(96,142,255,0.34)'],
    [0.6, 'rgba(60,100,240,0.09)'],
    [1, 'rgba(40,80,220,0)'],
  ]);
  private ratio: number;
  private gone = false;

  constructor(
    private map: MapLibreMap,
    private options: {
      still: boolean;
      light: boolean;
      /** 2回目からは、近くへ寄らずに、みじかく全部ともす。 */
      brief: boolean;
      /** 1コマ進んだ。演出の時計（秒）と、進んだ秒数。地球の側も、この時計だけで動かす。 */
      onStep: (clock: number, step: number, eye: [number, number, number]) => void;
      /** 灯りがともった（国を明るくするのに使う）。 */
      onLit: (at: LngLat) => void;
      /** 最初の灯りがともるところ（ここへ寄る）。 */
      onBegin: (home: LngLat) => void;
      /** 遠い土地へ線が伸びはじめる（ここで引く）。 */
      onFar: () => void;
      /** 全員がひととおりつながった。 */
      onComplete: () => void;
    },
  ) {
    this.ratio = Math.min(window.devicePixelRatio || 1, options.light ? 1.5 : 2);
    this.canvas.className = 'pointer-events-none absolute inset-0 size-full';
    this.canvas.setAttribute('aria-hidden', 'true');
    // ピンのボタンより下、地図の絵より上に置く。
    map.getCanvas().after(this.canvas);
    this.space.className = this.canvas.className;
    this.space.setAttribute('aria-hidden', 'true');
    map.getCanvas().before(this.space);
    map.on('render', this.onRender);
    if (!options.still) this.raf = requestAnimationFrame(this.tick);
  }

  destroy() {
    this.gone = true;
    cancelAnimationFrame(this.raf);
    this.map.off('render', this.onRender);
    this.canvas.remove();
    this.space.remove();
  }

  setGlobe(globe: boolean) {
    this.globe = globe;
  }

  setShowLinks(show: boolean) {
    this.showLinks = show;
    this.redraw();
  }

  setKinds(kinds: { birth: boolean; grave: boolean }) {
    this.kinds = kinds;
    this.redraw();
  }

  /** 場所とつながりを渡す。新しく増えた場所だけが、これから順にともる。 */
  setGeography(geography: FamilyGeography) {
    const keep = new Set<string>();
    const byPoint = new Map<string, string>();
    for (const { place, births, graves } of geography.places) {
      keep.add(place.id);
      byPoint.set(`${place.lng},${place.lat}`, place.id);
      const known = this.lamps.get(place.id);
      if (known) {
        known.births = births.length;
        known.graves = graves.length;
      } else
        this.lamps.set(place.id, {
          id: place.id,
          name: place.name,
          at: [place.lng, place.lat],
          births: births.length,
          graves: graves.length,
          lit: Number.POSITIVE_INFINITY,
          flare: Number.NEGATIVE_INFINITY,
          seed: this.lamps.size * 1.618,
        });
      if (!known) this.prepareName(place.id, place.name, [place.lng, place.lat], births.length > 0);
    }
    for (const id of this.lamps.keys()) if (!keep.has(id)) this.lamps.delete(id);

    const idAt = (point: number[] | undefined) =>
      point ? byPoint.get(`${point[0]},${point[1]}`) : undefined;
    this.pairs = geography.living.features.flatMap((line) => {
      const points = line.geometry.coordinates as LngLat[];
      const a = idAt(points[0]);
      // 日付変更線をまたぐ弧は、終わりの経度が 360 度ずれていることがある。
      const end = points[points.length - 1];
      const b = idAt(end) ?? this.nearest(end);
      return a && b && a !== b ? [{ a, b, points }] : [];
    });
    this.links = this.links.filter(({ a, b }) =>
      this.pairs.some((pair) => (pair.a === a && pair.b === b) || (pair.a === b && pair.b === a)),
    );
    this.plan();
    this.redraw();
  }

  /** 地名の点の並びを、灯りがともる前に作っておく。書体があとから届いたら、作り直す。 */
  private prepareName(id: string, name: string, at: LngLat, warm: boolean) {
    const size = this.options.light ? 17 : 19;
    const text = shortName(name);
    // 年を戻してすぐ進めたときは、ほどけている途中の地名をそのまま引き継ぐ。
    const old = this.names.get(id);
    const same = old && old.text === text && old.warm === warm;
    const label: Label = {
      ...newName(),
      at,
      text,
      warm,
      plan: same ? old.plan : planName(text, size, this.ratio, warm),
      dx: 0,
      dy: 0,
      x: 0,
      y: 0,
      alpha: 1,
      shown: false,
      keep: Number.NEGATIVE_INFINITY,
    };
    if (same) Object.assign(label, { p: old.p, dx: old.dx, dy: old.dy, x: old.x, y: old.y });
    this.names.set(id, label);
    const font = nameFont(size);
    if (same || document.fonts.check(font, text)) return;
    document.fonts.load(font, text).then(
      () => {
        if (this.gone) return;
        label.plan = planName(text, size, this.ratio, warm);
        this.redraw();
      },
      () => {},
    );
  }

  /** 選んだ場所から、つながっている場所へ光を走らせる。 */
  send(placeId: string) {
    if (this.options.still) return;
    const mine = this.pairs.filter(({ a, b }) => a === placeId || b === placeId);
    const lamp = this.lamps.get(placeId);
    if (lamp) lamp.flare = this.clock;
    const name = this.names.get(placeId);
    if (name) gatherAgain(name);
    this.picked = placeId;
    for (const [index, pair] of mine.slice(0, this.options.light ? 10 : 20).entries())
      this.launch(pair, placeId, this.clock + 0.15 + index * 0.05, 7);
    this.pickedUntil = this.clock + 5;
    this.nextVisit = this.clock + 6;
    this.calmAt = this.clock + 5;
  }

  private nearest(point: LngLat | undefined): string | undefined {
    if (!point) return undefined;
    for (const lamp of this.lamps.values())
      if (angularDistance(lamp.at, point) < 0.01) return lamp.id;
    return undefined;
  }

  private launch(
    pair: { a: string; b: string; points: LngLat[] },
    from: string,
    start: number,
    stay: number,
  ): Link {
    const forward = pair.a === from;
    const points = forward ? pair.points : [...pair.points].reverse();
    const angle = angularDistance(points[0]!, points[points.length - 1]!);
    const travel = 0.45 + Math.min(1.25, angle / 75);
    const link: Link = {
      key: `${pair.a}|${pair.b}`,
      a: from,
      b: forward ? pair.b : pair.a,
      points,
      arc: this.arcOf(points, angle),
      angle,
      start,
      travel,
      end: start + travel + stay,
    };
    this.links.push(link);
    return link;
  }

  /** 道の点を、球の上の座標にしておく（毎コマ三角関数を計算しなくてよいように）。 */
  private arcOf(points: LngLat[], angle: number): Float32Array {
    // 遠いほど、地球の表面から高く持ち上げる（ふちの近くで弧がふくらんで見える）。
    const lift = Math.min(0.32, angle / 330);
    const stride = this.options.light || angle < 8 ? 3 : 2;
    const count = points.length - 1;
    const steps = Math.ceil(count / stride);
    const arc = new Float32Array((steps + 1) * 4);
    for (let i = 0; i <= steps; i++) {
      const index = Math.min(i * stride, count);
      const s = index / count;
      const [x, y, z] = unit(points[index]!);
      const up = 1 + lift * Math.sin(Math.PI * s);
      arc.set([x * up, y * up, z * up, s], i * 4);
    }
    return arc;
  }

  /** まだともっていない場所に、ともる順番を決める。近い場所どうしを1本ずつつないでいく。 */
  private plan() {
    const waiting = new Set(
      [...this.lamps.values()].filter((lamp) => lamp.lit === Number.POSITIVE_INFINITY),
    );
    if (waiting.size === 0) return;
    const still = this.options.still;
    const reached = new Set(
      [...this.lamps.values()].filter((lamp) => !waiting.has(lamp)).map((lamp) => lamp.id),
    );
    // 最初は、地球の粒がひととおり灯ってから始める。
    let time = still ? -100 : this.clock + (this.first ? (this.options.brief ? 0.5 : 1.7) : 0);
    const quick = this.first && this.options.brief;
    const pace = quick ? 1.1 / waiting.size : Math.min(0.42, 8 / waiting.size);
    const light = (lamp: Lamp, when: number) => {
      lamp.lit = when;
      lamp.flare = when;
      waiting.delete(lamp);
      reached.add(lamp.id);
    };

    if (reached.size === 0) {
      const inPairs = new Set(this.pairs.flatMap(({ a, b }) => [a, b]));
      const home = [...waiting].sort(
        (a, b) =>
          Number(inPairs.has(b.id)) - Number(inPairs.has(a.id)) ||
          b.births + b.graves - (a.births + a.graves),
      )[0]!;
      light(home, time);
      // 地図の向きがそろってから寄る（用意と同時に動かすと、最初の向き合わせに打ち消される）。
      if (!quick) this.begin = { at: time - 0.9, home: home.at };
      time += quick ? 0.2 : 0.7;
    }
    const measured = this.pairs
      .map((pair) => ({
        pair,
        angle: angularDistance(pair.points[0]!, pair.points[pair.points.length - 1]!),
      }))
      .sort((a, b) => a.angle - b.angle);
    for (;;) {
      const next = measured.find(({ pair }) => reached.has(pair.a) !== reached.has(pair.b));
      if (!next) break;
      const from = reached.has(next.pair.a) ? next.pair.a : next.pair.b;
      const link = this.launch(next.pair, from, time, Number.POSITIVE_INFINITY);
      if (this.first && !quick && link.angle > 12 && this.farAt === Number.POSITIVE_INFINITY) {
        // 引いていくあいだに伸びはじめるよう、少し間を置く。
        this.farAt = time + 0.5;
        time += 1.3;
        link.start = time;
        link.end = Number.POSITIVE_INFINITY;
      }
      const target = this.lamps.get(link.b);
      if (!target) break;
      light(target, time + link.travel);
      time += pace;
    }
    // 線のない場所（墓地だけの場所など）は、灯りだけがともる。
    for (const lamp of [...waiting].sort((a, b) => b.births + b.graves - a.births - a.graves)) {
      light(lamp, time);
      time += Math.min(0.2, pace);
    }
    if (!quick && this.farAt === Number.POSITIVE_INFINITY) this.farAt = time + 1.2;
    this.doneAt = time + (quick ? 2.8 : 3.6);
    this.calmAt = this.doneAt;
    this.nextVisit = this.doneAt + 0.5;
    this.first = false;
  }

  /** ひととおりつながったあと、ときどき別の組へ光が渡る。 */
  private visit() {
    if (this.clock < this.nextVisit || this.pairs.length === 0 || !this.showLinks) return;
    const pair = this.pairs[Math.floor(Math.random() * this.pairs.length)]!;
    this.launch(pair, Math.random() < 0.5 ? pair.a : pair.b, this.clock, 4.5);
    this.nextVisit = this.clock + 1.5 + Math.random() * 1.4;
  }

  private redraw() {
    if (this.options.still) this.map.triggerRepaint();
  }

  private onRender = () => {
    this.draw(performance.now());
  };

  private tick = (now: number) => {
    this.raf = requestAnimationFrame(this.tick);
    // 地図が動いているあいだは地図と同じコマで描き、止まっているときだけここで描く。
    // ひととおり済んで静かなあいだは、毎秒30コマに落とす。
    const calm = this.options.light || (this.clock > this.calmAt && !this.gathering);
    if (now - this.drawnAt >= (calm ? 31 : 15)) this.draw(now);
  };

  private draw(now: number) {
    const { ctx, canvas, map } = this;
    if (!ctx) return;
    this.drawnAt = now;
    // 詰まったときは、演出を飛ばさずに待たせる。
    const step = Math.min(0.05, Math.max(0, (now - this.last) / 1000));
    this.last = now;
    const before = this.clock;
    if (!this.options.still) this.clock += step;
    const t = this.clock;
    if (this.begin && t >= this.begin.at) {
      this.options.onBegin(this.begin.home);
      this.begin = null;
    }
    if (t >= this.farAt && before < this.farAt) this.options.onFar();
    if (t >= this.doneAt) {
      this.doneAt = Number.POSITIVE_INFINITY;
      this.options.onComplete();
    }
    this.visit();
    this.aim();
    this.options.onStep(t, this.options.still ? 0 : step, this.eye);
    this.links = this.links.filter((link) => link.end + 1.5 > t);

    const { ratio } = this;
    const width = map.getCanvas().clientWidth;
    const height = map.getCanvas().clientHeight;
    if (
      canvas.width !== Math.round(width * ratio) ||
      canvas.height !== Math.round(height * ratio)
    ) {
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
      paintSpace(this.space, width, height, ratio);
    }
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.clearRect(0, 0, width, height);
    ctx.globalCompositeOperation = 'lighter';

    if (this.globe && map.getPitch() < 5)
      this.drawRim(ctx, width / 2, height / 2, this.globeRadius());

    if (this.showLinks) for (const link of this.links) this.drawLink(ctx, link, t);

    this.labels = [];
    if (t > this.pickedUntil) this.picked = undefined;
    this.arrange(t, width, height);
    for (const lamp of this.lamps.values())
      if (lamp.lit > before && lamp.lit <= t) this.options.onLit(lamp.at);
    for (const spot of this.spots) this.drawLamp(ctx, spot, t);
    // 地名は灯りをすべて描いてから、いま集まっているもの・新しくともったもの・人の多いものの順に置く。
    const kept = (lamp: Lamp) => Number((this.names.get(lamp.id)?.keep ?? 0) > t);
    const named = this.spots
      .filter(({ lamp, apart }) => t >= lamp.lit && (apart > 0.3 || t - lamp.flare < 3))
      .sort(
        (a, b) =>
          Number(b.lamp.id === this.picked) - Number(a.lamp.id === this.picked) ||
          kept(b.lamp) - kept(a.lamp) ||
          Math.max(0, 3 - (t - b.lamp.flare)) - Math.max(0, 3 - (t - a.lamp.flare)) ||
          this.count(b.lamp) - this.count(a.lamp),
      );
    const most = this.options.light ? 6 : 14;
    for (const spot of named) {
      if (this.labels.length >= most) break;
      this.placeLabel(spot, t, width, height);
    }
    this.drawLabels(ctx, this.options.still ? null : t - before);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }

  /** 画面の上での地球の半径（画素）。 */
  private globeRadius(): number {
    const { map } = this;
    const lat = (map.getCenter().lat * Math.PI) / 180;
    const r = (512 * 2 ** map.getZoom()) / (2 * Math.PI) / Math.cos(lat);
    const d = this.cameraDistance();
    return (d * r) / Math.sqrt((r + d) ** 2 - r ** 2);
  }

  /**
   * 地球のふちの、暗めの金色の細い光。右上の陽（paintSpace）に近いところがいちばん明るく、
   * 反対側へ向かって静かに消える。細い線に、だんだん広く薄い線を重ねて、にじみにする。
   */
  private drawRim(ctx: CanvasRenderingContext2D, x: number, y: number, r: number) {
    const near = clamp01((2200 - r) / 700);
    if (near === 0) return;
    // 円をぐるりと回る濃淡。使えない古いブラウザでは、全体を同じ控えめな明るさにする。
    const around = (color: string) => {
      if (typeof ctx.createConicGradient !== 'function') return `rgba(${color},0.4)`;
      const turn = ctx.createConicGradient(Math.atan2(-SUN.up, SUN.right), x, y);
      for (const [at, alpha] of [
        [0, 1],
        [0.14, 0.66],
        [0.32, 0.26],
        [0.5, 0.14],
        [0.68, 0.26],
        [0.86, 0.66],
        [1, 1],
      ] as const)
        turn.addColorStop(at, `rgba(${color},${alpha})`);
      return turn;
    };
    const inner = around('255,190,104');
    const outer = around('255,122,36');
    for (const [wide, alpha] of [
      [1.4, 0.5],
      [4, 0.17],
      [9, 0.085],
      [18, 0.05],
      [34, 0.03],
      [60, 0.018],
    ] as const) {
      ctx.globalAlpha = alpha * near;
      ctx.lineWidth = wide;
      ctx.strokeStyle = wide < 6 ? inner : outer;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  /** 地図の中心からカメラまでの距離（画素）。 */
  private cameraDistance(): number {
    const { map } = this;
    const half = (map.getVerticalFieldOfView() * Math.PI) / 360;
    return map.getCanvas().clientHeight / 2 / Math.tan(half);
  }

  /** カメラの場所と向きを、地球の半径を1とした座標で求めておく。 */
  private aim() {
    const { map } = this;
    const center = map.getCenter();
    const lng = (center.lng * Math.PI) / 180;
    const lat = (center.lat * Math.PI) / 180;
    const pitch = (map.getPitch() * Math.PI) / 180;
    const bearing = (map.getBearing() * Math.PI) / 180;
    const r = (512 * 2 ** map.getZoom()) / (2 * Math.PI) / Math.cos(lat);
    this.focal = this.cameraDistance();
    this.size = { width: map.getCanvas().clientWidth, height: map.getCanvas().clientHeight };
    const d = this.focal / r;
    const [sinA, cosA, sinB, cosB] = [Math.sin(lng), Math.cos(lng), Math.sin(lat), Math.cos(lat)];
    const [sinT, cosT] = [Math.sin(bearing), Math.cos(bearing)];
    // 中心の真上・北・東。向き（bearing）を回した前と右。
    const out = [cosB * cosA, cosB * sinA, sinB] as const;
    const north = [-sinB * cosA, -sinB * sinA, cosB] as const;
    const east = [-sinA, cosA, 0] as const;
    const mix = (f: (i: 0 | 1 | 2) => number): [number, number, number] => [f(0), f(1), f(2)];
    const fore = mix((i) => north[i] * cosT + east[i] * sinT);
    this.right = mix((i) => east[i] * cosT - north[i] * sinT);
    this.eye = mix((i) => out[i] * (1 + d * Math.cos(pitch)) - fore[i] * d * Math.sin(pitch));
    this.ahead = mix((i) => fore[i] * Math.sin(pitch) - out[i] * Math.cos(pitch));
    this.up = mix((i) => fore[i] * Math.cos(pitch) + out[i] * Math.sin(pitch));
  }

  /** 弧の点を画面へ写す（x・y・道のりの割合・見えるか、の並び）。点の数を返す。 */
  private projectArc(link: Link): number {
    const count = link.arc.length / 4;
    if (this.path.length < link.arc.length) this.path = new Float32Array(link.arc.length);
    const { arc } = link;
    const { path, eye, right, up, ahead, focal, size } = this;
    if (!this.globe) {
      const last = link.points.length - 1;
      for (let i = 0; i < count; i++) {
        const s = arc[i * 4 + 3]!;
        const p = this.map.project(link.points[Math.round(s * last)]!);
        path.set([p.x, p.y, s, 1], i * 4);
      }
      return count;
    }
    const far = eye[0] ** 2 + eye[1] ** 2 + eye[2] ** 2 - 1;
    for (let i = 0; i < count; i++) {
      const vx = arc[i * 4]! - eye[0];
      const vy = arc[i * 4 + 1]! - eye[1];
      const vz = arc[i * 4 + 2]! - eye[2];
      const depth = vx * ahead[0] + vy * ahead[1] + vz * ahead[2];
      const k = focal / depth;
      path[i * 4] = size.width / 2 + (vx * right[0] + vy * right[1] + vz * right[2]) * k;
      path[i * 4 + 1] = size.height / 2 - (vx * up[0] + vy * up[1] + vz * up[2]) * k;
      path[i * 4 + 2] = arc[i * 4 + 3]!;
      // 目と点を結ぶ線が、手前で地球にさえぎられるか。
      const length2 = vx * vx + vy * vy + vz * vz;
      const near = -(eye[0] * vx + eye[1] * vy + eye[2] * vz);
      const blocked = length2 > far && near > 0 && near * near > far * length2 && near < length2;
      path[i * 4 + 3] = blocked ? 0 : 1;
    }
    return count;
  }

  private hidden(at: LngLat): boolean {
    if (!this.globe) return false;
    const lng = (at[0] * Math.PI) / 180;
    const lat = (at[1] * Math.PI) / 180;
    const [x, y, z] = this.eye;
    return Math.cos(lat) * (Math.cos(lng) * x + Math.sin(lng) * y) + Math.sin(lat) * z < 1;
  }

  private drawLink(ctx: CanvasRenderingContext2D, link: Link, t: number) {
    const since = t - link.start;
    if (since < 0) return;
    const head = ease(clamp01(since / link.travel));
    const lasting = link.end === Number.POSITIVE_INFINITY;
    const fade = lasting ? 1 : 1 - clamp01((t - link.end) / 1.5);
    const settled = clamp01((since - link.travel) / 1.6);
    const count = this.projectArc(link);
    const { path } = this;

    // 画面の上でごく短い線は、灯りと重なってかたまりに見えるので薄くする。
    const last = (count - 1) * 4;
    const long = Math.hypot(path[last]! - path[0]!, path[last + 1]! - path[1]!);
    const clearer = clamp01((long - 8) / 34);
    if (clearer <= 0) return;

    // 点を等間隔に並べる。線ではなく、灯りの列に見せる。
    const gap = this.options.light ? 7 : 5.5;
    let left = 0;
    for (let i = 4; i <= last; i += 4) {
      const px = path[i - 4]!;
      const py = path[i - 3]!;
      const ps = path[i - 2]!;
      const dx = path[i]! - px;
      const dy = path[i + 1]! - py;
      const length = Math.hypot(dx, dy);
      if (!path[i - 1] || !path[i + 3] || length > 600) {
        left = 0;
        continue;
      }
      while (left <= length) {
        const f = length === 0 ? 0 : left / length;
        const s = ps + (path[i + 2]! - ps) * f;
        left += gap;
        if (s > head) return this.drawHead(ctx, count, head, fade * clearer);
        const behind = head - s;
        // 走っている光の尾と、残る線の明るさ。残った線の上も、ときどき光が渡る。
        const trail = Math.exp(-behind * 7) * (1 - settled);
        const wander = lasting ? (((t * 0.16 + link.angle * 0.37) % 1.9) - s) * 9 : 9;
        const passing =
          wander > 0 ? Math.exp(-wander * wander * 0.9) : Math.exp(-wander * wander * 9);
        const v = (0.38 + trail * 0.62 + passing * 0.5) * fade * clearer;
        const size = 1.9 + (trail + passing) * 1.1;
        ctx.globalAlpha = Math.min(1, v);
        ctx.fillStyle = trail + passing > 0.45 ? '#ffe3ae' : '#ffab4c';
        // このくらい小さい点は、丸も四角も見分けがつかない。四角のほうがずっと速い。
        ctx.fillRect(px + dx * f - size / 2, py + dy * f - size / 2, size, size);
      }
      left -= length;
    }
    if (settled < 1) this.drawHead(ctx, count, head, fade * clearer * (1 - settled));
  }

  /** 走る光の先頭。 */
  private drawHead(ctx: CanvasRenderingContext2D, count: number, head: number, alpha: number) {
    const { path } = this;
    let i = 1;
    while (i < count - 1 && path[i * 4 + 2]! < head) i++;
    const p = (i - 1) * 4;
    const q = i * 4;
    if (!path[p + 3] || !path[q + 3]) return;
    const f = (head - path[p + 2]!) / (path[q + 2]! - path[p + 2]! || 1);
    ctx.globalAlpha = alpha;
    const x = path[p]! + (path[q]! - path[p]!) * f;
    const y = path[p + 1]! + (path[q + 1]! - path[p + 1]!) * f;
    ctx.drawImage(this.warm, x - 15, y - 15, 30, 30);
  }

  /** 画面に見えている灯りの場所を求め、込み合っているところでは小さくする。 */
  private arrange(t: number, width: number, height: number) {
    this.spots = [];
    const near = 0.62 + 0.38 * clamp01((this.map.getZoom() - 1.6) / 2.4);
    const lamps = [...this.lamps.values()].sort(
      (a, b) => this.count(b) - this.count(a) || a.seed - b.seed,
    );
    for (const lamp of lamps) {
      if (t - lamp.lit < -1 || this.count(lamp) === 0 || this.hidden(lamp.at)) continue;
      const { x, y } = this.map.project(lamp.at);
      if (x < -60 || y < -60 || x > width + 60 || y > height + 60) continue;
      const size = near * (26 + Math.min(26, Math.log2(this.count(lamp) + 1) * 6));
      // 先に置いた（人の多い）灯りとの近さ。0 は重なっている、1 は離れている。
      let apart = 1;
      let closest: LightsOverlay['spots'][number] | undefined;
      for (const other of this.spots) {
        const d = Math.hypot(other.x - x, other.y - y) - other.size * other.apart * 0.12;
        const gap = clamp01((d - 5) / 17);
        if (gap < apart) {
          apart = gap;
          closest = other;
        }
        if (apart === 0) break;
      }
      const rests = this.kinds.grave && lamp.graves > 0;
      // 眠る場所が、近くの大きな灯りに隠れるときは、その灯りのほうに青白い輪を付けて知らせる。
      if (rests && closest && apart < 0.6) closest.ring = true;
      this.spots.push({ lamp, x, y, size, apart, ring: rests && apart >= 0.6 });
    }
  }

  private count(lamp: Lamp): number {
    return (this.kinds.birth ? lamp.births : 0) + (this.kinds.grave ? lamp.graves : 0);
  }

  private drawLamp(
    ctx: CanvasRenderingContext2D,
    { lamp, x, y, size: full, apart, ring }: LightsOverlay['spots'][number],
    t: number,
  ) {
    const born = this.kinds.birth && lamp.births > 0;
    const sprite = born ? this.warm : this.moon;
    const since = t - lamp.lit;
    if (since < 0) {
      // ともる前。まわりのホタルが渦を描いて集まってくる。
      const p = 1 + since;
      const count = Math.round((this.options.light ? 5 : 9) * (0.25 + apart * 0.75));
      for (let i = 0; i < count; i++) {
        const angle = lamp.seed * 7 + i * 2.399 + p * 2.2;
        const r = (22 + ((i * 37) % 60)) * (1 - p) ** 1.5;
        ctx.globalAlpha = Math.min(1, p * 1.6) * 0.8;
        ctx.drawImage(sprite, x + Math.cos(angle) * r - 4, y + Math.sin(angle) * r - 4, 8, 8);
      }
      return;
    }

    const flare = Math.exp(-Math.max(0, t - lamp.flare) * 1.5);
    const breath = 0.86 + 0.14 * Math.sin(t * 1.3 + lamp.seed * 5);
    // 込み合うところでは、にじみのない小さな点になる。
    const size = 7 + (full - 7) * apart;
    const lit = size * (breath + flare * (0.4 + apart * 1.1));
    ctx.globalAlpha = 0.5 + 0.35 * apart;
    ctx.drawImage(sprite, x - lit / 2, y - lit / 2, lit, lit);
    if (born && ring) {
      // 生まれた人も眠る人もいる場所。琥珀色の灯りのまわりに、月の輪をかける。
      const r = Math.max(6.5, size * 0.2 + 3);
      ctx.globalAlpha = 0.4;
      ctx.drawImage(this.moon, x - r * 2.4, y - r * 2.4, r * 4.8, r * 4.8);
      ctx.globalAlpha = 0.95;
      ctx.strokeStyle = '#9dbcff';
      ctx.lineWidth = 1.7;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.stroke();
    }
    if (flare > 0.03 && apart > 0.2) {
      // 灯った瞬間だけ、横に細く光がのびる。
      const long = (60 + 240 * flare) * apart;
      ctx.globalAlpha = flare * 0.8;
      ctx.drawImage(sprite, x - long / 2, y - 2.5, long, 5);
    }
  }

  /** 地名。灯り・ほかの地名・画面の端を避けて、右・左・上・下のうち空いている側に置く。空きがなければ出さない。 */
  private placeLabel(
    { lamp, x, y, size, apart }: LightsOverlay['spots'][number],
    t: number,
    width: number,
    height: number,
  ) {
    const name = this.names.get(lamp.id);
    if (!name?.plan) return;
    const w = name.plan.width;
    const away = 6 + size * apart * 0.26;
    // x は左端、y は文字の中心。
    const sides = [
      { x: x + away, y },
      { x: x - away - w, y },
      { x: x - w / 2, y: y - away - 11 },
      { x: x - w / 2, y: y + away + 11 },
    ];
    const inside = (box: { x: number; y: number }) =>
      box.x >= 8 && box.x + w <= width - 8 && box.y >= 14 && box.y <= height - 14;
    const clear = (box: { x: number; y: number }) =>
      !this.labels.some(
        (other) =>
          Math.abs(other.y - box.y) < 25 &&
          box.x < other.x + other.w + 6 &&
          other.x < box.x + w + 6,
      );
    const free = (box: { x: number; y: number }) =>
      inside(box) &&
      clear(box) &&
      !this.spots.some(
        (spot) =>
          spot.lamp !== lamp &&
          // まもなくともる灯りも、先によけておく（ここに入るのは、1秒前から）。
          Math.abs(spot.y - box.y) < 9 + spot.size * spot.apart * 0.14 &&
          spot.x > box.x - 5 &&
          spot.x < box.x + w + 5,
      );
    const kept = lamp.side === undefined ? undefined : sides[lamp.side];
    // 集まっている途中は、近くに灯りがともっても動かさない。
    const hold = name.p > 0 && name.keep > t;
    let box = kept && (hold ? inside(kept) && clear(kept) : free(kept)) ? kept : undefined;
    if (!box) {
      const side = sides.findIndex(free);
      if (side < 0) return;
      lamp.side = side;
      box = sides[side]!;
    }
    this.labels.push({ ...box, w });
    // 出ている地名の側を変えるときは、飛ばさずに、いちどほどいてから新しい側に集める。
    const moved = Math.hypot(box.x - x - name.dx, box.y - y - name.dy) > 12;
    if (!this.options.still && name.p > 0 && moved) return;
    if (name.p === 0 && !this.options.still) name.keep = t + LED_GATHER + 1.5;
    name.shown = true;
    name.dx = box.x - x;
    name.dy = box.y - y;
    // 灯った瞬間は明るく、そのあとは少し落ち着いた明るさで残る。
    name.alpha = 0.92 + 0.08 * Math.exp(-Math.max(0, t - lamp.flare));
  }

  /** 地名を step 秒だけ進めて描く。null なら動かさず、そろった絵だけを出す。 */
  private drawLabels(ctx: CanvasRenderingContext2D, step: number | null) {
    this.gathering = false;
    if (this.names.size === 0) return;
    const { ratio } = this;
    const spots = new Map(this.spots.map((spot) => [spot.lamp.id, spot]));
    ctx.globalCompositeOperation = 'source-over';
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    for (const [id, name] of this.names) {
      const { shown, plan } = name;
      name.shown = false;
      if (step === null) name.p = shown ? 1 : 0;
      else stepName(name, shown, step);
      if (name.p === 0 && !shown) {
        if (!this.lamps.has(id)) this.names.delete(id);
        continue;
      }
      if (name.p < 1) this.gathering = true;
      if (!plan) continue;
      // ほどけているあいだも、地図の動きについていく。地球の裏へ回ったら、最後の場所に残す。
      const spot = spots.get(id) ?? (this.hidden(name.at) ? undefined : this.map.project(name.at));
      if (spot) {
        name.x = spot.x;
        name.y = spot.y;
      }
      // 粒がにじまないよう、画素の目に合わせて置く。
      const left = Math.round((name.x + name.dx + plan.width / 2) * ratio - plan.wide / 2);
      const top = Math.round((name.y + name.dy) * ratio - plan.tall / 2);
      drawName(ctx, plan, name.p, left, top, name.alpha);
    }
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  }
}

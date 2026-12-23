import type { Map as MapLibreMap } from 'maplibre-gl';
import { angularDistance, type LngLat } from './geo';
import type { FamilyGeography } from './model';

/**
 * 地図の上に重ねる灯り（試作）。人のいる場所に灯りがともり、灯りから灯りへ光の線が伸びていく。
 *
 * 1. 小さな粒が集まって、いちばん人の多い場所の灯りになる。
 * 2. そこから線が伸び、届いた先で次の灯りがともって、地名が出る。近い場所から順に、全員がつながる。
 * 3. そのあとも、ときどき光が線の上を渡っていく。場所を選ぶと、そこからつながる全員へ光が走る。
 *
 * 線は「いま生きている家族どうしのつながり」のデータだけを使う（データにない線は引かない）。
 */
interface Lamp {
  id: string;
  name: string;
  at: LngLat;
  weight: number;
  /** ともる時刻（秒）。 */
  lit: number;
  /** 最後に光が届いた時刻。 */
  flare: number;
  seed: number;
}

interface Link {
  key: string;
  a: string;
  b: string;
  points: LngLat[];
  angle: number;
  /** 伸びはじめる時刻と、届くまでの秒数。 */
  start: number;
  travel: number;
  /** 通りすぎたあとに消える線（つながりの骨組みではない線）は、消える時刻を持つ。 */
  end: number;
}

const clamp01 = (value: number) => (value < 0 ? 0 : value > 1 ? 1 : value);
const ease = (t: number) => t * t * (3 - 2 * t);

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

export class LightsOverlay {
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
  private farAt = Number.POSITIVE_INFINITY;
  private doneAt = Number.POSITIVE_INFINITY;
  private globe = true;
  private eye: [number, number, number] = [1, 0, 0];
  private labels: { x: number; y: number; w: number }[] = [];
  private warm = glowSprite([
    [0, 'rgba(255,244,214,1)'],
    [0.08, 'rgba(255,205,120,0.85)'],
    [0.25, 'rgba(255,140,40,0.32)'],
    [0.6, 'rgba(255,90,10,0.08)'],
    [1, 'rgba(255,70,0,0)'],
  ]);
  private font = getComputedStyle(document.body).fontFamily;

  constructor(
    private map: MapLibreMap,
    private options: {
      still: boolean;
      light: boolean;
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
    this.canvas.className = 'pointer-events-none absolute inset-0 size-full';
    this.canvas.setAttribute('aria-hidden', 'true');
    // ピンのボタンより下、地図の絵より上に置く。
    map.getCanvas().after(this.canvas);
    map.on('render', this.onRender);
    if (!options.still) this.raf = requestAnimationFrame(this.tick);
  }

  destroy() {
    cancelAnimationFrame(this.raf);
    this.map.off('render', this.onRender);
    this.canvas.remove();
  }

  setGlobe(globe: boolean) {
    this.globe = globe;
  }

  setShowLinks(show: boolean) {
    this.showLinks = show;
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
      const weight = births.length + graves.length;
      if (known) known.weight = weight;
      else
        this.lamps.set(place.id, {
          id: place.id,
          name: place.name,
          at: [place.lng, place.lat],
          weight,
          lit: Number.POSITIVE_INFINITY,
          flare: Number.NEGATIVE_INFINITY,
          seed: this.lamps.size * 1.618,
        });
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

  /** 選んだ場所から、つながっている場所へ光を走らせる。 */
  send(placeId: string) {
    if (this.options.still) return;
    const mine = this.pairs.filter(({ a, b }) => a === placeId || b === placeId);
    const lamp = this.lamps.get(placeId);
    if (lamp) lamp.flare = this.clock;
    for (const [index, pair] of mine.slice(0, this.options.light ? 10 : 20).entries())
      this.launch(pair, placeId, this.clock + 0.15 + index * 0.05, 7);
    this.nextVisit = this.clock + 6;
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
      angle,
      start,
      travel,
      end: start + travel + stay,
    };
    this.links.push(link);
    return link;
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
    let time = still ? -100 : this.clock + (this.first ? 1.7 : 0);
    const pace = Math.min(0.42, 8 / waiting.size);
    const light = (lamp: Lamp, when: number) => {
      lamp.lit = when;
      lamp.flare = when;
      waiting.delete(lamp);
      reached.add(lamp.id);
    };

    if (reached.size === 0) {
      const inPairs = new Set(this.pairs.flatMap(({ a, b }) => [a, b]));
      const home = [...waiting].sort(
        (a, b) => Number(inPairs.has(b.id)) - Number(inPairs.has(a.id)) || b.weight - a.weight,
      )[0]!;
      light(home, time);
      this.options.onBegin(home.at);
      time += 0.7;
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
      if (this.first && link.angle > 12 && this.farAt === Number.POSITIVE_INFINITY) {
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
    for (const lamp of [...waiting].sort((a, b) => b.weight - a.weight)) {
      light(lamp, time);
      time += Math.min(0.2, pace);
    }
    if (this.farAt === Number.POSITIVE_INFINITY) this.farAt = time + 1.2;
    this.doneAt = time + 1;
    this.nextVisit = time + 2.5;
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
    if (now - this.drawnAt >= (this.options.light ? 32 : 15)) this.draw(now);
  };

  private draw(now: number) {
    const { ctx, canvas, map } = this;
    if (!ctx) return;
    this.drawnAt = now;
    const step = Math.min(0.1, Math.max(0, (now - this.last) / 1000));
    this.last = now;
    const before = this.clock;
    if (!this.options.still) this.clock += step;
    const t = this.clock;
    if (t >= this.farAt && before < this.farAt) this.options.onFar();
    if (t >= this.doneAt) {
      this.doneAt = Number.POSITIVE_INFINITY;
      this.options.onComplete();
    }
    this.visit();
    this.links = this.links.filter((link) => link.end + 1.5 > t);

    const ratio = Math.min(window.devicePixelRatio || 1, this.options.light ? 1.5 : 2);
    const width = map.getCanvas().clientWidth;
    const height = map.getCanvas().clientHeight;
    if (
      canvas.width !== Math.round(width * ratio) ||
      canvas.height !== Math.round(height * ratio)
    ) {
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
    }
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.clearRect(0, 0, width, height);
    ctx.globalCompositeOperation = 'lighter';

    this.aim();
    const middle = map.project(map.getCenter());
    const radius = this.globe ? this.globeRadius() : Number.POSITIVE_INFINITY;
    if (this.globe && map.getPitch() < 5) this.drawRim(ctx, middle.x, middle.y, radius);

    if (this.showLinks) for (const link of this.links) this.drawLink(ctx, link, t, middle, radius);

    this.labels = [];
    const lamps = [...this.lamps.values()].sort((a, b) => b.flare - a.flare);
    for (const lamp of lamps) {
      if (lamp.lit > before && lamp.lit <= t) this.options.onLit(lamp.at);
      this.drawLamp(ctx, lamp, t, width, height);
    }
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

  /** 地球のふちの青い光（大気）。左は少し紫、右は青。 */
  private drawRim(ctx: CanvasRenderingContext2D, x: number, y: number, r: number) {
    if (r > 2200) return;
    const ring = ctx.createRadialGradient(x, y, r * 0.8, x, y, r * 1.09);
    ring.addColorStop(0, 'rgba(20,50,140,0)');
    ring.addColorStop(0.5, 'rgba(28,72,190,0.16)');
    ring.addColorStop(0.68, 'rgba(70,130,255,0.5)');
    ring.addColorStop(0.72, 'rgba(60,110,240,0.24)');
    ring.addColorStop(1, 'rgba(20,50,160,0)');
    ctx.globalAlpha = 0.8;
    ctx.fillStyle = ring;
    ctx.fillRect(x - r * 1.1, y - r * 1.1, r * 2.2, r * 2.2);
  }

  /** 地図の中心からカメラまでの距離（画素）。 */
  private cameraDistance(): number {
    const { map } = this;
    const half = (map.getVerticalFieldOfView() * Math.PI) / 360;
    return map.getCanvas().clientHeight / 2 / Math.tan(half);
  }

  /** カメラの位置を、地球の半径を1とした座標で求めておく（裏側の灯りを隠すため）。 */
  private aim() {
    const { map } = this;
    const center = map.getCenter();
    const lng = (center.lng * Math.PI) / 180;
    const lat = (center.lat * Math.PI) / 180;
    const pitch = (map.getPitch() * Math.PI) / 180;
    const bearing = (map.getBearing() * Math.PI) / 180;
    const r = (512 * 2 ** map.getZoom()) / (2 * Math.PI) / Math.cos(lat);
    const d = this.cameraDistance() / r;
    const up = 1 + d * Math.cos(pitch);
    const back = -d * Math.sin(pitch);
    const north = back * Math.cos(bearing);
    const east = back * Math.sin(bearing);
    this.eye = [
      up * Math.cos(lat) * Math.cos(lng) -
        north * Math.sin(lat) * Math.cos(lng) -
        east * Math.sin(lng),
      up * Math.cos(lat) * Math.sin(lng) -
        north * Math.sin(lat) * Math.sin(lng) +
        east * Math.cos(lng),
      up * Math.sin(lat) + north * Math.cos(lat),
    ];
  }

  private hidden(at: LngLat): boolean {
    if (!this.globe) return false;
    const lng = (at[0] * Math.PI) / 180;
    const lat = (at[1] * Math.PI) / 180;
    const [x, y, z] = this.eye;
    return Math.cos(lat) * (Math.cos(lng) * x + Math.sin(lng) * y) + Math.sin(lat) * z < 1;
  }

  private drawLink(
    ctx: CanvasRenderingContext2D,
    link: Link,
    t: number,
    middle: { x: number; y: number },
    radius: number,
  ) {
    const since = t - link.start;
    if (since < 0) return;
    const head = ease(clamp01(since / link.travel));
    const lasting = link.end === Number.POSITIVE_INFINITY;
    const fade = lasting ? 1 : 1 - clamp01((t - link.end) / 1.5);
    const settled = clamp01((since - link.travel) / 1.6);
    // 遠いほど、地球の表面から高く持ち上げる（ふちの近くで弧がふくらんで見える）。
    const lift = this.globe ? Math.min(0.32, link.angle / 330) : 0;

    // 弧の点を画面へ写す。
    const stride = this.options.light || link.angle < 8 ? 3 : 2;
    const path: { x: number; y: number; s: number; seen: boolean }[] = [];
    const count = link.points.length - 1;
    for (let i = 0; i <= count; i += stride) {
      const index = Math.min(i, count);
      const s = index / count;
      const at = link.points[index]!;
      const p = this.map.project(at);
      const up = 1 + lift * Math.sin(Math.PI * s);
      const x = middle.x + (p.x - middle.x) * up;
      const y = middle.y + (p.y - middle.y) * up;
      const seen = !this.hidden(at) || Math.hypot(x - middle.x, y - middle.y) > radius;
      path.push({ x, y, s, seen });
      if (index !== count && i + stride > count) i = count - stride;
    }

    // 点を等間隔に並べる。線ではなく、灯りの列に見せる。
    const gap = this.options.light ? 7 : 5.5;
    let left = 0;
    for (let i = 1; i < path.length; i++) {
      const p = path[i - 1]!;
      const q = path[i]!;
      const length = Math.hypot(q.x - p.x, q.y - p.y);
      if (!p.seen || !q.seen || length > 600) {
        left = 0;
        continue;
      }
      while (left <= length) {
        const f = length === 0 ? 0 : left / length;
        const s = p.s + (q.s - p.s) * f;
        left += gap;
        if (s > head) return this.drawHead(ctx, path, head, fade);
        const behind = head - s;
        // 走っている光の尾と、残る線の明るさ。残った線の上も、ときどき光が渡る。
        const trail = Math.exp(-behind * 7) * (1 - settled);
        const wander = lasting ? (((t * 0.16 + link.angle * 0.37) % 1.9) - s) * 9 : 9;
        const passing =
          wander > 0 ? Math.exp(-wander * wander * 0.9) : Math.exp(-wander * wander * 9);
        const v = (0.34 + trail * 0.66 + passing * 0.5) * fade;
        const size = 1.5 + (trail + passing) * 1.1;
        ctx.globalAlpha = Math.min(1, v);
        ctx.fillStyle = trail + passing > 0.45 ? '#ffe3ae' : '#ff9d3c';
        const x = p.x + (q.x - p.x) * f;
        const y = p.y + (q.y - p.y) * f;
        ctx.beginPath();
        ctx.arc(x, y, size / 2 + 0.35, 0, 6.2832);
        ctx.fill();
      }
      left -= length;
    }
    if (settled < 1) this.drawHead(ctx, path, head, fade * (1 - settled));
  }

  /** 走る光の先頭。 */
  private drawHead(
    ctx: CanvasRenderingContext2D,
    path: { x: number; y: number; s: number; seen: boolean }[],
    head: number,
    alpha: number,
  ) {
    const next = path.findIndex((point) => point.s >= head);
    const q = path[Math.max(1, next)];
    const p = path[Math.max(1, next) - 1];
    if (!p || !q || !p.seen || !q.seen) return;
    const f = q.s === p.s ? 0 : (head - p.s) / (q.s - p.s);
    ctx.globalAlpha = alpha;
    const x = p.x + (q.x - p.x) * f;
    const y = p.y + (q.y - p.y) * f;
    ctx.drawImage(this.warm, x - 15, y - 15, 30, 30);
  }

  private drawLamp(
    ctx: CanvasRenderingContext2D,
    lamp: Lamp,
    t: number,
    width: number,
    height: number,
  ) {
    const since = t - lamp.lit;
    if (since < -1 || this.hidden(lamp.at)) return;
    const { x, y } = this.map.project(lamp.at);
    if (x < -60 || y < -60 || x > width + 60 || y > height + 60) return;

    if (since < 0) {
      // ともる前。まわりのホタルが渦を描いて集まってくる。
      const p = 1 + since;
      const count = this.options.light ? 5 : 9;
      for (let i = 0; i < count; i++) {
        const angle = lamp.seed * 7 + i * 2.399 + p * 2.2;
        const r = (22 + ((i * 37) % 60)) * (1 - p) ** 1.5;
        ctx.globalAlpha = Math.min(1, p * 1.6) * 0.8;
        ctx.drawImage(this.warm, x + Math.cos(angle) * r - 4, y + Math.sin(angle) * r - 4, 8, 8);
      }
      return;
    }

    const flare = Math.exp(-Math.max(0, t - lamp.flare) * 1.5);
    const breath = 0.86 + 0.14 * Math.sin(t * 1.3 + lamp.seed * 5);
    // 遠くから見るときは灯りを小さくして、近い町どうしが白くつぶれないようにする。
    const near = 0.62 + 0.38 * clamp01((this.map.getZoom() - 1.6) / 2.4);
    const size =
      near * (26 + Math.min(26, Math.log2(lamp.weight + 1) * 6)) * (breath + flare * 1.5);
    ctx.globalAlpha = 0.85;
    ctx.drawImage(this.warm, x - size / 2, y - size / 2, size, size);
    if (flare > 0.03) {
      // 灯った瞬間だけ、横に細く光がのびる。
      const long = 60 + 240 * flare;
      ctx.globalAlpha = flare * 0.8;
      ctx.drawImage(this.warm, x - long / 2, y - 2.5, long, 5);
    }

    const shown = t - lamp.flare;
    const alpha = clamp01(shown / 0.25) * (1 - clamp01((shown - 2.4) / 0.9));
    if (alpha <= 0) return;
    const zoom = 1 + 0.9 * (1 - clamp01(shown / 0.38)) ** 3;
    ctx.font = `600 ${13 * zoom}px ${this.font}`;
    const w = ctx.measureText(lamp.name).width;
    const box = { x: x + 9, y: y - 13, w };
    // 近くに出たばかりの地名と重なるときは、新しいほうだけを出す。
    if (
      this.labels.some(
        (other) =>
          Math.abs(other.y - box.y) < 21 &&
          box.x < other.x + other.w + 6 &&
          other.x < box.x + box.w + 6,
      )
    )
      return;
    this.labels.push(box);
    ctx.globalAlpha = alpha;
    ctx.fillStyle = '#fff0d6';
    ctx.shadowColor = 'rgba(255,130,30,0.9)';
    ctx.shadowBlur = 8;
    ctx.fillText(lamp.name, box.x, box.y);
    ctx.shadowBlur = 0;
  }
}

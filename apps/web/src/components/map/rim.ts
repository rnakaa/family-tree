const clamp01 = (value: number) => (value < 0 ? 0 : value > 1 ? 1 : value);

/** 陽の向き。地球の中心から右上へ、半径の何倍か。ふちの光も、こちらの側が明るい。 */
export const SUN = { right: 0.75, up: 0.6 };

/** にじみの線の太さと濃さ。細い線に、だんだん広く薄い線を重ねる。 */
const STROKES = [
  [1.4, 0.5],
  [4, 0.17],
  [9, 0.085],
  [18, 0.05],
  [34, 0.03],
  [60, 0.018],
] as const;
const SPILL = 30;
/** 寄る・引くの途中は、描いた絵を拡大縮小して貼る。大きさがこの倍率より離れたら描き直す。 */
const STRETCH = 1.2;
/** 大きさが変わらなくなってから、ぴったりの大きさに描き直すまで（ミリ秒）。 */
const SETTLE = 140;

/** 大きく寄ると、ふちの光は消える。 */
const fade = (r: number) => clamp01((2200 - r) / 700);

function paintRim(ctx: CanvasRenderingContext2D, x: number, y: number, r: number) {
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
  ctx.globalCompositeOperation = 'lighter';
  for (const [wide, alpha] of STROKES) {
    ctx.globalAlpha = alpha * fade(r);
    ctx.lineWidth = wide;
    ctx.strokeStyle = wide < 6 ? inner : outer;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.stroke();
  }
}

/**
 * 地球のふちの、暗めの金色の細い光。右上の陽に近いところがいちばん明るく、反対側へ向かって静かに消える。
 *
 * 円を回る濃淡（createConicGradient）は、毎コマ作ると Firefox でコマ数が半分に落ちる。そこで別の絵に
 * 一度だけ描いておき、毎コマはそれを貼るだけにする。
 */
export class Rim {
  private image = document.createElement('canvas');
  /** いまの絵を描いたときの、画面の大きさ・画素比・半径と、絵の左上（画面の画素）。 */
  private drawn = { width: 0, height: 0, ratio: 0, r: 0, left: 0, top: 0 };
  private last = 0;
  private settled = false;
  private timer: ReturnType<typeof setTimeout> | undefined;

  /** onSettle は、大きさが落ちついて描き直せるようになったときに呼ぶ。 */
  constructor(private onSettle: () => void) {}

  destroy() {
    clearTimeout(this.timer);
  }

  /** 画面のまんなかに、半径 r のふちを貼る。ctx には画素比の拡大がかかっていてよい。 */
  draw(ctx: CanvasRenderingContext2D, width: number, height: number, ratio: number, r: number) {
    // ふちがすべて画面の外にあるときや、大きく寄ったときは、何もしない。
    if (fade(r) === 0 || r - SPILL > Math.hypot(width, height) / 2) return;
    const { drawn } = this;
    const same = drawn.width === width && drawn.height === height && drawn.ratio === ratio;
    const off = Math.abs(r - drawn.r) > 0.05;
    const far = Math.max(r / drawn.r, drawn.r / r) > STRETCH;
    if (off && (!this.timer || Math.abs(r - this.last) > 0.05)) {
      // まだ動いている。止まるまで待つ。
      clearTimeout(this.timer);
      this.timer = setTimeout(() => {
        this.settled = true;
        this.onSettle();
      }, SETTLE);
    }
    this.last = r;
    if (!same || far || (off && this.settled)) this.paint(width, height, ratio, r);
    if (this.settled) {
      this.settled = false;
      this.timer = undefined;
    }

    const { left, top } = drawn;
    const scale = Math.abs(r - drawn.r) > 0.05 ? r / drawn.r : 1;
    const [x, y] = [(width * ratio) / 2, (height * ratio) / 2];
    ctx.save();
    ctx.setTransform(scale, 0, 0, scale, x - x * scale, y - y * scale);
    ctx.globalAlpha = Math.min(1, fade(r) / fade(drawn.r));
    ctx.drawImage(this.image, left, top);
    ctx.restore();
  }

  private paint(width: number, height: number, ratio: number, r: number) {
    // 引いて縮めて貼っても端が欠けないよう、画面より少し広く描く。
    const reach = (half: number) => Math.min(r + SPILL + 2, half * STRETCH + 2);
    const left = Math.floor((width / 2 - reach(width / 2)) * ratio);
    const top = Math.floor((height / 2 - reach(height / 2)) * ratio);
    const { image } = this;
    image.width = Math.ceil(width * ratio) - left * 2;
    image.height = Math.ceil(height * ratio) - top * 2;
    Object.assign(this.drawn, { width, height, ratio, r, left, top });
    const ctx = image.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(ratio, 0, 0, ratio, -left, -top);
    paintRim(ctx, width / 2, height / 2, r);
  }
}

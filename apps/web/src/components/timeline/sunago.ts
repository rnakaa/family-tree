/**
 * 紙に散らした金の砂子（すなご）。四角く切った金箔と細い野毛を、天と地に多く、まん中に少なく置く。
 * 決まった種から作るので、開くたびに同じ紙になる。CSS の背景に使う data URI を返す。
 */
const WIDTH = 900;
const HEIGHT = 600;
let made: string | null = null;

export function sunago(): string {
  if (made) return made;
  let seed = 20261225;
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 2 ** 32;
  };
  const flakes: string[] = [];
  for (let i = 0; i < 170; i++) {
    const x = random() * WIDTH;
    // 天か地の近くへ寄せる。
    const depth = random() ** 2.4 * HEIGHT * 0.5;
    const y = random() < 0.5 ? depth : HEIGHT - depth;
    const turn = (random() * 90).toFixed(0);
    const alpha = (0.18 + random() * 0.5).toFixed(2);
    const size = 1 + random() ** 3 * 6;
    const [w, h] = random() < 0.16 ? [size * 3.4, 0.7] : [size, size * (0.6 + random() * 0.6)];
    flakes.push(
      `<rect width='${w.toFixed(1)}' height='${h.toFixed(1)}' opacity='${alpha}' transform='translate(${x.toFixed(0)} ${y.toFixed(0)}) rotate(${turn})'/>`,
    );
  }
  made = `url("data:image/svg+xml,${encodeURIComponent(
    `<svg xmlns='http://www.w3.org/2000/svg' width='${WIDTH}' height='${HEIGHT}' fill='#c9a04a'>${flakes.join('')}</svg>`,
  )}")`;
  return made;
}

/**
 * 灯りの粒を描く WebGL2。
 *
 * 形ごとに、電球1つを1画素とする小さな絵（格子）を持つ。1コマごとに、まず粒を格子へ足し込み
 * （同じ電球に重なるほど明るい）、次に格子を電球の並びとして画面に広げる。
 * 粒の動きは頂点シェーダーが時刻だけから計算するので、CPU の仕事はほとんどない。
 */
import { openWebgl2 } from '@/lib/gpu';
import { BREATH_GLSL } from './breath';
import { type Beats, GRAIN, type Shape } from './lattice';

const GRAIN_VERTEX = `#version 300 es
precision highp float;
in vec4 grain;          // x, y（目）, 明るさと色あい（lattice.ts の TINT）, 灯る順
in vec4 h;              // 乱数3つと、細い線の点なら1
uniform sampler2D globe;
uniform vec2 grid;      // 格子の目の数
uniform vec2 at;        // 絵の左上（目）
uniform vec2 box;       // 絵の大きさ（目）
uniform float t;
uniform vec3 beats;     // 集まる・とどまる・ほどける
uniform float reach;    // 横へ流れる幅（目）
uniform vec2 drift;     // ほどけるときに、まとまって動く先（目）
uniform int sweep;      // 0 下へ、1 横へ、2 またたき、3 根もとから上へ
uniform int round;      // 1 なら回る地球
uniform float spin;
uniform float solid;    // 1 なら文字。明滅も、渡っていく光も出さない
uniform float breath;   // そろったあとのゆらぎ（明滅の強さ）。0 ならゆらがない
out float v;
out float tint;         // 0 緑、0.5 琥珀色、1 赤
out vec2 shift;         // 電球の中での、点の位置のずれ（-1〜1）
${BREATH_GLSL}
float rand(vec2 p) {
  p = fract(p * vec2(123.34, 345.45));
  p += dot(p, p + 34.345);
  return fract(p.x * p.y);
}
/** なめらかなゆらぎ（-1〜1）。 */
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(rand(i), rand(i + vec2(1, 0)), f.x),
             mix(rand(i + vec2(0, 1)), rand(i + vec2(1, 1)), f.x), f.y) * 2.0 - 1.0;
}
float bump(float x) { return exp(-x * x); }

// lattice.ts の looseness() と同じ式。
float loose() {
  if (t < beats.x) {
    float wait = beats.x * (grain.w * 0.12 + h.x * 0.1);
    return pow(1.0 - clamp((t - wait) / (beats.x * 0.78), 0.0, 1.0), 1.45);
  }
  float s = t - beats.x - beats.y;
  if (s <= 0.0) return 0.0;
  return pow(clamp((s / beats.z - h.x * 0.08) / 0.92, 0.0, 1.0), 1.25);
}

float world() {
  vec2 p = (grain.xy + 0.5 - box * 0.5) / (box * 0.5);
  float rr = dot(p, p);
  if (rr > 1.0) return 0.0;
  vec3 n = vec3(p.x, -p.y, sqrt(1.0 - rr));
  // 少し北を手前に傾ける。
  float c = 0.891, s = 0.454;
  n = vec3(n.x, c * n.y + s * n.z, c * n.z - s * n.y);
  float lat = asin(clamp(n.y, -1.0, 1.0));
  float lng = atan(n.x, n.z) + spin;
  vec2 uv = vec2(fract(lng / 6.28318 + 0.5), 0.5 - lat / 3.14159);
  vec4 here = textureLod(globe, uv, 0.0);
  // 灯りは日本のあたりから、世界へ順にともっていく。
  vec3 q = vec3(cos(lat) * sin(lng), sin(lat), cos(lat) * cos(lng));
  float far = acos(clamp(dot(q, vec3(0.526, 0.584, -0.619)), -1.0, 1.0)) / 3.14159;
  float on = smoothstep(0.0, 0.16, (t - beats.x * 0.55) / 4.2 - far * 1.05);
  float limb = smoothstep(1.0, 0.72, rr);
  // 海岸や縁の、どっちつかずの点を薄く灯すと、抜けて見える。灯すか、灯さないかに寄せる。
  float land = smoothstep(0.3, 0.45, here.r);
  float rim = smoothstep(0.92, 0.935, rr) * (0.5 + 0.16 * smoothstep(-0.4, 0.9, p.x - p.y));
  float twinkle = 0.86 + 0.14 * sin(t * (1.3 + h.x * 2.0) + h.y * 6.283);
  return max(rim, land * (0.52 + 0.1 * limb)) + land * here.g * on * 1.1 * twinkle * (0.35 + 0.65 * limb)
    + land * bump((on - 0.45) / 0.22) * 0.35;
}

void main() {
  float e = loose();
  float x = grain.x;
  float y = grain.y;
  vec2 mid = box * 0.5;
  float hue = floor(grain.z * 0.5);
  tint = hue / 32.0;
  v = round == 1 ? world() : grain.z - hue * 2.0;
  shift = vec2(0.0);
  float held = t - beats.x;
  // ゆらぎは、そろってから少しずつ満ち、ほどけはじめると、明るさから先に元へ戻る。
  if (breath > 0.0 && held > 0.0) {
    float full = riseAt(held);
    float leaving = smoothstep(0.0, 0.35, (held - beats.y) / beats.z);
    v *= mix(1.0, glowOf(h, t), breath * full * (1.0 - leaving));
    shift = vec2(swayOf(h, t), swayOf(h.yzxw, t)) * full * (1.0 - leaving);
  }

  // 下から順に灯る絵。粒が集まるのに合わせて、光が根から葉の先へ上っていく。
  if (sweep == 3) {
    float front = (t / (beats.x + 1.3)) * 1.35 - 0.15;
    v *= mix(0.12, 1.0, smoothstep(-0.02, 0.14, front - grain.w));
    v += 0.5 * bump((front - grain.w - 0.09) / 0.08);
  }

  if (e > 0.0) {
    float s = (t - beats.x - beats.y) / beats.z;
    // 集まるときは少しずつ現れ、ほどけるときは多くが先に消えて、一部だけが帯に残る。
    v *= t < beats.x
      ? smoothstep(h.z * 0.6, h.z * 0.6 + 0.3, t / beats.x)
      : 1.0 - smoothstep(0.12 + h.z * 0.5, 0.45 + h.z * 0.55, s);
    // 大きなうねりで流れ、小さなうねりで折り重なる。となりの段とは少しずつずれる。
    float wide = noise(vec2(x * 0.05 + 3.0, y * 0.33 + t * 0.35));
    float fold = noise(vec2(x * 0.17 + 11.0, y * 0.27 - t * 0.5))
      + 0.45 * noise(vec2(x * 0.4 + 5.0, y * 0.6 + t * 0.4));
    float near = smoothstep(0.0, 0.2, e);
    x += wide * reach * 0.42 * pow(e, 1.5)
      + fold * (5.5 * near + 12.0 * e)
      + (h.y - 0.5) * reach * 0.7 * e * e
      + (x - mid.x) * 0.9 * e * e;
    // 形がわからなくなってから、細い横長の帯につぶれる。
    float flatten = smoothstep(0.32, 0.9, e);
    float band = mid.y + (h.x - 0.5) * min(box.y * 0.22, 9.0);
    y = mix(y, band, flatten * 0.92);
    float moved = smoothstep(0.15, 1.0, e);
    x += drift.x * moved;
    y = floor(y + drift.y * moved + 0.5);
  } else {
    // ゆらがない出番（紋・題字）は、電球らしい、わずかな明滅。
    if (breath == 0.0 && solid == 0.0) v *= 0.9 + 0.08 * sin(t * (1.1 + h.x * 1.6) + h.y * 6.283);
    // ゆっくり渡っていく光。ゆらぐ絵では、波に見えるので出さない。
    if (round == 0 && breath == 0.0 && solid == 0.0) {
      if (sweep == 2) {
        v *= 0.9 + 0.3 * pow(max(0.0, sin(t * (0.6 + h.y) + h.z * 40.0)), 6.0);
      } else {
        float along = sweep == 0 ? y / box.y : x / box.x;
        v *= 0.93 + 0.42 * bump((along - (held / beats.y * 1.7 - 0.35)) / 0.13);
      }
    }
  }

  // 流れている粒は、左右2つの電球に光を分ける。そろった粒は、ちょうど1つの電球だけを灯す。
  float base = floor(x);
  float share = x - base;
  float side = float(gl_VertexID);
  v *= side < 0.5 ? 1.0 - share : share;
  vec2 cell = vec2(base + side, y) + at;
  gl_PointSize = 1.0;
  gl_Position = v < 0.004
    ? vec4(2.0, 2.0, 2.0, 1.0)
    : vec4((cell + 0.5) / grid * 2.0 - 1.0, 0.0, 1.0);
}`;

const GRAIN_FRAGMENT = `#version 300 es
precision mediump float;
in float v;
in vec2 shift;
in float tint;
out vec4 color;
// 明るさと、明るさをかけたずれ・色あい。重なった粒は足し算になるので、読むときに明るさで割る。
void main() { color = vec4(v * 0.5, v * 0.25 * (shift + 1.0), v * 0.5 * tint); }`;

const PANEL_VERTEX = `#version 300 es
precision highp float;
uniform vec2 size;      // 画面の大きさ（画素）
uniform vec2 origin;    // 格子の左上（画素）
uniform vec2 grid;
uniform float cell;
uniform vec3 lens;      // 寄る中心（画素）と、寄り具合
uniform vec2 move;      // 寄ったあとに、ずらす幅（画素）
uniform vec3 turn;      // 回す中心（画素）と、角度
out vec2 g;             // 格子の中の位置（目）
void main() {
  g = vec2(gl_VertexID & 1, gl_VertexID >> 1) * grid;
  vec2 pixel = lens.xy + (origin + g * cell - lens.xy) * lens.z;
  vec2 arm = pixel - turn.xy;
  float c = cos(turn.z), s = sin(turn.z);
  pixel = turn.xy + vec2(c * arm.x - s * arm.y, s * arm.x + c * arm.y) + move;
  gl_Position = vec4(pixel.x / size.x * 2.0 - 1.0, 1.0 - pixel.y / size.y * 2.0, 0.0, 1.0);
}`;

const PANEL_FRAGMENT = `#version 300 es
precision highp float;
in vec2 g;
uniform sampler2D light;
uniform vec2 grid;
uniform float cell;
uniform vec3 lens;
uniform float level;
uniform float sway;     // 漂う幅（目）
uniform float solid;    // 1 なら文字。点のあいだを、濃いだいだい色の光で満たす（led-draw.ts と同じ見え方）
uniform float whole;    // そろい具合。1 なら、細い線の点も、くすませない
uniform float fade;     // 左右の端で、すっと消える幅（目）。0 なら消さない
out vec4 color;
void main() {
  ivec2 c = clamp(ivec2(floor(g)), ivec2(0), ivec2(grid) - 1);
  vec4 bulb = texelFetch(light, c, 0);
  float here = bulb.r * 2.0;
  vec2 uv = g / grid;
  float soft = textureLod(light, uv, 0.0).r * 2.0;
  float near = textureLod(light, uv, 1.6).r * 2.0;
  float wide = textureLod(light, uv, 3.2).r * 2.0;
  float far = textureLod(light, uv, 5.0).r * 2.0;
  // 電球と電球のあいだは、濃いだいだい色の光で満ちている。外へは1目ぶんだけ、赤茶にもれる。
  // ツリーや箱の色のついた所では、その色の光で満ちる。
  float hue = clamp(textureLod(light, uv, 0.6).a / max(textureLod(light, uv, 0.6).r, 0.01), 0.0, 1.0) - 0.5;
  float dyed = min(1.0, abs(hue) * 2.0);
  vec3 fill = mix(vec3(0.55, 0.285, 0.05), hue > 0.0 ? vec3(0.62, 0.07, 0.03) : vec3(0.03, 0.30, 0.10), dyed);
  vec3 spill = mix(vec3(0.50, 0.15, 0.02), hue > 0.0 ? vec3(0.50, 0.05, 0.02) : vec3(0.02, 0.20, 0.07), dyed);
  vec3 sum = fill * smoothstep(0.10, 0.95, soft) * (0.5 + 0.4 * smoothstep(0.1, 0.7, near));
  sum += spill * min(near, 1.0) * 0.40;
  // 緑の所に、だいだい色のにじみが重なると、黄緑に濁る。
  float green = hue < 0.0 ? dyed * smoothstep(0.02, 0.2, near) : 0.0;
  sum += mix(vec3(0.75, 0.22, 0.03), vec3(0.06, 0.24, 0.08), green) * min(wide, 1.0) * 0.15 + vec3(0.8, 0.2, 0.03) * far * 0.09;

  vec2 shift = here > 0.02 ? clamp(bulb.gb / bulb.r * 2.0 - 1.0, -1.0, 1.0) * sway : vec2(0.0);
  float d = length(fract(g) - 0.5 - shift) * 2.0;
  float edge = clamp(1.6 / (cell * lens.z), 0.12, 0.5);
  float core = smoothstep(0.62 + edge, 0.62 - edge, d);
  float dense = max(whole, smoothstep(0.08, 0.40, near));
  // はぐれた電球はくすんだ灰桃、集まるほど黄色い金、重なったところは白くまぶしい。
  vec3 lamp = mix(vec3(0.62, 0.42, 0.33), vec3(0.93, 0.80, 0.45), dense);
  // そろったあとの暗い点は、灰色にくすませず、濃いだいだい色に沈める。
  lamp = mix(lamp, mix(vec3(1.05, 0.50, 0.10), lamp, smoothstep(0.3, 0.8, here)), whole);
  float own = here > 0.02 ? clamp(bulb.a / bulb.r, 0.0, 1.0) - 0.5 : 0.0;
  lamp = mix(lamp, own > 0.0 ? vec3(1.0, 0.42, 0.28) : mix(vec3(0.05, 0.50, 0.18), vec3(0.46, 0.92, 0.40), smoothstep(0.35, 1.0, here)), min(1.0, abs(own) * 2.0));
  float text = solid * whole;
  if (text > 0.0) {
    // 文字は、字のかたち全体がクリーム色の光で満ち、その中に粒が見える。
    float body = smoothstep(0.25, 0.75, soft);
    vec3 halo = vec3(1.0, 0.40, 0.05) * (min(near, 1.0) * 0.28 + min(wide, 1.0) * 0.20);
    vec2 q = abs(fract(g) - 0.5) * 2.0;
    float square = smoothstep(0.5 + edge, 0.5 - edge, max(q.x, q.y)) * smoothstep(0.3, 0.7, here);
    vec3 letter = mix(mix(halo, vec3(0.86, 0.60, 0.30), body), vec3(1.0, 0.94, 0.75), square);
    sum = mix(sum, letter, text);
    core *= 1.0 - text;
  }
  float glow = min(here, 1.0) + 0.35 * smoothstep(1.0, 2.0, here);
  sum += lamp * core * glow + vec3(0.16, 0.17, 0.16) * core * smoothstep(1.05, 1.9, here);
  sum += mix(vec3(0.30, 0.12, 0.03), vec3(0.04, 0.22, 0.08), green) * max(0.0, 1.0 - d) * 0.35 * min(here, 1.5);

  float side = fade > 0.0 ? smoothstep(0.0, fade, g.x) * smoothstep(0.0, fade, grid.x - g.x) : 1.0;
  // 格子の上下の端で、にじみが四角く切れて見えないように。
  side *= smoothstep(0.0, 14.0, g.y) * smoothstep(0.0, 14.0, grid.y - g.y);
  float grit = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5;
  color = vec4(max(vec3(0.0), sum * level * side + grit / 255.0), 0.0);
}`;

const FLY_VERTEX = `#version 300 es
in vec4 fly;            // x, y, 直径, 明るさ
in float soft;
uniform vec2 size;
out float v;
out float s;
void main() {
  gl_Position = vec4(fly.x / size.x * 2.0 - 1.0, 1.0 - fly.y / size.y * 2.0, 0.0, 1.0);
  gl_PointSize = fly.z;
  v = fly.w;
  s = soft;
}`;

const FLY_FRAGMENT = `#version 300 es
precision mediump float;
in float v;
in float s;
out vec4 color;
void main() {
  float d = length(gl_PointCoord - 0.5) * 2.0;
  if (d > 1.0) discard;
  // s=0 は小さな火の粒（芯と光のにじみ）、s=1 はピントの外れた大きな玉。
  // s=2 は、箱からあふれる粒。格子の点と同じ、くっきりした丸。
  if (s > 1.5) {
    color = vec4(mix(vec3(1.0, 0.87, 0.52), vec3(1.0, 0.61, 0.2), smoothstep(0.2, 0.8, d)) * smoothstep(0.95, 0.6, d) * v, 0.0);
    return;
  }
  // s=1.2 は、箱の口からもれる明かり。縁の見えない、やわらかな光。
  if (s > 1.1) {
    color = vec4(vec3(1.0, 0.5, 0.13) * pow(1.0 - d, 2.2) * v, 0.0);
    return;
  }
  float spark = exp(-d * d * 60.0) * 1.2 + exp(-d * d * 7.0) * 0.32 * (1.0 - d);
  float ball = smoothstep(1.0, 0.35, d) * 0.7;
  vec3 warm = mix(vec3(1.0, 0.42, 0.07), vec3(1.0, 0.86, 0.58), smoothstep(0.35, 0.0, d) * (1.0 - s));
  color = vec4(warm * mix(spark, ball, s) * v, 0.0);
}`;

function program(gl: WebGL2RenderingContext, vertex: string, fragment: string): WebGLProgram {
  const made = gl.createProgram();
  for (const [type, source] of [
    [gl.VERTEX_SHADER, vertex],
    [gl.FRAGMENT_SHADER, fragment],
  ] as const) {
    const shader = gl.createShader(type);
    if (!shader) throw new Error('shader');
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS))
      throw new Error(gl.getShaderInfoLog(shader) ?? 'shader');
    gl.attachShader(made, shader);
  }
  gl.linkProgram(made);
  if (!gl.getProgramParameter(made, gl.LINK_STATUS))
    throw new Error(gl.getProgramInfoLog(made) ?? 'program');
  return made;
}

/** 形ひとつぶんの格子。画面のどこに、どの細かさで広げるかを持つ。 */
export interface Panel {
  shape: Shape;
  /** 格子の目の数と、その中での絵の左上。 */
  cols: number;
  rows: number;
  x: number;
  y: number;
  /** 格子の左上（画素）と、目の大きさ（画素）。 */
  left: number;
  top: number;
  cell: number;
  fade: number;
  vertices: WebGLVertexArrayObject;
  buffer: WebGLBuffer;
  texture: WebGLTexture;
  frame: WebGLFramebuffer;
}

export interface PanelSpec {
  shape: Shape;
  cell: number;
  /** 絵の左上（画素）。 */
  left: number;
  top: number;
  /** 絵のまわりに持つ余白（目）。粒が流れる先と、にじみのぶん。 */
  margin: { left: number; right: number; top: number; bottom: number };
  fade?: number;
}

export interface Scene {
  panels: {
    panel: Panel;
    t: number;
    beats: Beats;
    level: number;
    reach: number;
    drift?: [number, number];
    lens?: [number, number, number];
    /** 寄ったあとに、ずらす幅（画素）と、回す中心・角度。 */
    move?: [number, number];
    /** 文字か。点のあいだを光で満たし、明滅させない。 */
    solid?: boolean;
    turn?: [number, number, number];
    spin?: number;
    /** そろったあとのゆらぎ：明滅の強さ（0〜1）、漂う幅（目）。 */
    breath?: { glow: number; sway: number };
  }[];
  /** 1つにつき [x, y, 直径, 明るさ, ぼけ]。座標は画素。 */
  flies: Float32Array;
}

export interface LatticeRenderer {
  /** 画面の部品（GPU）が使えず、計算だけで描いている。動かすと操作が重くなる。 */
  slow: boolean;
  panel: (spec: PanelSpec) => Panel;
  drop: (panel: Panel) => void;
  /** 回る地球の絵を渡す。 */
  setGlobe: (image: TexImageSource) => void;
  draw: (scene: Scene) => void;
}

/** 点の色の、そろい具合（0〜1）。集まる終わりに金色になり、ほどけはじめると、くすんでいく。 */
function wholeness(t: number, { gather, hold, scatter }: Beats): number {
  const x = t < gather ? (t / gather - 0.6) / 0.4 : 1 - (t - gather - hold) / (scatter * 0.4);
  const c = Math.min(1, Math.max(0, x));
  return c * c * (3 - 2 * c);
}

const SWEEPS = { down: 0, across: 1, twinkle: 2, up: 3 } as const;

/** 夜の地の色。ページの地（styles.css の --color-paper）と同じにして、境目を見せない。 */
const NIGHT = [8 / 255, 6 / 255, 7 / 255] as const;

/** WebGL2 が使えない端末では例外を投げる（呼ぶ側で、いままでの絵に戻す）。 */
export function createLatticeRenderer(canvas: HTMLCanvasElement): LatticeRenderer {
  const options: WebGLContextAttributes = { alpha: false, antialias: false, depth: false };
  const opened = openWebgl2(canvas, options);
  if (!opened) throw new Error('webgl2');
  const { gl, slow } = opened;

  const grains = program(gl, GRAIN_VERTEX, GRAIN_FRAGMENT);
  const sheet = program(gl, PANEL_VERTEX, PANEL_FRAGMENT);
  const fly = program(gl, FLY_VERTEX, FLY_FRAGMENT);
  const locate = <K extends string>(target: WebGLProgram, names: readonly K[]) =>
    Object.fromEntries(names.map((name) => [name, gl.getUniformLocation(target, name)])) as Record<
      K,
      WebGLUniformLocation | null
    >;
  // biome-ignore format: 1行に並べたほうが読みやすい
  const g = locate(grains, ['globe', 'grid', 'at', 'box', 't', 'beats', 'reach', 'drift', 'sweep', 'round', 'spin', 'breath', 'solid']);
  // biome-ignore format: 1行に並べたほうが読みやすい
  const p = locate(sheet, ['size', 'origin', 'grid', 'cell', 'lens', 'move', 'turn', 'light', 'level', 'sway', 'whole', 'solid', 'fade']);
  const flySize = gl.getUniformLocation(fly, 'size');
  const grainAt = gl.getAttribLocation(grains, 'grain');
  const hashAt = gl.getAttribLocation(grains, 'h');

  const empty = gl.createVertexArray();
  const swarm = gl.createVertexArray();
  const swarmBuffer = gl.createBuffer();
  gl.bindVertexArray(swarm);
  gl.bindBuffer(gl.ARRAY_BUFFER, swarmBuffer);
  const flyAt = gl.getAttribLocation(fly, 'fly');
  const softAt = gl.getAttribLocation(fly, 'soft');
  gl.enableVertexAttribArray(flyAt);
  gl.vertexAttribPointer(flyAt, 4, gl.FLOAT, false, 20, 0);
  gl.enableVertexAttribArray(softAt);
  gl.vertexAttribPointer(softAt, 1, gl.FLOAT, false, 20, 16);

  const globe = gl.createTexture();
  gl.activeTexture(gl.TEXTURE1);
  gl.bindTexture(gl.TEXTURE_2D, globe);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.activeTexture(gl.TEXTURE0);
  gl.blendFunc(gl.ONE, gl.ONE);
  gl.clearColor(...NIGHT, 1);

  return {
    slow,
    setGlobe(image) {
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, globe);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
      gl.activeTexture(gl.TEXTURE0);
    },
    panel({ shape, cell, left, top, margin, fade = 0 }) {
      const cols = Math.ceil(margin.left + shape.width + margin.right);
      const rows = Math.ceil(margin.top + shape.height + margin.bottom);
      const vertices = gl.createVertexArray();
      const buffer = gl.createBuffer();
      gl.bindVertexArray(vertices);
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.bufferData(gl.ARRAY_BUFFER, shape.grains, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(grainAt);
      gl.vertexAttribPointer(grainAt, 4, gl.FLOAT, false, GRAIN * 4, 0);
      gl.vertexAttribDivisor(grainAt, 1);
      gl.enableVertexAttribArray(hashAt);
      gl.vertexAttribPointer(hashAt, 4, gl.FLOAT, false, GRAIN * 4, 16);
      gl.vertexAttribDivisor(hashAt, 1);
      const texture = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texStorage2D(
        gl.TEXTURE_2D,
        Math.floor(Math.log2(Math.max(cols, rows))) + 1,
        gl.RGBA8,
        cols,
        rows,
      );
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      const frame = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      return {
        shape,
        cols,
        rows,
        x: margin.left,
        y: margin.top,
        left: left - margin.left * cell,
        top: top - margin.top * cell,
        cell,
        fade,
        vertices,
        buffer,
        texture,
        frame,
      };
    },
    drop(panel) {
      gl.deleteVertexArray(panel.vertices);
      gl.deleteBuffer(panel.buffer);
      gl.deleteTexture(panel.texture);
      gl.deleteFramebuffer(panel.frame);
    },
    draw({ panels, flies }) {
      gl.enable(gl.BLEND);
      // biome-ignore lint/correctness/useHookAtTopLevel: WebGL の関数で、React のフックではない
      if (panels.length > 0) gl.useProgram(grains);
      gl.uniform1i(g.globe, 1);
      gl.clearColor(0, 0, 0, 0);
      for (const { panel, t, beats, reach, drift, spin, breath, solid } of panels) {
        const { shape } = panel;
        gl.bindFramebuffer(gl.FRAMEBUFFER, panel.frame);
        gl.viewport(0, 0, panel.cols, panel.rows);
        gl.clear(gl.COLOR_BUFFER_BIT);
        gl.uniform2f(g.grid, panel.cols, panel.rows);
        gl.uniform2f(g.at, panel.x, panel.y);
        gl.uniform2f(g.box, shape.width, shape.height);
        gl.uniform1f(g.t, t);
        gl.uniform3f(g.beats, beats.gather, beats.hold, beats.scatter);
        gl.uniform1f(g.reach, reach);
        gl.uniform2f(g.drift, ...(drift ?? [0, 0]));
        gl.uniform1i(g.sweep, SWEEPS[shape.sweep]);
        gl.uniform1i(g.round, shape.kind === 'globe' ? 1 : 0);
        gl.uniform1f(g.spin, spin ?? 0);
        gl.uniform1f(g.breath, breath?.glow ?? 0);
        gl.uniform1f(g.solid, solid ? 1 : 0);
        gl.bindVertexArray(panel.vertices);
        gl.drawArraysInstanced(gl.POINTS, 0, 2, shape.count);
        gl.bindTexture(gl.TEXTURE_2D, panel.texture);
        gl.generateMipmap(gl.TEXTURE_2D);
      }

      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clearColor(...NIGHT, 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
      if (panels.length > 0) {
        // biome-ignore lint/correctness/useHookAtTopLevel: WebGL の関数で、React のフックではない
        gl.useProgram(sheet);
        gl.bindVertexArray(empty);
        gl.uniform1i(p.light, 0);
        gl.uniform2f(p.size, canvas.width, canvas.height);
        for (const { panel, t, beats, level, lens, move, turn, breath, solid } of panels) {
          gl.bindTexture(gl.TEXTURE_2D, panel.texture);
          gl.uniform2f(p.origin, panel.left, panel.top);
          gl.uniform2f(p.grid, panel.cols, panel.rows);
          gl.uniform1f(p.cell, panel.cell);
          gl.uniform3f(p.lens, ...(lens ?? [0, 0, 1]));
          gl.uniform2f(p.move, ...(move ?? [0, 0]));
          gl.uniform3f(p.turn, ...(turn ?? [0, 0, 0]));
          gl.uniform1f(p.level, level);
          gl.uniform1f(p.solid, solid ? 1 : 0);
          gl.uniform1f(p.whole, wholeness(t, beats));
          gl.uniform1f(p.sway, breath?.sway ?? 0);
          gl.uniform1f(p.fade, panel.fade);
          gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        }
      }

      if (flies.length > 0) {
        // biome-ignore lint/correctness/useHookAtTopLevel: WebGL の関数で、React のフックではない
        gl.useProgram(fly);
        gl.bindVertexArray(swarm);
        gl.bindBuffer(gl.ARRAY_BUFFER, swarmBuffer);
        gl.bufferData(gl.ARRAY_BUFFER, flies, gl.DYNAMIC_DRAW);
        gl.uniform2f(flySize, canvas.width, canvas.height);
        gl.drawArrays(gl.POINTS, 0, flies.length / 5);
      }
    },
  };
}

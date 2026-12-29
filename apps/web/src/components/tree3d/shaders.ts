/**
 * 光の粒を描く GLSL。色とぼけは、扉の灯り（lights/lattice-gl.ts）にそろえる：
 * 芯は明るいクリーム、まわりは橙、縁は柔らかく、赤茶にもれる。
 * 動きはどれも、時刻から GPU が計算する。CPU から毎コマ送るのは、カメラと時刻だけ。
 */
import { BREATH_GLSL } from '../lights/breath';
import { SAG_GLSL } from './links';

/** 人・筋・粒で共通の変数。明るさ（state）は、選んだ人に合わせて、番号ごとに変わる。 */
const COMMON = `
precision highp float;
precision highp sampler2D;
uniform mat4 viewMatrix;
uniform mat4 projectionMatrix;
uniform float uTime;
uniform float uGrow;    // 現れた世代（0 がいちばん上）。小数は、次の世代へ下りる途中
uniform float uScale;   // 距離1にある、長さ1のものの画素数
uniform vec2 uSpan;     // 一族のいちばん手前と、いちばん奥までの距離
uniform vec2 uView;     // 画面の大きさ（画素）
uniform float uFlow;    // 粒が流れるか（動きを減らす設定では0）
uniform sampler2D uState;

float stateOf(float index) {
  int i = int(index + 0.5);
  return texelFetch(uState, ivec2(i & 63, i >> 6), 0).r;
}
/** 奥ほど、霞にとけて少し暗い。見えなくなるほどには、暗くしない。 */
float air(float d) { return mix(1.0, 0.36, smoothstep(uSpan.x, uSpan.y, d)); }
float hash(float n) { return fract(sin(n * 91.3458) * 47453.5453); }
`;

const LINK = `
const float SAG = ${SAG_GLSL};
/** links.ts の pointOn と同じ式。couple は1なら夫婦の筋。 */
vec3 alongLink(vec3 a, vec3 b, float couple, float t) {
  if (couple > 0.5) return mix(a, b, t) - vec3(0.0, SAG * 4.0 * t * (1.0 - t), 0.0);
  float side = t * t * (3.0 - 2.0 * t);
  float q = 1.0 - t;
  float fall = 1.5 * t * q * q + 1.5 * t * t * q + t * t * t;
  return vec3(mix(a.x, b.x, side), mix(a.y, b.y, fall), mix(a.z, b.z, side));
}
/** 光が、筋のどこまで伸びたか（0〜1）。row は、筋の上の端の世代。 */
float reached(float row, float couple) {
  return couple > 0.5 ? smoothstep(row - 0.1, row + 0.25, uGrow) : clamp((uGrow - row - 0.12) / 0.75, 0.0, 1.0);
}
`;

const WARM = `
/** 芯からの遠さ d（0〜1）での、灯りの色。 */
vec3 warm(float d) {
  return mix(mix(vec3(1.0, 0.93, 0.74), vec3(1.0, 0.62, 0.20), smoothstep(0.0, 0.38, d)),
             vec3(0.80, 0.24, 0.04), smoothstep(0.3, 1.0, d));
}
float grit(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453) - 0.5; }
`;

/** 筋。切れ目のない、柔らかな帯。いつも画面を向く。 */
export const RIBBON_VERTEX = `
${COMMON}
${LINK}
in vec2 position;       // x は筋の上（0〜1）、y は帯の左右（-1、1）
in vec3 aFrom;
in vec3 aTo;
in vec4 aLink;          // 夫婦の筋なら1、上の端の世代、番号、乱数
out float vSide;
out float vAlong;
out float vReach;
out float vLight;
out float vSeed;
out float vThin;
out float vCouple;
void main() {
  vCouple = aLink.x;
  float t = position.x;
  vec4 here = viewMatrix * vec4(alongLink(aFrom, aTo, aLink.x, t), 1.0);
  vec4 next = viewMatrix * vec4(alongLink(aFrom, aTo, aLink.x, t + 0.01), 1.0);
  vec4 p = projectionMatrix * here;
  vec4 q = projectionMatrix * next;
  vec2 along = (q.xy / q.w - p.xy / p.w) * uView;
  float size = length(along);
  vec2 normal = size > 1e-5 ? vec2(-along.y, along.x) / size : vec2(1.0, 0.0);
  float state = stateOf(aLink.z);
  // 遠くても、細くなって途切れない。細くなりすぎるぶんは、暗さで表す。
  float want = 0.085 * uScale / max(0.1, -here.z);
  float wide = clamp(want, 2.6, 30.0);
  p.xy += normal * position.y * wide / uView * 2.0 * p.w;
  gl_Position = p;
  vSide = position.y;
  vAlong = t;
  vReach = reached(aLink.y, aLink.x);
  vThin = smoothstep(0.1, 2.6, want);
  vLight = state * air(-here.z) * vThin * smoothstep(0.3, 1.2, -here.z);
  vSeed = aLink.w;
}`;

export const RIBBON_FRAGMENT = `
precision highp float;
in float vSide;
in float vAlong;
in float vReach;
in float vLight;
in float vSeed;
in float vThin;
in float vCouple;
uniform float uTime;
uniform float uFlow;
out vec4 color;
${WARM}
void main() {
  if (vReach <= 0.0 || vAlong > vReach) discard;
  float d = abs(vSide);
  float core = exp(-d * d * 26.0);
  float glow = exp(-d * d * 4.5) * (1.0 - d);
  // 伸びていく先端は、ひときわ明るい。
  float head = exp(-pow((vAlong - vReach) / 0.07, 2.0)) * step(vReach, 0.999);
  // 上から下へ、明るいところが、ゆるやかに渡っていく。暗いところも、筋は切れない。
  float wave = 0.5 + 0.5 * sin(6.28318 * (vAlong * 0.9 - uTime * 0.16 * uFlow + vSeed));
  float light = 0.72 + 0.28 * wave + head * 2.2;
  vec3 sum = vec3(1.0, 0.76, 0.42) * core * 0.80 + vec3(0.95, 0.40, 0.09) * glow * 0.42;
  // 伸びる先と、子の灯りに着く端は、丸くとける。
  float end = vReach < 1.0 ? smoothstep(vReach, vReach - 0.05, vAlong) : 1.0;
  end *= mix(smoothstep(1.0, 0.955, vAlong), 1.0, vCouple);
  color = vec4(sum * light * vLight * end, 0.0);
}`;

/** 筋を流れ落ちる粒。 */
export const STREAM_VERTEX = `
${COMMON}
${LINK}
in vec3 aFrom;
in vec3 aTo;
in vec4 aLink;
in vec4 aSeed;          // 初めの位置、速さ、左右のゆらぎ2つ
uniform float uDense;   // 粒を減らしたぶん、1粒を明るくする
out float vLight;
void main() {
  float reach = reached(aLink.y, aLink.x);
  float t = fract(aSeed.x + uTime * uFlow * mix(0.045, 0.1, aSeed.y));
  // 夫婦の筋では、両方の灯りから、真ん中へ寄っていく。
  float s = aLink.x > 0.5 ? (aSeed.y > 0.5 ? t * 0.5 : 1.0 - t * 0.5) : t;
  vec3 p = alongLink(aFrom, aTo, aLink.x, s);
  float sway = 0.035 + 0.05 * sin(3.14159 * t);
  float turn = uTime * uFlow * (0.5 + aSeed.w) + aSeed.z * 6.28318;
  p += vec3(sin(turn + aSeed.w * 40.0), 0.4 * sin(turn * 0.7), cos(turn)) * sway * (aSeed.w - 0.2);
  vec4 here = viewMatrix * vec4(p, 1.0);
  float far = max(0.1, -here.z);
  float size = (0.05 + 0.055 * aSeed.z * aSeed.z) * uScale / far;
  gl_PointSize = clamp(size, 1.6, 40.0);
  float ends = smoothstep(0.0, 0.08, t) * smoothstep(1.0, 0.9, t);
  float v = stateOf(aLink.z) * air(far) * ends * step(s, reach) * uDense * smoothstep(0.4, 1.4, far);
  // 遠くでは粒を控えて、筋がひと続きに見えるように。
  v *= mix(0.30, 1.0, smoothstep(2.0, 9.0, size)) * (0.75 + 0.5 * aSeed.z);
  vLight = v;
  gl_Position = v < 0.004 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * here;
}`;

/** 丸い粒。芯はクリーム、縁は橙にとける。 */
export const GRAIN_FRAGMENT = `
precision highp float;
in float vLight;
out vec4 color;
${WARM}
void main() {
  float d = length(gl_PointCoord - 0.5) * 2.0;
  if (d > 1.0) discard;
  float v = exp(-d * d * 7.0) + 0.28 * (1.0 - d) * (1.0 - d);
  color = vec4(warm(d) * v * vLight, 0.0);
}`;

/** 人の灯りを作る粒。球の上に規則正しく並び、演出では、まわりから集まってくる。 */
export const FOLK_VERTEX = `
${COMMON}
${BREATH_GLSL}
in vec3 aHome;          // 灯りの中心
in vec3 aOut;           // 中心からの向き（長さ1）
in vec4 aWho;           // 番号、世代、静かな灯り（亡くなった人）なら1、粒の乱数
in vec2 aMore;          // 乱数
uniform float uDense;
out float vLight;
const float R = ${(0.27).toFixed(2)};
void main() {
  float quiet = aWho.z;
  float arrive = clamp((uGrow - aWho.y + 0.55 - aMore.x * 0.18) / 0.62, 0.0, 1.0);
  float e = pow(1.0 - arrive, 2.2);
  // 球ごと、ゆっくり回る。
  float turn = uTime * uFlow * mix(0.16, 0.07, quiet) + aWho.x;
  vec3 o = vec3(cos(turn) * aOut.x + sin(turn) * aOut.z, aOut.y, cos(turn) * aOut.z - sin(turn) * aOut.x);
  float r = R * (1.0 + 0.10 * (aMore.y - 0.5));
  vec3 p = aHome + o * r;
  p += (o * 1.1 + vec3(0.0, 1.0, 0.0) + vec3(aMore.x - 0.5, aWho.w, aMore.y - 0.5)) * e * 1.3;
  vec4 here = viewMatrix * vec4(p, 1.0);
  vec4 middle = viewMatrix * vec4(aHome, 1.0);
  float far = max(0.1, -here.z);
  float body = R * uScale / max(0.1, -middle.z);
  // 寄ると、粒は顔の前をあけて、縁に集まって見える。
  float near = smoothstep(17.0, 28.0, body / uView.y * 900.0);
  float inside = 1.0 - smoothstep(0.72, 0.95, length(here.xy - middle.xy) / R);
  float size = 0.088 * uScale / far;
  gl_PointSize = clamp(size, 2.4, 34.0);
  float glow = mix(1.0, glowOf(vec4(aWho.w, aMore, 0.0), uTime), uFlow * (1.0 - e));
  float v = stateOf(aWho.x) * air(far) * glow * smoothstep(0.02, 0.3, arrive);
  v *= mix(1.0, 1.0 - inside, near * (1.0 - e));
  v *= mix(0.62, 0.40, quiet) * uDense * smoothstep(0.4, 1.4, far) * smoothstep(0.4, 1.8, size);
  vLight = v;
  gl_Position = v < 0.004 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * here;
}`;

/** 灯りのにじみと、芯。1人に1枚。 */
export const HALO_VERTEX = `
${COMMON}
in vec2 position;
in vec3 aHome;
in vec4 aWho;
out vec2 vAt;
out float vLight;
out float vNear;
out float vQuiet;
out float vRim;
const float REACH = 1.0;
void main() {
  vec4 middle = viewMatrix * vec4(aHome, 1.0);
  float far = max(0.1, -middle.z);
  float shown = smoothstep(aWho.y - 0.3, aWho.y + 0.12, uGrow);
  // 灯った瞬間は、ふわりと明るい。
  float flash = exp(-pow((uGrow - aWho.y - 0.1) / 0.16, 2.0)) * 0.8;
  float body = 0.27 * uScale / far;
  vNear = smoothstep(17.0, 28.0, body / uView.y * 900.0);
  // 遠くでも、点として見える大きさを保つ。
  float size = max(REACH, 7.0 * far / uScale);
  float state = stateOf(aWho.x);
  vLight = state * air(far) * (shown + flash) * smoothstep(0.5, 1.6, far);
  // 縁の光は、粒が集まり終えてから。
  vRim = vNear * smoothstep(aWho.y - 0.02, aWho.y + 0.3, uGrow);
  vQuiet = aWho.z;
  vAt = position;
  gl_Position = vLight < 0.004 ? vec4(2.0, 2.0, 2.0, 1.0)
    : projectionMatrix * (middle + vec4(position * size, 0.0, 0.0));
}`;

export const HALO_FRAGMENT = `
precision highp float;
in vec2 vAt;
in float vLight;
in float vNear;
in float vQuiet;
in float vRim;
out vec4 color;
${WARM}
void main() {
  float d = length(vAt);
  if (d > 1.0) discard;
  float fade = (1.0 - d) * (1.0 - d);
  float core = exp(-d * d * 70.0) * mix(1.0, 0.0, vNear);
  float body = exp(-d * d * 13.0) * mix(1.0, 0.35, vNear);
  float mist = exp(-d * d * 3.4) * fade;
  // 寄ると、縁の粒のあいだが、橙の光で満ちる。
  float rim = exp(-pow((d - 0.275) / 0.062, 2.0)) * vRim;
  vec3 sum = vec3(1.0, 0.93, 0.74) * core * 0.95
    + vec3(1.0, 0.50, 0.13) * rim * 0.62
    + vec3(1.0, 0.56, 0.17) * body * 0.78
    + vec3(0.85, 0.30, 0.06) * mist * 0.34;
  // 亡くなった人の灯りは、消さずに、月あかりのように静かに。
  vec3 calm = vec3(0.98, 0.88, 0.76) * core * 0.62
    + vec3(0.80, 0.46, 0.22) * rim * 0.42
    + vec3(0.86, 0.56, 0.32) * body * 0.42
    + vec3(0.55, 0.30, 0.18) * mist * 0.26;
  color = vec4(mix(sum, calm, vQuiet) * vLight + grit(gl_FragCoord.xy) / 255.0 * fade, 0.0);
}`;

/** 顔写真、または頭文字の丸。寄ると、灯りの中に見えてくる。 */
export const FACE_VERTEX = `
${COMMON}
in vec2 position;
in vec3 aHome;
in vec4 aWho;
in vec4 aCell;          // 絵の中の位置（左上と大きさ）
out vec2 vAt;
out vec2 vUv;
out float vShow;
out float vLight;
out float vQuiet;
void main() {
  vec4 middle = viewMatrix * vec4(aHome, 1.0);
  float far = max(0.1, -middle.z);
  float body = 0.27 * uScale / far;
  vShow = smoothstep(17.0, 28.0, body / uView.y * 900.0) * smoothstep(aWho.y, aWho.y + 0.4, uGrow) * smoothstep(0.5, 1.2, far);
  float state = stateOf(aWho.x);
  vLight = mix(0.5, 1.0, smoothstep(0.2, 0.9, state)) * mix(1.0, 0.7, smoothstep(uSpan.x, uSpan.y, far));
  vQuiet = aWho.z;
  vAt = position;
  vUv = aCell.xy + (vec2(position.x, -position.y) * 0.5 + 0.5) * aCell.zw;
  gl_Position = vShow < 0.02 ? vec4(2.0, 2.0, 2.0, 1.0)
    : projectionMatrix * (middle + vec4(position * 0.225, 0.0, 0.0));
}`;

export const FACE_FRAGMENT = `
precision highp float;
in vec2 vAt;
in vec2 vUv;
in float vShow;
in float vLight;
in float vQuiet;
uniform sampler2D uFaces;
out vec4 color;
void main() {
  float d = length(vAt);
  float edge = fwidth(d);
  float a = smoothstep(1.0, 1.0 - edge * 1.5, d) * vShow;
  if (a < 0.02) discard;
  vec3 c = texture(uFaces, vUv).rgb;
  // 縁は、灯りの色にとける。
  c += vec3(0.95, 0.5, 0.14) * smoothstep(0.72, 1.0, d) * 0.55;
  c = mix(c, mix(vec3(dot(c, vec3(0.3, 0.6, 0.1))), c, 0.72) * 0.9, vQuiet);
  color = vec4(c * vLight, a);
}`;

/** 離婚した夫婦の印。平面の図と同じ、斜めの2本線。筋の上に、筋を切らずに重ねる。 */
export const MARK_VERTEX = `
${COMMON}
in vec2 position;
in vec3 aHome;
in vec4 aWho;           // 筋の番号、世代
out vec2 vAt;
out float vLight;
uniform float uSpacing;
void main() {
  vec4 middle = viewMatrix * vec4(aHome, 1.0);
  float far = max(0.1, -middle.z);
  float unit = uScale / far;
  // 遠くでも読めるように、小さくなりすぎない。ただし、となりの灯りには重ねない。
  float half_ = min(max(0.19 * unit, 12.0 * uView.y / 900.0), 0.24 * uSpacing * unit);
  // 筋の明るさにかかわらず、遠くからでも読める。ほかの人を選んでいるあいだだけ、控える。
  vLight = mix(0.2, 1.1, smoothstep(0.12, 0.45, stateOf(aWho.x))) * mix(1.0, 0.6, smoothstep(uSpan.x, uSpan.y, far)) * smoothstep(aWho.y + 0.1, aWho.y + 0.5, uGrow)
    * smoothstep(1.5, 5.0, half_) * smoothstep(0.5, 1.4, far);
  vAt = position;
  gl_Position = vLight < 0.01 ? vec4(2.0, 2.0, 2.0, 1.0)
    : projectionMatrix * (middle + vec4(position * half_ / unit, 0.06, 0.0));
}`;

export const MARK_FRAGMENT = `
precision highp float;
in vec2 vAt;
in float vLight;
out vec4 color;
float stroke(vec2 p, float x) {
  // 右上がりの線。端は丸い。
  vec2 a = vec2(x - 0.20, -0.66), b = vec2(x + 0.20, 0.66);
  vec2 along = b - a;
  float t = clamp(dot(p - a, along) / dot(along, along), 0.0, 1.0);
  return length(p - a - along * t);
}
void main() {
  float d = min(stroke(vAt, -0.21), stroke(vAt, 0.21));
  float core = smoothstep(0.135, 0.05, d);
  float glow = exp(-d * d * 28.0) * 0.5;
  // まわりを少し沈めて、明るい筋の上でも、2本線が読めるように。
  float shade = exp(-d * d * 22.0) * 0.55 * min(1.0, vLight);
  vec3 sum = vec3(1.0, 0.95, 0.80) * core + vec3(1.0, 0.62, 0.24) * glow * (1.0 - core);
  float a = max(shade, core * min(1.0, vLight));
  if (a < 0.01) discard;
  color = vec4(sum * min(1.15, vLight), a);
}`;

/** 段の霞。水面のような、ごく淡い輪。 */
export const MIST_VERTEX = `
${COMMON}
in vec3 position;       // 向き、内と外（-1〜1）、段の番号
in vec4 aRing;          // 高さ、半径、世代、席の数
out float vSide;
out float vTurn;
out float vLight;
void main() {
  float r = max(0.0, aRing.y + position.y * 0.62);
  vec4 here = viewMatrix * vec4(sin(position.x) * r, aRing.x, cos(position.x) * r, 1.0);
  vSide = position.y;
  vTurn = position.x;
  vLight = air(-here.z) * smoothstep(aRing.z - 0.1, aRing.z + 0.6, uGrow);
  gl_Position = projectionMatrix * here;
}`;

export const MIST_FRAGMENT = `
precision highp float;
in float vSide;
in float vTurn;
in float vLight;
uniform float uTime;
uniform float uFlow;
uniform float uHush;
out vec4 color;
${WARM}
void main() {
  float drift = 0.72 + 0.28 * sin(vTurn * 3.0 + uTime * 0.12 * uFlow) * sin(vTurn * 5.0 - uTime * 0.07 * uFlow);
  float soft = exp(-vSide * vSide * 5.0) * (1.0 - vSide * vSide);
  float line = exp(-vSide * vSide * 900.0);
  vec3 sum = vec3(0.42, 0.24, 0.15) * soft * 0.20 * drift + vec3(0.9, 0.55, 0.25) * line * 0.20;
  color = vec4(sum * vLight * uHush + grit(gl_FragCoord.xy) / 255.0 * soft, 0.0);
}`;

/** 夜の空間の、ごく淡い粒と、ピントの外れた大きな玉。 */
export const DUST_VERTEX = `
${COMMON}
in vec3 position;
in vec4 aSeed;          // 大きさ、明るさ、乱数、ぼけた玉なら1
out float vLight;
out float vSoft;
void main() {
  vec3 p = position;
  float t = uTime * uFlow;
  p += vec3(sin(t * 0.07 + aSeed.z * 40.0), sin(t * 0.05 + aSeed.z * 70.0), cos(t * 0.06 + aSeed.z * 90.0)) * aSeed.x * 6.0;
  vec4 here = viewMatrix * vec4(p, 1.0);
  float far = max(0.1, -here.z);
  float size = aSeed.x * uScale / far;
  gl_PointSize = clamp(size, 1.4, aSeed.w > 0.5 ? 120.0 : 14.0);
  vSoft = aSeed.w;
  float twinkle = 0.78 + 0.22 * sin(uTime * uFlow * (0.4 + aSeed.z) + aSeed.z * 60.0);
  vLight = aSeed.y * twinkle * smoothstep(0.6, 3.0, far) * mix(1.0, smoothstep(0.2, 1.4, size), 1.0 - aSeed.w);
  gl_Position = projectionMatrix * here;
}`;

export const DUST_FRAGMENT = `
precision highp float;
in float vLight;
in float vSoft;
out vec4 color;
${WARM}
void main() {
  float d = length(gl_PointCoord - 0.5) * 2.0;
  if (d > 1.0) discard;
  float spark = exp(-d * d * 6.0) * (1.0 - d);
  float ball = smoothstep(1.0, 0.45, d) * (0.75 + 0.25 * d);
  vec3 tone = mix(mix(vec3(1.0, 0.82, 0.58), vec3(0.8, 0.45, 0.2), d), vec3(0.95, 0.46, 0.14), vSoft);
  color = vec4(tone * mix(spark, ball, vSoft) * vLight + grit(gl_FragCoord.xy) / 255.0 * vSoft * ball, 0.0);
}`;

/** 深い夜。上は藍がかり、一族のうしろに、暖かい霞がにじむ。 */
export const NIGHT_VERTEX = `
precision highp float;
in vec2 position;
out vec2 vAt;
void main() {
  vAt = position;
  gl_Position = vec4(position, 1.0, 1.0);
}`;

export const NIGHT_FRAGMENT = `
precision highp float;
in vec2 vAt;
uniform vec4 uHeart;    // 一族の中心の、画面での位置と、広がり
uniform float uYaw;
uniform float uPitch;
uniform float uHaze;
out vec4 color;
${WARM}
float wave(vec2 p) {
  return sin(p.x * 1.7 + 0.6 * sin(p.y * 2.3 + p.x)) * sin(p.y * 1.9 + 0.8 * sin(p.x * 1.3));
}
void main() {
  // 夜の地の色は、扉（lattice-gl.ts の NIGHT）と同じ。
  vec3 sum = vec3(8.0, 6.0, 7.0) / 255.0;
  vec2 q = (vAt - uHeart.xy) / uHeart.zw;
  float near = exp(-dot(q, q) * 0.9);
  vec2 sky = vec2(vAt.x * 1.5 + uYaw * 2.0, vAt.y - uPitch * 2.0);
  float cloud = 0.5 + 0.5 * wave(sky * 1.3 + wave(sky * 0.6 + 3.0));
  sum += vec3(0.070, 0.034, 0.020) * near * (0.65 + 0.6 * cloud * uHaze);
  sum += vec3(0.010, 0.014, 0.034) * (0.35 + 0.65 * cloud) * smoothstep(-0.9, 1.0, vAt.y - uPitch) * uHaze;
  color = vec4(max(vec3(0.0), sum + grit(gl_FragCoord.xy) / 255.0), 1.0);
}`;

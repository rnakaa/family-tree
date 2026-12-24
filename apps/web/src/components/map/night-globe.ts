import type {
  CustomLayerInterface,
  CustomRenderMethodInput,
  Map as MapLibreMap,
} from 'maplibre-gl';
import type { LngLat } from './geo';
import worldUrl from './night-world.webp?url';

/**
 * 灯りの地球。陸を埋める点・海岸と国境の点の列・にじみ・球の縁の青を、GPU が画素ごとに計算する。
 *
 * もとにするのは、前もって焼いておいた世界の絵1枚（scripts/bake-night-map.ts）。点をひとつずつ
 * 地図の部品に渡さないので、いくら細かく並べても、開くときの下ごしらえも毎コマの手間も増えない。
 * 寄ると、点の大きさが倍になったところで、半分の間隔の点に入れ替わる。
 */

/** 読み込んで広げた世界の絵。ids は CPU 側で「ここはどの国か」を調べるために持つ。 */
export interface NightWorld {
  image: ImageBitmap;
  ids: Uint8Array;
  width: number;
  height: number;
}

let cache: Promise<NightWorld> | null = null;

/** 世界の絵を読む。1回だけ取りに行く（地図を開く前に、手のあいたときに呼んでおける）。 */
export function loadNightWorld(): Promise<NightWorld> {
  cache ??= fetch(worldUrl)
    .then((response) => {
      if (!response.ok) throw new Error(`night-world ${response.status}`);
      return response.blob();
    })
    .then((blob) =>
      // 国の番号が色の補正でずれないよう、画素の値をそのまま受け取る。
      createImageBitmap(blob, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }),
    )
    .then((image) => {
      const { width, height } = image;
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      const ids = new Uint8Array(width * height);
      if (ctx) {
        ctx.drawImage(image, 0, 0);
        const { data } = ctx.getImageData(0, 0, width, height);
        for (let i = 0; i < ids.length; i++) ids[i] = data[i * 4]!;
      }
      return { image, ids, width, height };
    });
  cache.catch(() => {
    cache = null;
  });
  return cache;
}

/** その場所の国の番号。海辺の町が海に落ちないよう、すぐ近くの陸も見る。海の上なら 0。 */
export function countryAt({ ids, width, height }: NightWorld, [lng, lat]: LngLat): number {
  const cx = Math.floor(((lng + 180) / 360) * width);
  const cy = Math.floor(((90 - lat) / 180) * height);
  for (let r = 0; r <= 3; r++)
    for (let y = -r; y <= r; y++)
      for (let x = -r; x <= r; x++) {
        if (Math.max(Math.abs(x), Math.abs(y)) !== r) continue;
        const row = Math.min(height - 1, Math.max(0, cy + y));
        const id = ids[row * width + ((((cx + x) % width) + width) % width)];
        if (id) return id;
      }
  return 0;
}

const FRAGMENT = `#version 300 es
precision highp float;
in vec2 merc;
uniform sampler2D world;    // 国の番号・海岸までの距離・国境までの距離
uniform sampler2D glows;    // 国ごとの明るさ
uniform vec3 eye;           // カメラの場所（地球の半径を1とする）
uniform vec3 home;          // 家族のいちばん多い土地の向き
uniform vec2 screen;
uniform float globe;        // 1 = 球、0 = 平面
uniform float front;        // 灯りが広がった先頭（home からの角度、度）
uniform float level;        // 点の間隔（度）
uniform float finer;        // 半分の間隔の点へ入れ替わる度合い
uniform float spread;       // 1度あたりの画素数
uniform float fade;
out vec4 color;

const float PI = 3.14159265;
const float REACH = 2.0;

float hash(vec2 p) {
  p = fract(p * vec2(0.1031, 0.1137));
  p += dot(p, p.yx + 33.33);
  return fract((p.x + p.y) * p.x * 17.17);
}
vec3 unit(float lng, float lat) {
  float a = radians(lng), b = radians(lat);
  return vec3(cos(b) * cos(a), cos(b) * sin(a), sin(b));
}
/** 海岸・国境までの距離（度）。 */
vec2 edges(vec2 uv) {
  vec2 d = textureLod(world, uv, 0.0).gb;
  return d * d * REACH;
}
/** 陸の明るさのむら。大きな雲のように、赤い光の濃いところと暗いところを作る。 */
float mottle(vec3 p) {
  float n = sin(p.x * 5.1 + 2.0 * sin(p.y * 3.7 + 1.0)) + sin(p.y * 6.3 + 1.7 * sin(p.z * 4.9))
    + sin(p.z * 7.7 + 1.9 * sin(p.x * 4.1 + 2.0));
  float fine = sin(p.x * 12.0 + 1.6 * sin(p.y * 7.0)) * sin(p.y * 13.0 + 1.6 * sin(p.z * 8.0));
  return clamp(0.42 + n * 0.17 + fine * 0.16, 0.0, 1.0);
}
/** 灯りが届いたか（0〜1）と、いま届いた瞬間の明るさ。 */
vec2 arrived(vec3 p, float jitter) {
  float angle = degrees(acos(clamp(dot(p, home), -1.0, 1.0)));
  float since = front - angle - jitter;
  return vec2(smoothstep(0.0, 14.0, since), exp(-pow((since - 6.0) / 6.0, 2.0)) * step(0.0, since));
}

/** 間隔 s の、互い違いに並ぶ点。 */
vec3 dots(float lng, float lat, float s, float texel) {
  float tall = s * 0.866;
  float row = floor(lat / tall);
  float latc = (row + 0.5) * tall;
  float squeeze = max(0.02, cos(radians(latc)));
  float count = max(6.0, floor(360.0 * squeeze / s));
  float wide = 360.0 / count;
  float shift = 0.5 * mod(row, 2.0);
  float column = floor(lng / wide - shift);
  float lngc = (column + 0.5 + shift) * wide;
  float away = length(vec2((lng - lngc) * squeeze, lat - latc)) / s;
  vec2 uv = vec2(lngc / 360.0 + 0.5, (90.0 - latc) / 180.0);
  ivec2 size = textureSize(world, 0);
  ivec2 at = ivec2(int(mod(floor(uv.x * float(size.x)), float(size.x))),
                   clamp(int(uv.y * float(size.y)), 0, size.y - 1));
  int id = int(texelFetch(world, at, 0).r * 255.0 + 0.5);
  vec2 d = edges(uv);
  vec3 p = unit(lngc, latc);
  float h = hash(vec2(column + 700.0, row + 900.0));
  vec2 lit = arrived(p, h * 9.0);
  float glow = id > 0 ? texelFetch(glows, ivec2(id, 0), 0).r : 0.0;
  float cloud = mottle(p);

  // 海岸と国境。引いて見るときは main() の細い線にまかせ、寄るにつれて点の列にする。
  float close = smoothstep(9.0, 22.0, spread);
  float coast = (1.0 - smoothstep(s * 0.26, s * 0.54, d.x)) * mix(0.30, 1.0, close);
  float border = (1.0 - smoothstep(s * 0.24, s * 0.50, d.y)) * mix(0.15, 0.62, close);
  float line = max(coast, border);
  float inland = id > 0 ? 1.0 : 0.0;
  // 街あかり。陸と、海辺の沖にまばらに散る。
  float town = step(id > 0 ? 0.984 : 0.955, h) * (id > 0 ? 1.0 : 1.0 - smoothstep(0.5, 1.7, d.x)) * 0.75;

  float body = inland * (0.24 + 1.05 * cloud * cloud + 0.30 * cloud + glow * 0.95);
  vec3 tone = mix(vec3(0.92, 0.33, 0.09), vec3(1.0, 0.70, 0.27), clamp(glow * 0.9 + lit.y * 0.5, 0.0, 1.0));
  vec3 made = tone * body;
  made = mix(made, vec3(1.0, 0.64, 0.24) * (0.80 + 0.35 * h), line);
  made += vec3(1.0, 0.80, 0.52) * town * (1.0 - line);
  made *= lit.x * (1.0 + lit.y * 1.1);

  float radius = mix(0.31, 0.40, max(line, town));
  float soft = clamp(texel / s, 0.02, 1.0);
  float dot_ = 1.0 - smoothstep(radius - soft * 0.6, radius + soft * 0.6, away);
  // 縁の近くなど、点が画素より細かくなるところは、ならした明るさにする（ちらつき・縞を防ぐ）。
  dot_ = mix(dot_, 3.63 * radius * radius, smoothstep(0.34, 0.62, soft));
  return made * dot_;
}

void main() {
  if (globe < 0.5 && (merc.y < 0.0 || merc.y > 1.0)) discard;
  float lng = merc.x * 360.0 - 180.0;
  float lat = degrees(atan(sinh(PI * (1.0 - 2.0 * merc.y))));
  vec3 p = unit(lng, lat);
  vec2 uv = vec2(merc.x, (90.0 - lat) / 180.0);
  float texel = degrees(length(fwidth(p))) * 0.75;

  ivec2 size = textureSize(world, 0);
  ivec2 at = ivec2(int(mod(floor(uv.x * float(size.x)), float(size.x))),
                   clamp(int(uv.y * float(size.y)), 0, size.y - 1));
  int id = int(texelFetch(world, at, 0).r * 255.0 + 0.5);
  float glow = id > 0 ? texelFetch(glows, ivec2(id, 0), 0).r : 0.0;
  vec2 d = edges(uv);
  vec2 lit = arrived(p, 0.0);
  float cloud = mottle(p);

  // 陸の下地。赤茶の光が、むらになって満ちている。
  float land = id > 0 ? 1.0 : 0.0;
  vec3 ground = vec3(0.150, 0.036, 0.014) * (0.16 + 1.35 * cloud * cloud) + vec3(0.40, 0.15, 0.025) * glow;
  vec3 sum = vec3(0.010, 0.010, 0.016);
  sum += ground * land * lit.x * (1.0 + 0.8 * lit.y);
  // 海岸線のにじみ。海へも少しもれる。
  float reach = 9.0 / spread;
  sum += vec3(0.62, 0.20, 0.035) * lit.x * (exp(-d.x / reach * 1.6) * 0.42 + exp(-d.y / reach * 2.2) * 0.16 * land);
  sum += vec3(0.42, 0.12, 0.02) * lit.x * exp(-d.x / reach * 0.5) * (1.0 - smoothstep(0.6, 1.9, d.x)) * 0.15;

  vec3 lamps = dots(lng, lat, level, texel);
  if (finer > 0.0) lamps = mix(lamps, dots(lng, lat, level * 0.5, texel), finer);

  // 引いて見るときの海岸と国境は、点の並びより細い線にする。
  float thin = 1.0 - smoothstep(9.0, 22.0, spread);
  float stroke = max(0.75 * texel, 0.06);
  float shore = max(1.0 - smoothstep(stroke * 0.5, stroke * 1.7, d.x),
                    0.45 * (1.0 - smoothstep(stroke * 0.5, stroke * 1.5, d.y)));
  lamps = max(lamps, vec3(1.0, 0.60, 0.24) * shore * thin * lit.x * (1.0 + 0.6 * lit.y));

  // 球の縁へ向かって、大気の青が満ちる。左下は明け方の薄紫。
  vec3 view = normalize(eye - p);
  float facing = clamp(dot(p, view), 0.0, 1.0);
  float rim = globe * pow(1.0 - facing, 2.1);
  vec2 q = gl_FragCoord.xy / screen;
  float dawn = smoothstep(0.62, 0.05, q.x) * smoothstep(0.95, 0.15, q.y);
  vec3 air = mix(vec3(0.030, 0.150, 0.600), vec3(0.50, 0.42, 0.72), dawn * 0.72);
  sum = mix(sum, sum * 0.45 + air * 0.92, clamp(rim * 1.25, 0.0, 1.0));
  lamps = mix(lamps, dot(lamps, vec3(0.5)) * vec3(0.92, 0.66, 0.78), clamp(rim * 1.5, 0.0, 0.85));
  sum += lamps;

  float grain = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5;
  color = vec4(min(sum + grain / 255.0, 1.0), 1.0) * fade;
}`;

const COLUMNS = 180;
const ROWS = 132;

function compile(gl: WebGL2RenderingContext, vertex: string): WebGLProgram {
  const program = gl.createProgram();
  for (const [type, source] of [
    [gl.VERTEX_SHADER, vertex],
    [gl.FRAGMENT_SHADER, FRAGMENT],
  ] as const) {
    const shader = gl.createShader(type);
    if (!shader) throw new Error('shader');
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.bindAttribLocation(program, 0, 'at');
  gl.linkProgram(program);
  return program;
}

/** 点の間隔は、画面の上でおよそこの画素数（CSS）を保つ。 */
const FINEST = 3.6;

/** これより長くかかるコマが続いたら、描く細かさを下げる（ミリ秒）。 */
const TOO_SLOW = 90;
/** 描く細かさの下限（CSS の1画素あたり）。 */
const COARSEST = 0.4;
/** この端末で落ち着いた細かさ。地図を開き直したときは、ここから始める。 */
let learned = Number.POSITIVE_INFINITY;

/** 描く細かさの、はじめの値。 */
export function startingRatio(): number {
  return Math.min(learned, window.devicePixelRatio || 1);
}

/** 遅かったときの、次の細かさ。画素の数がかかる時間に比べて減るようにし、一度に下げすぎない。 */
export function coarser(ratio: number, took: number): number {
  return Math.max(COARSEST, ratio * Math.max(0.4, Math.min(0.75, Math.sqrt(45 / took))));
}

export class NightGlobe implements CustomLayerInterface {
  readonly id = 'night';
  readonly type = 'custom' as const;
  readonly renderingMode = '2d' as const;
  /** 灯りが広がった先頭（度）。180 をこえると、全部が灯っている。 */
  front = -20;
  eye: [number, number, number] = [3, 0, 0];
  private gl: WebGL2RenderingContext | null = null;
  private map: MapLibreMap | null = null;
  private programs = new Map<
    string,
    { program: WebGLProgram; at: Map<string, WebGLUniformLocation | null> }
  >();
  private mesh: WebGLVertexArrayObject | null = null;
  private texture: WebGLTexture | null = null;
  private glowTexture: WebGLTexture | null = null;
  private glows = new Uint8Array(256);
  private changed = true;
  private origin: [number, number, number] = [0, 0, 1];

  /** GPU がまだ描き終えていないコマの印と、頼んだ時刻。 */
  private fence: WebGLSync | null = null;
  private sentAt = 0;
  private measured = 0;
  private slow = 0;

  constructor(private world: NightWorld) {}

  /**
   * 前のコマを、GPU がまだ描いているか。描いているあいだに次を頼むと、頼んだ仕事がたまり、
   * 画面全体が何秒も固まる（GPU の弱い端末）。回すのも広げるのも、これが済んでからにする。
   * ついでにかかった時間を測り、遅いコマが続いたら細かさを下げる。
   */
  busy(): boolean {
    const { gl, fence, map } = this;
    if (!gl || !fence || !map) return false;
    if (gl.getSyncParameter(fence, gl.SYNC_STATUS) !== gl.SIGNALED) return true;
    gl.deleteSync(fence);
    this.fence = null;
    const took = performance.now() - this.sentAt;
    // 1コマ目は、下ごしらえの時間が混ざるので数えない。
    if (this.measured++ === 0) return false;
    this.slow = took > TOO_SLOW ? this.slow + (took > 400 ? 2 : 1) : 0;
    const ratio = map.getPixelRatio();
    if (this.slow >= 3 && ratio > COARSEST) {
      this.slow = 0;
      learned = coarser(ratio, took);
      map.setPixelRatio(learned);
    }
    return false;
  }

  setHome([lng, lat]: LngLat) {
    const a = (lng * Math.PI) / 180;
    const b = (lat * Math.PI) / 180;
    this.origin = [Math.cos(b) * Math.cos(a), Math.cos(b) * Math.sin(a), Math.sin(b)];
  }

  /** 国の明るさ（0〜1）。 */
  setGlow(country: number, value: number) {
    this.glows[country] = Math.round(Math.min(1, value) * 255);
    this.changed = true;
  }

  clearGlows() {
    this.glows.fill(0);
    this.changed = true;
  }

  onAdd(map: MapLibreMap, context: WebGLRenderingContext | WebGL2RenderingContext) {
    const gl = context as WebGL2RenderingContext;
    this.gl = gl;
    this.map = map;
    // 緯度・経度の網。ふちまで丸く見える細かさがあればよい（点の位置は画素ごとに計算する）。
    const points = new Float32Array((COLUMNS + 1) * (ROWS + 1) * 2);
    for (let j = 0, k = 0; j <= ROWS; j++) {
      const lat = 89.95 - (j / ROWS) * 179.9;
      const y = 0.5 - Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)) / (2 * Math.PI);
      for (let i = 0; i <= COLUMNS; i++) {
        points[k++] = i / COLUMNS;
        points[k++] = y;
      }
    }
    const faces = new Uint16Array(COLUMNS * ROWS * 6);
    for (let j = 0, k = 0; j < ROWS; j++)
      for (let i = 0; i < COLUMNS; i++) {
        const a = j * (COLUMNS + 1) + i;
        const b = a + COLUMNS + 1;
        faces.set([a, b, a + 1, a + 1, b, b + 1], k);
        k += 6;
      }
    this.mesh = gl.createVertexArray();
    gl.bindVertexArray(this.mesh);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, points, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, faces, gl.STATIC_DRAW);
    gl.bindVertexArray(null);

    const texture = (filter: number, wrap: number) => {
      const made = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, made);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      return made;
    };
    gl.activeTexture(gl.TEXTURE0);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    this.texture = texture(gl.LINEAR, gl.REPEAT);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, this.world.image);
    this.glowTexture = texture(gl.NEAREST, gl.CLAMP_TO_EDGE);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, 256, 1, 0, gl.RED, gl.UNSIGNED_BYTE, this.glows);
    gl.bindTexture(gl.TEXTURE_2D, null);
  }

  onRemove(_map: MapLibreMap, context: WebGLRenderingContext | WebGL2RenderingContext) {
    const gl = context as WebGL2RenderingContext;
    for (const { program } of this.programs.values()) gl.deleteProgram(program);
    this.programs.clear();
    gl.deleteTexture(this.texture);
    gl.deleteTexture(this.glowTexture);
    gl.deleteVertexArray(this.mesh);
    if (this.fence) gl.deleteSync(this.fence);
    this.fence = null;
    this.gl = null;
  }

  render(_context: WebGLRenderingContext | WebGL2RenderingContext, input: CustomRenderMethodInput) {
    const { gl, map } = this;
    if (!gl || !map) return;
    const zoom = map.getZoom();
    const fade = Math.min(1, Math.max(0, (7.5 - zoom) / 2.5));
    if (fade === 0) return;
    const { shaderData, defaultProjectionData: projection } = input;
    let made = this.programs.get(shaderData.variantName);
    if (!made) {
      const program = compile(
        gl,
        `#version 300 es
${shaderData.vertexShaderPrelude}
${shaderData.define}
in vec2 at;
out vec2 merc;
void main() { merc = at; gl_Position = projectTile(at); }`,
      );
      made = { program, at: new Map() };
      this.programs.set(shaderData.variantName, made);
    }
    const { program, at } = made;
    const where = (name: string) => {
      let found = at.get(name);
      if (found === undefined) {
        found = gl.getUniformLocation(program, name);
        at.set(name, found);
      }
      return found;
    };
    // biome-ignore lint/correctness/useHookAtTopLevel: WebGL の関数で、React のフックではない
    gl.useProgram(program);
    gl.uniformMatrix4fv(where('u_projection_matrix'), false, projection.mainMatrix);
    gl.uniformMatrix4fv(where('u_projection_fallback_matrix'), false, projection.fallbackMatrix);
    gl.uniform4f(where('u_projection_tile_mercator_coords'), ...projection.tileMercatorCoords);
    gl.uniform4f(where('u_projection_clipping_plane'), ...projection.clippingPlane);
    gl.uniform1f(where('u_projection_transition'), projection.projectionTransition);

    const lat = (map.getCenter().lat * Math.PI) / 180;
    const spread = (512 * 2 ** zoom) / 360 / Math.cos(lat);
    // 点の間隔は2倍きざみ。次の細かさへは、終わりの3割で入れ替える。
    const step = Math.log2(FINEST / spread);
    const level = Math.ceil(step);
    const near = 1 - (level - step);
    const globe = shaderData.variantName.includes('globe') ? projection.projectionTransition : 0;
    gl.uniform1f(where('level'), 2 ** level);
    gl.uniform1f(where('finer'), Math.min(1, Math.max(0, (0.3 - near) / 0.3)));
    gl.uniform1f(where('spread'), spread);
    gl.uniform1f(where('front'), this.front);
    gl.uniform1f(where('fade'), fade);
    gl.uniform1f(where('globe'), globe);
    gl.uniform3f(where('eye'), ...this.eye);
    gl.uniform3f(where('home'), ...this.origin);
    gl.uniform2f(where('screen'), gl.drawingBufferWidth, gl.drawingBufferHeight);
    gl.uniform1i(where('world'), 0);
    gl.uniform1i(where('glows'), 1);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.glowTexture);
    if (this.changed) {
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 256, 1, gl.RED, gl.UNSIGNED_BYTE, this.glows);
      this.changed = false;
    }
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.STENCIL_TEST);
    gl.disable(gl.CULL_FACE);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.bindVertexArray(this.mesh);
    gl.drawElements(gl.TRIANGLES, COLUMNS * ROWS * 6, gl.UNSIGNED_SHORT, 0);
    gl.bindVertexArray(null);
    if (!this.fence) {
      this.fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      this.sentAt = performance.now();
    }
  }
}

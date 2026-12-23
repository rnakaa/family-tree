/** 格子の明るさを1枚の絵にする WebGL2 の描画。重い計算は画素側にまかせ、CPU では明るさの表だけを作る。 */

import type { Sparks } from './lattice';

const LATTICE_VERTEX = `#version 300 es
in vec2 corner;
void main() { gl_Position = vec4(corner, 0.0, 1.0); }`;

const LATTICE_FRAGMENT = `#version 300 es
precision highp float;
uniform sampler2D light;
uniform vec2 size;      // 画面の大きさ（画素）
uniform vec2 grid;      // 格子の目の数
uniform float cell;     // 目の大きさ（画素）
uniform float level;
uniform vec3 lens;      // 寄る中心（画素）と、寄り具合
out vec4 color;

void main() {
  vec2 pixel = vec2(gl_FragCoord.x, size.y - gl_FragCoord.y);
  vec2 uv = (lens.xy + (pixel - lens.xy) / lens.z) / cell / grid;
  // 粒と粒のあいだは、濃いだいだい色の光で満ちている。外へは1目ぶんだけ、赤茶にもれる。
  float here = textureLod(light, uv, 0.0).r * 2.0;
  float near = textureLod(light, uv, 1.6).r * 2.0;
  float wide = textureLod(light, uv, 3.2).r * 2.0;
  float far = textureLod(light, uv, 5.0).r * 2.0;
  vec3 sum = vec3(0.55, 0.285, 0.05) * smoothstep(0.10, 0.95, here) * (0.55 + 0.45 * smoothstep(0.1, 0.7, near));
  sum += vec3(0.50, 0.15, 0.02) * min(near, 1.0) * 0.42;
  sum += vec3(0.75, 0.22, 0.03) * min(wide, 1.0) * 0.17 + vec3(0.8, 0.2, 0.03) * far * 0.10;

  // ほぼ真っ黒の夜。下のほうだけ、街あかりのようにわずかに暖かい。
  vec2 p = gl_FragCoord.xy / size;
  vec3 night = mix(vec3(0.034, 0.021, 0.015), vec3(0.014, 0.011, 0.012), smoothstep(0.0, 0.5, p.y));
  float grain = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5;
  color = vec4(night + sum * level + grain / 255.0, 1.0);
}`;

const SPARK_VERTEX = `#version 300 es
in vec3 spark;          // 横の位置（目）、段、明るさ
uniform sampler2D light;
uniform vec2 size;
uniform vec2 grid;
uniform float cell;
uniform vec3 lens;
out float v;
out float dense;
void main() {
  vec2 at = spark.xy + 0.5;
  vec2 pixel = lens.xy + (at * cell - lens.xy) * lens.z;
  gl_Position = vec4(pixel.x / size.x * 2.0 - 1.0, 1.0 - pixel.y / size.y * 2.0, 0.0, 1.0);
  gl_PointSize = max(2.0, cell * lens.z * 1.15);
  v = spark.z;
  dense = smoothstep(0.10, 0.42, textureLod(light, at / grid, 1.6).r * 2.0);
}`;

const SPARK_FRAGMENT = `#version 300 es
precision mediump float;
in float v;
in float dense;
uniform float level;
out vec4 color;
void main() {
  float d = length(gl_PointCoord - 0.5) * 2.0;
  if (d > 1.0) discard;
  float core = smoothstep(0.74, 0.36, d);
  // はぐれた粒はくすんだ灰桃、集まるほど黄色い金になる。
  vec3 lone = vec3(0.60, 0.44, 0.40);
  vec3 gold = vec3(0.90, 0.80, 0.46);
  color = vec4((mix(lone, gold, dense) * core + vec3(0.30, 0.12, 0.03) * (1.0 - d) * 0.5) * min(v, 1.6) * level, 0.0);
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

export interface LatticeRenderer {
  /** 画面の部品（GPU）が使えず、計算だけで描いている。動かすと操作が重くなる。 */
  slow: boolean;
  /** flies は1つにつき [x, y, 直径, 明るさ, ぼけ]。座標は画素。 */
  draw: (frame: {
    light: Float32Array;
    cols: number;
    rows: number;
    cell: number;
    level: number;
    /** 寄る中心（画素）と、寄り具合（1で等倍）。 */
    lens: [number, number, number];
    sparks: Sparks;
    flies: Float32Array;
  }) => void;
}

/** WebGL2 が使えない端末では例外を投げる（呼ぶ側で、いままでの絵に戻す）。 */
export function createLatticeRenderer(canvas: HTMLCanvasElement): LatticeRenderer {
  const options: WebGLContextAttributes = {
    alpha: false,
    antialias: false,
    depth: false,
    powerPreference: 'low-power',
  };
  const fast = canvas.getContext('webgl2', { ...options, failIfMajorPerformanceCaveat: true });
  const gl = fast ?? canvas.getContext('webgl2', options);
  if (!gl) throw new Error('webgl2');

  const lattice = program(gl, LATTICE_VERTEX, LATTICE_FRAGMENT);
  const spark = program(gl, SPARK_VERTEX, SPARK_FRAGMENT);
  const fly = program(gl, FLY_VERTEX, FLY_FRAGMENT);
  const uniform = (target: WebGLProgram, name: string) => gl.getUniformLocation(target, name);
  const at = {
    size: uniform(lattice, 'size'),
    grid: uniform(lattice, 'grid'),
    cell: uniform(lattice, 'cell'),
    level: uniform(lattice, 'level'),
    lens: uniform(lattice, 'lens'),
    sparkSize: uniform(spark, 'size'),
    sparkGrid: uniform(spark, 'grid'),
    sparkCell: uniform(spark, 'cell'),
    sparkLevel: uniform(spark, 'level'),
    sparkLens: uniform(spark, 'lens'),
    flySize: uniform(fly, 'size'),
  };

  const corners = gl.createVertexArray();
  gl.bindVertexArray(corners);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const corner = gl.getAttribLocation(lattice, 'corner');
  gl.enableVertexAttribArray(corner);
  gl.vertexAttribPointer(corner, 2, gl.FLOAT, false, 0, 0);

  const cluster = gl.createVertexArray();
  const clusterBuffer = gl.createBuffer();
  gl.bindVertexArray(cluster);
  gl.bindBuffer(gl.ARRAY_BUFFER, clusterBuffer);
  const sparkAt = gl.getAttribLocation(spark, 'spark');
  gl.enableVertexAttribArray(sparkAt);
  gl.vertexAttribPointer(sparkAt, 3, gl.FLOAT, false, 0, 0);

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

  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  gl.blendFunc(gl.ONE, gl.ONE);
  let bytes = new Uint8Array(0);

  return {
    slow: !fast,
    draw({ light, cols, rows, cell, level, lens, sparks, flies }) {
      if (bytes.length !== light.length) bytes = new Uint8Array(light.length);
      // 0〜2 の明るさを1バイトに詰める。
      for (let i = 0; i < light.length; i++) bytes[i] = Math.min(255, light[i]! * 127.5);
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.disable(gl.BLEND);
      // biome-ignore lint/correctness/useHookAtTopLevel: WebGL の関数で、React のフックではない
      gl.useProgram(lattice);
      gl.bindVertexArray(corners);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, cols, rows, 0, gl.RED, gl.UNSIGNED_BYTE, bytes);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.uniform2f(at.size, canvas.width, canvas.height);
      gl.uniform2f(at.grid, cols, rows);
      gl.uniform1f(at.cell, cell);
      gl.uniform1f(at.level, level);
      gl.uniform3f(at.lens, ...lens);
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      gl.enable(gl.BLEND);
      if (sparks.count > 0) {
        // biome-ignore lint/correctness/useHookAtTopLevel: WebGL の関数で、React のフックではない
        gl.useProgram(spark);
        gl.bindVertexArray(cluster);
        gl.bindBuffer(gl.ARRAY_BUFFER, clusterBuffer);
        gl.bufferData(gl.ARRAY_BUFFER, sparks.data.subarray(0, sparks.count * 3), gl.DYNAMIC_DRAW);
        gl.uniform2f(at.sparkSize, canvas.width, canvas.height);
        gl.uniform2f(at.sparkGrid, cols, rows);
        gl.uniform1f(at.sparkCell, cell);
        gl.uniform1f(at.sparkLevel, level);
        gl.uniform3f(at.sparkLens, ...lens);
        gl.drawArrays(gl.POINTS, 0, sparks.count);
      }

      // biome-ignore lint/correctness/useHookAtTopLevel: WebGL の関数で、React のフックではない
      gl.useProgram(fly);
      gl.bindVertexArray(swarm);
      gl.bindBuffer(gl.ARRAY_BUFFER, swarmBuffer);
      gl.bufferData(gl.ARRAY_BUFFER, flies, gl.DYNAMIC_DRAW);
      gl.uniform2f(at.flySize, canvas.width, canvas.height);
      gl.drawArrays(gl.POINTS, 0, flies.length / 5);
    },
  };
}

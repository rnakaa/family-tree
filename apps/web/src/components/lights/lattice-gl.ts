/** 格子の明るさを1枚の絵にする WebGL2 の描画。重い計算は画素側にまかせ、CPU では明るさの表だけを作る。 */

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
out vec4 color;

vec3 ramp(float v) {
  vec3 ember = vec3(0.62, 0.17, 0.02);
  vec3 amber = vec3(1.0, 0.56, 0.13);
  vec3 pale = vec3(1.0, 0.87, 0.55);
  vec3 c = mix(ember, amber, smoothstep(0.08, 0.6, v));
  return mix(c, pale, smoothstep(0.75, 1.5, v));
}

void main() {
  vec2 pixel = vec2(gl_FragCoord.x, size.y - gl_FragCoord.y);
  vec2 g = pixel / cell;
  vec2 base = floor(g);
  vec3 sum = vec3(0.0);
  for (int j = -1; j <= 1; j++)
    for (int i = -1; i <= 1; i++) {
      vec2 at = base + vec2(float(i), float(j));
      if (any(lessThan(at, vec2(0.0))) || any(greaterThanEqual(at, grid))) continue;
      float v = texelFetch(light, ivec2(at), 0).r * 2.0;
      if (v < 0.004) continue;
      float d = distance(g, at + 0.5);
      float bulb = smoothstep(0.47, 0.2, d);
      float halo = exp(-d * d * 2.6) * 0.3;
      sum += ramp(v) * min(v, 1.3) * (bulb + halo);
    }
  vec2 uv = g / grid;
  float near = textureLod(light, uv, 2.0).r * 2.0;
  float far = textureLod(light, uv, 4.0).r * 2.0;
  sum += vec3(1.0, 0.36, 0.05) * near * 0.16 + vec3(0.9, 0.24, 0.03) * far * 0.2;

  // 真っ黒ではなく、わずかに暖かい夜。下のほうだけ、街あかりのように少し明るい。
  vec2 p = gl_FragCoord.xy / size;
  vec3 night = mix(vec3(0.050, 0.030, 0.020), vec3(0.020, 0.017, 0.019), smoothstep(0.0, 0.55, p.y));
  float grain = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5;
  color = vec4(night + sum * level + grain / 255.0, 1.0);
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
  /** flies は1つにつき [x, y, 直径, 明るさ, ぼけ]。座標は画素。 */
  draw: (frame: {
    light: Float32Array;
    cols: number;
    rows: number;
    cell: number;
    level: number;
    flies: Float32Array;
  }) => void;
}

/** WebGL2 が使えない端末では例外を投げる（呼ぶ側で、いままでの絵に戻す）。 */
export function createLatticeRenderer(canvas: HTMLCanvasElement): LatticeRenderer {
  const gl = canvas.getContext('webgl2', {
    alpha: false,
    antialias: false,
    depth: false,
    powerPreference: 'low-power',
  });
  if (!gl) throw new Error('webgl2');

  const lattice = program(gl, LATTICE_VERTEX, LATTICE_FRAGMENT);
  const fly = program(gl, FLY_VERTEX, FLY_FRAGMENT);
  const uniform = (target: WebGLProgram, name: string) => gl.getUniformLocation(target, name);
  const at = {
    size: uniform(lattice, 'size'),
    grid: uniform(lattice, 'grid'),
    cell: uniform(lattice, 'cell'),
    level: uniform(lattice, 'level'),
    flySize: uniform(fly, 'size'),
  };

  const corners = gl.createVertexArray();
  gl.bindVertexArray(corners);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const corner = gl.getAttribLocation(lattice, 'corner');
  gl.enableVertexAttribArray(corner);
  gl.vertexAttribPointer(corner, 2, gl.FLOAT, false, 0, 0);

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
    draw({ light, cols, rows, cell, level, flies }) {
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
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      gl.enable(gl.BLEND);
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

/** 光の家系図を three.js で描く。形は最初に1度だけ作り、毎コマ送るのは、カメラと時刻だけ。 */
import type { TreePayload } from '@family-tree/shared/pure';
import {
  type BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  CustomBlending,
  DataTexture,
  Float32BufferAttribute,
  FloatType,
  GLSL3,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  type IUniform,
  Matrix4,
  Mesh,
  NearestFilter,
  NormalBlending,
  OneFactor,
  PerspectiveCamera,
  Points,
  RawShaderMaterial,
  RedFormat,
  Scene,
  Sphere,
  Vector2,
  Vector4,
  WebGLRenderer,
} from 'three';
import { openWebgl2 } from '@/lib/gpu';
import type { Arrangement } from './arrange';
import { EFFORTS } from './effort';
import type { Links } from './links';
import { eyeOf, FOV, type Pose, project } from './rig';
import * as glsl from './shaders';

export interface FaceSheet {
  canvas: HTMLCanvasElement;
  /** 人 → 絵の中の位置（左上と大きさ、0〜1）。 */
  cells: Map<string, [number, number, number, number]>;
}

const STATE_WIDTH = 64;

/** 決まった順に、ばらけた数を返す。同じ家族なら、いつも同じ粒になる。 */
function seeded() {
  let state = 7;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), state | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 0〜n-1 を、どこで打ち切っても、まんべんなく散らばる順に並べる。 */
function spreadOrder(n: number): number[] {
  const reverse = (i: number) => {
    let [value, base] = [0, 0.5];
    for (let k = i; k > 0; k >>= 1, base /= 2) if (k & 1) value += base;
    return value;
  };
  return Array.from({ length: n }, (_, i) => i).sort((a, b) => reverse(a) - reverse(b));
}

/** 1人あたり・1本あたりの粒の数。人が増えたら、1人ぶんを減らす。 */
export const grainsFor = (people: number, links: number) => ({
  folk: Math.round(Math.min(110, Math.max(30, 12000 / Math.max(1, people)))),
  stream: Math.round(Math.min(40, Math.max(10, 6000 / Math.max(1, links)))),
});

export interface Drawn {
  calls: number;
  grains: number;
  triangles: number;
}

/** WebGL2 が使えない端末では null（呼ぶ側で、平面の家系図へ案内する）。 */
export function createTreeScene(
  canvas: HTMLCanvasElement,
  {
    payload,
    made,
    links: { links, marks, own },
    exact = false,
  }: {
    payload: TreePayload;
    made: Arrangement;
    links: Links;
    /** GPU のない端末でも、決めた細かさのまま描く（撮影のため）。 */
    exact?: boolean;
  },
) {
  const opened = openWebgl2(canvas, {
    alpha: false,
    antialias: false,
    depth: true,
    stencil: false,
    powerPreference: 'high-performance',
  });
  if (!opened) return null;
  const renderer = new WebGLRenderer({ canvas, context: opened.gl, antialias: false });
  renderer.autoClear = true;
  renderer.setClearColor(0x080607, 1);
  renderer.info.autoReset = true;

  const people = made.seats;
  const person = new Map(payload.persons.map((p) => [p.id, p]));
  const top = Math.min(...made.rings.map((ring) => ring.generation));
  const rows = made.rings.length;
  const random = seeded();

  // 人と筋の明るさ。番号ごとに1つの値を、小さな絵にして GPU に渡す。
  const total = people.length + links.length;
  const height = Math.max(1, Math.ceil(total / STATE_WIDTH));
  const state = new Float32Array(STATE_WIDTH * height);
  const goal = new Float32Array(STATE_WIDTH * height);
  const stateTexture = new DataTexture(state, STATE_WIDTH, height, RedFormat, FloatType);
  stateTexture.minFilter = NearestFilter;
  stateTexture.magFilter = NearestFilter;

  const shared: Record<string, IUniform> = {
    uTime: { value: 0 },
    uGrow: { value: 0 },
    uScale: { value: 1 },
    uSpan: { value: new Vector2(1, 2) },
    uView: { value: new Vector2(1, 1) },
    uFlow: { value: 1 },
    uState: { value: stateTexture },
    uSpacing: { value: made.spacing },
    uHush: { value: 1 },
    uHeart: { value: new Vector4(0, 0, 1, 1) },
    uYaw: { value: 0 },
    uPitch: { value: 0 },
    uHaze: { value: 1 },
    uFaces: { value: null },
  };
  const dense = { value: 1 };
  const material = (vertex: string, fragment: string, solid = false) =>
    new RawShaderMaterial({
      glslVersion: GLSL3,
      vertexShader: vertex.trim(),
      fragmentShader: fragment.trim(),
      uniforms: { ...shared, uDense: dense },
      transparent: true,
      depthWrite: false,
      depthTest: true,
      ...(solid
        ? { blending: NormalBlending }
        : { blending: CustomBlending, blendSrc: OneFactor, blendDst: OneFactor }),
    });

  const scene = new Scene();
  scene.matrixWorldAutoUpdate = false;
  const add = (object: Mesh | Points, order: number) => {
    object.frustumCulled = false;
    // 並びは renderOrder で決めるので、大きさは調べさせない。
    object.geometry.boundingSphere = new Sphere();
    object.renderOrder = order;
    object.matrixAutoUpdate = false;
    scene.add(object);
    return object;
  };
  const quad = () => {
    const geometry = new InstancedBufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute([-1, -1, 1, -1, -1, 1, 1, 1], 2));
    geometry.setIndex([0, 1, 2, 2, 1, 3]);
    return geometry;
  };
  const each = (geometry: InstancedBufferGeometry, name: string, values: number[], size: number) =>
    geometry.setAttribute(name, new InstancedBufferAttribute(new Float32Array(values), size));

  // --- 夜 ---
  const night = material(glsl.NIGHT_VERTEX, glsl.NIGHT_FRAGMENT);
  night.depthTest = false;
  const sky = new BufferGeometry();
  sky.setAttribute('position', new Float32BufferAttribute([-1, -1, 3, -1, -1, 3], 2));
  add(new Mesh(sky, night), 0);

  // --- 淡い粒 ---
  const wide = Math.max(made.radius, (rows * made.rise) / 2, 3);
  const heart = -((rows - 1) * made.rise) / 2;
  const dustCount = 900;
  const dust: number[] = [];
  const dustSeed: number[] = [];
  const around = (near: number, far: number) => {
    const y = random() * 2 - 1;
    const turn = random() * Math.PI * 2;
    const r = (near + (far - near) * Math.cbrt(random())) * wide;
    const flat = Math.sqrt(1 - y * y);
    dust.push(Math.cos(turn) * flat * r, y * r + heart, Math.sin(turn) * flat * r);
  };
  const bokeh = 26;
  for (let i = 0; i < bokeh; i++) {
    around(1.2, 2.6);
    dustSeed.push(wide * (0.06 + random() * 0.09), 0.035 + random() * 0.05, random(), 1);
  }
  for (let i = bokeh; i < dustCount; i++) {
    around(0.5, 4.2);
    dustSeed.push(wide * (0.008 + random() ** 3 * 0.02), 0.14 + random() * 0.32, random(), 0);
  }
  const dustGeometry = new BufferGeometry();
  dustGeometry.setAttribute('position', new Float32BufferAttribute(dust, 3));
  dustGeometry.setAttribute('aSeed', new Float32BufferAttribute(dustSeed, 4));
  add(new Points(dustGeometry, material(glsl.DUST_VERTEX, glsl.DUST_FRAGMENT)), 1);

  // --- 段の霞 ---
  const mistGeometry = new InstancedBufferGeometry();
  const around96 = 96;
  const [mistAt, mistIndex]: [number[], number[]] = [[], []];
  for (let i = 0; i <= around96; i++)
    for (const side of [-1, 0, 1]) mistAt.push((i / around96) * Math.PI * 2, side, 0);
  for (let i = 0; i < around96; i++)
    for (const k of [0, 1]) {
      const a = i * 3 + k;
      mistIndex.push(a, a + 1, a + 3, a + 3, a + 1, a + 4);
    }
  mistGeometry.setAttribute('position', new Float32BufferAttribute(mistAt, 3));
  mistGeometry.setIndex(mistIndex);
  each(
    mistGeometry,
    'aRing',
    made.rings.flatMap((ring) => [ring.y, ring.radius, ring.generation - top, ring.seats]),
    4,
  );
  const mistMaterial = material(glsl.MIST_VERTEX, glsl.MIST_FRAGMENT);
  mistMaterial.side = 2;
  const mist = add(new Mesh(mistGeometry, mistMaterial), 2);

  // --- 人 ---
  const homes = people.flatMap((seat) => [seat.x, seat.y, seat.z]);
  const who = people.flatMap((seat, i) => [
    i,
    seat.generation - top,
    person.get(seat.personId)?.isLiving === false ? 1 : 0,
    0,
  ]);
  const halo = quad();
  each(halo, 'aHome', homes, 3);
  each(halo, 'aWho', who, 4);
  add(new Mesh(halo, material(glsl.HALO_VERTEX, glsl.HALO_FRAGMENT)), 3);

  const face = quad();
  each(face, 'aHome', homes, 3);
  each(face, 'aWho', who, 4);
  each(
    face,
    'aCell',
    people.flatMap(() => [0, 0, 1, 1]),
    4,
  );
  const faceMaterial = material(glsl.FACE_VERTEX, glsl.FACE_FRAGMENT, true);
  faceMaterial.depthWrite = true;
  const faces = add(new Mesh(face, faceMaterial), 4);
  faces.visible = false;

  // --- 筋 ---
  const segments = 28;
  const ribbon = new InstancedBufferGeometry();
  const [ribbonAt, ribbonIndex]: [number[], number[]] = [[], []];
  for (let i = 0; i <= segments; i++) ribbonAt.push(i / segments, -1, i / segments, 1);
  for (let i = 0; i < segments; i++) {
    const a = i * 2;
    ribbonIndex.push(a, a + 1, a + 2, a + 2, a + 1, a + 3);
  }
  ribbon.setAttribute('position', new Float32BufferAttribute(ribbonAt, 2));
  ribbon.setIndex(ribbonIndex);
  const linkData = links.map((link, i) => ({
    from: [link.from.x, link.from.y, link.from.z],
    to: [link.to.x, link.to.y, link.to.z],
    link: [link.kind === 'couple' ? 1 : 0, link.row, people.length + i, random()],
  }));
  each(
    ribbon,
    'aFrom',
    linkData.flatMap((l) => l.from),
    3,
  );
  each(
    ribbon,
    'aTo',
    linkData.flatMap((l) => l.to),
    3,
  );
  each(
    ribbon,
    'aLink',
    linkData.flatMap((l) => l.link),
    4,
  );
  const ribbonMaterial = material(glsl.RIBBON_VERTEX, glsl.RIBBON_FRAGMENT);
  ribbonMaterial.side = 2;
  if (links.length > 0) add(new Mesh(ribbon, ribbonMaterial), 5);

  const count = grainsFor(people.length, links.length);
  const points = (attributes: [string, number, number[]][], vertex: string, order: number) => {
    const geometry = new BufferGeometry();
    for (const [name, size, values] of attributes)
      geometry.setAttribute(name, new Float32BufferAttribute(values, size));
    const amount = (geometry.getAttribute(attributes[0]![0]) as BufferAttribute).count;
    if (amount > 0) add(new Points(geometry, material(vertex, glsl.GRAIN_FRAGMENT)), order);
    return { geometry, amount };
  };

  // 粒は「1本めの粒を全部の筋に、2本めの粒を……」の順に並べる。後ろを省けば、どの筋も同じだけ減る。
  const stream: Record<'from' | 'to' | 'link' | 'seed', number[]> = {
    from: [],
    to: [],
    link: [],
    seed: [],
  };
  for (const k of spreadOrder(count.stream))
    for (const l of linkData) {
      // 夫婦の筋は短いので、粒は少なめ。
      if (l.link[0] === 1 && k % 3 !== 0) continue;
      stream.from.push(...l.from);
      stream.to.push(...l.to);
      stream.link.push(...l.link);
      stream.seed.push(random(), random(), random(), random());
    }
  const streams = points(
    [
      ['aFrom', 3, stream.from],
      ['aTo', 3, stream.to],
      ['aLink', 4, stream.link],
      ['aSeed', 4, stream.seed],
    ],
    glsl.STREAM_VERTEX,
    6,
  );

  const folk: Record<'home' | 'out' | 'who' | 'more', number[]> = {
    home: [],
    out: [],
    who: [],
    more: [],
  };
  for (const k of spreadOrder(count.folk)) {
    // 球の上に、同じ間隔で並べる。
    const y = 1 - (2 * (k + 0.5)) / count.folk;
    const flat = Math.sqrt(1 - y * y);
    const turn = k * 2.399963;
    people.forEach((_, i) => {
      folk.home.push(homes[i * 3]!, homes[i * 3 + 1]!, homes[i * 3 + 2]!);
      folk.out.push(Math.cos(turn) * flat, y, Math.sin(turn) * flat);
      folk.who.push(who[i * 4]!, who[i * 4 + 1]!, who[i * 4 + 2]!, random());
      folk.more.push(random(), random());
    });
  }
  const lights = points(
    [
      ['aHome', 3, folk.home],
      ['aOut', 3, folk.out],
      ['aWho', 4, folk.who],
      ['aMore', 2, folk.more],
    ],
    glsl.FOLK_VERTEX,
    7,
  );

  // --- 離婚した夫婦の印 ---
  if (marks.length > 0) {
    const index = new Map(links.map((link, i) => [link.id, people.length + i]));
    const mark = quad();
    each(
      mark,
      'aHome',
      marks.flatMap((m) => [m.x, m.y, m.z]),
      3,
    );
    each(
      mark,
      'aWho',
      marks.flatMap((m) => [index.get(m.linkId)!, m.row, 0, 0]),
      4,
    );
    const markMaterial = material(glsl.MARK_VERTEX, glsl.MARK_FRAGMENT, true);
    add(new Mesh(mark, markMaterial), 8);
  }

  const camera = new PerspectiveCamera((FOV * 180) / Math.PI, 1, 0.1, 5000);
  camera.matrixAutoUpdate = false;
  const inverse = new Matrix4();
  const size = { width: 1, height: 1, ratio: 1 };
  let effort = 0;
  let drawnGrains = 0;

  /** 人が多いほど筋が重なるので、1本ずつは控えめに。 */
  const hush = Math.min(1, Math.max(0.5, (90 / Math.max(1, links.length)) ** 0.3));

  function focus(personId: string | null, kin: ReadonlySet<string>, ownPath: number) {
    people.forEach((seat, i) => {
      const id = seat.personId;
      if (personId) goal[i] = id === personId ? 1.3 : kin.has(id) ? 1.1 : 0.3;
      else goal[i] = own.has(id) ? 1 + 0.35 * ownPath : 1 - 0.12 * ownPath;
    });
    const parents = new Set(
      links
        .filter((link) => link.kind === 'child' && link.people.at(-1) === personId)
        .map((link) => link.unionId),
    );
    links.forEach((link, i) => {
      const at = people.length + i;
      // 本人につながる筋と、両親を結ぶ筋。
      const near =
        personId &&
        link.people.every((id) => id === personId || kin.has(id)) &&
        (link.people.includes(personId) || (link.kind === 'couple' && parents.has(link.unionId)));
      if (personId) goal[at] = near ? 1.6 : 0.14;
      else goal[at] = link.own ? hush + (1.9 - hush) * ownPath : hush * (1 - 0.28 * ownPath);
    });
  }
  /** 明るさを、目標へなめらかに近づける。まだ動いているかを返す。 */
  function ease(dt: number): boolean {
    const k = 1 - Math.exp(-dt * 4.5);
    let moving = false;
    for (let i = 0; i < total; i++) {
      const gap = goal[i]! - state[i]!;
      if (Math.abs(gap) < 0.002) {
        state[i] = goal[i]!;
        continue;
      }
      state[i]! += gap * k;
      moving = true;
    }
    if (moving) stateTexture.needsUpdate = true;
    return moving;
  }
  function settle() {
    state.set(goal);
    stateTexture.needsUpdate = true;
  }

  function resize(width: number, heightPx: number, deviceRatio: number) {
    const cap = EFFORTS[effort]!.ratio;
    size.width = width;
    size.height = heightPx;
    // GPU のない端末では、大きな画面ほど粗く描く（plaza/quality.ts の cpuRatio と同じ考え）。
    const cpu =
      opened!.slow && !exact ? Math.min(1, Math.sqrt(6e5 / Math.max(1, width * heightPx))) : 9;
    size.ratio = Math.min(deviceRatio * Math.min(1, cap), cap, cpu);
    renderer.setPixelRatio(size.ratio);
    renderer.setSize(width, heightPx, false);
    camera.aspect = width / heightPx;
  }

  function setEffort(level: number, deviceRatio: number) {
    effort = level;
    const { grains, haze } = EFFORTS[level]!;
    streams.geometry.setDrawRange(0, Math.ceil(streams.amount * grains));
    lights.geometry.setDrawRange(0, Math.ceil(lights.amount * grains));
    dustGeometry.setDrawRange(haze ? 0 : bokeh, haze ? dustCount : Math.round(dustCount * 0.4));
    mist.visible = haze;
    shared.uHaze!.value = haze ? 1 : 0;
    dense.value = grains ** -0.5;
    drawnGrains =
      Math.ceil(streams.amount * grains) +
      Math.ceil(lights.amount * grains) +
      (haze ? dustCount : Math.round(dustCount * 0.4));
    resize(size.width, size.height, deviceRatio);
  }

  function render(
    pose: Pose,
    view: { time: number; grow: number; flow: boolean; shift: { x: number; y: number } },
  ) {
    const eye = eyeOf(pose);
    camera.position.set(eye.x, eye.y, eye.z);
    // 真上から見ても向きが定まるように、上向きを、見下ろす角度に合わせて倒す。
    camera.up.set(
      -Math.sin(pose.yaw) * Math.sin(pose.pitch),
      Math.cos(pose.pitch),
      -Math.cos(pose.yaw) * Math.sin(pose.pitch),
    );
    camera.updateMatrix();
    camera.lookAt(pose.target.x, pose.target.y, pose.target.z);
    camera.updateMatrix();
    camera.matrixWorld.copy(camera.matrix);
    camera.matrixWorldInverse.copy(inverse.copy(camera.matrix).invert());
    const reach = Math.max(made.radius, (rows * made.rise) / 2);
    camera.near = Math.max(0.05, Math.min(0.5, pose.distance * 0.02));
    camera.far = pose.distance + reach * 14 + 50;
    camera.updateProjectionMatrix();
    // 人の欄が開いているあいだ、絵の中心を、空いているほうへずらす。
    camera.projectionMatrix.elements[8]! -= view.shift.x;
    camera.projectionMatrix.elements[9]! -= view.shift.y;

    const px = size.height * size.ratio;
    shared.uTime!.value = view.time;
    shared.uGrow!.value = view.grow;
    shared.uFlow!.value = view.flow ? 1 : 0;
    shared.uScale!.value = px / 2 / Math.tan(FOV / 2);
    shared.uView!.value.set(size.width * size.ratio, px);
    // 霞は、いま見ている所を基準に。寄ったときも、すぐ近くの人は明るい。
    const span = Math.max(made.radius, made.rise * 1.5);
    shared.uSpan!.value.set(
      Math.max(0.5, pose.distance - span * 0.35),
      pose.distance + span * 1.25,
    );
    const aspect = size.width / size.height;
    const seen = project(pose, { x: 0, y: heart, z: 0 }, aspect);
    const f = 1 / Math.tan(FOV / 2) / Math.max(1, seen.depth);
    shared.uHeart!.value.set(
      seen.x + view.shift.x,
      seen.y + view.shift.y,
      Math.max(0.5, ((made.radius + 1.5) * f) / aspect),
      Math.max(0.5, (rows * made.rise * 0.55 + 1) * f),
    );
    shared.uYaw!.value = Math.sin(pose.yaw);
    shared.uPitch!.value = pose.pitch * 0.4;
    renderer.render(scene, camera);
  }

  let sheetTexture: CanvasTexture | null = null;
  function setFaces(sheet: FaceSheet) {
    sheetTexture?.dispose();
    sheetTexture = new CanvasTexture(sheet.canvas);
    sheetTexture.flipY = false;
    sheetTexture.anisotropy = 2;
    shared.uFaces!.value = sheetTexture;
    const cells = face.getAttribute('aCell') as InstancedBufferAttribute;
    people.forEach((seat, i) => {
      cells.setXYZW(i, ...(sheet.cells.get(seat.personId) ?? [0, 0, 0, 0]));
    });
    cells.needsUpdate = true;
    faces.visible = true;
  }

  return {
    slow: opened.slow,
    rows,
    focus,
    ease,
    settle,
    resize,
    setEffort,
    render,
    setFaces,
    refreshFaces() {
      if (sheetTexture) sheetTexture.needsUpdate = true;
    },
    ratio: () => size.ratio,
    effort: () => effort,
    drawn: (): Drawn => ({
      calls: renderer.info.render.calls,
      grains: drawnGrains,
      triangles: renderer.info.render.triangles,
    }),
    gpuName(): string {
      const info = opened.gl.getExtension('WEBGL_debug_renderer_info');
      return String(
        opened.gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : opened.gl.RENDERER),
      );
    },
    dispose() {
      scene.traverse((object) => {
        if (object instanceof Mesh || object instanceof Points) {
          object.geometry.dispose();
          (object.material as RawShaderMaterial).dispose();
        }
      });
      stateTexture.dispose();
      sheetTexture?.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
export type TreeScene = NonNullable<ReturnType<typeof createTreeScene>>;

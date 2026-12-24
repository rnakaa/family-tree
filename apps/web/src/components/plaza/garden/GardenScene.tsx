import { flowers, type GardenWeather, type Season, type VisitorId } from '@family-tree/plaza';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import type { PlazaPalette } from '@/components/plaza/palette';
import type { QualitySettings } from '@/components/plaza/quality';
import {
  arrange,
  birthdayBloom,
  type FloraInstance,
  FloraShapes,
  lawnTufts,
  plantBed,
  VASE_TOP,
  vaseSpots,
} from './flora';
import { FloraField } from './flora-field';
import { floraMaterial, floraUniforms } from './flora-material';
import { GardenBeds } from './GardenBeds';
import { BloomBurst, WateringCan } from './GardenEffects';
import { GardenGround, GardenLight, GardenWeatherFall } from './GardenSetting';
import { GardenVisitors } from './GardenVisitors';
import {
  BED_D,
  type BedEvent,
  type GardenLayout,
  hedgeZ,
  type PlacedBed,
  pageDepth,
  pageWidth,
  pageX,
  SOIL_TOP,
  type TagRegistry,
} from './layout';

/** みんなの花壇の庭（#45）。光・景色・花壇・花・生き物を組み合わせ、カメラと名札を動かす。 */

/** 芝を植えておく区画（いまのページと両どなり）。 */
const LAWN = [-1, 0, 1] as const;

/** 花壇の花の、いちばん高いところ。 */
function heightOf({ bed }: PlacedBed): number {
  const plant = bed.plant;
  if (!plant) return SOIL_TOP;
  const share = plant.growth.stage === 'bloom' ? 1 : plant.growth.stage === 'bud' ? 0.7 : 0.2;
  return SOIL_TOP + flowers[plant.flower].height * share;
}

function Flora({
  placed,
  layout,
  page,
  palette,
  hour,
  evening,
  quality,
  shadows,
  detail,
  windy,
  focus,
  events,
}: {
  placed: PlacedBed[];
  layout: GardenLayout;
  page: number;
  palette: PlazaPalette;
  hour: number;
  evening: boolean;
  quality: QualitySettings;
  shadows: boolean;
  detail: 0 | 1;
  windy: boolean;
  /** 選んだ花壇（手前の列の花を低くして、かくれないようにする）。 */
  focus: PlacedBed | null;
  events: React.RefObject<Map<string, BedEvent>>;
}) {
  const shadowMap = useThree((state) => state.gl.shadowMap);
  const kit = useMemo(() => {
    const uniforms = floraUniforms();
    const shapes = new FloraShapes(detail, quality.quality === 'medium');
    const material = floraMaterial(uniforms);
    return {
      uniforms,
      shapes,
      material,
      flowers: new FloraField(shapes, material, shadows),
      lawn: new FloraField(shapes, material, false),
    };
  }, [detail, shadows, quality]);
  useEffect(
    () => () => {
      kit.flowers.dispose();
      kit.lawn.dispose();
      kit.material.dispose();
      kit.shapes.dispose();
    },
    [kit],
  );
  const instances = useMemo(() => {
    const out: FloraInstance[] = [];
    for (const entry of placed) {
      out.push(...plantBed(entry, { hour, evening }));
      if (entry.bed.birthday) out.push(birthdayBloom(entry));
      vaseSpots(entry).forEach((spot, index) => {
        out.push(
          ...arrange(
            entry.bed.bouquets[index]!.stems,
            { ...spot, y: VASE_TOP },
            entry.bed.personId,
          ),
        );
      });
    }
    return out;
  }, [placed, hour, evening]);
  useEffect(() => {
    kit.flowers.set(instances);
    shadowMap.needsUpdate = true;
  }, [kit, instances, shadowMap]);
  // 芝は、ページごとに同じ並び。花壇の中身が変わっても、作り直さない。
  const where = placed.map((entry) => `${entry.index}`).join();
  // biome-ignore lint/correctness/useExhaustiveDependencies: 花壇の場所が変わったときだけ
  useEffect(() => {
    const count = quality.quality === 'low' ? 140 : quality.quality === 'medium' ? 320 : 650;
    kit.lawn.set(
      LAWN.flatMap((offset) =>
        lawnTufts(
          placed,
          {
            id: `lawn:${page + offset}`,
            x: pageX(page + offset, layout),
            width: pageX(1, layout),
            from: hedgeZ(layout) + 0.4,
            to: pageDepth(layout) / 2 + 2.6,
          },
          count,
          { base: palette.grass[2], tip: palette.grassTip },
        ),
      ),
    );
  }, [kit, where, page, layout, palette, quality]);
  useEffect(() => {
    kit.uniforms.uWind.value = windy ? 1.5 : 0.9;
    // 夜は、花びらをとおる日の光がない。
    kit.uniforms.uGlow.value = palette.night ? 0.15 : 0.2;
  }, [kit, windy, palette]);
  const low = useMemo(
    () =>
      new Set(
        focus
          ? placed.filter((entry) => entry.z > focus.z + 0.5).map((entry) => entry.bed.personId)
          : [],
      ),
    [placed, focus],
  );
  // 画面に入っている花壇と芝の区画だけを描く（となりのページや、花壇に近づいたときの後ろの列を省く）。
  const frustum = useMemo(
    () => ({
      planes: new THREE.Frustum(),
      matrix: new THREE.Matrix4(),
      sphere: new THREE.Sphere(),
      areas: new Set<string>(),
    }),
    [],
  );
  useFrame(({ clock, camera }, delta) => {
    const { planes, matrix, sphere, areas } = frustum;
    planes.setFromProjectionMatrix(
      matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
    );
    areas.clear();
    for (const entry of placed) {
      sphere.center.set(entry.x + 0.15, 0.6, entry.z);
      sphere.radius = 1.45;
      if (!planes.intersectsSphere(sphere)) continue;
      areas.add(entry.bed.personId);
      // 手前の花壇の誕生日の花は、選んだ花壇をかくすので、そのあいだ出さない。
      if (!low.has(entry.bed.personId)) areas.add(`birthday:${entry.bed.personId}`);
    }
    for (const lawn of LAWN) {
      sphere.center.set(pageX(page + lawn, layout), 0, 0.8);
      sphere.radius = Math.hypot(pageX(1, layout), pageDepth(layout) + 3) / 2;
      if (planes.intersectsSphere(sphere)) areas.add(`lawn:${page + lawn}`);
    }
    if (kit.flowers.show(areas)) shadowMap.needsUpdate = true;
    kit.lawn.show(areas);
    kit.uniforms.uTime.value = clock.elapsedTime;
    if (kit.flowers.update(Math.min(delta, 0.05), events.current, performance.now(), low)) {
      shadowMap.needsUpdate = true;
    }
  });
  return (
    <>
      <primitive object={kit.flowers.group} />
      <primitive object={kit.lawn.group} />
    </>
  );
}

/** 選んだ花壇を示す、足もとの光の輪。 */
function Ring({ x, z }: { x: number; z: number }) {
  const mesh = useRef<THREE.Mesh>(null);
  useFrame(({ clock }) => {
    const look = mesh.current?.material as THREE.MeshBasicMaterial | undefined;
    if (look) look.opacity = 0.6 + Math.sin(clock.elapsedTime * 2.2) * 0.15;
  });
  const shape = useMemo(() => {
    const rounded = (w: number, d: number, r: number) => {
      const path = new THREE.Shape();
      path.moveTo(-w + r, -d);
      path.lineTo(w - r, -d);
      path.quadraticCurveTo(w, -d, w, -d + r);
      path.lineTo(w, d - r);
      path.quadraticCurveTo(w, d, w - r, d);
      path.lineTo(-w + r, d);
      path.quadraticCurveTo(-w, d, -w, d - r);
      path.lineTo(-w, -d + r);
      path.quadraticCurveTo(-w, -d, -w + r, -d);
      return path;
    };
    const outer = rounded(1.12, 0.74, 0.2);
    outer.holes.push(rounded(1.085, 0.705, 0.18));
    return new THREE.ShapeGeometry(outer, 6);
  }, []);
  useEffect(() => () => shape.dispose(), [shape]);
  return (
    <mesh ref={mesh} geometry={shape} position={[x, 0.03, z]} rotation={[-Math.PI / 2, 0, 0]}>
      <meshBasicMaterial color="#fff6d8" transparent side={THREE.DoubleSide} />
    </mesh>
  );
}

/** 名札と生き物のボタンを、庭の中の位置へ動かす（React は描き直さず、style だけを書き換える）。 */
function TagProjector({
  placed,
  visitors,
  selected,
  tags,
}: {
  placed: PlacedBed[];
  /** 選んだ花壇があるあいだは、ほかの名札をかくす（花に重なるので）。 */
  selected: string | null;
  visitors: readonly { id: VisitorId; personId: string }[];
  tags: TagRegistry;
}) {
  const { camera, size } = useThree();
  const point = useMemo(() => new THREE.Vector3(), []);
  const spots = useMemo(() => {
    const all = new Map<string, { at: THREE.Vector3; anchor: string; bed: string | null }>();
    for (const entry of placed) {
      // 名札は、手前の板のまえ（花をかくさない）。
      all.set(entry.bed.personId, {
        at: new THREE.Vector3(entry.x, 0.1, entry.z + BED_D / 2 + 0.06),
        anchor: 'translate(-50%, -30%)',
        bed: entry.bed.personId,
      });
    }
    visitors.forEach((visitor, index) => {
      const entry = placed.find((candidate) => candidate.bed.personId === visitor.personId);
      if (!entry) return;
      const x = entry.x + [-0.62, 0.62, 0][index % 3]!;
      all.set(`visitor:${visitor.id}`, {
        at: new THREE.Vector3(x, heightOf(entry) + 0.32, entry.z),
        anchor: 'translate(-50%, -100%)',
        bed: null,
      });
    });
    return all;
  }, [placed, visitors]);
  useFrame(() => {
    for (const [id, element] of tags.elements) {
      const spot = spots.get(id);
      if (!spot) {
        element.style.opacity = '0';
        element.style.pointerEvents = 'none';
        continue;
      }
      point.copy(spot.at).project(camera);
      const x = (point.x * 0.5 + 0.5) * size.width;
      const y = (-point.y * 0.5 + 0.5) * size.height;
      const outside =
        point.z > 1 ||
        x < -80 ||
        x > size.width + 80 ||
        (selected !== null && spot.bed !== null && spot.bed !== selected);
      element.style.opacity = outside ? '0' : '1';
      element.style.pointerEvents = outside ? 'none' : 'auto';
      element.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) ${spot.anchor}`;
    }
  });
  return null;
}

/** 画面の上と下で、ボタンやカードが重なっている高さ（px）。庭は、そのあいだに収める。 */
export interface GardenInsets {
  top: number;
  bottom: number;
  /** PC では、選んだ花壇のカードが右に出る。 */
  right: number;
}

/**
 * カメラ：いまのページの花壇が全部入る距離から、少し見下ろす。花壇を選ぶと、その花の目の高さまで
 * 近づく。上下のボタンやカードに重ならないところの真ん中に写す。
 */
function GardenCamera({
  layout,
  page,
  focus,
  insets,
}: {
  layout: GardenLayout;
  page: number;
  focus: PlacedBed | null;
  insets: GardenInsets;
}) {
  const { camera, size } = useThree();
  const state = useRef<{
    target: THREE.Vector3;
    distance: number;
    pitch: number;
    shift: { x: number; y: number };
  } | null>(null);
  const corner = useMemo(() => new THREE.Vector3(), []);
  useFrame(({ clock }, delta) => {
    const perspective = camera as THREE.PerspectiveCamera;
    // 部品を避けた残りの真ん中に、見たいものの真ん中が来るよう、写す範囲をずらす。
    const usableW = Math.max(200, size.width - insets.right);
    const usableH = Math.max(160, size.height - insets.top - insets.bottom);
    const half = Math.tan(THREE.MathUtils.degToRad(perspective.fov / 2));
    const tanY = half * (usableH / size.height);
    const tanX = half * (size.width / size.height) * (usableW / size.width);
    const portrait = layout.columns < layout.rows;

    const box = focus
      ? {
          x: focus.x,
          y: (heightOf(focus) + 0.1) / 2,
          z: focus.z,
          w: 1.08,
          h: Math.max(0.34, (heightOf(focus) + 0.12) / 2),
          d: 0.62,
        }
      : {
          x: pageX(page, layout),
          y: 0.3,
          z: 0,
          w: pageWidth(layout) / 2 + 0.22,
          h: 0.5,
          d: pageDepth(layout) / 2 + 0.12,
        };
    const pitch = focus ? 0.42 : portrait ? 0.88 : 0.66;
    // 箱の8つのかどが、ちょうど画面に入る距離。
    let distance = 0;
    for (const sx of [-1, 1]) {
      for (const sy of [-1, 1]) {
        for (const sz of [-1, 1]) {
          corner.set(sx * box.w, sy * box.h, sz * box.d);
          const up = corner.y * Math.cos(pitch) - corner.z * Math.sin(pitch);
          const near = corner.y * Math.sin(pitch) + corner.z * Math.cos(pitch);
          distance = Math.max(
            distance,
            near + Math.abs(corner.x) / tanX,
            near + Math.abs(up) / tanY,
          );
        }
      }
    }
    const wanted = {
      target: new THREE.Vector3(box.x, box.y, box.z),
      distance,
      pitch,
      shift: { x: -insets.right / 2, y: (insets.top - insets.bottom) / 2 },
    };
    if (!state.current) state.current = wanted;
    const now = state.current;
    const ease = 1 - Math.exp(-Math.min(delta, 0.1) * 4.2);
    now.target.lerp(wanted.target, ease);
    now.distance += (wanted.distance - now.distance) * ease;
    now.pitch += (wanted.pitch - now.pitch) * ease;
    now.shift.x += (wanted.shift.x - now.shift.x) * ease;
    now.shift.y += (wanted.shift.y - now.shift.y) * ease;
    perspective.setViewOffset(
      size.width,
      size.height,
      -now.shift.x,
      -now.shift.y,
      size.width,
      size.height,
    );
    // 近づいているときは、ゆっくり左右に見回す。
    const yaw = focus ? Math.sin(clock.elapsedTime * 0.22) * 0.1 : 0;
    const flat = Math.cos(now.pitch) * now.distance;
    camera.position.set(
      now.target.x + Math.sin(yaw) * flat,
      now.target.y + Math.sin(now.pitch) * now.distance,
      now.target.z + Math.cos(yaw) * flat,
    );
    camera.lookAt(now.target);
    camera.updateMatrixWorld();
  });
  return null;
}

/** 描く重さ。scale は細かさの倍率。rest なら、コマのあいだに休みを入れる。 */
interface Effort {
  scale: number;
  rest: boolean;
}

/**
 * 描くのが遅い端末では、少しずつ軽くする。まず細かさを下げ、それでもとても遅いときは、
 * 前のコマを描き終えるのを待ち、同じくらい休んでから次を描く（ボタンや文字が先に動ける）。
 * 一時の引っかかりでは変えず、休みは、速く描けるようになったらやめる。
 */
function KeepSmooth({
  effort,
  alwaysRest,
  onChange,
}: {
  effort: Effort;
  /** GPU がない端末。開いた直後から休みを入れ、やめない。 */
  alwaysRest: boolean;
  onChange: (effort: Effort) => void;
}) {
  const gl = useThree((state) => state.gl);
  const invalidate = useThree((state) => state.invalidate);
  const meter = useRef({ frames: 0, time: 0, warm: 0, slow: 0, quick: 0 });
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => {
    if (effort.rest) invalidate();
    return () => clearTimeout(timer.current);
  }, [effort.rest, invalidate]);
  useFrame((_, delta) => {
    const now = meter.current;
    if (effort.rest) {
      const context = gl.getContext() as WebGL2RenderingContext;
      const started = performance.now();
      clearTimeout(timer.current);
      // このコマの描画が頼まれたあとに目印を置き、GPU がそこまで終えたかを、画面を止めずに見る。
      timer.current = setTimeout(() => {
        const mark = context.fenceSync(context.SYNC_GPU_COMMANDS_COMPLETE, 0);
        context.flush();
        const look = () => {
          const took = performance.now() - started;
          const done =
            !mark ||
            context.isContextLost() ||
            context.getSyncParameter(mark, context.SYNC_STATUS) === context.SIGNALED;
          if (!done && took < 5000) {
            timer.current = setTimeout(look, 30);
            return;
          }
          if (mark) context.deleteSync(mark);
          now.quick = took < 60 ? now.quick + 1 : 0;
          if (!alwaysRest && now.quick >= 8) {
            now.quick = 0;
            onChange({ ...effort, rest: false });
            return;
          }
          timer.current = setTimeout(() => invalidate(), Math.min(700, Math.max(60, took)));
        };
        look();
      }, 0);
      return;
    }
    // 開いた直後（形や影を用意しているあいだ）と、別の画面から戻った直後は数えない。
    now.warm += delta;
    if (now.warm < 2 || delta > 2) return;
    now.frames++;
    now.time += delta;
    if (now.time < 1.5) return;
    const fps = now.frames / now.time;
    now.frames = 0;
    now.time = 0;
    const dpr = gl.getPixelRatio();
    now.slow = fps < 15 ? now.slow + 1 : 0;
    if (now.slow >= 2 && dpr > 0.7) {
      now.slow = 0;
      onChange({ scale: (effort.scale * 0.66) / dpr, rest: false });
    } else if (now.slow >= 2 && fps < 10) {
      onChange({ ...effort, rest: true });
    } else if (fps < 42 && dpr > 1) {
      onChange({ scale: effort.scale * Math.max(1 / dpr, 0.82), rest: false });
    }
  });
  return null;
}

export interface GardenSky {
  season: Season;
  weather: GardenWeather;
  hour: number;
  evening: boolean;
}

export function GardenScene({
  placed,
  layout,
  page,
  sky,
  palette,
  quality,
  selected,
  visitors,
  tags,
  events,
  watering,
  bloom,
  insets,
  onBed,
}: {
  /** 描く花壇（placeBeds）。 */
  placed: PlacedBed[];
  layout: GardenLayout;
  page: number;
  sky: GardenSky;
  palette: PlazaPalette;
  quality: QualitySettings;
  selected: string | null;
  visitors: readonly { id: VisitorId; personId: string }[];
  tags: TagRegistry;
  events: React.RefObject<Map<string, BedEvent>>;
  /** 水をやった花壇と時刻（じょうろを出す）。 */
  watering: { personId: string; at: number } | null;
  /** 咲いた花壇と時刻・花の色（花びらが舞う）。 */
  bloom: { personId: string; at: number; colors: string[] } | null;
  insets: GardenInsets;
  onBed: (personId: string) => void;
}) {
  const at = (personId: string | null | undefined) =>
    placed.find((entry) => entry.bed.personId === personId) ?? null;
  const focus = at(selected);
  const dpr = Math.min(Math.max(window.devicePixelRatio || 1, quality.dpr[0]), quality.dpr[1]);
  const low = quality.quality === 'low';
  const [effort, setEffort] = useState<Effort>({ scale: low ? 0.66 : 1, rest: low });
  const detail = low ? 0 : 1;
  const shadows = !low;
  const lit = palette.night || sky.evening;
  const wet = sky.weather === 'rain' || sky.weather === 'snow';

  return (
    <Canvas
      shadows={shadows ? (quality.quality === 'high' ? 'soft' : 'percentage') : false}
      dpr={dpr * effort.scale}
      onCreated={({ gl }) => {
        // 1つずつ誤りを確かめると、そのたびに描画の列が空くまで、画面全体が待つ。
        gl.debug.checkShaderErrors = import.meta.env.DEV;
      }}
      frameloop={effort.rest ? 'demand' : 'always'}
      gl={{
        antialias: !low,
        powerPreference: 'high-performance',
        toneMapping: THREE.NeutralToneMapping,
      }}
      camera={{ fov: 34, near: 0.1, far: 80, position: [0, 8, 10] }}
      className="garden-canvas"
    >
      <GardenLight
        palette={palette}
        hour={sky.hour}
        lit={lit}
        weather={sky.weather}
        layout={layout}
        page={page}
        shadowSize={shadows ? (quality.quality === 'high' ? 2048 : 1024) : 0}
      />
      <KeepSmooth effort={effort} alwaysRest={low} onChange={setEffort} />
      <GardenCamera layout={layout} page={page} focus={focus} insets={insets} />
      <GardenGround
        palette={palette}
        season={sky.season}
        layout={layout}
        page={page}
        lit={lit}
        shadows={shadows}
        detail={detail}
      />
      <GardenBeds placed={placed} shadows={shadows} onBed={onBed} />
      <Flora
        placed={placed}
        layout={layout}
        page={page}
        palette={palette}
        hour={sky.hour}
        evening={sky.evening}
        quality={quality}
        shadows={shadows}
        detail={detail}
        windy={sky.weather === 'rain'}
        focus={focus}
        events={events}
      />
      <GardenVisitors visitors={visitors} placed={placed} heightOf={heightOf} />
      {wet && (
        <GardenWeatherFall
          kind={sky.weather === 'snow' ? 'snow' : 'rain'}
          count={low ? 200 : quality.quality === 'medium' ? 420 : 750}
          x={pageX(page, layout)}
        />
      )}
      {focus && <Ring x={focus.x} z={focus.z} />}
      <WateringCan target={at(watering?.personId)} at={watering?.at ?? 0} />
      <BloomBurst
        target={at(bloom?.personId)}
        at={bloom?.at ?? 0}
        colors={bloom?.colors ?? NO_COLORS}
      />
      <TagProjector
        placed={placed}
        visitors={visitors}
        selected={focus ? selected : null}
        tags={tags}
      />
    </Canvas>
  );
}

const NO_COLORS: readonly string[] = ['#ffffff'];

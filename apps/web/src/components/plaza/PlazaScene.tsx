import type { BuildingId, PlazaDecor, PortalId, SeatRef, WeatherVariant } from '@family-tree/plaza';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import * as THREE from 'three';
import type { PlazaConnection } from '@/lib/plaza/connection';
import type { PlazaState } from '@/lib/plaza/state';
import { Avatar } from './avatar/Avatar';
import { DustProvider } from './avatar/Dust';
import { CameraRig, type CameraView } from './controls/CameraRig';
import { LocalPlayer } from './controls/LocalPlayer';
import { LabelProjector, type LabelRegistry } from './Labels';
import { atmosphereOf } from './look/atmosphere';
import { Light } from './look/Light';
import { firstPace, nextPace, type Pace, PaceMeter, paces, pixelRatio, START } from './look/pace';
import { frameloopOf, Rest } from './look/Rest';
import { loadWorld, sendLayers, type WorldAssets } from './look/world';
import type { PlazaPalette } from './palette';
import type { QualitySettings } from './quality';
import { MAX_PUSHERS, windUniforms } from './wind';
import { BenchTaps } from './world/Benches';
import { BoardPapers } from './world/Board';
import { Butterflies } from './world/Butterflies';
import { CoinToss, FountainWatcher } from './world/CoinToss';
import { Fireworks, type FireworksProps } from './world/Fireworks';
import { GiftBoxes } from './world/GiftBoxes';
import { Glows } from './world/Glows';
import { Grass } from './world/Grass';
import { Ground } from './world/Ground';
import { Meadow } from './world/Meadow';
import { Pet, PetWatcher } from './world/Pet';
import { BuildingWatcher, Portals, PortalWatcher } from './world/Portals';
import { SeasonalDecor } from './world/Seasonal';
import { SeatWatcher } from './world/Seats';
import { Signs } from './world/Signs';
import { SkyDome } from './world/SkyDome';
import { Structures } from './world/Structures';
import { Trees } from './world/Trees';
import { Water } from './world/Water';
import { WeatherLayer } from './world/Weather';

/** ほかの人の位置を補間する（アバターより先に動かす）。 */
function Interpolator({ state }: { state: PlazaState }) {
  useFrame((_, dt) => state.interpolate(Math.min(dt, 0.05)));
  return null;
}

function Players({
  state,
  crowned,
  onPlayer,
  onPet,
}: {
  state: PlazaState;
  crowned: ReadonlySet<string>;
  onPlayer?: (id: string) => void;
  onPet?: (owner: string) => void;
}) {
  useSyncExternalStore(state.subscribe, state.getVersion);
  return (
    <>
      {state.list().map((player) => {
        const pose = state.poses.get(player.id);
        if (!pose) return null;
        const other = player.id !== state.selfId;
        return (
          <group key={player.id}>
            <Avatar
              config={player.avatar}
              pose={pose}
              self={!other}
              signal={() => state.emotes.get(player.id)}
              neighbors={() => state.poses.values()}
              crowned={crowned.has(player.id)}
              onTap={onPlayer && other ? () => onPlayer(player.id) : undefined}
            />
            {/* おとものペット（#44）。位置は持ち主から、この画面で作る。 */}
            {player.pet && (
              <Pet
                key={player.pet.item}
                ownerId={player.id}
                pet={player.pet}
                owner={pose}
                patAt={() => state.pats.get(player.id) ?? null}
                onTap={onPet && other ? () => onPet(player.id) : undefined}
              />
            )}
          </group>
        );
      })}
    </>
  );
}

/** 風を吹かせ、アバターの足元の草花をよけさせる。 */
function WindDriver({ state }: { state: PlazaState }) {
  useFrame((_, dt) => {
    windUniforms.uTime.value += Math.min(dt, 0.05);
    const self = state.selfId ? state.poses.get(state.selfId) : undefined;
    const poses = [...state.poses.values()];
    if (self) {
      poses.sort(
        (a, b) => Math.hypot(a.x - self.x, a.z - self.z) - Math.hypot(b.x - self.x, b.z - self.z),
      );
    }
    for (let i = 0; i < MAX_PUSHERS; i++) {
      const pose = poses[i];
      const slot = windUniforms.uPushers.value[i]!;
      if (pose) slot.set(pose.x, 0.85, pose.z);
      else slot.set(0, 0, 0);
    }
  });
  return null;
}

/** タップした行き先に、ぽわんと広がる輪。 */
function TargetMarker({ state }: { state: PlazaState }) {
  const mesh = useRef<THREE.Mesh>(null);
  const material = useMemo(
    () => new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, depthWrite: false }),
    [],
  );
  const born = useRef(0);
  const last = useRef<unknown>(null);
  useFrame(({ clock }) => {
    // 道順の途中ではなく、最後の行き先に輪を出す。
    const target = state.input.route.at(-1) ?? state.input.target;
    if (!mesh.current) return;
    if (!target) {
      mesh.current.visible = false;
      last.current = null;
      return;
    }
    if (target !== last.current) {
      last.current = target;
      born.current = clock.elapsedTime;
    }
    const age = clock.elapsedTime - born.current;
    mesh.current.visible = true;
    mesh.current.position.set(target.x, 0.05, target.z);
    const pulse = (age * 1.4) % 1;
    mesh.current.scale.setScalar(0.5 + pulse * 0.7 + Math.max(0, 0.4 - age) * 1.2);
    material.opacity = 0.85 * (1 - pulse);
  });
  return (
    <mesh ref={mesh} material={material} rotation={[-Math.PI / 2, 0, 0]} visible={false}>
      <ringGeometry args={[0.32, 0.42, 36]} />
    </mesh>
  );
}

/** この端末で決まった段（ひろばを出入りしても、覚えておく）。 */
let settled = firstPace;

/** こま送りを見て、描く重さを1段ずつ上げ下げする。 */
function usePace(adaptive: boolean): {
  pace: Pace;
  /** 始めの段より、細かくしているか。 */
  raised: boolean;
  onVerdict: (verdict: 'slow' | 'smooth') => void;
} {
  const [current, setCurrent] = useState(settled);
  return {
    pace: paces[adaptive ? current.step : START]!,
    raised: adaptive && current.step < START,
    onVerdict: (verdict) => {
      if (!adaptive) return;
      settled = nextPace(current, verdict, performance.now() / 1000);
      setCurrent(settled);
    },
  };
}

/** 画面の大きさと段から、描く細かさを決める。 */
function Sharpness({
  pace,
  limit,
  onRatio,
}: {
  pace: Pace;
  limit: [number, number];
  /** Canvas の dpr に渡す（state.setDpr で変えると、次に描き直したときに Canvas の値へ戻ってしまう）。 */
  onRatio: (ratio: number) => void;
}) {
  const { width, height } = useThree((state) => state.size);
  const native = THREE.MathUtils.clamp(window.devicePixelRatio, ...limit);
  const ratio = pixelRatio(pace, width, height, native);
  useLayoutEffect(() => onRatio(ratio), [onRatio, ratio]);
  return null;
}

function PaceKeeper({
  raised,
  onVerdict,
}: {
  raised: boolean;
  onVerdict: (verdict: 'slow' | 'smooth') => void;
}) {
  const meter = useMemo(() => new PaceMeter(), []);
  const born = useRef(0);
  useFrame((_, dt) => {
    // 幕が開いてすぐは、絵の用意で引っかかるので、待つ。
    born.current += Math.min(dt, 0.1);
    const verdict = born.current > 0.6 ? meter.add(dt, raised) : null;
    if (verdict) onVerdict(verdict);
  });
  return null;
}

const pause = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));

/**
 * 建物と草木を、隠したまま用意する（描き方の組み立ては、画面を止めずに進む）。
 * できたら onBuilt、何こまか描いて落ち着いたら onSettled。
 */
function Backstage({
  world,
  onBuilt,
  onSettled,
  light,
}: {
  world: WorldAssets;
  light: boolean;
  onBuilt: () => void;
  onSettled: () => void;
}) {
  const { gl, scene, camera } = useThree();
  const calls = useRef({ onBuilt, onSettled });
  calls.current = { onBuilt, onSettled };
  const built = useRef(false);
  const seen = useRef<{ frames: number; time: number; done: boolean; first?: number }>({
    frames: 0,
    time: 0,
    done: false,
  });
  useEffect(() => {
    let alive = true;
    const prepare = async () => {
      if (world.normals) {
        // 空の映りこみができてから組み立てる（あとから加わると、組み立て直しになる）。
        while (alive && !scene.environment) await pause(16);
        await sendLayers(gl, world, () => alive);
      }
      if (alive) await gl.compileAsync(scene, camera);
    };
    void Promise.race([prepare().catch(() => undefined), pause(5000)]).then(() => {
      if (!alive) return;
      built.current = true;
      gl.shadowMap.needsUpdate = true;
      calls.current.onBuilt();
    });
    return () => {
      alive = false;
    };
  }, [gl, scene, camera, world]);
  useFrame((_, dt) => {
    const now = seen.current;
    if (!built.current || now.done) return;
    // GPU のない端末では、描かずに進むこまもある（look/Rest.tsx）。描いた枚数で数える。
    if (light) {
      now.first ??= gl.info.render.frame;
      now.frames = gl.info.render.frame - now.first;
    } else now.frames++;
    now.time += dt;
    // 初めの1こまは、絵を GPU へ送るので長い。そのあとの、ふつうの速さのこまを待つ。
    // GPU のない端末では、どのこまも長い。絵を送り終えた次のこまで、幕を開ける。
    if (
      light ? now.frames > 1 : (now.frames > 4 && dt < 0.08) || (now.frames > 3 && now.time > 1.5)
    ) {
      now.done = true;
      calls.current.onSettled();
    }
  });
  return null;
}

/** 素材が届かないとき（電波が弱いなど）に、幕を上げて、地面とみんなの姿だけを先に見せるまでの長さ。 */
const PATIENCE = 9000;

/** 幕の上げ下げ。遅れて届いたときは、一度そっと幕を下ろし、出そろえてから上げる。 */
function useCurtain(assets: WorldAssets | null) {
  const [open, setOpen] = useState(false);
  const [staged, setStaged] = useState<WorldAssets | null>(null);
  const [built, setBuilt] = useState(false);
  const late = useRef(false);
  useEffect(() => {
    if (assets) return;
    const timer = setTimeout(() => {
      late.current = true;
      setOpen(true);
    }, PATIENCE);
    return () => clearTimeout(timer);
  }, [assets]);
  useEffect(() => {
    if (!assets) return;
    if (!late.current) {
      setStaged(assets);
      return;
    }
    setOpen(false);
    const timer = setTimeout(() => setStaged(assets), 400);
    return () => clearTimeout(timer);
  }, [assets]);
  /** 描き始めてよいか。用意ができるまでは描かず、描き方の組み立てを、まとめて一度に済ませる。 */
  const running = built || (open && !staged);
  return {
    open,
    staged,
    built,
    running,
    onBuilt: () => setBuilt(true),
    onSettled: () => setOpen(true),
  };
}

/** 建物の形と質感を読む。届くまでは null。 */
function useWorld(light: boolean): WorldAssets | null {
  const [assets, setAssets] = useState<WorldAssets | null>(null);
  useEffect(() => {
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const load = (wait: number) =>
      loadWorld(light).then(
        (loaded) => alive && setAssets(loaded),
        (error) => {
          // 電波が切れたときなど。少し待って、読み直す。
          console.warn('plaza world', error);
          if (alive) timer = setTimeout(() => void load(Math.min(wait * 2, 30_000)), wait);
        },
      );
    void load(1500);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [light]);
  return assets;
}

export function PlazaScene({
  state,
  connection,
  view,
  palette,
  quality,
  labels,
  decor,
  banners,
  crowned,
  onTap,
  onNearPortal,
  onNearBuilding,
  weather,
  fireworks,
  onBench,
  onNearSeat,
  onPlayer,
  boardPapers = 0,
  coinTossAt = null,
  onNearFountain,
  onPet,
  onNearPet,
}: {
  state: PlazaState;
  connection: PlazaConnection;
  view: CameraView;
  palette: PlazaPalette;
  quality: QualitySettings;
  labels: LabelRegistry;
  /** 季節と誕生日の飾り（届くまでは null）。 */
  decor: PlazaDecor | null;
  banners: { birthday: string | null; newYear: string };
  /** 今日が誕生日の人（アバターに王冠）。 */
  crowned: ReadonlySet<string>;
  onTap?: () => void;
  /** 入口の前で立ち止まった／離れた。 */
  onNearPortal?: (id: PortalId | null) => void;
  /** お店などの建物の前で立ち止まった／離れた。 */
  onNearBuilding?: (id: BuildingId | null) => void;
  /** お天気玉のお天気（#28）。 */
  weather?: WeatherVariant | null;
  /** 花火（大みそか・誕生日の夜・花火セット、#28・#40）。上がらないときは null。 */
  fireworks?: FireworksProps | null;
  /** ベンチを押した（#39）と、近くに空いている席がある／なくなった。 */
  onBench?: (bench: number) => void;
  onNearSeat?: (seat: SeatRef | null) => void;
  /** ほかの人のアバターを押した（その人のカードを出す、#41）。 */
  onPlayer?: (id: string) => void;
  /** 掲示板に貼ってある紙の数（募集中・開催中のトーナメント、#42）。 */
  boardPapers?: number;
  /** 噴水にコインを投げた時刻と、噴水の近くにいるか（#43）。 */
  coinTossAt?: number | null;
  onNearFountain?: (near: boolean) => void;
  /** ほかの人のペットを押した・近くにいる（なでる、#44）。 */
  onPet?: (owner: string) => void;
  onNearPet?: (owner: string | null) => void;
}) {
  const light = quality.quality === 'low';
  const air = useMemo(() => atmosphereOf(palette), [palette]);
  const curtain = useCurtain(useWorld(light));
  const assets = curtain.staged;
  const { pace, raised, onVerdict } = usePace(!light);
  const [ratio, setRatio] = useState(Math.min(1, quality.dpr[1]));
  return (
    <>
      <Canvas
        flat
        shadows={light ? 'basic' : 'percentage'}
        dpr={ratio}
        // 軽い画質では、組み立てに時間がかかるので、幕の下でも歩けるように、始めから動かす
        // （1枚ごとに休みを入れるのは Rest）。
        frameloop={light || curtain.running ? frameloopOf(quality) : 'never'}
        gl={{ antialias: !light, powerPreference: 'high-performance' }}
        camera={{ fov: 45, near: 0.1, far: 700, position: [0, 30, 40] }}
        className="plaza-canvas"
      >
        <Rest quality={quality} />
        <color attach="background" args={[air.horizon]} />
        <Sharpness pace={pace} limit={quality.dpr} onRatio={setRatio} />
        {curtain.open && assets && <PaceKeeper raised={raised} onVerdict={onVerdict} />}
        {assets && (
          <Backstage
            world={assets}
            light={light}
            onBuilt={curtain.onBuilt}
            onSettled={curtain.onSettled}
          />
        )}
        <Light
          air={air}
          quality={quality.quality}
          assets={assets}
          shown={curtain.built}
          shadowEvery={pace.shadowEvery}
        />
        <SkyDome air={air} light={light} />
        <Ground air={air} assets={assets} />
        {assets && (
          <group visible={curtain.built}>
            <Structures assets={assets} state={state} beam={air.mood === 'day' ? 0 : air.lamp} />
            <Signs assets={assets} lit={Math.min(1, air.lamp)} />
            <Portals assets={assets} state={state} />
            <BoardPapers papers={boardPapers} />
            <Grass air={air} assets={assets} count={quality.grass} share={pace.grass} />
            <Meadow air={air} colors={palette.flowers} count={quality.flowers} light={light} />
            <Trees air={air} quality={quality.quality} />
            <Glows assets={assets} strength={air.lamp} />
            <Water air={air} drops={light ? 60 : 220} />
          </group>
        )}
        <BenchTaps onBench={onBench} />
        <Butterflies count={air.snow > 0.3 ? 0 : quality.butterflies} />
        {decor && (
          <SeasonalDecor
            decor={decor}
            night={decor.evening || palette.night}
            lowQuality={light}
            birthdayBanner={banners.birthday}
            newYearBanner={banners.newYear}
          />
        )}
        {weather && <WeatherLayer variant={weather} scale={light ? 0.4 : 1} />}
        {fireworks && <Fireworks {...fireworks} quality={quality.quality} night={palette.night} />}
        {onNearPortal && <PortalWatcher state={state} onNear={onNearPortal} />}
        {onNearBuilding && <BuildingWatcher state={state} onNear={onNearBuilding} />}
        {onNearSeat && <SeatWatcher state={state} onNear={onNearSeat} />}
        {onNearFountain && <FountainWatcher state={state} onNear={onNearFountain} />}
        {onNearPet && <PetWatcher state={state} onNear={onNearPet} />}
        <CoinToss state={state} tossedAt={coinTossAt} />
        <TargetMarker state={state} />
        <GiftBoxes state={state} />
        <DustProvider>
          <Interpolator state={state} />
          <LocalPlayer state={state} connection={connection} view={view} />
          <Players state={state} crowned={crowned} onPlayer={onPlayer} onPet={onPet} />
        </DustProvider>
        <CameraRig state={state} view={view} onTap={onTap} waiting={!curtain.open} />
        <LabelProjector state={state} registry={labels} />
        <WindDriver state={state} />
      </Canvas>
      {/* 出そろうまでの幕：これから見える空の色。押す・歩くは、幕の下でもできる。 */}
      <div
        className="plaza-veil"
        data-open={curtain.open}
        aria-hidden
        style={{
          background: `linear-gradient(${air.zenith}, ${air.middle} 45%, ${air.horizon} 82%, ${air.halo})`,
        }}
      />
    </>
  );
}

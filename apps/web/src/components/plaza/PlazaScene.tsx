import type { BuildingId, PlazaDecor, PortalId, SeatRef, WeatherVariant } from '@family-tree/plaza';
import { Canvas, useFrame } from '@react-three/fiber';
import { useMemo, useRef, useSyncExternalStore } from 'react';
import * as THREE from 'three';
import type { AquariumSection, DisplayedFish } from '@/lib/api';
import type { PlazaConnection } from '@/lib/plaza/connection';
import type { PlazaState } from '@/lib/plaza/state';
import { Avatar } from './avatar/Avatar';
import { DustProvider } from './avatar/Dust';
import { CameraRig, type CameraView } from './controls/CameraRig';
import { LocalPlayer } from './controls/LocalPlayer';
import { LabelProjector, type LabelRegistry } from './Labels';
import type { PlazaPalette } from './palette';
import type { QualitySettings } from './quality';
import { MAX_PUSHERS, windUniforms } from './wind';
import { AquariumTank } from './world/Aquarium';
import { BulletinBoard } from './world/Board';
import { CoinToss, FountainWatcher } from './world/CoinToss';
import { Fireworks, type FireworksProps } from './world/Fireworks';
import { Fountain } from './world/Fountain';
import { GiftBoxes } from './world/GiftBoxes';
import { Ground } from './world/Ground';
import { Meadow } from './world/Meadow';
import { Pet, PetWatcher } from './world/Pet';
import { PlazaSquare } from './world/PlazaSquare';
import { Buildings, BuildingWatcher, Portals, PortalWatcher } from './world/Portals';
import { Butterflies, Clouds, Trees } from './world/Scenery';
import { SeasonalDecor } from './world/Seasonal';
import { SeatWatcher } from './world/Seats';
import { SkyDome } from './world/SkyDome';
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
  aquarium = [],
  onAquariumFish,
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
  /** みんなの水槽に飾った魚（#37）と、魚を押したとき。 */
  aquarium?: AquariumSection[];
  onAquariumFish?: (section: AquariumSection, fish: DisplayedFish) => void;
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
  return (
    <Canvas
      flat
      dpr={quality.dpr}
      gl={{ antialias: quality.quality !== 'low', powerPreference: 'high-performance' }}
      camera={{ fov: 45, near: 0.1, far: 700, position: [0, 30, 40] }}
      className="plaza-canvas"
    >
      <color attach="background" args={[palette.skyHorizon]} />
      <fog attach="fog" args={[palette.fog, palette.fogNear, palette.fogFar]} />
      <hemisphereLight args={[palette.hemiSky, palette.hemiGround, palette.hemiIntensity]} />
      <directionalLight
        position={[30, 50, 20]}
        intensity={palette.sunIntensity}
        color={palette.sun}
      />
      <SkyDome palette={palette} />
      <Ground palette={palette} segments={quality.quality === 'low' ? 70 : 150} />
      <Meadow palette={palette} flowerCount={quality.flowers} grassCount={quality.grass} />
      <PlazaSquare palette={palette} onBench={onBench} />
      <Fountain palette={palette} />
      <Trees palette={palette} />
      {quality.quality !== 'low' && <Clouds night={palette.night} />}
      <Butterflies count={quality.butterflies} />
      {decor && (
        <SeasonalDecor
          decor={decor}
          night={decor.evening || palette.night}
          lowQuality={quality.quality === 'low'}
          birthdayBanner={banners.birthday}
          newYearBanner={banners.newYear}
        />
      )}
      {weather && <WeatherLayer variant={weather} scale={quality.quality === 'low' ? 0.4 : 1} />}
      {fireworks && <Fireworks {...fireworks} quality={quality.quality} night={palette.night} />}
      <Portals palette={palette} state={state} />
      {onNearPortal && <PortalWatcher state={state} onNear={onNearPortal} />}
      <Buildings
        palette={palette}
        state={state}
        models={{
          aquarium: <AquariumTank sections={aquarium} onFish={onAquariumFish} />,
          board: <BulletinBoard palette={palette} papers={boardPapers} />,
        }}
      />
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
      <CameraRig state={state} view={view} onTap={onTap} />
      <LabelProjector state={state} registry={labels} />
      <WindDriver state={state} />
    </Canvas>
  );
}

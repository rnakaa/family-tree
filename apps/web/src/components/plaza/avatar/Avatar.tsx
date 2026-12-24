import {
  type AvatarConfig,
  avatarColor,
  avatarKey,
  type Emote,
  hairColors,
  RUN_SPEED,
  SITTING,
  skinColors,
  WALK_SPEED,
  wearItem,
} from '@family-tree/plaza';
import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import type { Pose } from '@/lib/plaza/state';
import { soft } from '../look/surface';
import { detectQuality } from '../quality';
import { type Tappable, tappables } from '../world/tappables';
import { useDust } from './Dust';
import { blobShadowTexture, type Expression, FaceCanvas } from './face';
import { hairAsset } from './hair';
import { HEAD_RADIUS, headGeometry, headScale } from './head';
import { damp, dampAngle, shortestAngle, spring, stepSpring } from './motion';
import { clothMaterial, disposeCloth } from './wear/materials';
import { AccessoryModel, HatModel, SkirtModel } from './wear/Wear';

const PANTS = '#4d5673';
/** ベンチの座面の高さ（建物と一緒に描くベンチと合わせる、#39）。 */
const SEAT_HEIGHT = 0.46;
/** 誕生日の人は、この日だけ金のかんむりをかぶる（rnakaa/family-tree#10）。 */
const BIRTHDAY_HAT = 'crown-gold';

/** 体の形（下がふくらんだ釣り鐘）。 */
const torsoGeometry = new THREE.LatheGeometry(
  [
    [0, 0.3],
    [0.25, 0.3],
    [0.3, 0.35],
    [0.285, 0.48],
    [0.225, 0.64],
    [0.15, 0.75],
    [0.06, 0.8],
    [0, 0.8],
  ].map(([x, y]) => new THREE.Vector2(x!, y!)),
  28,
);
const legGeometry = new THREE.CapsuleGeometry(0.072, 0.13, 4, 10).translate(0, -0.12, 0);
const footGeometry = new THREE.SphereGeometry(1, 14, 10)
  .scale(0.085, 0.06, 0.12)
  .translate(0, -0.29, 0.03);
const armGeometry = new THREE.CapsuleGeometry(0.06, 0.14, 4, 10).translate(0, -0.12, 0);
const handGeometry = new THREE.SphereGeometry(0.072, 14, 10).translate(0, -0.27, 0);
const shadowGeometry = new THREE.CircleGeometry(0.46, 24).rotateX(-Math.PI / 2);
/** ほかの人のアバターを押しやすくする、見えない筒（#41）。 */
const hitGeometry = new THREE.CylinderGeometry(0.5, 0.5, 1.7, 10).translate(0, 0.85, 0);
const hitMaterial = new THREE.MeshBasicMaterial({
  transparent: true,
  opacity: 0,
  depthWrite: false,
  colorWrite: false,
});
const ringGeometry = new THREE.RingGeometry(0.5, 0.6, 40).rotateX(-Math.PI / 2);

/** 身ぶりの長さ（秒）。ひまなときの「のび」と「あくび」も同じ仕組みで動かす。 */
type Action = Emote | 'stretch' | 'yawn' | 'hop';
const durations: Record<Action, number> = {
  hop: 0.45,
  wave: 1.7,
  jump: 0.95,
  spin: 1.0,
  nod: 0.9,
  dance: 2.4,
  stretch: 1.8,
  yawn: 1.6,
};
const faces: Record<Action, Expression> = {
  hop: 'happy',
  wave: 'happy',
  jump: 'happy',
  spin: 'happy',
  nod: 'wink',
  dance: 'happy',
  stretch: 'blink',
  yawn: 'sleepy',
};

/** 外から身ぶりを伝える（at が変わったら1回だけ動く）。 */
export interface EmoteSignal {
  e: Emote | 'hop';
  at: number;
}

/** 体の高さと体つき（0〜100）を、大きさの倍率にする。 */
export function bodyScale(config: AvatarConfig): { height: number; build: number } {
  return {
    height: 0.88 + (config.body.height / 100) * 0.28,
    build: 0.85 + (config.body.build / 100) * 0.35,
  };
}

/** 頭のてっぺんの高さ（足元から）。名前札の位置に使う。 */
export function headTop(config: AvatarConfig): number {
  return 0.8 * bodyScale(config).height + 0.34 + HEAD_RADIUS * 1.15;
}

interface Anim {
  yaw: number;
  walk: number;
  run: number;
  phase: number;
  lastSign: boolean;
  prevWalk: number;
  squash: ReturnType<typeof spring>;
  headPitch: ReturnType<typeof spring>;
  headYaw: ReturnType<typeof spring>;
  lookTarget: number;
  nextLook: number;
  nextBlink: number;
  blinkUntil: number;
  secondBlinkAt: number;
  drop: number;
  dropVelocity: number;
  action: { kind: Action; start: number; launched: boolean } | null;
  lastSignal: number;
  idleSince: number;
  nextIdleAction: number;
  greeted: Set<Pose>;
  greetAt: number;
  /** ベンチに座っている度合い（0〜1、#39）。 */
  sit: number;
}

function envelope(k: number): number {
  const ease = (x: number) => x * x * (3 - 2 * x);
  return ease(Math.min(1, k * 5)) * ease(Math.min(1, (1 - k) * 5));
}

export function Avatar({
  config,
  pose,
  self = false,
  signal,
  neighbors,
  preview = false,
  pointer,
  crowned = false,
  onTap,
}: {
  config: AvatarConfig;
  pose: Pose;
  self?: boolean;
  signal?: () => EmoteSignal | undefined;
  neighbors?: () => Iterable<Pose>;
  /** アバター作りの画面：土ぼこりや足元の輪を出さず、カーソルの方を見る。 */
  preview?: boolean;
  /** カーソルの位置（-1〜1）。 */
  pointer?: { x: number; y: number };
  /** 今日が誕生日（帽子のかわりに、かんむり）。 */
  crowned?: boolean;
  /** 押したとき（ほかの人のカードを出す、#41）。 */
  onTap?: () => void;
}) {
  const dust = useDust();
  const root = useRef<THREE.Group>(null);
  const yawGroup = useRef<THREE.Group>(null);
  const body = useRef<THREE.Group>(null);
  const head = useRef<THREE.Group>(null);
  const hipL = useRef<THREE.Group>(null);
  const hipR = useRef<THREE.Group>(null);
  const armL = useRef<THREE.Group>(null);
  const armR = useRef<THREE.Group>(null);
  const shadow = useRef<THREE.Mesh>(null);
  const ring = useRef<THREE.Mesh>(null);
  const hit = useRef<THREE.Mesh>(null);
  const tap = useRef(onTap);
  tap.current = onTap;
  const tappable = !!onTap;
  useEffect(() => {
    const target = hit.current;
    if (!tappable || !target) return;
    (target.userData as Partial<Tappable>).onTap = () => tap.current?.();
    tappables.add(target);
    return () => {
      tappables.delete(target);
    };
  }, [tappable]);

  const { parts } = config;
  const skin = skinColors[parts.skin] ?? skinColors[0];
  const hairColor = hairColors[parts.hairColor] ?? hairColors[0];
  const clothes = avatarColor(config);
  const scale = bodyScale(config);

  const outfit = config.outfit;
  const topId = outfit?.top ?? null;
  const bottomId = outfit?.bottom ?? null;
  const bottomItem = wearItem(bottomId);
  const hatItem = wearItem(crowned ? BIRTHDAY_HAT : outfit?.hat);
  const accessoryItem = wearItem(outfit?.accessory);
  // スカートのときは、足はタイツの色。
  const skirted = bottomItem?.style === 'skirt' || bottomItem?.style === 'tutu';

  const materials = useMemo(() => {
    const bottom = wearItem(bottomId);
    const legs =
      bottom?.style === 'skirt' || bottom?.style === 'tutu'
        ? soft(bottom.accent ?? PANTS, { weave: true })
        : clothMaterial(bottom, PANTS);
    return {
      body: clothMaterial(wearItem(topId), clothes),
      // 肌は、影の境目に赤みがにじむ。
      skin: soft(skin, { roughness: 0.62, bleed: 0.75 }),
      pants: legs,
      hair: soft(hairColor, { side: THREE.DoubleSide, roughness: 0.48, bleed: 0.5 }),
      shadow: new THREE.MeshBasicMaterial({
        map: blobShadowTexture(),
        transparent: true,
        depthWrite: false,
      }),
      ring: new THREE.MeshBasicMaterial({
        color: '#ffffff',
        transparent: true,
        opacity: 0.7,
        depthWrite: false,
      }),
    };
  }, [clothes, skin, hairColor, topId, bottomId]);
  useEffect(
    () => () => {
      disposeCloth(materials.body);
      disposeCloth(materials.pants);
      for (const material of [materials.skin, materials.hair, materials.shadow, materials.ring]) {
        material.dispose();
      }
    },
    [materials],
  );

  // 顔の絵は1人に1枚。表情が変わったときだけ描き直す。
  // biome-ignore lint/correctness/useExhaustiveDependencies: 見た目の変更は下の setConfig で反映する
  const faceCanvas = useMemo(() => new FaceCanvas(config, preview ? 512 : 256), [preview]);
  const key = avatarKey(config);
  // biome-ignore lint/correctness/useExhaustiveDependencies: 見た目の中身（key）が変わったときだけ描き直す
  useEffect(() => {
    faceCanvas.setConfig(config);
  }, [faceCanvas, key]);
  useEffect(() => () => faceCanvas.dispose(), [faceCanvas]);
  const faceMaterial = useMemo(() => {
    // 顔も、頭と同じ光で照らす（夜に、目だけが光って見えないように）。
    const material = soft('#ffffff', {
      map: faceCanvas.texture,
      transparent: true,
      depthWrite: false,
      roughness: 0.62,
      bleed: 0.75,
    });
    material.polygonOffset = true;
    material.polygonOffsetFactor = -2;
    return material;
  }, [faceCanvas]);
  useEffect(() => () => faceMaterial.dispose(), [faceMaterial]);

  const headParts = headGeometry(parts.face);
  const hair = hairAsset(parts.hair);
  const hairScale = headScale(parts.face);

  const anim = useRef<Anim>({
    yaw: pose.r,
    walk: 0,
    run: 0,
    phase: 0,
    lastSign: true,
    prevWalk: 0,
    squash: spring(),
    headPitch: spring(),
    headYaw: spring(),
    lookTarget: 0,
    nextLook: 1 + Math.random() * 3,
    nextBlink: 1 + Math.random() * 2,
    blinkUntil: 0,
    secondBlinkAt: -1,
    // 入ってきたばかりなら、空からぽとんと降ってくる。
    drop: !preview && performance.now() - pose.bornAt < 1500 ? 3.2 : 0,
    dropVelocity: 0,
    action: null,
    lastSignal: signal?.()?.at ?? 0,
    idleSince: 0,
    nextIdleAction: 10 + Math.random() * 10,
    greeted: new Set(),
    greetAt: -1,
    sit: pose.mode === SITTING ? 1 : 0,
  });

  useFrame(({ clock }, rawDt) => {
    const dt = Math.min(rawDt, 0.1);
    const a = anim.current;
    const t = clock.elapsedTime;
    if (!root.current || !yawGroup.current || !body.current || !head.current) return;
    if (!hipL.current || !hipR.current || !armL.current || !armR.current) return;

    root.current.position.set(pose.x, pose.y, pose.z);

    // 外から届いた身ぶり。
    const incoming = signal?.();
    if (incoming && incoming.at !== a.lastSignal) {
      a.lastSignal = incoming.at;
      a.action = { kind: incoming.e, start: t, launched: false };
      if (incoming.e === 'jump') a.squash.velocity += 3.5;
      if (incoming.e === 'hop') a.squash.velocity -= 2.5;
    }

    // 着地：落ちてきたら、ぎゅっとつぶれて、ぷるんと戻る。
    if (a.drop > 0 || a.dropVelocity > 0) {
      a.dropVelocity -= 24 * dt;
      a.drop += a.dropVelocity * dt;
      if (a.drop <= 0) {
        a.drop = 0;
        a.squash.velocity += Math.min(9, -a.dropVelocity * 0.55);
        if (!preview) dust(pose.x, pose.y, pose.z, 1.8, 10);
        a.dropVelocity = 0;
      }
    }

    // 身ぶりの進み具合。
    const action = a.action;
    let k = 0;
    let e = 0;
    if (action) {
      k = (t - action.start) / durations[action.kind];
      if (k >= 1) a.action = null;
      else e = envelope(k);
      if (action.kind === 'jump' && !action.launched && t - action.start > 0.12) {
        action.launched = true;
        a.dropVelocity = 6.4;
        a.drop = 0.001;
      }
    }
    const doing = a.action?.kind;

    // 向き：くるっと振り向く。曲がるときは内側へ少し傾く。
    const previousYaw = a.yaw;
    a.yaw = dampAngle(a.yaw, pose.r, 11, dt);
    const yawRate = dt > 0 ? shortestAngle(previousYaw, a.yaw) / dt : 0;
    const spin =
      doing === 'spin' ? (k < 0.5 ? 4 * k ** 3 : 1 - (-2 * k + 2) ** 3 / 2) * Math.PI * 2 : 0;
    yawGroup.current.rotation.y = a.yaw + spin;

    // ベンチに座る（#39）：腰を座面まで上げ、足を前へ投げ出して、ぶらぶらさせる。
    const seated = pose.mode === SITTING;
    a.sit = damp(a.sit, seated ? 1 : 0, 9, dt);
    const sit = a.sit;

    // 歩き方：足の運びを実際の速さに合わせるので、すべって見えない。
    const speed = pose.speed;
    a.walk = damp(a.walk, seated ? 0 : Math.min(1, speed / WALK_SPEED), 9, dt);
    a.run = damp(
      a.run,
      Math.min(1, Math.max(0, (speed - WALK_SPEED) / (RUN_SPEED - WALK_SPEED))),
      6,
      dt,
    );
    const stride = 0.46 + a.run * 0.16;
    a.phase += (Math.PI * speed * dt) / stride;
    const s = Math.sin(a.phase);
    const bounce = Math.abs(s);
    const walk = a.walk;
    const swing = walk * (0.7 + a.run * 0.35);
    const idle = 1 - walk;
    const airborne = a.drop > 0 ? 1 : 0;

    const danceBeat = doing === 'dance' ? Math.sin(t * 9) : 0;
    const dangle = Math.sin(t * 2.1) * 0.14;
    hipL.current.rotation.x =
      THREE.MathUtils.lerp(s * swing, -1.25 + dangle, sit) + danceBeat * 0.3 * e;
    hipR.current.rotation.x =
      THREE.MathUtils.lerp(-s * swing, -1.25 - dangle, sit) - danceBeat * 0.3 * e;
    hipL.current.position.y = 0.34 + Math.max(0, -Math.cos(a.phase)) * 0.05 * walk;
    hipR.current.position.y = 0.34 + Math.max(0, Math.cos(a.phase)) * 0.05 * walk;

    // 腕：ふだんは歩きに合わせて振り、身ぶりのときは身ぶりの形へ寄せる。
    const breath = Math.sin(t * 2.3) * 0.012 * idle;
    const restZ = 0.18 + a.run * 0.3 + Math.sin(t * 2.3) * 0.03 * idle;
    // 座っているときは、手をひざの上に置く。
    let leftZ = THREE.MathUtils.lerp(restZ, 0.1, sit);
    let rightZ = -leftZ;
    const leftX = THREE.MathUtils.lerp(-s * swing * 0.95, -0.6, sit);
    let rightX = THREE.MathUtils.lerp(s * swing * 0.95, -0.6, sit);
    if (airborne || doing === 'jump') {
      const up = Math.max(airborne, e);
      leftZ = THREE.MathUtils.lerp(leftZ, 2.3, up);
      rightZ = THREE.MathUtils.lerp(rightZ, -2.3, up);
    }
    switch (doing) {
      case 'wave':
        rightZ = THREE.MathUtils.lerp(rightZ, -2.55 + Math.sin(t * 13) * 0.35, e);
        rightX = THREE.MathUtils.lerp(rightX, 0.1, e);
        break;
      case 'spin':
        leftZ = THREE.MathUtils.lerp(leftZ, 1.25, e);
        rightZ = THREE.MathUtils.lerp(rightZ, -1.25, e);
        break;
      case 'dance':
        leftZ = THREE.MathUtils.lerp(leftZ, 1.4 + danceBeat * 0.9, e);
        rightZ = THREE.MathUtils.lerp(rightZ, -1.4 + danceBeat * 0.9, e);
        break;
      case 'stretch':
        leftZ = THREE.MathUtils.lerp(leftZ, 2.9, e);
        rightZ = THREE.MathUtils.lerp(rightZ, -2.9, e);
        break;
      case 'yawn':
        rightX = THREE.MathUtils.lerp(rightX, -1.9, e);
        rightZ = THREE.MathUtils.lerp(rightZ, -0.45, e);
        break;
    }
    armL.current.rotation.set(leftX, 0, leftZ);
    armR.current.rotation.set(rightX, 0, rightZ);

    // 歩き出しで伸び、止まるときにつぶれて、ぷるんと揺れる（wobble が正ならつぶれる）。
    const change = (walk - a.prevWalk) / Math.max(dt, 1e-3);
    if (change < -1.5) a.squash.velocity += -change * dt * 3.6;
    if (change > 1.5) a.squash.velocity -= change * dt * 2.4;
    a.prevWalk = walk;
    const wobble = stepSpring(a.squash, 0, 190, 6.5, dt);
    const stepSquash = (0.45 - bounce) * 0.08 * walk;
    const squash = stepSquash + wobble * 0.2 - (doing === 'stretch' ? 0.07 * e : 0);
    body.current.scale.set(1 + squash * 0.55, 1 - squash + breath, 1 + squash * 0.55);
    const hop =
      doing === 'dance'
        ? Math.abs(danceBeat) * 0.1 * e
        : doing === 'spin'
          ? Math.sin(k * Math.PI) * 0.16
          : doing === 'hop'
            ? Math.sin(k * Math.PI) * 0.14
            : 0;
    body.current.position.y =
      a.drop +
      bounce * 0.075 * walk * (1 + a.run * 0.7) +
      hop +
      sit * (SEAT_HEIGHT - 0.3 * scale.height);
    body.current.rotation.x = damp(
      body.current.rotation.x,
      walk * 0.1 + a.run * 0.14 - sit * 0.08,
      8,
      dt,
    );
    const sway = Math.sin(t * 1.35) * 0.035 * idle + danceBeat * 0.2 * e;
    body.current.rotation.z = damp(
      body.current.rotation.z,
      Math.max(-0.22, Math.min(0.22, -yawRate * 0.045)) * walk + s * 0.05 * walk + sway,
      10,
      dt,
    );

    // 近くの人を見る。新しく来た人には手を振る。
    let nearest: Pose | null = null;
    if (neighbors && !preview) {
      let best = 4.5;
      const now = performance.now();
      for (const other of neighbors()) {
        if (other === pose) continue;
        const distance = Math.hypot(other.x - pose.x, other.z - pose.z);
        if (distance < best) {
          best = distance;
          nearest = other;
        }
        if (
          distance < 9 &&
          now - other.bornAt < 2200 &&
          now - pose.bornAt > 3000 &&
          !a.greeted.has(other)
        ) {
          a.greeted.add(other);
          if (Math.random() < 0.6) a.greetAt = t + 0.4 + Math.random() * 0.7;
        }
      }
    }
    if (a.greetAt > 0 && t > a.greetAt && !a.action) {
      a.greetAt = -1;
      a.action = { kind: 'wave', start: t, launched: false };
    }

    // 頭：体より少し遅れてついてくる。ひまなときはキョロキョロする。
    if (preview && pointer) {
      a.lookTarget = THREE.MathUtils.clamp(pointer.x * 0.6, -0.6, 0.6);
    } else if (walk < 0.12) {
      if (t > a.nextLook) {
        if (nearest && Math.random() < 0.65) {
          const angle = Math.atan2(nearest.x - pose.x, nearest.z - pose.z);
          a.lookTarget = THREE.MathUtils.clamp(shortestAngle(a.yaw, angle), -1.1, 1.1);
        } else {
          a.lookTarget = Math.random() < 0.35 ? 0 : (Math.random() - 0.5) * 1.3;
        }
        a.nextLook = t + 1.8 + Math.random() * 4;
      }
    } else {
      a.lookTarget = 0;
    }
    let pitchTarget = -body.current.rotation.x * 0.7;
    if (preview && pointer) pitchTarget += THREE.MathUtils.clamp(pointer.y * 0.25, -0.25, 0.25);
    if (doing === 'nod') pitchTarget += Math.sin(k * Math.PI * 4) * 0.32 * (1 - k);
    if (doing === 'stretch' || doing === 'yawn') pitchTarget -= 0.22 * e;
    head.current.rotation.y = stepSpring(a.headYaw, a.lookTarget, 55, 9, dt);
    head.current.rotation.x = stepSpring(a.headPitch, pitchTarget, 140, 8, dt);
    head.current.rotation.z =
      -s * 0.08 * walk + Math.sin(t * 1.1) * 0.05 * idle + (doing === 'wave' ? 0.14 * e : 0);

    // ひまが続くと、のびをしたり、あくびをしたりする。
    if (walk < 0.05 && !a.action && a.drop === 0) {
      a.idleSince += dt;
      if (a.idleSince > a.nextIdleAction) {
        a.action = { kind: Math.random() < 0.5 ? 'stretch' : 'yawn', start: t, launched: false };
        a.idleSince = 0;
        a.nextIdleAction = 14 + Math.random() * 16;
      }
    } else if (walk > 0.2) {
      a.idleSince = 0;
    }

    // 足音のかわりに、足元に小さな土ぼこり。
    const sign = s >= 0;
    if (!preview && walk > 0.35 && sign !== a.lastSign) {
      const side = sign ? 0.12 : -0.12;
      dust(
        pose.x + Math.cos(a.yaw) * side,
        pose.y,
        pose.z - Math.sin(a.yaw) * side,
        0.6 + a.run * 0.8,
        1 + Math.round(a.run),
      );
    }
    a.lastSign = sign;

    // 表情：身ぶりの顔、まばたき（ときどき2回続けて）、ふだんの顔。
    if (t > a.nextBlink) {
      a.blinkUntil = t + 0.11;
      a.secondBlinkAt = Math.random() < 0.25 ? t + 0.24 : -1;
      a.nextBlink = t + 2.2 + Math.random() * 3.6;
    }
    const blinking =
      t < a.blinkUntil || (a.secondBlinkAt > 0 && t > a.secondBlinkAt && t < a.secondBlinkAt + 0.1);
    let expression: Expression = blinking ? 'blink' : 'open';
    if (a.action) {
      expression = faces[a.action.kind];
      if (a.action.kind === 'stretch' && k > 0.6) expression = 'happy';
    } else if (airborne) {
      expression = 'happy';
    }
    faceCanvas.setExpression(expression);

    // 影は、高く跳ぶほど小さく薄くなる。名前札も一緒に浮かせる。
    const lift = body.current.position.y;
    pose.lift = lift;
    if (shadow.current) shadow.current.scale.setScalar(Math.max(0.4, 1 - lift * 0.35));
    if (ring.current) {
      (ring.current.material as THREE.MeshBasicMaterial).opacity = 0.5 + Math.sin(t * 3) * 0.2;
    }
  });

  // 影を落とす・受ける。服や帽子を着替えると中身が変わるので、描き直すたびに付ける。
  // 毎こま影を描かない画質では、落とさない（止まった影が、地面に残ってしまうため）。
  useEffect(() => {
    const live = detectQuality().quality === 'high';
    yawGroup.current?.traverse((item) => {
      if (!(item instanceof THREE.Mesh) || (item.material as THREE.Material).transparent) return;
      item.castShadow = live;
      item.receiveShadow = true;
    });
  });

  const neckY = 0.8 * scale.height;
  return (
    <group ref={root}>
      <mesh
        ref={shadow}
        geometry={shadowGeometry}
        material={materials.shadow}
        position={[0, 0.03, 0]}
      />
      {tappable && <mesh ref={hit} geometry={hitGeometry} material={hitMaterial} />}
      {self && !preview && (
        <mesh
          ref={ring}
          geometry={ringGeometry}
          material={materials.ring}
          position={[0, 0.035, 0]}
        />
      )}
      <group ref={yawGroup}>
        <group ref={body}>
          <group scale={[scale.build, scale.height, scale.build]}>
            <group ref={hipL} position={[0.115, 0.34, 0]}>
              <mesh geometry={legGeometry} material={materials.pants} />
              <mesh geometry={footGeometry} material={materials.pants} />
            </group>
            <group ref={hipR} position={[-0.115, 0.34, 0]}>
              <mesh geometry={legGeometry} material={materials.pants} />
              <mesh geometry={footGeometry} material={materials.pants} />
            </group>
            <mesh geometry={torsoGeometry} material={materials.body} />
            {bottomItem && skirted && <SkirtModel item={bottomItem} />}
            {accessoryItem && <AccessoryModel item={accessoryItem} />}
            <group ref={armL} position={[0.235, 0.7, 0]}>
              <mesh geometry={armGeometry} material={materials.body} />
              <mesh geometry={handGeometry} material={materials.skin} />
            </group>
            <group ref={armR} position={[-0.235, 0.7, 0]}>
              <mesh geometry={armGeometry} material={materials.body} />
              <mesh geometry={handGeometry} material={materials.skin} />
            </group>
          </group>
          <group ref={head} position={[0, neckY, 0]}>
            <group position={[0, 0.34, 0]}>
              <mesh geometry={headParts.head} material={materials.skin} />
              <mesh geometry={headParts.face} material={faceMaterial} renderOrder={2} />
              <group scale={hairScale}>
                {hair.geometry && <mesh geometry={hair.geometry} material={materials.hair} />}
              </group>
              {hatItem && <HatModel item={hatItem} scale={hairScale} />}
            </group>
          </group>
        </group>
      </group>
    </group>
  );
}

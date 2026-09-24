import { type PlayerInfo, RUN_SPEED, WALK_SPEED } from '@family-tree/plaza';
import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import type { Pose } from '@/lib/plaza/state';
import { toon } from '../palette';
import { useDust } from './Dust';
import { blobShadowTexture, defaultFaceTextures } from './face';
import { damp, dampAngle, shortestAngle, spring, stepSpring } from './motion';

const SKIN = '#ffe1cc';
const PANTS = '#4d5673';
const HAIR = '#5a3d2b';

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
const headGeometry = new THREE.SphereGeometry(0.38, 36, 28);
/** 顔の絵を貼る、頭の前半分（少しだけ外側）。 */
export const FACE_SPAN = { phi: 1.5, theta: 1.16, center: Math.PI / 2 - 0.04 };
const faceGeometry = new THREE.SphereGeometry(
  0.383,
  36,
  28,
  Math.PI / 2 - FACE_SPAN.phi / 2,
  FACE_SPAN.phi,
  FACE_SPAN.center - FACE_SPAN.theta / 2,
  FACE_SPAN.theta,
);
/** いまは仮の髪（M2で髪型を選べるようにする）。 */
const hairGeometry = new THREE.SphereGeometry(0.398, 36, 20, 0, Math.PI * 2, 0, 1.25);
const shadowGeometry = new THREE.CircleGeometry(0.46, 24).rotateX(-Math.PI / 2);
const ringGeometry = new THREE.RingGeometry(0.5, 0.6, 40).rotateX(-Math.PI / 2);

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
}

export function Avatar({ info, pose, self }: { info: PlayerInfo; pose: Pose; self: boolean }) {
  const dust = useDust();
  const root = useRef<THREE.Group>(null);
  const yawGroup = useRef<THREE.Group>(null);
  const body = useRef<THREE.Group>(null);
  const head = useRef<THREE.Group>(null);
  const hipL = useRef<THREE.Group>(null);
  const hipR = useRef<THREE.Group>(null);
  const armL = useRef<THREE.Group>(null);
  const armR = useRef<THREE.Group>(null);
  const face = useRef<THREE.Mesh>(null);
  const shadow = useRef<THREE.Mesh>(null);
  const ring = useRef<THREE.Mesh>(null);

  const materials = useMemo(
    () => ({
      body: toon(info.avatar.color),
      skin: toon(SKIN),
      pants: toon(PANTS),
      hair: toon(HAIR),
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
    }),
    [info.avatar.color],
  );
  const faces = useMemo(() => defaultFaceTextures(), []);
  const faceMaterial = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        map: faces.open,
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
      }),
    [faces],
  );

  useEffect(
    () => () => {
      for (const material of Object.values(materials)) material.dispose();
      faceMaterial.dispose();
      faces.open.dispose();
      faces.blink.dispose();
    },
    [materials, faceMaterial, faces],
  );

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
    drop: performance.now() - pose.bornAt < 1500 ? 3.2 : 0,
    dropVelocity: 0,
  });

  useFrame(({ clock }, rawDt) => {
    const dt = Math.min(rawDt, 0.1);
    const a = anim.current;
    const t = clock.elapsedTime;
    if (!root.current || !yawGroup.current || !body.current || !head.current) return;

    root.current.position.set(pose.x, pose.y, pose.z);

    // 着地：落ちてきたら、ぎゅっとつぶれて、ぷるんと戻る。
    if (a.drop > 0) {
      a.dropVelocity -= 24 * dt;
      a.drop += a.dropVelocity * dt;
      if (a.drop <= 0) {
        a.drop = 0;
        a.squash.velocity += Math.min(9, -a.dropVelocity * 0.55);
        dust(pose.x, pose.y, pose.z, 1.8, 10);
        a.dropVelocity = 0;
      }
    }

    // 向き：くるっと振り向く。曲がるときは内側へ少し傾く。
    const previousYaw = a.yaw;
    a.yaw = dampAngle(a.yaw, pose.r, 11, dt);
    const yawRate = dt > 0 ? shortestAngle(previousYaw, a.yaw) / dt : 0;
    yawGroup.current.rotation.y = a.yaw;

    // 歩き方：足の運びを実際の速さに合わせるので、すべって見えない。
    const speed = pose.speed;
    a.walk = damp(a.walk, Math.min(1, speed / WALK_SPEED), 9, dt);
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

    hipL.current!.rotation.x = s * swing;
    hipR.current!.rotation.x = -s * swing;
    hipL.current!.position.y = 0.34 + Math.max(0, -Math.cos(a.phase)) * 0.05 * walk;
    hipR.current!.position.y = 0.34 + Math.max(0, Math.cos(a.phase)) * 0.05 * walk;
    armL.current!.rotation.x = -s * swing * 0.95;
    armR.current!.rotation.x = s * swing * 0.95;

    // 立ち止まっているときは、息をするように少しふくらみ、ゆらゆらする。
    const idle = 1 - walk;
    const breath = Math.sin(t * 2.3) * 0.012 * idle;
    const sway = Math.sin(t * 1.35) * 0.035 * idle;
    armL.current!.rotation.z = 0.18 + a.run * 0.3 + Math.sin(t * 2.3) * 0.03 * idle;
    armR.current!.rotation.z = -0.18 - a.run * 0.3 - Math.sin(t * 2.3) * 0.03 * idle;

    // 歩き出しで伸び、止まるときにつぶれて、ぷるんと揺れる（wobble が正ならつぶれる）。
    const change = (walk - a.prevWalk) / Math.max(dt, 1e-3);
    if (change < -1.5) a.squash.velocity += -change * dt * 3.6;
    if (change > 1.5) a.squash.velocity -= change * dt * 2.4;
    a.prevWalk = walk;
    const wobble = stepSpring(a.squash, 0, 190, 6.5, dt);
    const stepSquash = (0.45 - bounce) * 0.08 * walk;
    const squash = stepSquash + wobble * 0.2;
    body.current.scale.set(1 + squash * 0.55, 1 - squash + breath, 1 + squash * 0.55);
    body.current.position.y = a.drop + bounce * 0.075 * walk * (1 + a.run * 0.7);
    body.current.rotation.x = damp(body.current.rotation.x, walk * 0.1 + a.run * 0.14, 8, dt);
    body.current.rotation.z = damp(
      body.current.rotation.z,
      Math.max(-0.22, Math.min(0.22, -yawRate * 0.045)) * walk + s * 0.05 * walk + sway,
      10,
      dt,
    );

    // 頭：体より少し遅れてついてくる。ひまなときはキョロキョロする。
    if (walk < 0.12) {
      if (t > a.nextLook) {
        a.lookTarget = Math.random() < 0.35 ? 0 : (Math.random() - 0.5) * 1.3;
        a.nextLook = t + 1.8 + Math.random() * 4;
      }
    } else {
      a.lookTarget = 0;
    }
    head.current.rotation.y = stepSpring(a.headYaw, a.lookTarget, 55, 9, dt);
    head.current.rotation.x = stepSpring(a.headPitch, -body.current.rotation.x * 0.7, 140, 8, dt);
    head.current.rotation.z = -s * 0.08 * walk + Math.sin(t * 1.1) * 0.05 * idle;

    // 足音のかわりに、足元に小さな土ぼこり。
    const sign = s >= 0;
    if (walk > 0.35 && sign !== a.lastSign) {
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

    // まばたき（ときどき2回続けて）。
    if (t > a.nextBlink) {
      a.blinkUntil = t + 0.11;
      a.secondBlinkAt = Math.random() < 0.25 ? t + 0.24 : -1;
      a.nextBlink = t + 2.2 + Math.random() * 3.6;
    }
    const blinking =
      t < a.blinkUntil || (a.secondBlinkAt > 0 && t > a.secondBlinkAt && t < a.secondBlinkAt + 0.1);
    const wanted = blinking ? faces.blink : faces.open;
    if (faceMaterial.map !== wanted) {
      faceMaterial.map = wanted;
      faceMaterial.needsUpdate = true;
    }

    // 影は、高く跳ぶほど小さく薄くなる。名前札も一緒に浮かせる。
    const lift = body.current.position.y;
    pose.lift = lift;
    if (shadow.current) shadow.current.scale.setScalar(Math.max(0.4, 1 - lift * 0.35));
    if (ring.current) {
      const pulse = 0.5 + Math.sin(t * 3) * 0.2;
      (ring.current.material as THREE.MeshBasicMaterial).opacity = pulse;
    }
  });

  return (
    <group ref={root}>
      <mesh
        ref={shadow}
        geometry={shadowGeometry}
        material={materials.shadow}
        position={[0, 0.03, 0]}
      />
      {self && (
        <mesh
          ref={ring}
          geometry={ringGeometry}
          material={materials.ring}
          position={[0, 0.035, 0]}
        />
      )}
      <group ref={yawGroup}>
        <group ref={body}>
          <group ref={hipL} position={[0.115, 0.34, 0]}>
            <mesh geometry={legGeometry} material={materials.pants} />
            <mesh geometry={footGeometry} material={materials.pants} />
          </group>
          <group ref={hipR} position={[-0.115, 0.34, 0]}>
            <mesh geometry={legGeometry} material={materials.pants} />
            <mesh geometry={footGeometry} material={materials.pants} />
          </group>
          <mesh geometry={torsoGeometry} material={materials.body} />
          <group ref={armL} position={[0.235, 0.7, 0]}>
            <mesh geometry={armGeometry} material={materials.body} />
            <mesh geometry={handGeometry} material={materials.skin} />
          </group>
          <group ref={armR} position={[-0.235, 0.7, 0]}>
            <mesh geometry={armGeometry} material={materials.body} />
            <mesh geometry={handGeometry} material={materials.skin} />
          </group>
          <group ref={head} position={[0, 0.8, 0]}>
            <group position={[0, 0.34, 0]} scale={[1.04, 0.96, 1]}>
              <mesh geometry={headGeometry} material={materials.skin} />
              <mesh ref={face} geometry={faceGeometry} material={faceMaterial} renderOrder={2} />
              <mesh
                geometry={hairGeometry}
                material={materials.hair}
                rotation={[-0.42, 0, 0]}
                position={[0, 0.01, -0.01]}
              />
            </group>
          </group>
        </group>
      </group>
    </group>
  );
}

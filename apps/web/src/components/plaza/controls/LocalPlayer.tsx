import {
  groundHeight,
  type MoveMode,
  RUN_SPEED,
  resolvePosition,
  round2,
  type SeatRef,
  SITTING,
  seatSpot,
  standSpot,
  TICK_MS,
  type Vec2,
  WALK_SPEED,
} from '@family-tree/plaza';
import { useFrame } from '@react-three/fiber';
import { useEffect, useRef } from 'react';
import type { PlazaConnection } from '@/lib/plaza/connection';
import type { PlazaState, Pose } from '@/lib/plaza/state';
import { damp } from '../avatar/motion';
import type { CameraView } from './CameraRig';

const MOVE_KEYS: Record<string, [number, number]> = {
  KeyW: [0, 1],
  ArrowUp: [0, 1],
  KeyS: [0, -1],
  ArrowDown: [0, -1],
  KeyA: [-1, 0],
  ArrowLeft: [-1, 0],
  KeyD: [1, 0],
  ArrowRight: [1, 0],
};

function typing(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName);
}

/** PCのキー操作。入力欄に文字を打っているあいだは歩かない。 */
function useKeyboard(state: PlazaState) {
  useEffect(() => {
    const down = (event: KeyboardEvent) => {
      if (typing(event.target) || event.metaKey || event.ctrlKey || event.altKey) return;
      if (event.code in MOVE_KEYS) {
        state.input.keys.add(event.code);
        state.stopWalking();
        event.preventDefault();
      }
      if (event.key === 'Shift') state.input.run = true;
    };
    const up = (event: KeyboardEvent) => {
      state.input.keys.delete(event.code);
      if (event.key === 'Shift') state.input.run = false;
    };
    const blur = () => {
      state.input.keys.clear();
      state.input.run = false;
    };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    window.addEventListener('blur', blur);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('blur', blur);
    };
  }, [state]);
}

/** 席に座ったまま、席の上へ収まる（#39）。 */
function settle(pose: Pose, ref: SeatRef, dt: number): void {
  const spot = seatSpot(ref);
  if (!spot) return;
  pose.x = damp(pose.x, spot.x, 10, dt);
  pose.z = damp(pose.z, spot.z, 10, dt);
  pose.y = groundHeight(pose.x, pose.z);
  pose.r = spot.rotation;
  pose.speed = 0;
  pose.mode = SITTING;
}

/**
 * 立ち上がって、席の前へ一歩出る。ベンチの形の中を通るので、ぶつかる判定はしない。
 * 着いたら true。
 */
function stepOut(pose: Pose, target: Vec2, dt: number): boolean {
  const dx = target.x - pose.x;
  const dz = target.z - pose.z;
  const distance = Math.hypot(dx, dz);
  if (distance < 0.01) {
    pose.x = target.x;
    pose.z = target.z;
    pose.speed = 0;
    pose.mode = 0;
    return true;
  }
  const step = Math.min(distance, WALK_SPEED * 0.8 * dt);
  pose.x += (dx / distance) * step;
  pose.z += (dz / distance) * step;
  pose.y = groundHeight(pose.x, pose.z);
  pose.speed = dt > 0 ? step / dt : 0;
  pose.mode = 1;
  return false;
}

/**
 * 自分のアバターを動かす。押したらすぐ動くよう画面の側で先に動かし、
 * 1秒に10回、サーバーへ位置を知らせる。
 */
export function LocalPlayer({
  state,
  connection,
  view,
}: {
  state: PlazaState;
  connection: PlazaConnection;
  view: CameraView;
}) {
  useKeyboard(state);
  const velocity = useRef({ x: 0, z: 0 });
  const sent = useRef({ x: Number.NaN, z: 0, r: 0, m: 0 as MoveMode, at: 0 });
  const stuck = useRef(0);
  const runToTarget = useRef(false);
  const lastTarget = useRef<unknown>(null);

  /** dt 秒ぶん歩く。 */
  const walk = (pose: Pose, dt: number) => {
    if (state.correction) {
      pose.x = state.correction.x;
      pose.z = state.correction.z;
      state.correction = null;
    }

    // 行きたい向き（カメラから見た前後左右）。
    let fx = 0;
    let fz = 0;
    for (const code of state.input.keys) {
      const direction = MOVE_KEYS[code];
      if (!direction) continue;
      fx += direction[0];
      fz += direction[1];
    }
    fx += state.input.stick.x;
    fz += state.input.stick.z;
    const forward = { x: -Math.sin(view.yaw), z: -Math.cos(view.yaw) };
    const right = { x: Math.cos(view.yaw), z: -Math.sin(view.yaw) };
    let dx = forward.x * fz + right.x * fx;
    let dz = forward.z * fz + right.z * fx;
    let magnitude = Math.min(1, Math.hypot(dx, dz));
    let running = state.input.run || Math.hypot(state.input.stick.x, state.input.stick.z) > 0.92;

    // ベンチに座っているあいだは席にいる。歩こうとしたら、まず立ち上がる（#39）。
    if (state.seat && (magnitude > 0.05 || state.input.target || state.input.stand)) {
      if (state.leaveSeat()) connection.send({ t: 'stand' });
    }
    state.input.stand = false;
    if (state.seat || state.rising) {
      velocity.current.x = 0;
      velocity.current.z = 0;
      if (state.seat) settle(pose, state.seat, dt);
      else if (state.rising && stepOut(pose, state.rising, dt)) state.rising = null;
      return;
    }

    let target = state.input.target;
    if (magnitude > 0.05) {
      state.stopWalking();
    } else if (target) {
      // 道順の途中の点は、手前で次へ切り替えて、止まらずに歩き続ける。
      let advanced = false;
      while (
        state.input.route.length > 0 &&
        Math.hypot(target.x - pose.x, target.z - pose.z) < 0.6
      ) {
        target = state.input.route.shift()!;
        state.input.target = target;
        advanced = true;
      }
      // 行き先までの残りの道のり。
      let remaining = Math.hypot(target.x - pose.x, target.z - pose.z);
      let previous = target;
      for (const point of state.input.route) {
        remaining += Math.hypot(point.x - previous.x, point.z - previous.z);
        previous = point;
      }
      if (target !== lastTarget.current) {
        // 遠くへ行くときは、走っていく。
        if (!advanced) runToTarget.current = remaining > 9;
        lastTarget.current = target;
        stuck.current = 0;
      }
      dx = target.x - pose.x;
      dz = target.z - pose.z;
      if (remaining < 0.18) {
        const goal = state.seatGoal;
        const front = goal && standSpot(goal);
        // 席の前に着いたときだけ座る（途中で止まったなら座らない）。
        const seat = front && Math.hypot(front.x - pose.x, front.z - pose.z) < 0.6 ? goal : null;
        state.stopWalking();
        magnitude = 0;
        // 席の前に着いたら座る。そのあいだに誰かが座っていたら、あきらめる（#39）。
        if (seat && state.seatTaken(seat)) {
          state.seatDenied();
        } else if (seat) {
          // 近くにいるかをサーバーが確かめるので、いまの位置を先に知らせる。
          connection.send({
            t: 'move',
            x: round2(pose.x),
            z: round2(pose.z),
            r: round2(pose.r),
            m: 0,
          });
          connection.send({ t: 'sit', bench: seat.bench, seat: seat.seat });
          sent.current = { x: pose.x, z: pose.z, r: pose.r, m: 0, at: performance.now() };
          state.takeSeat(seat);
          return;
        }
      } else {
        // 着く手前でゆっくりになる。
        magnitude = Math.min(1, remaining / 0.9 + 0.15);
        running = runToTarget.current && remaining > 2;
      }
    }
    const length = Math.hypot(dx, dz) || 1;
    const speed = (running ? RUN_SPEED : WALK_SPEED) * magnitude;
    const wantX = (dx / length) * speed;
    const wantZ = (dz / length) * speed;
    const accel = speed > 0.01 ? 9 : 12;
    velocity.current.x = damp(velocity.current.x, wantX, accel, dt);
    velocity.current.z = damp(velocity.current.z, wantZ, accel, dt);

    const next = resolvePosition(
      pose.x + velocity.current.x * dt,
      pose.z + velocity.current.z * dt,
    );
    const moved = Math.hypot(next.x - pose.x, next.z - pose.z);
    const actual = dt > 0 ? moved / dt : 0;
    pose.x = next.x;
    pose.z = next.z;
    pose.y = groundHeight(next.x, next.z);
    pose.speed = actual;
    if (Math.hypot(velocity.current.x, velocity.current.z) > 0.3) {
      pose.r = Math.atan2(velocity.current.x, velocity.current.z);
    }
    pose.mode = actual < 0.25 ? 0 : actual > WALK_SPEED + 0.5 ? 2 : 1;

    // 何かに引っかかって進めないときは、タップした行き先をあきらめる。
    if (state.input.target && actual < 0.35 && speed > 0.5) {
      stuck.current += dt;
      if (stuck.current > 0.6) state.stopWalking();
    } else {
      stuck.current = 0;
    }
  };

  useFrame((_, rawDt) => {
    const pose = state.selfId ? state.poses.get(state.selfId) : undefined;
    if (!pose) return;
    // 描くのが遅い端末でも、歩く速さは変えない。長いコマは細かく分けて進める（壁を通りぬけないように）。
    // しばらく止まっていたあとに、一気に進みすぎないよう、1秒まで。
    let left = Math.min(rawDt, 1);
    do {
      const dt = Math.min(left, 0.1);
      walk(pose, dt);
      left -= dt;
    } while (left > 0.001);
    const mode = pose.mode;
    if (state.seat || state.rising || mode === SITTING) return;

    const now = performance.now();
    const last = sent.current;
    if (now - last.at < TICK_MS) return;
    const changed =
      Number.isNaN(last.x) ||
      Math.hypot(pose.x - last.x, pose.z - last.z) > 0.01 ||
      Math.abs(pose.r - last.r) > 0.03 ||
      mode !== last.m;
    if (!changed) return;
    connection.send({
      t: 'move',
      x: round2(pose.x),
      z: round2(pose.z),
      r: round2(pose.r),
      m: mode,
    });
    sent.current = { x: pose.x, z: pose.z, r: pose.r, m: mode, at: now };
  });

  return null;
}

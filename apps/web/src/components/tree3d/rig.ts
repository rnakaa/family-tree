/**
 * カメラの動き。中心（target）のまわりを回る。指やマウスには、なめらかに遅れてついていき、
 * 人へ寄るとき・全体へ戻るときは、決まった時間をかけて静かに移る。
 */
import type { Arrangement, Point } from './arrange';

export interface Pose {
  target: Point;
  /** 横の向き・見下ろす角度（ラジアン）と、中心からの距離。 */
  yaw: number;
  pitch: number;
  distance: number;
}

/** 縦の画角。 */
export const FOV = (34 * Math.PI) / 180;
const PITCH = [-0.25, 1.553] as const;

const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const smooth = (x: number) => x * x * x * (x * (6 * x - 15) + 10);
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

/** カメラのいる所。 */
export const eyeOf = ({ target, yaw, pitch, distance }: Pose): Point => ({
  x: target.x + Math.sin(yaw) * Math.cos(pitch) * distance,
  y: target.y + Math.sin(pitch) * distance,
  z: target.z + Math.cos(yaw) * Math.cos(pitch) * distance,
});

/** 画面での位置（-1〜1）と、奥行き。aspect は横÷縦。 */
export function project(
  pose: Pose,
  p: Point,
  aspect: number,
): { x: number; y: number; depth: number } {
  const [sy, cy, sp, cp] = [
    Math.sin(pose.yaw),
    Math.cos(pose.yaw),
    Math.sin(pose.pitch),
    Math.cos(pose.pitch),
  ];
  const [dx, dy, dz] = [p.x - pose.target.x, p.y - pose.target.y, p.z - pose.target.z];
  const right = dx * cy - dz * sy;
  const back = dx * sy + dz * cy;
  const up = dy * cp - back * sp;
  const depth = pose.distance - (back * cp + dy * sp);
  const f = 1 / Math.tan(FOV / 2);
  return { x: (right * f) / aspect / depth, y: (up * f) / depth, depth };
}

/** 一族の全体が、画面の余白（room、0〜1）の内側にちょうど収まる見方。 */
export function wholePose(
  made: Arrangement,
  aspect: number,
  yaw: number,
  pitch: number,
  room = { x: 0.9, y: 0.86 },
): Pose {
  const last = made.rings.at(-1);
  const points: Point[] = made.rings.flatMap((ring) =>
    Array.from({ length: 24 }, (_, i) => ({
      x: Math.sin((i / 12) * Math.PI) * (ring.radius + 0.4),
      y: ring.y,
      z: Math.cos((i / 12) * Math.PI) * (ring.radius + 0.4),
    })),
  );
  const pose: Pose = { target: { x: 0, y: (last?.y ?? 0) / 2, z: 0 }, yaw, pitch, distance: 6 };
  if (points.length === 0) return pose;
  // 上下の真ん中を合わせながら、収まる距離をさがす。
  for (let i = 0; i < 24; i++) {
    const seen = points.map((p) => project(pose, p, aspect));
    if (seen.some((p) => p.depth <= 0.2)) {
      pose.distance *= 1.6;
      continue;
    }
    const top = Math.max(...seen.map((p) => p.y));
    const low = Math.min(...seen.map((p) => p.y));
    const wide = Math.max(...seen.map((p) => Math.abs(p.x)));
    pose.target.y +=
      ((((top + low) / 2) * pose.distance * Math.tan(FOV / 2)) / Math.max(0.3, Math.cos(pitch))) *
      0.8;
    const over = Math.max(wide / room.x, (top - low) / 2 / room.y);
    pose.distance = clamp(pose.distance * mix(1, over, 0.8), 4, 2000);
  }
  return pose;
}

/** その人に寄った見方。輪の外から見て、上の親と、下の子までが入る。 */
export function personPose(made: Arrangement, seat: Point, aspect: number, yaw: number): Pose {
  const out = Math.hypot(seat.x, seat.z) > 0.1 ? Math.atan2(seat.x, seat.z) : yaw;
  const tall = made.rise * 2 + made.spacing * 1.5;
  const wide = made.spacing * 3.6;
  const reach = Math.max(tall, wide / aspect) / 2 / Math.tan(FOV / 2);
  return {
    target: { x: seat.x, y: seat.y - made.spacing * 0.15, z: seat.z },
    yaw: out,
    pitch: 0.16,
    distance: Math.min(reach, 16),
  };
}

const nearest = (yaw: number, to: number) => {
  const full = Math.PI * 2;
  return to + Math.round((yaw - to) / full) * full;
};

export function createRig(first: Pose) {
  let pose: Pose = structuredClone(first);
  let goal: Pose = structuredClone(first);
  let flight: { from: Pose; to: Pose; at: number; lasts: number } | null = null;
  let limits: [number, number] = [2, 60];

  const settled = () =>
    !flight &&
    Math.abs(goal.yaw - pose.yaw) < 1e-4 &&
    Math.abs(goal.pitch - pose.pitch) < 1e-4 &&
    Math.abs(goal.distance / pose.distance - 1) < 1e-4 &&
    Math.hypot(
      goal.target.x - pose.target.x,
      goal.target.y - pose.target.y,
      goal.target.z - pose.target.z,
    ) <
      1e-4 * pose.distance;
  /** 指が触れたら、移動の途中でも、いまの所から動かせる。 */
  const take = () => {
    if (!flight) return;
    flight = null;
    goal = structuredClone(pose);
  };

  return {
    pose: () => pose,
    settled,
    flying: () => flight !== null,
    limit(near: number, far: number) {
      limits = [near, far];
    },
    jump(to: Pose) {
      flight = null;
      pose = structuredClone(to);
      goal = structuredClone(to);
    },
    /** lasts 秒かけて移る。回る向きは、近いほう。 */
    fly(to: Pose, lasts: number, turns = 0) {
      const end = { ...structuredClone(to), yaw: nearest(pose.yaw, to.yaw) + turns };
      flight = { from: structuredClone(pose), to: end, at: 0, lasts };
      goal = structuredClone(end);
    },
    turn(yaw: number, pitch: number) {
      take();
      goal.yaw += yaw;
      goal.pitch = clamp(goal.pitch + pitch, ...PITCH);
    },
    /** 画面の上での動き（画面の高さを1とする）だけ、中心をずらす。 */
    pan(dx: number, dy: number) {
      take();
      const span = 2 * Math.tan(FOV / 2) * goal.distance;
      const { yaw, pitch } = pose;
      const [x, y] = [-dx * span, dy * span];
      goal.target.x += Math.cos(yaw) * x - Math.sin(yaw) * Math.sin(pitch) * y;
      goal.target.y += Math.cos(pitch) * y;
      goal.target.z += -Math.sin(yaw) * x - Math.cos(yaw) * Math.sin(pitch) * y;
    },
    /** 近づく・離れる。(x, y) は指の下の点（画面の中心から、高さを1とする）。その点は動かない。 */
    zoom(factor: number, x: number, y: number) {
      take();
      const next = clamp(goal.distance * factor, ...limits);
      const shift = 1 - next / goal.distance;
      this.pan(-x * shift, -y * shift);
      goal.distance = next;
    },
    /** 触れていないときの、ゆっくりした回転。 */
    drift(yaw: number) {
      if (flight) return;
      pose.yaw += yaw;
      goal.yaw += yaw;
    },
    step(dt: number) {
      if (flight) {
        flight.at += dt;
        const t = Math.min(1, flight.at / flight.lasts);
        const e = smooth(t);
        const { from, to } = flight;
        pose = {
          target: {
            x: mix(from.target.x, to.target.x, e),
            y: mix(from.target.y, to.target.y, e),
            z: mix(from.target.z, to.target.z, e),
          },
          yaw: mix(from.yaw, to.yaw, e),
          pitch: mix(from.pitch, to.pitch, e),
          distance: Math.exp(mix(Math.log(from.distance), Math.log(to.distance), e)),
        };
        if (t >= 1) flight = null;
        return;
      }
      const k = 1 - Math.exp(-dt * 9);
      pose.yaw = mix(pose.yaw, goal.yaw, k);
      pose.pitch = mix(pose.pitch, goal.pitch, k);
      pose.distance = Math.exp(mix(Math.log(pose.distance), Math.log(goal.distance), k));
      pose.target.x = mix(pose.target.x, goal.target.x, k);
      pose.target.y = mix(pose.target.y, goal.target.y, k);
      pose.target.z = mix(pose.target.z, goal.target.z, k);
      if (settled()) pose = structuredClone(goal);
    },
  };
}
export type Rig = ReturnType<typeof createRig>;

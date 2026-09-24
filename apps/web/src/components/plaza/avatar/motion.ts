/**
 * 動きの小道具。かわいい動きは「少し遅れて追いつき、少し行き過ぎて戻る」ばねで作る。
 */

/** なめらかに近づける（フレームの速さに左右されない）。 */
export function damp(current: number, target: number, lambda: number, dt: number): number {
  return current + (target - current) * (1 - Math.exp(-lambda * dt));
}

export function shortestAngle(from: number, to: number): number {
  const turn = Math.PI * 2;
  return ((((to - from + Math.PI) % turn) + turn) % turn) - Math.PI;
}

export function dampAngle(current: number, target: number, lambda: number, dt: number): number {
  return current + shortestAngle(current, target) * (1 - Math.exp(-lambda * dt));
}

export interface Spring {
  value: number;
  velocity: number;
}

export function spring(value = 0): Spring {
  return { value, velocity: 0 };
}

/**
 * ばね。stiffness が大きいほど速く戻り、damping が小さいほどぷるぷる揺れる。
 * 大きな dt でも暴れないよう、細かく刻んで進める。
 */
export function stepSpring(
  state: Spring,
  target: number,
  stiffness: number,
  damping: number,
  dt: number,
): number {
  const steps = Math.max(1, Math.ceil(dt / (1 / 120)));
  const h = Math.min(dt, 0.1) / steps;
  for (let i = 0; i < steps; i++) {
    const force = (target - state.value) * stiffness - state.velocity * damping;
    state.velocity += force * h;
    state.value += state.velocity * h;
  }
  return state.value;
}

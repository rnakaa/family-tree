import { nearestSeat, type SeatRef, sameSeat } from '@family-tree/plaza';
import { useFrame } from '@react-three/fiber';
import { useRef } from 'react';
import type { PlazaState } from '@/lib/plaza/state';

/** 席の前から、これだけの近さに立っていれば「座る」を出す。 */
const SEAT_NEAR = 2.6;

/**
 * 近くに空いているベンチの席があるかを見張る（#39）。「座る」ボタンを出すのに使う。
 * 座っているとき・席へ向かっているとき・走っているときは、出さない。
 */
export function SeatWatcher({
  state,
  onNear,
}: {
  state: PlazaState;
  onNear: (seat: SeatRef | null) => void;
}) {
  const current = useRef<SeatRef | null>(null);
  useFrame(() => {
    const self = state.selfId ? state.poses.get(state.selfId) : undefined;
    let found: SeatRef | null = null;
    if (self && !state.seat && !state.rising && !state.seatGoal && self.speed < 2.5) {
      found = nearestSeat(self, (ref) => !state.seatTaken(ref), { within: SEAT_NEAR });
    }
    if (sameSeat(found, current.current) || (!found && !current.current)) return;
    current.current = found;
    onNear(found);
  });
  return null;
}

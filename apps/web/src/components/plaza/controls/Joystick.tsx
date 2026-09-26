import { useRef, useState } from 'react';
import type { PlazaState } from '@/lib/plaza/state';
import * as m from '@/paraglide/messages.js';

const RADIUS = 46;

/** スマホの左下のスティック。親指で倒した向きへ歩き、いっぱいに倒すと走る。 */
export function Joystick({ state }: { state: PlazaState }) {
  const [knob, setKnob] = useState({ x: 0, y: 0, active: false });
  const origin = useRef<{ x: number; y: number; id: number } | null>(null);

  const update = (clientX: number, clientY: number) => {
    const start = origin.current;
    if (!start) return;
    let dx = clientX - start.x;
    let dy = clientY - start.y;
    const length = Math.hypot(dx, dy);
    if (length > RADIUS) {
      dx = (dx / length) * RADIUS;
      dy = (dy / length) * RADIUS;
    }
    setKnob({ x: dx, y: dy, active: true });
    state.input.stick = { x: dx / RADIUS, z: -dy / RADIUS };
    state.stopWalking();
  };

  const release = () => {
    origin.current = null;
    setKnob({ x: 0, y: 0, active: false });
    state.input.stick = { x: 0, z: 0 };
  };

  return (
    <div
      role="presentation"
      aria-label={m.plaza_joystick()}
      data-tour="plaza-joystick"
      className="plaza-joystick pointer-events-auto absolute bottom-[calc(6.25rem+env(safe-area-inset-bottom))] left-5 z-20 grid size-[7.5rem] touch-none place-items-center rounded-full"
      onPointerDown={(event) => {
        event.currentTarget.setPointerCapture(event.pointerId);
        const rect = event.currentTarget.getBoundingClientRect();
        origin.current = {
          x: rect.left + rect.width / 2,
          y: rect.top + rect.height / 2,
          id: event.pointerId,
        };
        update(event.clientX, event.clientY);
      }}
      onPointerMove={(event) => {
        if (origin.current?.id === event.pointerId) update(event.clientX, event.clientY);
      }}
      onPointerUp={release}
      onPointerCancel={release}
    >
      <span
        className="plaza-joystick__knob"
        data-active={knob.active}
        style={{ transform: `translate(${knob.x}px, ${knob.y}px)` }}
      />
    </div>
  );
}

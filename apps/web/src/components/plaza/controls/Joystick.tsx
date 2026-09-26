import { useRef, useState } from 'react';
import type { PlazaState } from '@/lib/plaza/state';
import { cn } from '@/lib/utils';
import * as m from '@/paraglide/messages.js';

const RADIUS = 46;

/**
 * 親指で倒すスティック。倒した向きと強さ（x は右、y は下が正。-1〜1）を知らせる。
 * 離したら (0, 0, false)。
 */
export function Stick({
  label,
  onChange,
  className,
  tour,
}: {
  label: string;
  onChange: (x: number, y: number, active: boolean) => void;
  /** 置く場所（absolute の位置）。 */
  className: string;
  tour?: string;
}) {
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
    onChange(dx / RADIUS, dy / RADIUS, true);
  };

  const release = () => {
    origin.current = null;
    setKnob({ x: 0, y: 0, active: false });
    onChange(0, 0, false);
  };

  return (
    <div
      role="presentation"
      aria-label={label}
      data-tour={tour}
      className={cn(
        'plaza-joystick pointer-events-auto absolute grid size-[7.5rem] touch-none place-items-center rounded-full',
        className,
      )}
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

/** スマホの左下のスティック。親指で倒した向きへ歩き、いっぱいに倒すと走る。 */
export function Joystick({ state }: { state: PlazaState }) {
  return (
    <Stick
      label={m.plaza_joystick()}
      tour="plaza-joystick"
      className="bottom-[calc(6.25rem+env(safe-area-inset-bottom))] left-5 z-20"
      onChange={(x, y, active) => {
        state.input.stick = { x, z: -y };
        if (active) state.stopWalking();
      }}
    />
  );
}

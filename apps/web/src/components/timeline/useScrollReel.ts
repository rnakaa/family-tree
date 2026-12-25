import { type RefObject, useCallback, useEffect, useRef } from 'react';
import { prefersReducedMotion } from '@/lib/utils';

export interface Reel {
  /** 巻物のはじまりからの位置（px）。日本語では右の端が 0。 */
  position: () => number;
  /** そこまでなめらかに進む。 */
  glideTo: (offset: number) => void;
  /** 動きをつけずに、その場で移る（目盛りをつかんでいるとき）。 */
  jumpTo: (offset: number) => void;
}

const EDITING = 'input, textarea, select, [contenteditable="true"], [role="slider"]';
const PRESSABLE = 'a, button, [role="button"]';

/**
 * 横に進む巻物の動き。ホイール（縦に回しても横へ）・トラックパッド・マウスでつかむ・キーボードを
 * ひとつの位置にまとめる。指の動きは、いちばんなめらかなブラウザ自身の動きに任せる。
 * direction は、進む向き（日本語は左＝-1、ほかの言語は右＝1）。
 */
export function useScrollReel(
  scroller: RefObject<HTMLElement | null>,
  direction: 1 | -1,
  onMove: () => void,
): Reel {
  const move = useRef(onMove);
  move.current = onMove;
  const goal = useRef<number | null>(null);
  const exact = useRef(0);
  const frame = useRef(0);

  const position = useCallback(() => Math.abs(scroller.current?.scrollLeft ?? 0), [scroller]);
  const limit = useCallback(() => {
    const box = scroller.current;
    return box ? Math.max(0, box.scrollWidth - box.clientWidth) : 0;
  }, [scroller]);

  const stop = useCallback(() => {
    cancelAnimationFrame(frame.current);
    frame.current = 0;
    goal.current = null;
  }, []);

  const jumpTo = useCallback(
    (offset: number) => {
      stop();
      const box = scroller.current;
      if (box) box.scrollLeft = direction * Math.min(limit(), Math.max(0, offset));
    },
    [scroller, direction, limit, stop],
  );

  const glideTo = useCallback(
    (offset: number) => {
      const box = scroller.current;
      if (!box) return;
      if (prefersReducedMotion()) {
        jumpTo(offset);
        return;
      }
      if (goal.current === null) exact.current = position();
      goal.current = Math.min(limit(), Math.max(0, offset));
      if (frame.current) return;
      let last = performance.now();
      const tick = (now: number) => {
        if (goal.current === null) return;
        const rest = goal.current - exact.current;
        // 残りの距離に比例して進む。こま落ちしても、同じ速さに見えるように時間で割る。
        exact.current += rest * (1 - Math.exp(-Math.min(64, now - last) / 95));
        last = now;
        if (Math.abs(rest) < 0.5) {
          box.scrollLeft = direction * goal.current;
          stop();
          return;
        }
        box.scrollLeft = direction * exact.current;
        frame.current = requestAnimationFrame(tick);
      };
      frame.current = requestAnimationFrame(tick);
    },
    [scroller, direction, jumpTo, limit, position, stop],
  );

  useEffect(() => {
    const box = scroller.current;
    if (!box) return;

    let queued = 0;
    const onScroll = () => {
      if (queued) return;
      queued = requestAnimationFrame(() => {
        queued = 0;
        move.current();
      });
    };

    const onWheel = (event: WheelEvent) => {
      if (event.ctrlKey || Math.abs(event.deltaX) > Math.abs(event.deltaY)) {
        stop();
        return; // 横の動きと、つまんで拡大は、ブラウザに任せる。
      }
      if (event.deltaY === 0) return;
      event.preventDefault();
      const unit = event.deltaMode === 1 ? 34 : event.deltaMode === 2 ? box.clientWidth * 0.8 : 1;
      const delta = event.deltaY * unit;
      const from = goal.current ?? position();
      // 刻みの粗いマウスのホイールは、間をなめらかにつなぐ。細かく届くトラックパッドは、そのまま映す。
      if (Math.abs(delta) >= 50 || goal.current !== null) glideTo(from + delta * 1.35);
      else box.scrollLeft += direction * delta;
    };

    // マウスでつかんで引く。放すと、勢いのぶんだけ流れて止まる。
    let grabbed: { x: number; start: number; id: number; moved: boolean } | null = null;
    let trail: { x: number; t: number }[] = [];
    const onDown = (event: PointerEvent) => {
      stop();
      if (event.pointerType !== 'mouse' || event.button !== 0) return;
      grabbed = { x: event.clientX, start: box.scrollLeft, id: event.pointerId, moved: false };
      trail = [];
    };
    const onDrag = (event: PointerEvent) => {
      if (!grabbed || event.pointerId !== grabbed.id) return;
      const dx = event.clientX - grabbed.x;
      if (!grabbed.moved) {
        if (Math.abs(dx) < 5) return;
        grabbed.moved = true;
        box.setPointerCapture(event.pointerId);
        box.dataset.grabbing = 'true';
      }
      box.scrollLeft = grabbed.start - dx;
      trail.push({ x: event.clientX, t: event.timeStamp });
      if (trail.length > 6) trail.shift();
    };
    const onUp = (event: PointerEvent) => {
      if (!grabbed) return;
      const { moved } = grabbed;
      grabbed = null;
      delete box.dataset.grabbing;
      if (!moved) return;
      // 引いたあとに、放したところの名前が押されたことにしない。
      const swallow = (click: MouseEvent) => {
        click.preventDefault();
        click.stopPropagation();
      };
      box.addEventListener('click', swallow, { capture: true, once: true });
      window.setTimeout(() => box.removeEventListener('click', swallow, true), 0);
      const first = trail[0];
      if (!first || event.timeStamp - trail.at(-1)!.t > 60) return;
      const speed = (event.clientX - first.x) / Math.max(1, event.timeStamp - first.t);
      if (Math.abs(speed) > 0.15) glideTo(position() - direction * speed * 320);
    };

    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
      const target = event.target instanceof Element ? event.target : null;
      if (target?.closest(EDITING) || document.querySelector('[role="dialog"]')) return;
      const page = box.clientWidth * 0.8;
      const from = goal.current ?? position();
      let to: number;
      switch (event.key) {
        case 'ArrowLeft':
          to = from - direction * 240;
          break;
        case 'ArrowRight':
          to = from + direction * 240;
          break;
        case 'ArrowDown':
          to = from + 240;
          break;
        case 'ArrowUp':
          to = from - 240;
          break;
        case 'PageDown':
          to = from + page;
          break;
        case 'PageUp':
          to = from - page;
          break;
        case ' ':
          if (target?.closest(PRESSABLE)) return;
          to = from + (event.shiftKey ? -page : page);
          break;
        case 'Home':
          to = 0;
          break;
        case 'End':
          to = limit();
          break;
        default:
          return;
      }
      event.preventDefault();
      glideTo(to);
    };

    box.addEventListener('scroll', onScroll, { passive: true });
    box.addEventListener('wheel', onWheel, { passive: false });
    box.addEventListener('pointerdown', onDown);
    box.addEventListener('pointermove', onDrag);
    box.addEventListener('pointerup', onUp);
    box.addEventListener('pointercancel', onUp);
    window.addEventListener('keydown', onKey);
    return () => {
      cancelAnimationFrame(queued);
      stop();
      box.removeEventListener('scroll', onScroll);
      box.removeEventListener('wheel', onWheel);
      box.removeEventListener('pointerdown', onDown);
      box.removeEventListener('pointermove', onDrag);
      box.removeEventListener('pointerup', onUp);
      box.removeEventListener('pointercancel', onUp);
      window.removeEventListener('keydown', onKey);
    };
  }, [scroller, direction, glideTo, limit, position, stop]);

  return useRef<Reel>({ position, glideTo, jumpTo }).current;
}

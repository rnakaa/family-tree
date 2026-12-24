import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { cn } from '@/lib/utils';
import * as m from '@/paraglide/messages.js';
import { LightsCanvas } from './LightsCanvas';

/** 地球に灯りがともってから、設定の画面へ戻るまでの間。 */
const LINGER_MS = 3200;
const FADE_MS = 700;

/** 最初の演出を、画面いっぱいにもう一度流す（設定の「演出をもう一度見る」）。押すか、キーを打つと終わる。 */
export function OpeningReplay({ onDone }: { onDone: () => void }) {
  const stage = useRef<HTMLDivElement>(null);
  const [phase, setPhase] = useState<'play' | 'linger' | 'leave'>('play');
  const done = useRef(onDone);
  done.current = onDone;

  useEffect(() => {
    if (phase === 'play') return;
    if (phase === 'leave') {
      const timer = window.setTimeout(() => done.current(), FADE_MS);
      return () => window.clearTimeout(timer);
    }
    const leave = () => setPhase('leave');
    const timer = window.setTimeout(leave, LINGER_MS);
    window.addEventListener('click', leave);
    window.addEventListener('keydown', leave);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('click', leave);
      window.removeEventListener('keydown', leave);
    };
  }, [phase]);

  return createPortal(
    <div
      role="dialog"
      aria-modal
      aria-label={m.opening_settings()}
      data-testid="opening-replay"
      className={cn(
        'fixed inset-0 z-[80] animate-fade-in cursor-pointer bg-[#080607] transition-opacity duration-700',
        phase === 'leave' && 'opacity-0',
      )}
    >
      <LightsCanvas
        stage={stage}
        word={m.app_name()}
        intro
        onReveal={() => setPhase((now) => (now === 'play' ? 'linger' : now))}
        onUnavailable={() => setPhase('leave')}
      />
      <div
        ref={stage}
        className="pointer-events-none absolute left-1/2 top-1/2 h-[min(64dvh,36rem)] w-[min(92vw,46rem)] -translate-x-1/2 -translate-y-1/2"
        aria-hidden
      />
      <p className="pointer-events-none absolute inset-x-0 bottom-8 text-center text-sm text-white/60">
        {m.intro_skip()}
      </p>
    </div>,
    document.body,
  );
}

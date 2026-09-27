import { useEffect, useRef } from 'react';
import { cn } from '@/lib/utils';
import { drawPortrait } from './draw';

/**
 * 魚の絵（釣れたカード・図鑑）。animate なら、ゆらゆら動く。
 * shadow（色）を渡すと、影だけを描く（図鑑で、まだ釣っていない魚）。
 */
export function FishPortrait({
  species,
  shadow,
  animate = false,
  className,
}: {
  species: string;
  shadow?: string;
  animate?: boolean;
  className?: string;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const ratio = Math.min(2, window.devicePixelRatio || 1);
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    if (width === 0 || height === 0) return;
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    if (!animate) {
      drawPortrait(ctx, width, height, species, 0, shadow);
      return;
    }
    let frame = 0;
    const draw = (now: number) => {
      drawPortrait(ctx, width, height, species, now, shadow);
      frame = requestAnimationFrame(draw);
    };
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, [species, shadow, animate]);
  return <canvas ref={ref} className={cn('block', className)} aria-hidden />;
}

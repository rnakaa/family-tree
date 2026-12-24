import { useEffect, useRef } from 'react';
import { ledAll, useLook } from '@/lib/look';
import { useReducedMotion } from '@/lib/media';
import { cn } from '@/lib/utils';
import { drawLed, drawLedBreath, LED_GATHER, type LedPlan, planLed } from './led-draw';

/**
 * 灯りの粒でできた文字。ダークモードのときだけ粒で描き、ライトモードではふつうの文字になる。
 * 本物の文字は（透明にして）残すので、読み上げ・選択・検索はそのまま使える。
 * delay は、集まりはじめるまでの秒数。null のあいだは待つ。
 *
 * breathing なら、そろったあとも、息をするようにゆらぎつづける（ログイン・登録の画面の題名と見出し）。
 *
 * small は本文などの小さい文字。粒にすると読みにくいので、ふだんはにじみだけを添える
 * （`?led=all` で、粒にした場合を見比べられる）。
 */
export function LedText({
  children,
  delay = 0,
  small = false,
  breathing = false,
  className,
}: {
  children: string;
  delay?: number | null;
  small?: boolean;
  breathing?: boolean;
  className?: string;
}) {
  const lights = useLook() === 'lights';
  if (!lights || (small && !ledAll))
    return <span className={cn(small && 'glow-text', className)}>{children}</span>;
  return (
    <LedCanvasText key={children} delay={delay} breathing={breathing} className={className}>
      {children}
    </LedCanvasText>
  );
}

function LedCanvasText({
  children,
  delay,
  breathing,
  className,
}: {
  children: string;
  delay: number | null;
  breathing: boolean;
  className?: string;
}) {
  const host = useRef<HTMLSpanElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const reduced = useReducedMotion();
  const gathered = useRef(false);

  /** 集まりはじめる時刻。待っているあいだは null。 */
  const start = useRef<number | null>(null);
  const play = useRef(() => {});

  // 粒の並びは、出番を待っているあいだに計算しておく（出る瞬間に画面が詰まらないように）。
  useEffect(() => {
    const element = host.current;
    const sheet = canvas.current;
    const ctx = sheet?.getContext('2d');
    if (!element || !sheet || !ctx) return;
    let plan: LedPlan | null = null;
    let raf = 0;
    let gone = false;
    let last = 0;
    const tick = (now: number) => {
      const t =
        gathered.current || reduced
          ? LED_GATHER
          : start.current === null
            ? -1
            : (now - start.current) / 1000;
      if (t === LED_GATHER && breathing && start.current !== null) {
        gathered.current = true;
        breathe(now);
        return;
      }
      if (plan && t >= 0) drawLed(ctx, plan, t);
      if (t < 0 && start.current === null) return;
      if (t < LED_GATHER) raf = requestAnimationFrame(tick);
      else {
        gathered.current = true;
        if (breathing && start.current !== null) raf = requestAnimationFrame(breathe);
      }
    };
    /** そろったあとのゆらぎ。しばらく開いたままなら、扉の絵と同じく、コマ数を半分にする。 */
    const breathe = (now: number) => {
      raf = requestAnimationFrame(breathe);
      const since = (now - (start.current ?? now)) / 1000 - LED_GATHER;
      if (!plan || (since > 60 && now - last < 1000 / 30 - 2)) return;
      last = now;
      drawLedBreath(ctx, plan, Math.max(0, since), !reduced);
    };
    play.current = () => {
      cancelAnimationFrame(raf);
      tick(performance.now());
    };
    const again = () => {
      if (gone) return;
      plan = planLed(element);
      if (plan) {
        sheet.width = plan.width;
        sheet.height = plan.height;
        sheet.style.width = `${plan.width / plan.ratio}px`;
        sheet.style.height = `${plan.height / plan.ratio}px`;
        sheet.style.left = `${-plan.left}px`;
        sheet.style.top = `${-plan.top}px`;
      }
      play.current();
    };
    again();
    // 書体が届いたとき・折り返しや文字の大きさが変わったときは、並べ直す。
    if (document.fonts.status !== 'loaded') void document.fonts.ready.then(again);
    let width = element.offsetWidth;
    let height = element.offsetHeight;
    const observer = new ResizeObserver(() => {
      if (element.offsetWidth === width && element.offsetHeight === height) return;
      width = element.offsetWidth;
      height = element.offsetHeight;
      again();
    });
    observer.observe(element);
    return () => {
      gone = true;
      cancelAnimationFrame(raf);
      observer.disconnect();
    };
  }, [reduced, breathing]);

  useEffect(() => {
    if (delay === null) return;
    start.current = performance.now() + delay * 1000;
    play.current();
  }, [delay]);

  return (
    <span ref={host} className={cn('led-text', className)}>
      {children}
      <canvas ref={canvas} aria-hidden />
    </span>
  );
}

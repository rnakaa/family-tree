import { useEffect, useRef, useState } from 'react';
import { ledAll, useLook } from '@/lib/look';
import { useReducedMotion } from '@/lib/media';
import { cn } from '@/lib/utils';
import { drawLed, LED_GATHER, type LedPlan, planLed } from './led-draw';

/**
 * 灯りの粒でできた文字。ダークモードのときだけ粒で描き、ライトモードではふつうの文字になる。
 * 本物の文字は（透明にして）残すので、読み上げ・選択・検索はそのまま使える。
 * delay は、集まりはじめるまでの秒数。null のあいだは待つ。
 *
 * そろったあとは、動かさず、描き直しもしない。
 *
 * small は本文などの小さい文字。粒にすると読みにくいので、ふだんはにじみだけを添える
 * （`?led=all` で、粒にした場合を見比べられる）。
 */
export function LedText({
  children,
  delay = 0,
  small = false,
  className,
}: {
  children: string;
  delay?: number | null;
  small?: boolean;
  className?: string;
}) {
  const lights = useLook() === 'lights';
  if (!lights || (small && !ledAll))
    return <span className={cn(small && 'glow-text', className)}>{children}</span>;
  return (
    <LedCanvasText key={children} delay={delay} className={className}>
      {children}
    </LedCanvasText>
  );
}

function LedCanvasText({
  children,
  delay,
  className,
}: {
  children: string;
  delay: number | null;
  className?: string;
}) {
  const host = useRef<HTMLSpanElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const reduced = useReducedMotion();
  const gathered = useRef(false);
  /** 粒で描けない端末では、ふつうの文字を出す。 */
  const [plain, setPlain] = useState(false);

  /** 集まりはじめる時刻。待っているあいだは null。 */
  const start = useRef<number | null>(null);
  const play = useRef(() => {});

  // 粒の並びは、出番を待っているあいだに計算しておく（出る瞬間に画面が詰まらないように）。
  useEffect(() => {
    const element = host.current;
    const sheet = canvas.current;
    const ctx = sheet?.getContext('2d');
    if (!element || !sheet) return;
    if (!ctx) {
      setPlain(true);
      return;
    }
    let plan: LedPlan | null = null;
    let raf = 0;
    let gone = false;
    // 画面の画素の境目に合わせる。半端な位置に置かれると、粒の芯がぼけて、となりとつながる。
    // 書体が届いたり、まわりの高さが変わったりすると、文字の並びが同じでも位置だけ動く。
    const place = () => {
      if (!plan) return;
      const box = sheet.getBoundingClientRect();
      const scale = box.width / (plan.width / plan.ratio) || 1;
      const nudge = (at: number) => (Math.round(at * plan!.ratio) / plan!.ratio - at) / scale;
      const [x, y] = [nudge(box.left), nudge(box.top)];
      if (Math.abs(x) > 0.02) sheet.style.left = `${Number.parseFloat(sheet.style.left) + x}px`;
      if (Math.abs(y) > 0.02) sheet.style.top = `${Number.parseFloat(sheet.style.top) + y}px`;
    };
    const tick = (now: number) => {
      const t =
        gathered.current || reduced
          ? LED_GATHER
          : start.current === null
            ? -1
            : (now - start.current) / 1000;
      if (plan && t >= 0) drawLed(ctx, plan, t);
      if (t < 0 && start.current === null) return;
      if (t < LED_GATHER) raf = requestAnimationFrame(tick);
      else {
        gathered.current = true;
        place();
      }
    };
    play.current = () => {
      cancelAnimationFrame(raf);
      tick(performance.now());
    };
    const again = () => {
      if (gone) return;
      plan = planLed(element);
      if (!plan && element.offsetWidth > 0) setPlain(true);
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
      if (element.offsetWidth === width && element.offsetHeight === height) return place();
      width = element.offsetWidth;
      height = element.offsetHeight;
      again();
    });
    for (let at: Element | null = element; at; at = at.parentElement) observer.observe(at);
    window.addEventListener('resize', place);
    return () => {
      gone = true;
      cancelAnimationFrame(raf);
      observer.disconnect();
      window.removeEventListener('resize', place);
    };
  }, [reduced]);

  useEffect(() => {
    if (delay === null) return;
    start.current = performance.now() + delay * 1000;
    play.current();
  }, [delay]);

  if (plain) return <span className={className}>{children}</span>;
  return (
    <span ref={host} className={cn('led-text', className)}>
      {children}
      <canvas ref={canvas} aria-hidden />
    </span>
  );
}

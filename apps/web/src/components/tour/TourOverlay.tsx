import { MousePointerClick } from 'lucide-react';
import { type CSSProperties, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { LedText } from '@/components/lights/LedText';
import { Button } from '@/components/ui/button';
import { cn, prefersReducedMotion } from '@/lib/utils';
import * as m from '@/paraglide/messages.js';
import type { Advance } from './tours';

interface Rect {
  top: number;
  left: number;
  width: number;
  height: number;
}

/** 目印のまわりに空ける余白。 */
const PAD = 8;
/** 目印が出てくるのを待つ時間。過ぎたら真ん中に出して、先へ進めるようにする。 */
const WAIT_MS = 4000;

/**
 * セレクターに合う、見えている要素（PCとスマホで同じ目印が2つあるときなど）。
 * 画面の中にあるものを先に選ぶ（家系図の人は、画面の外にも並んでいる）。
 */
function visibleElement(selector: string): HTMLElement | null {
  let elements: NodeListOf<HTMLElement>;
  try {
    elements = document.querySelectorAll<HTMLElement>(selector);
  } catch {
    return null;
  }
  let outside: HTMLElement | null = null;
  for (const element of elements) {
    const rect = element.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0 || getComputedStyle(element).visibility === 'hidden') {
      continue;
    }
    const onScreen =
      rect.right > 0 &&
      rect.bottom > 0 &&
      rect.left < window.innerWidth &&
      rect.top < window.innerHeight;
    if (onScreen) return element;
    outside ??= element;
  }
  return outside;
}

/**
 * 目印の場所を追いかける。見つかるまで少しずつ探し、見つかったら毎フレーム位置を読む
 * （パネルが開く動きやスクロールにもついていく）。
 */
function useTarget(selector: string | null): {
  element: HTMLElement | null;
  rect: Rect | null;
  missing: boolean;
} {
  const [element, setElement] = useState<HTMLElement | null>(null);
  const [rect, setRect] = useState<Rect | null>(null);
  const [missing, setMissing] = useState(false);

  useEffect(() => {
    setElement(null);
    setRect(null);
    setMissing(false);
    if (!selector) return;
    const started = Date.now();
    let found: HTMLElement | null = null;
    let frame = 0;
    let scrolled = false;
    const look = () => {
      if (!found?.isConnected) {
        found = visibleElement(selector);
        setElement(found);
        if (!found && Date.now() - started > WAIT_MS) setMissing(true);
      }
      if (found) {
        const box = found.getBoundingClientRect();
        // 画面の外にあれば、見えるところまで寄せる（一度だけ）。
        if (!scrolled && (box.bottom < 0 || box.top > window.innerHeight)) {
          found.scrollIntoView({
            block: 'center',
            behavior: prefersReducedMotion() ? 'auto' : 'smooth',
          });
        }
        scrolled = true;
        setMissing(false);
        setRect((previous) =>
          previous &&
          Math.abs(previous.top - box.top) < 0.5 &&
          Math.abs(previous.left - box.left) < 0.5 &&
          Math.abs(previous.width - box.width) < 0.5 &&
          Math.abs(previous.height - box.height) < 0.5
            ? previous
            : { top: box.top, left: box.left, width: box.width, height: box.height },
        );
      } else {
        setRect(null);
      }
      frame = window.requestAnimationFrame(look);
    };
    frame = window.requestAnimationFrame(look);
    return () => window.cancelAnimationFrame(frame);
  }, [selector]);

  // 指している要素に印を付ける（テストで「光っているところ」を押すため）。
  useEffect(() => {
    if (!element) return;
    element.setAttribute('data-tour-target', '');
    return () => element.removeAttribute('data-tour-target');
  }, [element]);

  return { element, rect, missing };
}

export interface TourOverlayProps {
  stepKey: string;
  title: string;
  body: string;
  /** 何番目か（1から）と、全部でいくつか。 */
  position: number;
  total: number;
  selector: string | null;
  advance: Advance;
  /** まわりを暗くしない。 */
  clear?: boolean;
  onNext: () => void;
  onBack: (() => void) | null;
  /** あとで（この場では閉じ、次に開いたとき続きから）。 */
  onLater: () => void;
  /** もう出さない。 */
  onSkip: () => void;
}

/**
 * 案内の見た目（rnakaa/family-tree#18）。
 * 目印のまわりだけ明るく残して、ほかを暗くする。目印は押せる（「ここを押しましょう」の手順）。
 * 説明のカードは目印の近くに、スマホでは画面の下（目印が下にあれば上）に出す。
 */
export function TourOverlay(props: TourOverlayProps) {
  const { element, rect, missing } = useTarget(props.selector);
  const card = useRef<HTMLDivElement>(null);
  const primary = useRef<HTMLButtonElement>(null);
  const [cardSize, setCardSize] = useState({ width: 360, height: 200 });
  const [viewport, setViewport] = useState({
    width: window.innerWidth,
    height: window.innerHeight,
  });

  useEffect(() => {
    const onResize = () => setViewport({ width: window.innerWidth, height: window.innerHeight });
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // 手順が変わったら、カードに読み上げと操作を移す。
  // biome-ignore lint/correctness/useExhaustiveDependencies: 手順が変わったときだけ
  useEffect(() => {
    primary.current?.focus({ preventScroll: true });
  }, [props.stepKey]);

  useLayoutEffect(() => {
    const box = card.current?.getBoundingClientRect();
    if (
      box &&
      (Math.abs(box.width - cardSize.width) > 1 || Math.abs(box.height - cardSize.height) > 1)
    ) {
      setCardSize({ width: box.width, height: box.height });
    }
  });

  // 「押しましょう」の手順では、目印を押したら進む。
  useEffect(() => {
    if (!element || props.advance !== 'click') return;
    const onClick = () => window.setTimeout(props.onNext, 250);
    element.addEventListener('click', onClick, { capture: true, once: true });
    return () => element.removeEventListener('click', onClick, { capture: true });
  }, [element, props.advance, props.onNext]);

  // Esc で「あとで」。
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') props.onLater();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [props.onLater]);

  // カードを押したときに、開いているパネル（外側を押すと閉じるもの）が閉じないようにする。
  // カードは手順ごとに作り直すので、そのたびに付け直す。
  // biome-ignore lint/correctness/useExhaustiveDependencies: 手順が変わったときだけ
  useEffect(() => {
    const node = card.current;
    if (!node) return;
    const stop = (event: Event) => event.stopPropagation();
    node.addEventListener('pointerdown', stop);
    return () => node.removeEventListener('pointerdown', stop);
  }, [props.stepKey]);

  const hole =
    rect && !missing
      ? {
          top: Math.max(0, rect.top - PAD),
          left: Math.max(0, rect.left - PAD),
          right: Math.min(viewport.width, rect.left + rect.width + PAD),
          bottom: Math.min(viewport.height, rect.top + rect.height + PAD),
        }
      : null;
  // 「次へ」で進む手順では、目印を押して別の画面へ行ってしまわないよう、穴もふさぐ。
  const holeClickable = props.advance !== 'next';
  const mobile = viewport.width < 768;
  const margin = 12;

  let cardStyle: CSSProperties;
  if (!hole) {
    cardStyle = {
      top: Math.max(margin, (viewport.height - cardSize.height) / 2),
      left: Math.max(margin, (viewport.width - cardSize.width) / 2),
    };
  } else if (mobile) {
    const lower = hole.bottom > viewport.height * 0.55;
    cardStyle = lower
      ? { top: `calc(${margin}px + env(safe-area-inset-top))`, left: margin, right: margin }
      : { bottom: `calc(${margin}px + env(safe-area-inset-bottom))`, left: margin, right: margin };
  } else {
    const below = hole.bottom + margin + cardSize.height <= viewport.height - margin;
    const above = hole.top - margin - cardSize.height >= margin;
    const centerX = (hole.left + hole.right) / 2;
    const left = Math.min(
      viewport.width - cardSize.width - margin,
      Math.max(margin, centerX - cardSize.width / 2),
    );
    if (below) cardStyle = { top: hole.bottom + margin, left };
    else if (above) cardStyle = { top: hole.top - margin - cardSize.height, left };
    else {
      // 上にも下にも入らない（大きな目印）なら、横に出す。
      const right = hole.right + margin + cardSize.width <= viewport.width - margin;
      cardStyle = {
        top: Math.min(
          viewport.height - cardSize.height - margin,
          Math.max(margin, (hole.top + hole.bottom) / 2 - cardSize.height / 2),
        ),
        left: right ? hole.right + margin : Math.max(margin, hole.left - margin - cardSize.width),
      };
    }
  }

  const shade = cn(
    'pointer-events-auto absolute',
    !props.clear && 'bg-[rgb(12_14_18/0.5)] dark:bg-[rgb(4_3_3/0.5)]',
  );
  const waiting = props.advance !== 'next' && hole;

  // aria-live：手順が変わったら読み上げる。スマホの人物のページのように、ほかを読み上げの外に
  // 置くシートが開いていても、aria-live のものは外されない（案内を読めて、押せる）。
  return createPortal(
    <div className="pointer-events-none fixed inset-0 z-[90]" data-tour-overlay aria-live="polite">
      {hole ? (
        <>
          <div className={shade} style={{ top: 0, left: 0, right: 0, height: hole.top }} />
          <div className={shade} style={{ top: hole.bottom, left: 0, right: 0, bottom: 0 }} />
          <div
            className={shade}
            style={{ top: hole.top, left: 0, width: hole.left, height: hole.bottom - hole.top }}
          />
          <div
            className={shade}
            style={{
              top: hole.top,
              left: hole.right,
              right: 0,
              height: hole.bottom - hole.top,
            }}
          />
          <div
            className={cn(
              'tour-hole absolute rounded-[14px]',
              holeClickable ? 'pointer-events-none' : 'pointer-events-auto',
            )}
            style={{
              top: hole.top,
              left: hole.left,
              width: hole.right - hole.left,
              height: hole.bottom - hole.top,
            }}
            aria-hidden
          />
        </>
      ) : (
        <div className={cn(shade, 'inset-0')} />
      )}

      <div
        ref={card}
        role="dialog"
        aria-modal="false"
        aria-labelledby="tour-title"
        aria-describedby="tour-body"
        className={cn(
          'glass tour-card pointer-events-auto absolute w-auto max-w-[min(24rem,calc(100vw-1.5rem))] animate-rise-in rounded-[20px] p-5 shadow-float md:w-[22rem]',
        )}
        style={cardStyle}
        key={props.stepKey}
      >
        <p className="year text-[0.6875rem] text-subtle" aria-hidden>
          {props.position} / {props.total}
        </p>
        <h2 id="tour-title" className="serif mt-1 text-lg leading-snug text-ink dark:text-2xl">
          <LedText>{props.title}</LedText>
        </h2>
        <p id="tour-body" className="mt-2 text-sm leading-relaxed text-muted">
          <LedText small>{props.body}</LedText>
        </p>
        {waiting && (
          <p className="mt-3 flex items-center gap-2 text-sm font-medium text-accent-strong dark:text-accent">
            <MousePointerClick className="size-4 shrink-0" aria-hidden />
            {props.advance === 'click' ? m.tour_press_here() : m.tour_go_here()}
          </p>
        )}
        <div className="mt-4 flex flex-wrap items-center gap-2">
          {props.onBack && (
            <Button variant="quiet" size="sm" onClick={props.onBack}>
              {m.tour_back()}
            </Button>
          )}
          <span className="flex-1" />
          <Button variant="quiet" size="sm" onClick={props.onLater}>
            {m.tour_later()}
          </Button>
          <Button ref={primary} variant="primary" size="sm" onClick={props.onNext}>
            {props.position === props.total
              ? m.tour_finish()
              : waiting
                ? m.tour_next_anyway()
                : props.position === 1
                  ? m.tour_start()
                  : m.tour_next()}
          </Button>
        </div>
        {props.position < props.total && (
          <button
            type="button"
            onClick={props.onSkip}
            className="mt-3 text-xs text-subtle underline-offset-2 hover:text-ink hover:underline"
          >
            {m.tour_skip()}
          </button>
        )}
      </div>
    </div>,
    document.body,
  );
}

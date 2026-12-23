import type { Season } from '@family-tree/plaza';
import { Coins, Crown } from 'lucide-react';
import { type KeyboardEvent, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { LedText } from '@/components/lights/LedText';
import { Button } from '@/components/ui/button';
import type { DailyClaim, DailyStatus } from '@/lib/api';
import { useDarkTheme } from '@/lib/media';
import { cn, prefersReducedMotion } from '@/lib/utils';
import * as m from '@/paraglide/messages.js';

/** カードの色（パステル）。紙のカードなので、暗い画面でも明るいまま。 */
const palette: Record<Season, { paper: string; ink: string; stamp: string; slot: string }> = {
  spring: { paper: '#fff0f4', ink: '#8a3a55', stamp: '#ef7fa1', slot: '#f9d3de' },
  summer: { paper: '#fffbe6', ink: '#7a5a00', stamp: '#f5b400', slot: '#fbe9a7' },
  autumn: { paper: '#fff3ea', ink: '#8a3f1c', stamp: '#ef7d4a', slot: '#f8d4bf' },
  winter: { paper: '#eef6ff', ink: '#244a73', stamp: '#5a9be0', slot: '#cfe2f7' },
};

/** 季節の絵柄（春：桜、夏：ひまわり、秋：もみじ、冬：雪だるま）。 */
function Motif({ season, color }: { season: Season; color: string }) {
  switch (season) {
    case 'spring':
      return (
        <svg viewBox="0 0 40 40" className="size-full" aria-hidden>
          {[0, 72, 144, 216, 288].map((angle) => (
            <ellipse
              key={angle}
              cx="20"
              cy="11.5"
              rx="6"
              ry="8.5"
              fill={color}
              transform={`rotate(${angle} 20 20)`}
            />
          ))}
          <circle cx="20" cy="20" r="4" fill="#fff" opacity="0.85" />
        </svg>
      );
    case 'summer':
      return (
        <svg viewBox="0 0 40 40" className="size-full" aria-hidden>
          {Array.from({ length: 12 }, (_, index) => index * 30).map((angle) => (
            <ellipse
              key={angle}
              cx="20"
              cy="8.5"
              rx="3.6"
              ry="7"
              fill={color}
              transform={`rotate(${angle} 20 20)`}
            />
          ))}
          <circle cx="20" cy="20" r="7.5" fill="#8a5a1a" />
          <circle cx="20" cy="20" r="4.5" fill="#6b4312" />
        </svg>
      );
    case 'autumn':
      return (
        <svg viewBox="0 0 40 40" className="size-full" aria-hidden>
          <path
            fill={color}
            d="M20 3l3 7 5-3-1 7 7-1-4 6 5 3-7 2 2 6-6-3-2 8h-2l-2-8-6 3 2-6-7-2 5-3-4-6 7 1-1-7 5 3z"
          />
          <path d="M20 22v14" stroke={color} strokeWidth="2" strokeLinecap="round" />
        </svg>
      );
    default:
      return (
        <svg viewBox="0 0 40 40" className="size-full" aria-hidden>
          <circle cx="20" cy="27" r="9.5" fill="#fff" stroke={color} strokeWidth="2.2" />
          <circle cx="20" cy="13.5" r="6.5" fill="#fff" stroke={color} strokeWidth="2.2" />
          <rect x="14" y="4" width="12" height="4" rx="1.5" fill={color} />
          <circle cx="17.8" cy="12.5" r="1" fill={color} />
          <circle cx="22.2" cy="12.5" r="1" fill={color} />
          <path d="M20 14.5l3 1.2-3 0.8z" fill="#ef7d4a" />
        </svg>
      );
  }
}

const SLOTS = 7;

/**
 * 毎日のスタンプカード（rnakaa/family-tree#23）。その日に初めてひろばに入ったときだけ出る。
 * 今日のマスに「ぽん」とスタンプが押され、もらったコインが財布へ飛んでいく。
 * 休んだ日があってもやり直しにはならない（続けて来た日数は、小さく出すだけ）。
 */
export function StampCard({
  status,
  claimed,
  onClose,
}: {
  /** 押す前のカード。 */
  status: DailyStatus;
  /** 押したあと（届くまでは null）。 */
  claimed: DailyClaim | null;
  onClose: () => void;
}) {
  const close = useRef<HTMLButtonElement>(null);
  const coin = useRef<HTMLSpanElement>(null);
  const card = useRef<HTMLDivElement>(null);
  // ダークモードでは、夜の紙に季節の色の灯りを押す。
  const dark = useDarkTheme();
  const colors = dark
    ? { ...palette[status.season], paper: '#171311', ink: '#fbe6c8', slot: '#33271f' }
    : palette[status.season];
  const done = claimed ?? status;
  // 押したマス（1から）。押してあったなら、そのカードの今日のマス。
  const pressed = claimed && !claimed.duplicate ? claimed.stamps : 0;
  const complete = !!claimed && !claimed.duplicate && claimed.stamps === SLOTS;
  const reduced = prefersReducedMotion();

  useEffect(() => {
    close.current?.focus({ preventScroll: true });
  }, []);

  // カードの外（暗いところ）を押すと閉じる。
  useEffect(() => {
    const onPointerDown = (event: PointerEvent) => {
      if (card.current && !card.current.contains(event.target as Node)) onClose();
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [onClose]);

  // もらったコインが、上のコインの数へ飛んでいく。
  useEffect(() => {
    if (!claimed || claimed.duplicate || claimed.delta <= 0 || reduced) return;
    const from = coin.current?.getBoundingClientRect();
    const to = document.querySelector('[data-testid="coin-balance"]')?.getBoundingClientRect();
    if (!from || !to || !coin.current) return;
    const dx = to.left + to.width / 2 - (from.left + from.width / 2);
    const dy = to.top + to.height / 2 - (from.top + from.height / 2);
    const animation = coin.current.animate(
      [
        { transform: 'translate(0, 0) scale(1)', opacity: 1 },
        { transform: `translate(${dx * 0.5}px, ${dy * 0.5 - 40}px) scale(1.15)`, opacity: 1 },
        { transform: `translate(${dx}px, ${dy}px) scale(0.5)`, opacity: 0 },
      ],
      { duration: 900, delay: 650, easing: 'cubic-bezier(0.4, 0, 0.2, 1)', fill: 'forwards' },
    );
    return () => animation.cancel();
  }, [claimed, reduced]);

  const onKeyDown = (event: KeyboardEvent) => {
    // ひろばの歩く・身ぶりのキーに届かないようにする。
    event.stopPropagation();
    if (event.key === 'Escape') onClose();
  };

  // ひろばの画面の外（body）に出す。ひろばの中からでは、ナビより手前に出せないため。
  return createPortal(
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-black/25 p-4 backdrop-blur-[1px]"
      data-tour-block
    >
      <div
        ref={card}
        role="dialog"
        onKeyDown={onKeyDown}
        aria-modal="true"
        aria-labelledby="stamp-title"
        aria-describedby="stamp-reward"
        data-testid="stamp-card"
        data-stamps={done.stamps}
        className="w-full max-w-sm animate-pop-in rounded-[28px] p-5 shadow-float"
        style={{ background: colors.paper, color: colors.ink }}
      >
        <div className="flex items-baseline justify-between gap-3">
          <h2 id="stamp-title" className="serif text-xl">
            <LedText>{m.stamp_title()}</LedText>
          </h2>
          {done.streak > 1 && (
            <span className="text-xs opacity-80" data-testid="stamp-streak">
              {m.stamp_streak({ count: done.streak })}
            </span>
          )}
        </div>

        <ol className="mt-4 grid grid-cols-7 gap-1.5" aria-label={m.stamp_title()}>
          {Array.from({ length: SLOTS }, (_, index) => {
            const number = index + 1;
            const filled = number <= done.stamps;
            const bonus = number === SLOTS;
            const fresh = number === pressed;
            return (
              <li
                key={number}
                className="relative aspect-square rounded-full"
                style={{ background: colors.slot }}
                aria-label={
                  filled ? m.stamp_slot_done({ count: number }) : m.stamp_slot({ count: number })
                }
              >
                {filled && (
                  <span
                    className={cn('absolute inset-[6%]', fresh && !reduced && 'stamp-pon')}
                    data-fresh={fresh || undefined}
                  >
                    {bonus ? (
                      <span
                        className="grid size-full place-items-center rounded-full text-white"
                        style={{ background: '#e3a008' }}
                      >
                        <Crown className="size-[60%]" aria-hidden />
                      </span>
                    ) : (
                      <Motif season={status.season} color={colors.stamp} />
                    )}
                  </span>
                )}
                {!filled && bonus && (
                  <span className="absolute inset-0 grid place-items-center text-[0.625rem] font-bold opacity-70">
                    +{status.bonus}
                  </span>
                )}
              </li>
            );
          })}
        </ol>

        <p
          id="stamp-reward"
          className="mt-4 flex items-center justify-center gap-2 text-lg font-semibold"
        >
          {claimed?.duplicate ? (
            <span className="text-sm font-normal">{m.stamp_already()}</span>
          ) : (
            <>
              <span ref={coin} className="inline-grid" aria-hidden>
                <Coins className="size-5" style={{ color: '#c98a00' }} />
              </span>
              <span data-testid="stamp-reward">
                {m.stamp_reward({ count: claimed ? claimed.delta : status.reward })}
              </span>
            </>
          )}
        </p>
        {complete ? (
          <p className="mt-1 text-center text-sm" data-testid="stamp-complete">
            {m.stamp_complete()}
          </p>
        ) : (
          done.stamps < SLOTS && (
            <p className="mt-1 text-center text-xs opacity-80">
              {m.stamp_next({ count: SLOTS - done.stamps })}
            </p>
          )
        )}

        <div className="mt-4 flex items-center justify-between gap-3">
          <span className="text-xs opacity-80">
            {done.cards > 0 ? m.stamp_book({ count: done.cards }) : m.stamp_hint()}
          </span>
          <Button ref={close} size="sm" onClick={onClose} data-testid="stamp-close">
            {m.stamp_close()}
          </Button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

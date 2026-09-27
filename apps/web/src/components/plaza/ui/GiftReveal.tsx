import { catalogItem } from '@family-tree/plaza';
import { Shirt } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { Button } from '@/components/ui/button';
import * as m from '@/paraglide/messages.js';
import { RarityBadge, slotLabel } from './Closet';
import { catalogName, ItemIcon } from './ItemIcon';

const CONFETTI = ['#ff6b8f', '#ffd43b', '#69db7c', '#4dabf7', '#9775fa', '#ffa94d'];

/** プレゼントを開けたときの「ぱっ」。紙吹雪と、出てきた品（服・エサなど）。 */
export function GiftReveal({
  itemId,
  from,
  message,
  onWear,
  onClose,
}: {
  itemId: string;
  from: string | null;
  message: string | null;
  onWear?: () => void;
  onClose: () => void;
}) {
  const item = catalogItem(itemId);
  const close = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    close.current?.focus({ preventScroll: true });
    const key = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [onClose]);
  if (!item) return null;
  return (
    <div className="fixed inset-0 z-[66] grid place-items-center bg-black/20 px-4 backdrop-blur-[2px]">
      <div
        role="dialog"
        aria-label={m.gift_reveal_title()}
        data-testid="gift-reveal"
        className="glass relative w-full max-w-sm animate-pop-in overflow-hidden rounded-[28px] p-6 text-center"
      >
        <div className="pointer-events-none absolute inset-0" aria-hidden>
          {Array.from({ length: 26 }, (_, index) => (
            <span
              // biome-ignore lint/suspicious/noArrayIndexKey: 紙吹雪の1枚ずつ
              key={index}
              className="gift-confetti"
              style={{
                left: `${(index * 37) % 100}%`,
                background: CONFETTI[index % CONFETTI.length],
                animationDelay: `${(index % 7) * 60}ms`,
                ['--drift' as string]: `${((index * 53) % 120) - 60}px`,
                ['--spin' as string]: `${(index * 97) % 720}deg`,
              }}
            />
          ))}
        </div>
        <p className="eyebrow">{m.gift_reveal_title()}</p>
        <div className="mx-auto mt-4 grid size-24 animate-bounce-once place-items-center rounded-full bg-surface shadow-panel">
          <ItemIcon item={item} size={64} />
        </div>
        <p className="serif mt-4 text-2xl text-ink" data-testid="gift-item-name">
          {catalogName(item)}
        </p>
        <div className="mt-1.5 flex items-center justify-center gap-2 text-xs text-muted">
          {item.kind === 'wear' ? (
            <span>{slotLabel[item.wear.slot]()}</span>
          ) : item.kind === 'bait' ? (
            <span>{m.store_pack({ count: item.bait.pack })}</span>
          ) : null}
          <RarityBadge rarity={item.rarity} />
        </div>
        {from && <p className="mt-3 text-sm text-ink">{m.gift_from({ name: from })}</p>}
        {message && <p className="mt-1 text-sm text-muted">「{message}」</p>}
        <div className="mt-5 flex justify-center gap-2">
          <Button ref={close} variant="quiet" onClick={onClose}>
            {m.close()}
          </Button>
          {onWear && item.kind === 'wear' && (
            <Button variant="primary" onClick={onWear} data-testid="gift-wear">
              <Shirt className="size-4" aria-hidden />
              {m.gift_wear()}
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}

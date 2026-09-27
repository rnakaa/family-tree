import { type FortuneResult, fortuneLuck, fortuneMessages, fortuneNames } from '@family-tree/plaza';
import { Sparkles, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import * as m from '@/paraglide/messages.js';
import { textOf } from './ItemIcon';

/** おみくじの結果の色（大吉ほど、あたたかい色）。 */
const tones: Record<FortuneResult['fortune'], string> = {
  daikichi: 'text-[#c0392b]',
  chukichi: 'text-[#d35400]',
  shokichi: 'text-[#b9770e]',
  kichi: 'text-[#1e8449]',
  suekichi: 'text-[#2471a3]',
  kyo: 'text-[#6c3483]',
};

/**
 * 噴水のおみくじ（#43）。今日の1回目は結果とひとこと、2回目からは「願いごとをしました」。
 * 釣りのおまけがつく日は、そのことも書く。
 */
export function FortuneCard({
  fortune,
  repeat,
  onClose,
}: {
  fortune: FortuneResult;
  repeat: boolean;
  onClose: () => void;
}) {
  const message = fortuneMessages[fortune.fortune][fortune.message];
  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-[calc(10.5rem+env(safe-area-inset-bottom))] z-30 flex justify-center px-4 md:bottom-24">
      <div
        role="dialog"
        aria-label={m.omikuji_title()}
        data-testid="fortune-card"
        data-fortune={fortune.fortune}
        data-repeat={repeat}
        className="glass pointer-events-auto relative w-full max-w-xs animate-rise-in rounded-[24px] p-5 text-center"
      >
        <button
          type="button"
          onClick={onClose}
          aria-label={m.close()}
          className="absolute right-3 top-3 grid size-8 place-items-center rounded-full text-muted hover:bg-sunken"
        >
          <X className="size-4" aria-hidden />
        </button>
        <p className="eyebrow">{m.omikuji_title()}</p>
        <p
          className={cn('serif mt-1 text-5xl leading-tight', tones[fortune.fortune])}
          data-testid="fortune-name"
        >
          {textOf(fortuneNames[fortune.fortune])}
        </p>
        {message && <p className="mt-3 text-sm leading-relaxed text-ink">{textOf(message)}</p>}
        {repeat ? (
          <p className="mt-3 text-xs text-muted">{m.omikuji_repeat()}</p>
        ) : (
          fortuneLuck[fortune.fortune] > 0 && (
            <p className="mt-3 flex items-center justify-center gap-1 text-xs text-accent">
              <Sparkles className="size-3.5" aria-hidden />
              {m.omikuji_luck()}
            </p>
          )
        )}
      </div>
    </div>
  );
}

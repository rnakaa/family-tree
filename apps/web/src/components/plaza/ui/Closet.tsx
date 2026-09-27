import {
  catalogItem,
  defaultEconomyConfig,
  type EconomyConfig,
  type FishRarity,
  priceOf,
  type Rarity,
  type Slot,
  type WearItem,
  wearItem,
  wearItems,
} from '@family-tree/plaza';
import { useQuery } from '@tanstack/react-query';
import { Check, Clock, Crown, Gem, Gift, Sparkles } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { api } from '@/lib/api';
import { cn } from '@/lib/utils';
import * as m from '@/paraglide/messages.js';
import { getLocale } from '@/paraglide/runtime.js';

/** 服の名前（いまの言語で）。 */
export function itemName(item: WearItem): string {
  const locale = getLocale() as 'ja' | 'en' | 'ru';
  return item.name[locale] ?? item.name.ja;
}

export const slotLabel: Record<Slot, () => string> = {
  hat: m.wear_slot_hat,
  top: m.wear_slot_top,
  bottom: m.wear_slot_bottom,
  glasses: m.wear_slot_glasses,
  accessory: m.wear_slot_accessory,
};

const rarityLabel: Record<Rarity | FishRarity, () => string> = {
  common: m.wear_rarity_common,
  uncommon: m.wear_rarity_uncommon,
  rare: m.wear_rarity_rare,
  epic: m.wear_rarity_epic,
  legendary: m.rarity_legendary,
};

/** レア度の印（#24 でエピックを、#33 で魚の伝説を足した）。 */
export function RarityBadge({
  rarity,
  className,
}: {
  rarity: Rarity | FishRarity;
  className?: string;
}) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-0.5 rounded-full px-1.5 py-px text-[0.625rem] font-medium leading-4',
        rarity === 'common' && 'bg-sunken text-muted',
        rarity === 'uncommon' && 'bg-sky-100 text-sky-700 dark:bg-sky-900/50 dark:text-sky-200',
        rarity === 'rare' &&
          'bg-gradient-to-r from-amber-200 via-pink-200 to-violet-200 text-violet-800 dark:text-violet-900',
        rarity === 'epic' &&
          'bg-gradient-to-r from-violet-600 via-fuchsia-500 to-amber-400 text-white shadow-xs',
        rarity === 'legendary' &&
          'bg-gradient-to-r from-amber-400 via-yellow-200 to-amber-500 text-amber-950 shadow-xs',
        className,
      )}
    >
      {rarity === 'rare' && <Sparkles className="size-2.5" aria-hidden />}
      {rarity === 'epic' && <Gem className="size-2.5" aria-hidden />}
      {rarity === 'legendary' && <Crown className="size-2.5" aria-hidden />}
      {rarityLabel[rarity]()}
    </span>
  );
}

/** 期間限定の印（その期間だけお店に並ぶ品）。 */
export function LimitedBadge({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-0.5 rounded-full bg-rose-100 px-1.5 py-px text-[0.625rem] font-medium leading-4 text-rose-700 dark:bg-rose-900/50 dark:text-rose-200',
        className,
      )}
    >
      <Clock className="size-2.5" aria-hidden />
      {m.item_limited()}
    </span>
  );
}

/** 服の見本（色の丸と、模様の色）。 */
export function ItemSwatch({ item, size = 40 }: { item: WearItem; size?: number }) {
  return (
    <span
      className="relative grid shrink-0 place-items-center rounded-full shadow-xs ring-1 ring-black/5"
      style={{
        width: size,
        height: size,
        background:
          item.style === 'rainbow'
            ? 'conic-gradient(#ff6b6b, #ffd43b, #69db7c, #4dabf7, #9775fa, #ff6b6b)'
            : item.accent
              ? `linear-gradient(135deg, ${item.color} 55%, ${item.accent} 55%)`
              : item.color,
      }}
      aria-hidden
    />
  );
}

/** その場所の、持っている服。「なし」でいつもの服に戻る。 */
export function ClosetSlot({
  slot,
  owned,
  worn,
  onWear,
}: {
  slot: Slot;
  owned: string[];
  worn: string | null;
  onWear: (id: string | null) => void;
}) {
  const items = owned
    .map((id) => wearItem(id))
    .filter((item): item is WearItem => item?.slot === slot);
  const total = wearItems.filter((item) => item.slot === slot).length;
  return (
    <div>
      <div className="mb-2.5 flex items-baseline justify-between">
        <h2 className="text-xs font-medium text-muted">{slotLabel[slot]()}</h2>
        <span className="text-[0.6875rem] text-subtle">
          {m.wear_owned_count({ count: items.length, total })}
        </span>
      </div>
      <div className="grid grid-cols-[repeat(auto-fill,minmax(6.5rem,1fr))] gap-2">
        <button
          type="button"
          onClick={() => onWear(null)}
          aria-pressed={worn === null}
          className={cn(
            'flex min-h-[4.5rem] flex-col items-center justify-center gap-1 rounded-[14px] border px-2 py-2 text-xs transition-colors',
            worn === null
              ? 'border-accent bg-accent-soft text-ink'
              : 'border-line text-muted hover:bg-sunken/60',
          )}
        >
          {m.wear_none()}
        </button>
        {items.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => onWear(item.id)}
            aria-pressed={worn === item.id}
            data-testid={`wear-${item.id}`}
            className={cn(
              'relative flex min-h-[4.5rem] flex-col items-center gap-1 rounded-[14px] border px-2 py-2 text-center text-[0.6875rem] leading-tight transition-colors',
              worn === item.id
                ? 'border-accent bg-accent-soft text-ink'
                : 'border-line text-ink hover:bg-sunken/60',
            )}
          >
            <ItemSwatch item={item} size={28} />
            <span className="line-clamp-2">{itemName(item)}</span>
            <RarityBadge rarity={item.rarity} />
            {worn === item.id && (
              <Check className="absolute right-1.5 top-1.5 size-3.5 text-accent" aria-hidden />
            )}
          </button>
        ))}
      </div>
    </div>
  );
}

/** まだ持っていない品の、手に入れ方（#27）。値段は、オーナーが決めた倍率をかけたもの（#30）。 */
function howToGet(item: WearItem, config: EconomyConfig): string {
  const entry = catalogItem(item.id);
  if (!entry) return '';
  if (entry.limited) return m.catalog_get_limited();
  const price = priceOf(entry, config);
  if (price !== null && !entry.prizeOnly) return m.catalog_get_store({ count: price });
  return m.catalog_get_prize();
}

/**
 * 図鑑（#27）：その場所の、すべての服。持っていない服は薄く出し、手に入れ方を添える。
 * 持っていない服も押すと試着できる（見本に着せるだけで、保存はされない）。持っている服は、そのまま着る。
 */
export function CatalogSlot({
  slot,
  owned,
  worn,
  trying,
  onTry,
  onWear,
}: {
  slot: Slot;
  owned: string[];
  worn: string | null;
  /** 試着している服。 */
  trying: string | null;
  onTry: (id: string) => void;
  onWear: (id: string) => void;
}) {
  const ownedSet = new Set(owned);
  const items = wearItems.filter((item) => item.slot === slot);
  const economy = useQuery({
    queryKey: ['plaza-economy'],
    queryFn: api.plazaEconomy,
    staleTime: 60_000,
  });
  const config = economy.data?.config ?? defaultEconomyConfig;
  const have = items.filter((item) => ownedSet.has(item.id)).length;
  return (
    <div>
      <div className="mb-2.5 flex items-baseline justify-between">
        <h2 className="text-xs font-medium text-muted">{slotLabel[slot]()}</h2>
        <span className="text-[0.6875rem] text-subtle">
          {m.wear_owned_count({ count: have, total: items.length })}
        </span>
      </div>
      <div className="grid grid-cols-[repeat(auto-fill,minmax(6.5rem,1fr))] gap-2">
        {items.map((item) => {
          const mine = ownedSet.has(item.id);
          const pressed = mine ? worn === item.id : trying === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => (mine ? onWear(item.id) : onTry(item.id))}
              aria-pressed={pressed}
              data-testid={`catalog-${item.id}`}
              data-owned={mine}
              className={cn(
                'relative flex min-h-[5.5rem] flex-col items-center gap-1 rounded-[14px] border px-2 py-2 text-center text-[0.6875rem] leading-tight transition-colors',
                pressed
                  ? 'border-accent bg-accent-soft text-ink'
                  : 'border-line text-ink hover:bg-sunken/60',
              )}
            >
              <span className={cn(!mine && 'opacity-45 grayscale-[35%]')}>
                <ItemSwatch item={item} size={28} />
              </span>
              <span className={cn('line-clamp-2', !mine && 'text-muted')}>{itemName(item)}</span>
              <RarityBadge rarity={item.rarity} />
              <span className="text-[0.625rem] text-subtle">
                {mine ? m.catalog_owned() : howToGet(item, config)}
              </span>
              {pressed && (
                <Check className="absolute right-1.5 top-1.5 size-3.5 text-accent" aria-hidden />
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** まだ開けていないプレゼント。 */
export function GiftInbox({
  gifts,
  opening,
  onOpen,
}: {
  gifts: { id: string; from: { name: string }; message: string }[];
  opening: string | null;
  onOpen: (id: string) => void;
}) {
  if (gifts.length === 0) return null;
  return (
    <div className="rounded-[16px] bg-accent-soft/60 p-3">
      <p className="mb-2 flex items-center gap-1.5 text-xs font-medium text-ink">
        <Gift className="size-3.5" aria-hidden />
        {m.gift_inbox_title({ count: gifts.length })}
      </p>
      <ul className="flex flex-col gap-1.5">
        {gifts.map((gift) => (
          <li
            key={gift.id}
            className="flex items-center gap-2 rounded-[12px] bg-surface/80 p-2 pl-3"
          >
            <span className="min-w-0 flex-1 text-sm">
              <span className="block truncate text-ink">
                {m.gift_from({ name: gift.from.name })}
              </span>
              {gift.message && (
                <span className="block truncate text-xs text-muted">
                  {m.quoted({ text: gift.message })}
                </span>
              )}
            </span>
            <Button
              size="sm"
              variant="primary"
              disabled={opening !== null}
              onClick={() => onOpen(gift.id)}
            >
              {m.gift_open()}
            </Button>
          </li>
        ))}
      </ul>
    </div>
  );
}

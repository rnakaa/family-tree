import {
  type AvatarConfig,
  type CatalogItem,
  catalogItem,
  type ItemKind,
  type Slot,
} from '@family-tree/plaza';
import * as Tabs from '@radix-ui/react-tabs';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Coins, Gift, Shirt, Sparkles, Store, X } from 'lucide-react';
import { type KeyboardEvent, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Button } from '@/components/ui/button';
import { ApiError, api, type StoreEntry } from '@/lib/api';
import { cn } from '@/lib/utils';
import * as m from '@/paraglide/messages.js';
import { getLocale } from '@/paraglide/runtime.js';
import { AvatarPreview } from '../editor/AvatarPreview';
import { LimitedBadge, RarityBadge } from './Closet';
import { GiftBuyForm } from './GiftBuyForm';
import { ItemIcon, textOf } from './ItemIcon';

type Tab = 'picks' | 'wear' | 'tackle' | 'bait' | 'seed' | 'pet' | 'special';

const tabLabel: Record<Tab, () => string> = {
  picks: m.store_tab_picks,
  wear: m.store_tab_wear,
  tackle: m.store_tab_tackle,
  bait: m.store_tab_bait,
  seed: m.store_tab_seed,
  pet: m.store_tab_pet,
  special: m.store_tab_special,
};

/** その種類の品が、どのタブに並ぶか。 */
function tabOf(kind: ItemKind): Tab {
  switch (kind) {
    case 'wear':
      return 'wear';
    case 'bait':
      return 'bait';
    case 'rod':
    case 'reel':
    case 'line':
    case 'sinker':
      return 'tackle';
    case 'pet':
      return 'pet';
    case 'seed':
      return 'seed';
    default:
      return 'special';
  }
}

/** 期間限定の残り（あと3日・あと5時間・まもなく終わり）。 */
function remainingText(endsAt: string, now: number): string {
  const left = new Date(endsAt).getTime() - now;
  const day = 24 * 60 * 60 * 1000;
  if (left >= day) return m.store_left_days({ count: Math.floor(left / day) });
  if (left >= 60 * 60 * 1000) return m.store_left_hours({ count: Math.floor(left / 3_600_000) });
  return m.store_left_soon();
}

function Card({
  entry,
  item,
  balance,
  trying,
  buying,
  bought,
  onTry,
  onBuy,
  onGift,
}: {
  entry: StoreEntry;
  item: CatalogItem;
  balance: number;
  trying: boolean;
  buying: boolean;
  bought: boolean;
  onTry: () => void;
  onBuy: () => void;
  /** 買って家族に贈る（#26）。 */
  onGift: () => void;
}) {
  const ownedWear = !item.stackable && entry.owned > 0;
  const soldOut = entry.limited?.remaining === 0;
  const short = Math.max(0, entry.price - balance);
  const now = Date.now();
  return (
    <li
      className={cn(
        'relative flex flex-col gap-2 rounded-[20px] border border-line bg-surface p-3 shadow-xs transition-shadow',
        trying && 'ring-2 ring-accent',
        bought && 'store-bought',
      )}
      data-testid="store-item"
      data-item={entry.itemId}
    >
      <div className="flex items-start gap-3">
        <ItemIcon item={item} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium text-ink">{textOf(item.name)}</p>
          <div className="mt-1 flex flex-wrap items-center gap-1">
            <RarityBadge rarity={item.rarity} />
            {entry.limited && <LimitedBadge />}
          </div>
          {item.description && (
            <p className="mt-1 line-clamp-2 text-xs leading-snug text-muted">
              {textOf(item.description)}
            </p>
          )}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
        <span className="flex items-center gap-1 text-sm font-semibold text-ink">
          <Coins className="size-3.5 text-[#c98a00]" aria-hidden />
          <span data-testid="store-price">{entry.price.toLocaleString(getLocale())}</span>
        </span>
        {entry.pack > 1 && <span>{m.store_pack({ count: entry.pack })}</span>}
        {entry.limited && (
          <span className="text-rose-700 dark:text-rose-300">
            {remainingText(entry.limited.endsAt, now)}
            {entry.limited.remaining !== null &&
              ` ・ ${m.store_limit_left({ count: entry.limited.remaining })}`}
          </span>
        )}
        {entry.owned > 0 && (
          <span className="flex items-center gap-0.5 text-emerald-700 dark:text-emerald-300">
            <Check className="size-3" aria-hidden />
            {item.stackable ? m.store_owned_count({ count: entry.owned }) : m.store_owned()}
          </span>
        )}
      </div>
      <div className="mt-auto flex items-center gap-2">
        {item.kind === 'wear' && (
          <Button
            size="sm"
            variant={trying ? 'primary' : 'quiet'}
            onClick={onTry}
            aria-pressed={trying}
            data-testid="store-try"
          >
            <Shirt className="size-3.5" aria-hidden />
            {m.store_try()}
          </Button>
        )}
        {item.giftable && (
          <Button size="sm" variant="quiet" onClick={onGift} data-testid="store-gift">
            <Gift className="size-3.5" aria-hidden />
            {m.store_gift()}
          </Button>
        )}
        <span className="flex-1" />
        {short > 0 && !ownedWear && !soldOut && (
          <span className="text-[0.6875rem] text-muted" data-testid="store-short">
            {m.store_short({ count: short })}
          </span>
        )}
        <Button
          size="sm"
          onClick={onBuy}
          disabled={buying || ownedWear || soldOut || short > 0}
          data-testid="store-buy"
        >
          {bought ? (
            <>
              <Sparkles className="size-3.5" aria-hidden />
              {m.store_bought()}
            </>
          ) : ownedWear ? (
            m.store_owned()
          ) : soldOut ? (
            m.store_sold_out()
          ) : (
            m.store_buy()
          )}
        </Button>
      </div>
    </li>
  );
}

/**
 * ひろばのお店（rnakaa/family-tree#25）。服・釣り道具・エサ・特別な品・期間限定の品を売る。
 * 服は「試す」で、持っていなくても自分のアバターに着せて回して見られる（保存はしない）。
 */
export function StoreSheet({
  avatar,
  online,
  dateOverride,
  onClose,
}: {
  /** 自分のアバター（試着に使う）。 */
  avatar: AvatarConfig | null;
  /** いま広場にいる人（贈る相手を選ぶときに印をつける）。 */
  online: ReadonlySet<string>;
  dateOverride?: string;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const store = useQuery({
    queryKey: ['plaza-store', dateOverride ?? null],
    queryFn: () => api.plazaStore(dateOverride),
  });
  const wallet = useQuery({ queryKey: ['plaza-wallet'], queryFn: api.plazaWallet });
  const balance = wallet.data?.balance ?? 0;
  const [tab, setTab] = useState<Tab>('picks');
  const [trying, setTrying] = useState<string | null>(null);
  const [bought, setBought] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  /** 贈る品（贈る画面を開いているとき）。 */
  const [giftFor, setGiftFor] = useState<string | null>(null);
  const close = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    close.current?.focus({ preventScroll: true });
  }, []);

  const buy = useMutation({
    mutationFn: (itemId: string) =>
      // 押すたびに新しい鍵。二度押しで同じ押し方が2回届いても、サーバーが1回分にまとめる。
      api.purchase({ itemId, idempotencyKey: crypto.randomUUID() }, dateOverride),
    onSuccess: (result) => {
      setFailure(null);
      setBought(result.itemId);
      void queryClient.invalidateQueries({ queryKey: ['plaza-store'] });
      void queryClient.invalidateQueries({ queryKey: ['plaza-wallet'] });
      void queryClient.invalidateQueries({ queryKey: ['plaza-wardrobe'] });
      void queryClient.invalidateQueries({ queryKey: ['plaza-wallet-history'] });
    },
    onError: (error) => {
      setFailure(error instanceof ApiError ? error.message : m.store_failed());
    },
  });

  useEffect(() => {
    if (!bought) return;
    const timer = window.setTimeout(() => setBought(null), 2400);
    return () => window.clearTimeout(timer);
  }, [bought]);

  const entries = useMemo(
    () =>
      (store.data?.items ?? [])
        .map((entry) => ({ entry, item: catalogItem(entry.itemId) }))
        .filter((row): row is { entry: StoreEntry; item: CatalogItem } => !!row.item),
    [store.data],
  );
  const shown = useMemo(() => {
    if (tab !== 'picks') return entries.filter((row) => tabOf(row.item.kind) === tab);
    const picks = new Set(store.data?.picks ?? []);
    // 期間限定を先に、そのあとに今日のおすすめ。
    return [
      ...entries.filter((row) => row.entry.limited),
      ...entries.filter((row) => !row.entry.limited && picks.has(row.entry.itemId)),
    ];
  }, [entries, tab, store.data]);

  // 試着：持っていない服でも、自分のアバターに着せて見る（保存はしない）。
  const tried = trying ? catalogItem(trying) : undefined;
  const preview = useMemo(() => {
    if (!avatar || !tried || tried.kind !== 'wear') return null;
    const slot: Slot = tried.wear.slot;
    return { ...avatar, outfit: { ...avatar.outfit, [slot]: tried.id } };
  }, [avatar, tried]);

  const onKeyDown = (event: KeyboardEvent) => {
    // ひろばの歩く・身ぶりのキーに届かないようにする。
    event.stopPropagation();
    if (event.key === 'Escape') onClose();
  };

  // ひろばの画面の外（body）に出す。ひろばの中からでは、上のナビより手前に出せないため。
  return createPortal(
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/25 backdrop-blur-[1px] md:items-center md:p-6">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="store-title"
        onKeyDown={onKeyDown}
        data-testid="store-sheet"
        data-tour-block
        className="flex max-h-[92dvh] w-full animate-rise-in flex-col overflow-hidden rounded-t-[28px] bg-surface shadow-float md:max-w-3xl md:rounded-[28px]"
      >
        <header className="flex items-center gap-3 border-b border-line px-5 py-4">
          <span className="grid size-9 place-items-center rounded-full bg-accent-soft text-accent">
            <Store className="size-5" aria-hidden />
          </span>
          <h2 id="store-title" className="serif flex-1 text-xl text-ink">
            {m.store_title()}
          </h2>
          <span
            className="flex items-center gap-1.5 rounded-full bg-[#fff3c4] px-2.5 py-1 text-sm font-semibold text-[#7a5200] dark:bg-[#4a3a10] dark:text-[#ffd970]"
            data-testid="store-balance"
          >
            <Coins className="size-4" aria-hidden />
            {balance.toLocaleString(getLocale())}
          </span>
          <Button
            ref={close}
            variant="quiet"
            size="sm"
            onClick={onClose}
            aria-label={m.close()}
            data-testid="store-close"
          >
            <X className="size-4" aria-hidden />
          </Button>
        </header>

        {preview && tried && (
          <div className="relative h-56 shrink-0 border-b border-line bg-sunken/60 md:h-64">
            <AvatarPreview config={preview} focus="body" emote={undefined} />
            {/* 見本はドラッグで回すので、上の帯は押せるボタンのところだけ受け付ける。 */}
            <div className="pointer-events-none absolute inset-x-0 top-2 flex items-start justify-between gap-2 px-3">
              <span className="min-w-0 rounded-full bg-surface/90 px-3 py-1 text-xs leading-snug text-muted shadow-xs">
                {m.store_trying({ name: textOf(tried.name) })}
              </span>
              <Button
                size="sm"
                variant="quiet"
                className="pointer-events-auto shrink-0 bg-surface/90"
                onClick={() => setTrying(null)}
              >
                {m.store_try_stop()}
              </Button>
            </div>
          </div>
        )}

        <Tabs.Root
          value={tab}
          onValueChange={(value) => setTab(value as Tab)}
          className="flex min-h-0 flex-1 flex-col"
        >
          <Tabs.List
            aria-label={m.store_title()}
            className="no-scrollbar flex shrink-0 gap-1 overflow-x-auto border-b border-line px-4 py-2"
          >
            {(Object.keys(tabLabel) as Tab[]).map((key) => (
              <Tabs.Trigger
                key={key}
                value={key}
                className="shrink-0 rounded-full px-3 py-1.5 text-sm text-muted transition-colors hover:text-ink data-[state=active]:bg-ink data-[state=active]:text-paper"
              >
                {tabLabel[key]()}
              </Tabs.Trigger>
            ))}
          </Tabs.List>
          <div className="min-h-0 flex-1 overflow-y-auto p-4">
            {giftFor && entries.some((row) => row.entry.itemId === giftFor) ? (
              <GiftBuyForm
                item={catalogItem(giftFor)!}
                price={entries.find((row) => row.entry.itemId === giftFor)!.entry.price}
                balance={balance}
                online={online}
                dateOverride={dateOverride}
                onBack={() => setGiftFor(null)}
              />
            ) : (
              <>
                {failure && (
                  <p
                    role="alert"
                    className="mb-3 rounded-[14px] bg-rose-50 px-3 py-2 text-sm text-rose-700 dark:bg-rose-950/40 dark:text-rose-200"
                  >
                    {failure}
                  </p>
                )}
                {store.isLoading ? (
                  <p className="py-8 text-center text-sm text-muted">{m.loading()}</p>
                ) : shown.length === 0 ? (
                  <p className="py-8 text-center text-sm text-muted" data-testid="store-empty">
                    {tab === 'tackle' ? m.store_soon() : m.store_empty()}
                  </p>
                ) : (
                  <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    {shown.map(({ entry, item }) => (
                      <Card
                        key={entry.itemId}
                        entry={entry}
                        item={item}
                        balance={balance}
                        trying={trying === entry.itemId}
                        buying={buy.isPending && buy.variables === entry.itemId}
                        bought={bought === entry.itemId}
                        onTry={() => setTrying((current) => (current === item.id ? null : item.id))}
                        onBuy={() => buy.mutate(entry.itemId)}
                        onGift={() => setGiftFor(entry.itemId)}
                      />
                    ))}
                  </ul>
                )}
              </>
            )}
          </div>
        </Tabs.Root>
      </div>
    </div>,
    document.body,
  );
}

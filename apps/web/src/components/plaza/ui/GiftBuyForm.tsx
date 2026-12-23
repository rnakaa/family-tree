import {
  type CatalogItem,
  GIFT_MESSAGE_MAX,
  type GiftWrap,
  giftWrapColors,
  giftWraps,
} from '@family-tree/plaza';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Coins, PartyPopper } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/field';
import { ApiError, api } from '@/lib/api';
import { cn, randomId } from '@/lib/utils';
import * as m from '@/paraglide/messages.js';
import { getLocale } from '@/paraglide/runtime.js';
import { RarityBadge } from './Closet';
import { catalogName, ItemIcon } from './ItemIcon';

const wrapLabel: Record<GiftWrap, () => string> = {
  red: m.gift_wrap_red,
  blue: m.gift_wrap_blue,
  green: m.gift_wrap_green,
  yellow: m.gift_wrap_yellow,
  pink: m.gift_wrap_pink,
};

/**
 * お店の品を買って、家族に贈る（rnakaa/family-tree#26）。相手・ひとこと・包み紙を選ぶ。
 * 贈れるのは生きている家族だけで、相手がひろばにいなくても、次に来たときに箱が届く。
 */
export function GiftBuyForm({
  item,
  price,
  balance,
  online,
  dateOverride,
  onBack,
}: {
  item: CatalogItem;
  price: number;
  balance: number;
  /** いま広場にいる人（相手を選ぶときに印をつける）。 */
  online: ReadonlySet<string>;
  dateOverride?: string;
  onBack: () => void;
}) {
  const queryClient = useQueryClient();
  const people = useQuery({ queryKey: ['gift-recipients'], queryFn: api.giftRecipients });
  const [to, setTo] = useState<string | null>(null);
  const [message, setMessage] = useState('');
  const [wrap, setWrap] = useState<GiftWrap>('red');
  const [sentTo, setSentTo] = useState<string | null>(null);

  const send = useMutation({
    mutationFn: () =>
      api.buyGift(
        { to: to!, itemId: item.id, message, wrap, idempotencyKey: randomId() },
        dateOverride,
      ),
    onSuccess: () => {
      setSentTo(people.data?.people.find((person) => person.id === to)?.name ?? '');
      void queryClient.invalidateQueries({ queryKey: ['plaza-wallet'] });
      void queryClient.invalidateQueries({ queryKey: ['plaza-wallet-history'] });
    },
  });
  const short = Math.max(0, price - balance);
  const sorted = [...(people.data?.people ?? [])].sort(
    (a, b) => Number(online.has(b.id)) - Number(online.has(a.id)),
  );

  if (sentTo !== null) {
    return (
      <div className="py-8 text-center" data-testid="gift-buy-sent">
        <PartyPopper className="mx-auto size-10 animate-bounce-once text-accent" aria-hidden />
        <p className="serif mt-3 text-xl text-ink">{m.gift_buy_sent({ name: sentTo })}</p>
        <p className="mt-1 text-sm text-muted">{m.gift_buy_later()}</p>
        <Button className="mt-5" variant="primary" onClick={onBack}>
          {m.gift_buy_back()}
        </Button>
      </div>
    );
  }

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (to) send.mutate();
      }}
      data-testid="gift-buy-form"
    >
      <div className="flex items-center gap-3">
        <ItemIcon item={item} size={48} />
        <div className="min-w-0 flex-1">
          <p className="serif truncate text-lg text-ink">
            {m.gift_buy_title({ name: catalogName(item) })}
          </p>
          <div className="mt-0.5 flex items-center gap-2 text-xs text-muted">
            <RarityBadge rarity={item.rarity} />
            <span className="flex items-center gap-1">
              <Coins className="size-3.5 text-[#c98a00]" aria-hidden />
              {price.toLocaleString(getLocale())}
            </span>
          </div>
        </div>
      </div>

      <fieldset>
        <legend className="mb-2 text-xs font-medium text-muted">{m.gift_step_to()}</legend>
        {people.data && sorted.length === 0 ? (
          <p className="text-sm text-muted">{m.gift_buy_none()}</p>
        ) : (
          // 家族が多いときは、この中だけを動かす（ひろばにいる人が先に並ぶ）。
          <div className="flex max-h-44 flex-wrap gap-1.5 overflow-y-auto pr-1">
            {sorted.map((person) => (
              <button
                key={person.id}
                type="button"
                aria-pressed={to === person.id}
                onClick={() => setTo(person.id)}
                data-testid="gift-buy-to"
                className={cn(
                  'flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm transition-colors',
                  to === person.id
                    ? 'border-accent bg-accent-soft text-ink'
                    : 'border-line text-ink hover:bg-sunken/60',
                )}
              >
                {online.has(person.id) && (
                  <span
                    className="size-2 rounded-full bg-emerald-500"
                    role="img"
                    aria-label={m.gift_online()}
                  />
                )}
                {person.name}
              </button>
            ))}
          </div>
        )}
      </fieldset>

      <fieldset>
        <legend className="mb-2 text-xs font-medium text-muted">{m.gift_buy_wrap()}</legend>
        <div className="flex gap-2">
          {giftWraps.map((key) => (
            <button
              key={key}
              type="button"
              aria-pressed={wrap === key}
              aria-label={wrapLabel[key]()}
              onClick={() => setWrap(key)}
              className={cn(
                'relative size-9 rounded-[10px] shadow-xs ring-1 ring-black/10 transition-transform',
                wrap === key && 'scale-110 ring-2 ring-accent',
              )}
              style={{ background: giftWrapColors[key].box }}
            >
              <span
                className="absolute inset-y-0 left-1/2 w-1.5 -translate-x-1/2"
                style={{ background: giftWrapColors[key].ribbon }}
                aria-hidden
              />
            </button>
          ))}
        </div>
      </fieldset>

      <div className="flex flex-col gap-1.5">
        <label htmlFor="gift-buy-message" className="text-xs font-medium text-muted">
          {m.gift_step_message()}
        </label>
        <Input
          id="gift-buy-message"
          value={message}
          maxLength={GIFT_MESSAGE_MAX}
          onChange={(event) => setMessage(event.target.value)}
        />
      </div>

      {send.error && (
        <p role="alert" className="text-sm text-danger">
          {send.error instanceof ApiError ? send.error.message : m.store_failed()}
        </p>
      )}
      <div className="flex items-center justify-end gap-2">
        <Button type="button" variant="quiet" onClick={onBack}>
          {m.cancel()}
        </Button>
        {short > 0 && <span className="text-xs text-muted">{m.store_short({ count: short })}</span>}
        <Button
          type="submit"
          variant="primary"
          disabled={!to || short > 0 || send.isPending}
          data-testid="gift-buy-send"
        >
          {m.gift_buy_send({ count: price.toLocaleString(getLocale()) })}
        </Button>
      </div>
    </form>
  );
}

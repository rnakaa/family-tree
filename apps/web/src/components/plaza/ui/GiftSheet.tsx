import { GIFT_MESSAGE_MAX, giftableItems } from '@family-tree/plaza';
import * as Dialog from '@radix-ui/react-dialog';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Gift, PartyPopper } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/field';
import { Spinner } from '@/components/ui/misc';
import { Modal, ModalContent } from '@/components/ui/sheet';
import { ApiError, api } from '@/lib/api';
import { cn } from '@/lib/utils';
import * as m from '@/paraglide/messages.js';
import { getLocale } from '@/paraglide/runtime.js';
import { ItemSwatch, itemName, RarityBadge } from './Closet';

function timeOf(iso: string): string {
  return new Date(iso).toLocaleString(getLocale(), {
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

/**
 * 1日1回のプレゼント（rnakaa/family-tree#8）。相手を選び、服を選び、ひとことを添えて贈る。
 */
export function GiftSheet({
  open,
  onOpenChange,
  online,
  initialTo = null,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** いま広場にいる人（相手を選ぶときに印をつける）。 */
  online: Set<string>;
  /** はじめから選んでおく相手（その人のカードから開いたとき、#41）。 */
  initialTo?: string | null;
}) {
  const queryClient = useQueryClient();
  const wardrobe = useQuery({
    queryKey: ['plaza-wardrobe'],
    queryFn: api.plazaWardrobe,
    enabled: open,
  });
  const people = useQuery({
    queryKey: ['gift-recipients'],
    queryFn: api.giftRecipients,
    enabled: open,
  });
  const [to, setTo] = useState<string | null>(null);
  useEffect(() => {
    if (open && initialTo) setTo(initialTo);
  }, [open, initialTo]);
  const [item, setItem] = useState<string | null>(null);
  const [message, setMessage] = useState('');
  const [sentTo, setSentTo] = useState<string | null>(null);

  const send = useMutation({
    mutationFn: () => api.sendGift({ to: to!, item: item!, message }),
    onSuccess: () => {
      setSentTo(people.data?.people.find((person) => person.id === to)?.name ?? '');
      void queryClient.invalidateQueries({ queryKey: ['plaza-wardrobe'] });
    },
  });
  const limitReached = send.error instanceof ApiError && send.error.status === 409;

  const sorted = [...(people.data?.people ?? [])].sort(
    (a, b) => Number(online.has(b.id)) - Number(online.has(a.id)),
  );
  const today = wardrobe.data?.today;

  const close = (next: boolean) => {
    onOpenChange(next);
    if (!next) {
      setTo(null);
      setItem(null);
      setMessage('');
      setSentTo(null);
      send.reset();
    }
  };

  return (
    <Modal.Root open={open} onOpenChange={close}>
      <ModalContent className="w-[min(480px,calc(100vw-1.5rem))] p-5">
        <div className="flex items-start gap-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-full bg-accent-soft text-accent">
            <Gift className="size-5" aria-hidden />
          </span>
          <div>
            <Dialog.Title className="serif text-xl text-ink">{m.gift_title()}</Dialog.Title>
            <Dialog.Description className="mt-0.5 text-sm text-muted">
              {m.gift_lead()}
            </Dialog.Description>
          </div>
        </div>

        {!wardrobe.data || !people.data ? (
          <div className="grid place-items-center py-10">
            <Spinner />
          </div>
        ) : sentTo !== null ? (
          <div className="py-8 text-center" data-testid="gift-sent">
            <PartyPopper className="mx-auto size-10 animate-bounce-once text-accent" aria-hidden />
            <p className="serif mt-3 text-xl text-ink">{m.gift_sent({ name: sentTo })}</p>
            {today && (
              <p className="mt-1 text-sm text-muted">
                {m.gift_next({ time: timeOf(today.resetAt) })}
              </p>
            )}
            <Button className="mt-5" variant="primary" onClick={() => close(false)}>
              {m.close()}
            </Button>
          </div>
        ) : today?.sent ? (
          <div className="py-8 text-center" data-testid="gift-done">
            <p className="serif text-lg text-ink">
              {m.gift_done_today({ name: today.sent.to.name })}
            </p>
            <p className="mt-1 text-sm text-muted">
              {m.gift_next({ time: timeOf(today.resetAt) })}
            </p>
            <Button className="mt-5" onClick={() => close(false)}>
              {m.close()}
            </Button>
          </div>
        ) : (
          <form
            className="mt-5 flex flex-col gap-5"
            onSubmit={(event) => {
              event.preventDefault();
              if (to && item) send.mutate();
            }}
          >
            <fieldset>
              <legend className="mb-2 text-xs font-medium text-muted">{m.gift_step_to()}</legend>
              {sorted.length === 0 ? (
                <p className="text-sm text-muted">{m.gift_nobody()}</p>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {sorted.map((person) => (
                    <button
                      key={person.id}
                      type="button"
                      aria-pressed={to === person.id}
                      onClick={() => setTo(person.id)}
                      data-testid="gift-to"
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
              <legend className="mb-2 text-xs font-medium text-muted">{m.gift_step_item()}</legend>
              <div className="grid max-h-60 grid-cols-[repeat(auto-fill,minmax(6.25rem,1fr))] gap-2 overflow-y-auto pr-1">
                {giftableItems.map((entry) => (
                  <button
                    key={entry.id}
                    type="button"
                    aria-pressed={item === entry.id}
                    onClick={() => setItem(entry.id)}
                    data-testid={`gift-item-${entry.id}`}
                    className={cn(
                      'flex flex-col items-center gap-1 rounded-[14px] border px-2 py-2 text-center text-[0.6875rem] leading-tight transition-colors',
                      item === entry.id
                        ? 'border-accent bg-accent-soft text-ink'
                        : 'border-line text-ink hover:bg-sunken/60',
                    )}
                  >
                    <ItemSwatch item={entry} size={26} />
                    <span className="line-clamp-2">{itemName(entry)}</span>
                    <RarityBadge rarity={entry.rarity} />
                  </button>
                ))}
              </div>
            </fieldset>

            <div className="flex flex-col gap-1.5">
              <label htmlFor="gift-message" className="text-xs font-medium text-muted">
                {m.gift_step_message()}
              </label>
              <Input
                id="gift-message"
                value={message}
                maxLength={GIFT_MESSAGE_MAX}
                onChange={(event) => setMessage(event.target.value)}
              />
            </div>

            {limitReached && <p className="text-sm text-danger">{m.gift_limit()}</p>}

            <div className="flex justify-end gap-2">
              <Button type="button" variant="quiet" onClick={() => close(false)}>
                {m.cancel()}
              </Button>
              <Button
                type="submit"
                variant="primary"
                disabled={!to || !item || send.isPending}
                data-testid="gift-send"
              >
                {send.isPending ? (
                  <Spinner className="size-4" />
                ) : (
                  <Gift className="size-4" aria-hidden />
                )}
                {m.gift_send()}
              </Button>
            </div>
          </form>
        )}
      </ModalContent>
    </Modal.Root>
  );
}

import { catalogItem, fishing, isTackle, type TackleKind } from '@family-tree/plaza';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Worm } from 'lucide-react';
import type { ReactNode } from 'react';
import { Spinner } from '@/components/ui/misc';
import { api } from '@/lib/api';
import { cn } from '@/lib/utils';
import * as m from '@/paraglide/messages.js';
import { catalogName, ItemIcon, tackleIcons } from '../../ui/ItemIcon';

/**
 * 釣り道具を選ぶ（rnakaa/family-tree#35）。持っている物から、竿・糸・おもり・リール・エサを
 * 1つずつ選ぶ。選んだ物は持ち物の場所として保存し（サーバーが、持っているかを確かめる）、
 * 釣り場に読み直してもらう。
 */

type Slot = TackleKind | 'bait';

const slots: Slot[] = ['rod', 'line', 'sinker', 'reel', 'bait'];

const slotLabel: Record<Slot, () => string> = {
  rod: m.tackle_slot_rod,
  line: m.tackle_slot_line,
  sinker: m.tackle_slot_sinker,
  reel: m.tackle_slot_reel,
  bait: m.tackle_slot_bait,
};

const starterLabel: Record<Slot, () => string> = {
  rod: m.tackle_starter_rod,
  line: m.tackle_starter_line,
  sinker: m.tackle_starter_sinker,
  reel: m.tackle_starter_reel,
  bait: m.tackle_free_bait,
};

/** 道具の数字（その場所で変わるものだけ）。 */
function statText(slot: TackleKind, stats: Partial<fishing.FishingGear>): string {
  const gear = { ...fishing.starterGear, ...stats };
  switch (slot) {
    case 'rod':
      return m.tackle_stat_cast({ meters: gear.castDistance });
    case 'line':
      return m.tackle_stat_depth({ meters: gear.maxDepth });
    case 'sinker':
      return m.tackle_stat_sink({ speed: gear.sinkSpeed });
    case 'reel':
      return m.tackle_stat_reel({ speed: gear.reelSpeed, power: gear.clickPower });
  }
}

/** 最初の道具の印（色のない丸）。 */
function StarterIcon({ slot }: { slot: Slot }) {
  const Icon = slot === 'bait' ? Worm : tackleIcons[slot];
  return (
    <span className="grid size-9 shrink-0 place-items-center rounded-full bg-sunken ring-1 ring-black/5">
      <Icon className="size-4 text-muted" aria-hidden />
    </span>
  );
}

function Option({
  selected,
  disabled,
  onSelect,
  icon,
  name,
  detail,
  testId,
}: {
  selected: boolean;
  disabled: boolean;
  onSelect: () => void;
  icon: ReactNode;
  name: string;
  detail: string;
  testId: string;
}) {
  return (
    <li>
      <button
        type="button"
        data-testid={testId}
        aria-pressed={selected}
        disabled={disabled}
        onClick={onSelect}
        className={cn(
          'flex w-full items-center gap-2.5 rounded-[14px] p-2.5 text-left transition-colors',
          selected ? 'bg-accent-soft ring-2 ring-accent' : 'bg-sunken/60 hover:bg-sunken',
        )}
      >
        {icon}
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-medium text-ink">{name}</span>
          <span className="block text-xs leading-snug text-muted">{detail}</span>
        </span>
        {selected && <Check className="size-4 shrink-0 text-accent" aria-hidden />}
      </button>
    </li>
  );
}

export function TackleSheetBody({ onChanged }: { onChanged: () => void }) {
  const queryClient = useQueryClient();
  const inventory = useQuery({ queryKey: ['plaza-inventory'], queryFn: api.plazaInventory });
  const choose = useMutation({
    mutationFn: ({ slot, itemId }: { slot: Slot; itemId: string | null }) =>
      api.setLoadout(slot, itemId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['plaza-inventory'] });
      onChanged();
    },
  });
  if (!inventory.data) {
    return (
      <div className="grid place-items-center py-10">
        <Spinner className="size-5" />
      </div>
    );
  }
  const { items, loadout } = inventory.data;
  return (
    <div data-testid="tackle-sheet">
      <p className="text-sm leading-relaxed text-muted">{m.tackle_lead()}</p>
      {slots.map((slot) => {
        const options = items.flatMap((row) => {
          const item = catalogItem(row.itemId);
          return item && item.kind === slot ? [{ row, item }] : [];
        });
        options.sort(
          (a, b) =>
            (isTackle(a.item) ? a.item.tackle.tier : 0) -
            (isTackle(b.item) ? b.item.tackle.tier : 0),
        );
        const chosen = loadout[slot];
        const current = options.some(({ item }) => item.id === chosen) ? chosen : null;
        return (
          <section key={slot} className="mt-4">
            <h3 className="mb-1.5 text-xs font-medium text-muted">{slotLabel[slot]()}</h3>
            <ul className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
              <Option
                selected={current === null}
                disabled={choose.isPending}
                onSelect={() => choose.mutate({ slot, itemId: null })}
                icon={<StarterIcon slot={slot} />}
                name={starterLabel[slot]()}
                detail={
                  slot === 'bait' ? m.tackle_free_bait_note() : statText(slot, fishing.starterGear)
                }
                testId={`tackle-${slot}-starter`}
              />
              {options.map(({ row, item }) => (
                <Option
                  key={item.id}
                  selected={current === item.id}
                  disabled={choose.isPending}
                  onSelect={() => choose.mutate({ slot, itemId: item.id })}
                  icon={<ItemIcon item={item} size={36} />}
                  name={catalogName(item)}
                  detail={
                    item.kind === 'bait'
                      ? `${m.tackle_stat_lure({ lure: item.bait.lure })} · ${m.tackle_bait_count({
                          count: row.quantity,
                        })}`
                      : isTackle(item)
                        ? statText(item.kind, item.tackle.stats)
                        : ''
                  }
                  testId={`tackle-${slot}-${item.id}`}
                />
              ))}
            </ul>
          </section>
        );
      })}
      <p className="mt-4 text-xs text-subtle">{m.tackle_store_hint()}</p>
      {choose.isError && <p className="mt-2 text-sm text-danger">{m.tackle_error()}</p>}
    </div>
  );
}

/** いま付けているエサ（なければ、ただのミミズ）と、残りの数。 */
export function useCurrentBait(): { name: string; count: number | null } {
  const inventory = useQuery({ queryKey: ['plaza-inventory'], queryFn: api.plazaInventory });
  const chosen = inventory.data?.loadout.bait;
  const row = inventory.data?.items.find((entry) => entry.itemId === chosen);
  const item = chosen ? catalogItem(chosen) : undefined;
  if (!item || !row || row.quantity <= 0) return { name: m.tackle_free_bait(), count: null };
  return { name: catalogName(item), count: row.quantity };
}

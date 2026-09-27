import { fishing } from '@family-tree/plaza';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, X } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/misc';
import { Sheet } from '@/components/ui/sheet';
import { type AquariumSection, api, type DisplayedFish, type MyTank } from '@/lib/api';
import { cn } from '@/lib/utils';
import * as m from '@/paraglide/messages.js';
import { getLocale } from '@/paraglide/runtime.js';
import { FishPortrait } from '../games/fishing/FishPortrait';
import { textOf } from './ItemIcon';

/**
 * みんなの水槽（rnakaa/family-tree#37）。自分の区画に、とっておいた魚を飾る・外す。
 * みんなの区画（名前・飾れる数・魚）も見られる。飾りかえると、ひろばのみんなの画面に届く。
 */

function speciesName(species: string): string {
  const entry = fishing.fishSpeciesById(species);
  return entry ? textOf(entry.name) : species;
}

function sizeText(fish: { length: number; weight: number }): string {
  const weight =
    fish.weight < 1000
      ? m.fishing_grams({ weight: fish.weight })
      : m.fishing_kilograms({
          weight: new Intl.NumberFormat(getLocale(), { maximumFractionDigits: 1 }).format(
            fish.weight / 1000,
          ),
        });
  return `${m.fishing_length({ length: fish.length })} · ${weight}`;
}

export function dateText(iso: string): string {
  return new Intl.DateTimeFormat(getLocale(), { dateStyle: 'medium' }).format(new Date(iso));
}

export function AquariumSheet({
  open,
  onOpenChange,
  compact,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  compact: boolean;
}) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange} title={m.aquarium_name()} compact={compact}>
      <div className="p-5 pt-6" data-testid="aquarium-sheet">
        <div className="mb-2 flex items-center justify-between gap-2">
          <h2 className="serif text-2xl text-ink">{m.aquarium_name()}</h2>
          <Button variant="quiet" size="sm" onClick={() => onOpenChange(false)}>
            {m.aquarium_close()}
          </Button>
        </div>
        <p className="text-sm leading-relaxed text-muted">{m.aquarium_lead()}</p>
        {open && (
          <>
            <MySection />
            <Everyone />
          </>
        )}
      </div>
    </Sheet>
  );
}

/** 自分の区画：区画を選んで、とっておいた魚を飾る・外す。 */
function MySection() {
  const queryClient = useQueryClient();
  const tank = useQuery({ queryKey: ['plaza-tank'], queryFn: api.myTank });
  const [picking, setPicking] = useState<number | null>(null);
  const display = useMutation({
    mutationFn: ({ slot, catchId }: { slot: number; catchId: string | null }) =>
      api.displayFish(slot, catchId),
    onSuccess: (data) => {
      queryClient.setQueryData<MyTank>(['plaza-tank'], data);
      void queryClient.invalidateQueries({ queryKey: ['plaza-aquarium'] });
      setPicking(null);
    },
  });
  if (!tank.data) {
    return (
      <div className="grid place-items-center py-8">
        <Spinner className="size-5" />
      </div>
    );
  }
  const { capacity, displayed, candidates } = tank.data;
  const bySlot = new Map(displayed.map((fish) => [fish.slot, fish]));
  const current = picking === null ? undefined : bySlot.get(picking);
  return (
    <section className="mt-4" data-testid="aquarium-mine">
      <h3 className="mb-2 flex items-center justify-between text-xs font-medium text-muted">
        <span>{m.aquarium_mine()}</span>
        <span className="tabular-nums">
          {m.aquarium_count({ count: displayed.length, capacity })}
        </span>
      </h3>
      <ul className="grid grid-cols-3 gap-2 sm:grid-cols-5">
        {Array.from({ length: capacity }, (_, slot) => {
          const fish = bySlot.get(slot);
          return (
            // biome-ignore lint/suspicious/noArrayIndexKey: 区画の番号
            <li key={slot}>
              <button
                type="button"
                data-testid={`aquarium-slot-${slot}`}
                data-filled={fish ? 'true' : 'false'}
                aria-pressed={picking === slot}
                onClick={() => setPicking(picking === slot ? null : slot)}
                className={cn(
                  'flex h-20 w-full flex-col items-center justify-center rounded-[14px] p-1 text-center text-xs transition-colors',
                  picking === slot ? 'bg-accent-soft ring-2 ring-accent' : 'bg-sunken/60',
                )}
              >
                {fish ? (
                  <>
                    <FishPortrait species={fish.species} className="h-10 w-full" />
                    <span className="mt-0.5 w-full truncate text-ink">
                      {speciesName(fish.species)}
                    </span>
                  </>
                ) : (
                  <>
                    <Plus className="size-4 text-subtle" aria-hidden />
                    <span className="text-subtle">{m.aquarium_empty_slot()}</span>
                  </>
                )}
              </button>
            </li>
          );
        })}
      </ul>
      {picking !== null && (
        <div className="mt-3 rounded-[16px] bg-sunken/50 p-3" data-testid="aquarium-picker">
          <div className="mb-2 flex items-center justify-between gap-2">
            <p className="text-sm font-medium text-ink">{m.aquarium_choose()}</p>
            {current && (
              <Button
                variant="quiet"
                size="sm"
                data-testid="aquarium-remove"
                disabled={display.isPending}
                onClick={() => display.mutate({ slot: picking, catchId: null })}
              >
                <X className="size-4" aria-hidden />
                {m.aquarium_remove()}
              </Button>
            )}
          </div>
          {candidates.length === 0 ? (
            <p className="text-sm text-muted">{m.aquarium_no_candidates()}</p>
          ) : (
            <ul className="grid max-h-64 grid-cols-2 gap-1.5 overflow-y-auto sm:grid-cols-3">
              {candidates.map((fish) => (
                <li key={fish.catchId}>
                  <button
                    type="button"
                    data-testid="aquarium-candidate"
                    data-species={fish.species}
                    disabled={display.isPending}
                    onClick={() => display.mutate({ slot: picking, catchId: fish.catchId })}
                    className="flex w-full flex-col items-center rounded-[12px] bg-surface p-1.5 text-center text-xs hover:bg-raised"
                  >
                    <FishPortrait species={fish.species} className="h-10 w-full" />
                    <span className="w-full truncate text-ink">{speciesName(fish.species)}</span>
                    <span className="tabular-nums text-subtle">{sizeText(fish)}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {display.isError && <p className="mt-2 text-sm text-danger">{m.aquarium_error()}</p>}
        </div>
      )}
      <p className="mt-2 text-xs text-subtle">{m.aquarium_expand_hint()}</p>
    </section>
  );
}

/** みんなの区画。 */
function Everyone() {
  const aquarium = useQuery({ queryKey: ['plaza-aquarium'], queryFn: api.plazaAquarium });
  const sections = aquarium.data?.sections ?? [];
  return (
    <section className="mt-5" data-testid="aquarium-everyone">
      <h3 className="mb-2 text-xs font-medium text-muted">{m.aquarium_everyone()}</h3>
      {sections.length === 0 ? (
        <p className="rounded-[14px] bg-sunken/60 px-3 py-3 text-sm text-muted">
          {m.aquarium_empty()}
        </p>
      ) : (
        <div className="flex flex-col gap-3">
          {sections.map((section) => (
            <SectionCard key={section.userId} section={section} />
          ))}
        </div>
      )}
    </section>
  );
}

function SectionCard({ section }: { section: AquariumSection }) {
  return (
    <div
      className="rounded-[16px] bg-sunken/50 p-3"
      data-testid="aquarium-section"
      data-user={section.userId}
    >
      <p className="mb-2 flex items-center justify-between text-sm text-ink">
        <span className="truncate font-medium" translate="no">
          {section.name}
        </span>
        <span className="shrink-0 text-xs tabular-nums text-muted">
          {m.aquarium_count({ count: section.fish.length, capacity: section.capacity })}
        </span>
      </p>
      <ul className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
        {section.fish.map((fish) => (
          <li
            key={fish.catchId}
            data-testid="aquarium-fish"
            data-species={fish.species}
            className="flex flex-col items-center rounded-[12px] bg-surface p-1.5 text-center text-xs"
          >
            <FishPortrait species={fish.species} className="h-10 w-full" />
            <span className="w-full truncate text-ink">{speciesName(fish.species)}</span>
            <span className="tabular-nums text-subtle">{sizeText(fish)}</span>
            <span className="text-subtle">{dateText(fish.caughtAt)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** 水槽の魚を押したときのカード（種類・大きさ・釣った人・日付）。 */
export function AquariumFishCard({
  section,
  fish,
  onClose,
}: {
  section: AquariumSection;
  fish: DisplayedFish;
  onClose: () => void;
}) {
  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-[calc(10.5rem+env(safe-area-inset-bottom))] z-30 flex justify-center px-4 md:bottom-24">
      <div
        role="dialog"
        aria-label={speciesName(fish.species)}
        data-testid="aquarium-fish-card"
        className="glass pointer-events-auto relative w-full max-w-xs animate-rise-in rounded-[24px] p-5 text-center"
      >
        <button
          type="button"
          onClick={onClose}
          aria-label={m.aquarium_close()}
          className="absolute right-3 top-3 grid size-8 place-items-center rounded-full text-muted hover:bg-sunken"
        >
          <X className="size-4" aria-hidden />
        </button>
        <FishPortrait species={fish.species} animate className="mx-auto h-20 w-40" />
        <p className="serif text-2xl text-ink">{speciesName(fish.species)}</p>
        <p className="mt-1 text-sm tabular-nums text-muted">{sizeText(fish)}</p>
        <p className="mt-1 text-sm text-muted">
          {m.aquarium_caught_by({ name: section.name })} · {dateText(fish.caughtAt)}
        </p>
      </div>
    </div>
  );
}

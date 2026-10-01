import {
  type CatalogItem,
  catalogItem,
  type SpecialCatalogItem,
  sceneryVariants,
  weatherVariants,
} from '@family-tree/plaza';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { PawPrint, Pencil, Sparkles } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { ApiError, api } from '@/lib/api';
import { cn } from '@/lib/utils';
import * as m from '@/paraglide/messages.js';
import { getLocale } from '@/paraglide/runtime.js';
import { usePlaza } from '../PlazaProvider';
import { RarityBadge } from './Closet';
import { catalogName, ItemIcon } from './ItemIcon';
import { CancelEffect, effectName, spanText } from './WorldEffect';

/** 景色・お天気の見本の色（選ぶボタンに付ける）。 */
const variantColors: Record<string, string> = {
  yozakura: 'linear-gradient(135deg, #2b2f5a, #f7a8c4)',
  'snow-country': 'linear-gradient(135deg, #e9f2fb, #9fb8d6)',
  island: 'linear-gradient(135deg, #7fe0d0, #f7d86b)',
  momiji: 'linear-gradient(135deg, #e8573a, #f3c93f)',
  starry: 'linear-gradient(135deg, #141a3a, #6b74d6)',
  lantern: 'linear-gradient(135deg, #2b1a3a, #ffb347)',
  rain: 'linear-gradient(135deg, #7d93ad, #c9d7e6)',
  snow: 'linear-gradient(135deg, #ffffff, #cfdcec)',
  rainbow: 'conic-gradient(#ff5a5a, #ffd84a, #6fd66b, #5ab4ff, #b27ce8, #ff5a5a)',
};

/** 月日と時刻（「10/12 18:00」）。 */
function whenText(iso: string): string {
  return new Date(iso).toLocaleString(getLocale(), {
    month: 'numeric',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/** 特別な品を使う画面。景色・お天気は選んでから、花火はそのまま打ち上げる。 */
function UseSpecial({
  item,
  dateOverride,
  onDone,
  onCancel,
}: {
  item: SpecialCatalogItem;
  dateOverride?: string;
  /** 使えたら呼ぶ。花火は、みんなに届く知らせ（打ち上げた人の名前つき）があるので null。 */
  onDone: (message: string | null) => void;
  onCancel: () => void;
}) {
  const queryClient = useQueryClient();
  const effect = item.special.effect;
  const variants: readonly string[] =
    effect === 'scenery' ? sceneryVariants : effect === 'weather' ? weatherVariants : [];
  const [variant, setVariant] = useState<string | null>(null);
  const use = useMutation({
    mutationFn: () =>
      api.applySpecial({ itemId: item.id, variant: variant ?? undefined }, dateOverride),
    onSuccess: (result) => {
      void queryClient.invalidateQueries({ queryKey: ['plaza-inventory'] });
      void queryClient.invalidateQueries({ queryKey: ['plaza-decor'] });
      void queryClient.invalidateQueries({ queryKey: ['plaza-effects'] });
      if (result.kind === 'fireworks') {
        onDone(null);
        return;
      }
      const what = effectName(result.effect);
      onDone(
        result.queued
          ? m.effect_queued({ what, time: whenText(result.effect.startsAt) })
          : result.effect.kind === 'scenery'
            ? m.effect_started_scenery({ what })
            : m.effect_started_weather({ what }),
      );
    },
  });

  return (
    <div className="mt-3 rounded-[16px] bg-sunken/60 p-3" data-testid="use-special">
      <p className="text-sm text-ink">
        {effect === 'scenery'
          ? m.effect_choose_scenery()
          : effect === 'weather'
            ? m.effect_choose_weather()
            : m.effect_fireworks_confirm()}
      </p>
      {effect !== 'fireworks' && (
        <p className="mt-1 text-xs leading-relaxed text-muted">
          {m.effect_for_everyone({ span: spanText(item.special.hours * 60 * 60 * 1000) })}
        </p>
      )}
      {variants.length > 0 && (
        <div className="mt-2 grid grid-cols-3 gap-1.5">
          {variants.map((key) => (
            <button
              key={key}
              type="button"
              aria-pressed={variant === key}
              onClick={() => setVariant(key)}
              data-testid={`variant-${key}`}
              className={cn(
                'flex flex-col items-center gap-1 rounded-[12px] border p-1.5 text-[0.6875rem] text-ink transition-colors',
                variant === key ? 'border-accent bg-accent-soft' : 'border-line hover:bg-surface',
              )}
            >
              <span
                className="h-6 w-full rounded-[8px] ring-1 ring-black/5"
                style={{ background: variantColors[key] }}
                aria-hidden
              />
              {effectName({ kind: effect === 'scenery' ? 'scenery' : 'weather', variant: key })}
            </button>
          ))}
        </div>
      )}
      {use.error && (
        <p role="alert" className="mt-2 text-xs text-danger">
          {use.error instanceof ApiError ? use.error.message : m.effect_failed()}
        </p>
      )}
      <div className="mt-2 flex justify-end gap-2">
        <Button size="sm" variant="quiet" onClick={onCancel}>
          {m.cancel()}
        </Button>
        <Button
          size="sm"
          variant="primary"
          disabled={(variants.length > 0 && !variant) || use.isPending}
          onClick={() => use.mutate()}
          data-testid="use-confirm"
        >
          {effect === 'fireworks' ? m.effect_launch() : m.effect_apply()}
        </Button>
      </div>
    </div>
  );
}

/** 順番待ちの効き目（いまかかっているものの、あと）。オーナーは取り消せる。 */
function EffectQueue({ canCancel, dateOverride }: { canCancel: boolean; dateOverride?: string }) {
  const effects = useQuery({
    queryKey: ['plaza-effects', dateOverride ?? null],
    queryFn: () => api.plazaEffects(dateOverride),
  });
  const queue = effects.data?.queue ?? [];
  if (queue.length === 0) return null;
  return (
    <div className="mt-3 border-t border-line pt-2" data-testid="effect-queue">
      <p className="text-xs text-muted">{m.effect_queue()}</p>
      <ul className="mt-1 flex flex-col gap-1">
        {queue.map((effect) => (
          <li key={effect.id} className="flex flex-wrap items-center gap-1.5 text-xs text-ink">
            <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
              {m.effect_queue_item({
                what: effectName(effect),
                name: effect.by?.name ?? '—',
                time: whenText(effect.startsAt),
              })}
            </span>
            {canCancel && <CancelEffect id={effect.id} dateOverride={dateOverride} />}
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * 持ち物（#24・#28）：花の種や特別な品。特別な品は「使う」で効き目がかかる。
 * 服はきせかえ（アバター作り）で着る。
 */
export function BagPanel({
  canCancel,
  dateOverride,
  onNotice,
}: {
  /** オーナーなら、順番待ちの効き目も取り消せる。 */
  canCancel: boolean;
  dateOverride?: string;
  onNotice: (message: string | null) => void;
}) {
  const inventory = useQuery({ queryKey: ['plaza-inventory'], queryFn: api.plazaInventory });
  const [using, setUsing] = useState<string | null>(null);
  const pets = usePets();
  const items = (inventory.data?.items ?? []).flatMap((row) => {
    const item = catalogItem(row.itemId);
    return item && item.kind !== 'wear' ? [{ row, item }] : [];
  });
  const chosen: CatalogItem | undefined = using ? catalogItem(using) : undefined;

  return (
    <div className="mt-3 border-t border-line pt-3" data-testid="bag-panel">
      {inventory.isPending ? null : items.length === 0 ? (
        <p className="py-1 text-sm leading-relaxed text-muted">{m.bag_empty()}</p>
      ) : (
        <ul className="flex max-h-64 flex-col gap-1.5 overflow-y-auto">
          {items.map(({ row, item }) => (
            <li
              key={item.id}
              className="flex items-center gap-2.5 rounded-[12px] px-1 py-1"
              data-testid="bag-item"
              data-item={item.id}
            >
              <ItemIcon item={item} size={32} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm text-ink">{catalogName(item)}</span>
                <span className="flex items-center gap-1.5 text-xs text-muted">
                  <RarityBadge rarity={item.rarity} />
                  {m.bag_count({ count: row.quantity })}
                </span>
              </span>
              {item.kind === 'special' && (
                <Button
                  size="sm"
                  variant={using === item.id ? 'primary' : 'outline'}
                  aria-expanded={using === item.id}
                  onClick={() => setUsing((current) => (current === item.id ? null : item.id))}
                  data-testid="bag-use"
                >
                  <Sparkles className="size-3.5" aria-hidden />
                  {m.bag_use()}
                </Button>
              )}
              {item.kind === 'pet' && (
                <Button
                  size="sm"
                  variant={pets.walking === item.id ? 'primary' : 'outline'}
                  aria-pressed={pets.walking === item.id}
                  disabled={pets.busy}
                  onClick={() => pets.walk(pets.walking === item.id ? null : item.id)}
                  data-testid="bag-pet-walk"
                >
                  <PawPrint className="size-3.5" aria-hidden />
                  {pets.walking === item.id ? m.pet_walking() : m.pet_walk()}
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
      {items.some(({ item }) => item.kind === 'pet') && <PetNames pets={pets} />}
      {chosen?.kind === 'special' && (
        <UseSpecial
          key={chosen.id}
          item={chosen}
          dateOverride={dateOverride}
          onCancel={() => setUsing(null)}
          onDone={(message) => {
            setUsing(null);
            onNotice(message);
          }}
        />
      )}
      <EffectQueue canCancel={canCancel} dateOverride={dateOverride} />
    </div>
  );
}

/** ペット（#44）：連れて歩く1匹と、名前。変えたら、ひろばのみんなの画面にも届ける。 */
function usePets() {
  const queryClient = useQueryClient();
  const { connection } = usePlaza();
  const query = useQuery({ queryKey: ['plaza-pets'], queryFn: api.plazaPets });
  const changed = () => {
    void queryClient.invalidateQueries({ queryKey: ['plaza-pets'] });
    connection.send({ t: 'profile' });
  };
  const walk = useMutation({
    mutationFn: (itemId: string | null) => api.setLoadout('pet', itemId),
    onSuccess: changed,
  });
  const rename = useMutation({
    mutationFn: ({ itemId, name }: { itemId: string; name: string }) => api.namePet(itemId, name),
    onSuccess: changed,
  });
  return {
    list: query.data?.pets ?? [],
    walking: query.data?.walking ?? null,
    busy: walk.isPending || rename.isPending,
    walk: (itemId: string | null) => walk.mutate(itemId),
    rename: (itemId: string, name: string) => rename.mutate({ itemId, name }),
  };
}

/** ペットの名前（名札の下に小さく出る）。 */
function PetNames({ pets }: { pets: ReturnType<typeof usePets> }) {
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  return (
    <ul className="mt-2 flex flex-col gap-1 border-t border-line pt-2" data-testid="bag-pets">
      {pets.list.map((pet) => {
        const item = catalogItem(pet.itemId);
        return (
          <li
            key={pet.itemId}
            className="flex items-center gap-2 text-sm text-ink"
            data-item={pet.itemId}
          >
            <PawPrint className="size-4 shrink-0 text-accent" aria-hidden />
            {editing === pet.itemId ? (
              <form
                className="flex min-w-0 flex-1 items-center gap-1.5"
                onSubmit={(event) => {
                  event.preventDefault();
                  pets.rename(pet.itemId, draft);
                  setEditing(null);
                }}
              >
                <input
                  value={draft}
                  maxLength={20}
                  aria-label={m.pet_name_label()}
                  data-testid="bag-pet-name-input"
                  onChange={(event) => setDraft(event.target.value)}
                  className="min-w-0 flex-1 rounded-[10px] bg-surface px-2 py-1 text-sm"
                />
                <Button size="sm" variant="primary" type="submit" data-testid="bag-pet-name-save">
                  {m.pet_name_save()}
                </Button>
              </form>
            ) : (
              <>
                <span className="min-w-0 flex-1 truncate">
                  {item ? catalogName(item) : pet.itemId}
                  {pet.name && (
                    <span className="ml-1.5 text-muted" translate="no">
                      「{pet.name}」
                    </span>
                  )}
                </span>
                <button
                  type="button"
                  aria-label={m.pet_name_label()}
                  data-testid="bag-pet-name"
                  onClick={() => {
                    setDraft(pet.name ?? '');
                    setEditing(pet.itemId);
                  }}
                  className="grid size-8 place-items-center rounded-full text-muted hover:bg-sunken"
                >
                  <Pencil className="size-3.5" aria-hidden />
                </button>
              </>
            )}
          </li>
        );
      })}
    </ul>
  );
}

import {
  FREE_FLOWER,
  flowerIds,
  flowers,
  type GardenFind,
  type GardenView,
  type Variety,
  varietyCount,
  varietyKey,
  visitorCount,
  visitorIds,
  visitors,
} from '@family-tree/plaza';
import { Flower2, PawPrint, ShoppingBasket } from 'lucide-react';
import { useMemo, useState } from 'react';
import { textOf } from '@/components/plaza/ui/ItemIcon';
import { Sheet } from '@/components/ui/sheet';
import { formatDay } from '@/lib/garden-day';
import { cn } from '@/lib/utils';
import * as m from '@/paraglide/messages.js';

/** 家族の花図鑑：見つけた色・会った生き物・自分のかご（#45）。 */

type Tab = 'flowers' | 'visitors' | 'basket';

/** 花や生き物の絵。まだ見つけていないものは、影だけを見せる。 */
export function Thumb({
  src,
  hidden,
  className,
}: {
  src: string | undefined;
  hidden?: boolean;
  className?: string;
}) {
  return (
    <span className={cn('grid shrink-0 place-items-center', className)} aria-hidden>
      {src ? (
        <img
          src={src}
          alt=""
          draggable={false}
          className={cn('size-full object-contain', hidden && 'garden-shadow')}
        />
      ) : (
        <span className="size-1/2 animate-pulse rounded-full bg-ink/10" />
      )}
    </span>
  );
}

export function rarityLabel(rarity: Variety['rarity']): string {
  if (rarity === 'dream') return m.garden_rarity_dream();
  if (rarity === 'rare') return m.garden_rarity_rare();
  return m.garden_rarity_common();
}

export function RarityMark({ rarity }: { rarity: Variety['rarity'] }) {
  if (rarity === 'common') return null;
  return (
    <span className={cn('garden-rarity', rarity === 'dream' && 'garden-rarity--dream')}>
      {rarityLabel(rarity)}
    </span>
  );
}

export function GardenDex({
  open,
  onClose,
  view,
  thumb,
  compact,
}: {
  open: boolean;
  onClose: () => void;
  view: GardenView;
  thumb: (key: string) => string | undefined;
  compact: boolean;
}) {
  const [tab, setTab] = useState<Tab>('flowers');
  const found = useMemo(
    () => new Map(view.finds.map((find) => [`${find.kind}:${find.key}`, find])),
    [view.finds],
  );
  const count = (kind: GardenFind['kind']) =>
    view.finds.filter((find) => find.kind === kind).length;
  const inBasket = view.basket.reduce((sum, stem) => sum + stem.count, 0);
  const tabs = [
    {
      id: 'flowers' as const,
      icon: Flower2,
      label: m.garden_dex_flowers(),
      note: `${count('flower')}/${varietyCount}`,
    },
    {
      id: 'visitors' as const,
      icon: PawPrint,
      label: m.garden_dex_visitors(),
      note: `${count('visitor')}/${visitorCount}`,
    },
    {
      id: 'basket' as const,
      icon: ShoppingBasket,
      label: m.garden_dex_basket(),
      note: `${inBasket}`,
    },
  ];
  const foundBy = (find: GardenFind | undefined) =>
    find?.by
      ? m.garden_dex_found_by({ name: find.by.name, day: formatDay(find.day) })
      : find
        ? formatDay(find.day)
        : undefined;
  return (
    <Sheet
      open={open}
      onOpenChange={(next) => !next && onClose()}
      title={m.garden_dex()}
      compact={compact}
    >
      <div className="px-5 pb-10 pt-7" data-testid="garden-dex">
        <h2 className="serif text-2xl text-ink">{m.garden_dex()}</h2>
        <p className="mt-1 text-sm leading-relaxed text-muted">{m.garden_dex_lead()}</p>
        <div className="mt-4 flex gap-1 rounded-full bg-sunken p-1" role="tablist">
          {tabs.map(({ id, icon: Icon, label, note }) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              onClick={() => setTab(id)}
              data-testid={`garden-dex-tab-${id}`}
              className={cn(
                'flex min-w-0 flex-1 items-center justify-center gap-1.5 rounded-full px-2 py-2 text-sm text-muted transition-colors',
                tab === id && 'bg-surface font-medium text-ink shadow-sm',
              )}
            >
              <Icon className="size-4 shrink-0" aria-hidden />
              <span className="truncate">{label}</span>
              <span className="text-xs tabular-nums opacity-70">{note}</span>
            </button>
          ))}
        </div>

        {tab === 'flowers' &&
          flowerIds.map((id) => {
            const spec = flowers[id];
            const have = spec.varieties.filter((entry) =>
              found.has(`flower:${varietyKey(id, entry.id)}`),
            );
            return (
              <section key={id} className="mt-6">
                <h3 className="flex items-baseline justify-between text-ink">
                  <span className="serif text-lg">{textOf(spec.name)}</span>
                  <span className="text-xs tabular-nums text-subtle">
                    {have.length}/{spec.varieties.length}
                  </span>
                </h3>
                <p className="text-xs text-muted">
                  {id === FREE_FLOWER
                    ? m.garden_dex_flower_free({ days: spec.days })
                    : m.garden_dex_flower({ days: spec.days })}
                </p>
                <ul className="mt-2 grid grid-cols-3 gap-2">
                  {spec.varieties.map((entry) => {
                    const find = found.get(`flower:${varietyKey(id, entry.id)}`);
                    return (
                      <li
                        key={entry.id}
                        className={cn(
                          'garden-cell',
                          entry.rarity === 'dream' && find && 'garden-cell--dream',
                        )}
                        data-testid="garden-dex-flower"
                        data-key={varietyKey(id, entry.id)}
                        data-found={find ? 'true' : 'false'}
                      >
                        <Thumb
                          src={thumb(varietyKey(id, entry.id))}
                          hidden={!find}
                          className="size-[4.5rem]"
                        />
                        <span className="text-[0.8125rem] font-medium leading-tight text-ink">
                          {find ? textOf(entry.name) : '？'}
                        </span>
                        <span className="text-[0.6875rem] leading-tight text-muted">
                          {foundBy(find) ??
                            (entry.rarity === 'dream'
                              ? m.garden_hint_dream()
                              : entry.rarity === 'rare'
                                ? m.garden_hint_rare()
                                : m.garden_hint_common())}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </section>
            );
          })}

        {tab === 'visitors' && (
          <ul className="mt-5 grid grid-cols-2 gap-2">
            {visitorIds.map((id) => {
              const find = found.get(`visitor:${id}`);
              return (
                <li
                  key={id}
                  className="garden-cell"
                  data-testid="garden-dex-visitor"
                  data-key={id}
                  data-found={find ? 'true' : 'false'}
                >
                  <Thumb src={thumb(id)} hidden={!find} className="size-20" />
                  <span className="text-sm font-medium leading-tight text-ink">
                    {find ? textOf(visitors[id].name) : '？'}
                  </span>
                  <span className="text-xs leading-snug text-muted">
                    {textOf(visitors[id].hint)}
                  </span>
                  {find && <span className="text-[0.6875rem] text-subtle">{foundBy(find)}</span>}
                </li>
              );
            })}
          </ul>
        )}

        {tab === 'basket' && (
          <div className="mt-5">
            {view.basket.length === 0 ? (
              <p className="rounded-[18px] bg-sunken px-4 py-6 text-center text-sm leading-relaxed text-muted">
                {m.garden_basket_empty()}
              </p>
            ) : (
              <ul className="grid grid-cols-3 gap-2">
                {view.basket.map((stem) => {
                  const look = flowers[stem.flower].varieties.find(
                    (entry) => entry.id === stem.variety,
                  );
                  return (
                    <li key={varietyKey(stem.flower, stem.variety)} className="garden-cell">
                      <Thumb
                        src={thumb(varietyKey(stem.flower, stem.variety))}
                        className="size-[4.5rem]"
                      />
                      <span className="text-[0.8125rem] leading-tight text-ink">
                        {textOf(flowers[stem.flower].name)}
                      </span>
                      <span className="text-[0.6875rem] text-muted">
                        {look && textOf(look.name)}
                      </span>
                      <span className="text-xs font-medium tabular-nums text-ink">
                        {m.garden_stems({ count: stem.count })}
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
            <p className="mt-3 text-xs leading-relaxed text-muted">{m.garden_basket_hint()}</p>
          </div>
        )}
      </div>
    </Sheet>
  );
}

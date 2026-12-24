import {
  BOUQUET_MAX,
  BOUQUET_MESSAGE_MAX,
  BOUQUET_MIN,
  canCross,
  type FlowerId,
  FREE_FLOWER,
  flowers,
  type GardenBed,
  type GardenView,
  rareChance,
  type Stem,
  varietyKey,
  varietyOf,
} from '@family-tree/plaza';
import { ArrowLeft, Cake, Dna, Droplets, Gift, Scissors, Sprout, Users, X } from 'lucide-react';
import { useState } from 'react';
import { textOf } from '@/components/plaza/ui/ItemIcon';
import { Button } from '@/components/ui/button';
import { formatDay } from '@/lib/garden-day';
import { cn } from '@/lib/utils';
import * as m from '@/paraglide/messages.js';
import { RarityMark, Thumb } from './GardenDex';

/** 選んだ花壇のカード（#45）：ようす・水やり・種まき・摘む・かけ合わせ・花束。 */

export type CardMode = 'view' | 'plant' | 'cross' | 'bouquet';

const stageName: Record<string, () => string> = {
  seed: m.garden_stage_seed,
  sprout: m.garden_stage_sprout,
  bud: m.garden_stage_bud,
  bloom: m.garden_stage_bloom,
};

export function flowerName(flower: FlowerId): string {
  return textOf(flowers[flower].name);
}

function statusText(bed: GardenBed): string {
  const plant = bed.plant;
  if (!plant) return m.garden_empty_bed();
  const { growth } = plant;
  if (growth.sleeping) return m.garden_sleeping();
  if (growth.stage === 'bloom') return m.garden_blooming();
  return m.garden_days_left({ count: growth.daysLeft });
}

/** いま咲いていて、この花とかけ合わせられる花壇。 */
export function crossPartners(bed: GardenBed, beds: readonly GardenBed[]): GardenBed[] {
  const own = bed.plant;
  if (!own?.variety || own.growth.stage !== 'bloom' || own.growth.sleeping) return [];
  const mine = { flower: own.flower, variety: own.variety };
  return beds.filter(({ plant }) => {
    if (!plant?.variety || plant.growth.stage !== 'bloom' || plant.growth.sleeping) return false;
    return canCross(mine, { flower: plant.flower, variety: plant.variety });
  });
}

export function BedCard({
  bed,
  beds,
  view,
  mode,
  busy,
  thumb,
  onMode,
  onWater,
  onPlant,
  onCut,
  onCross,
  onBouquet,
  onClose,
}: {
  bed: GardenBed;
  beds: readonly GardenBed[];
  view: GardenView;
  mode: CardMode;
  busy: boolean;
  thumb: (key: string) => string | undefined;
  onMode: (mode: CardMode) => void;
  onWater: () => void;
  onPlant: (flower: FlowerId, hybrid: boolean) => void;
  onCut: () => void;
  onCross: (withId: string) => void;
  onBouquet: (stems: Stem[], message: string) => void;
  onClose: () => void;
}) {
  const plant = bed.plant;
  const look = plant ? varietyOf(plant.flower, plant.variety) : undefined;
  const partners = crossPartners(bed, beds);
  const inBasket = view.basket.reduce((sum, stem) => sum + stem.count, 0);
  const canGive = !bed.mine && inBasket >= BOUQUET_MIN && view.bouquetsLeft > 0;
  return (
    <section
      className="glass garden-card pointer-events-auto w-full max-w-md animate-rise-in rounded-[24px] p-4"
      data-testid="garden-card"
      data-person={bed.personId}
      aria-label={m.garden_bed_label({ name: bed.name })}
    >
      <header className="flex items-start gap-3">
        {plant && look && (
          <Thumb src={thumb(varietyKey(plant.flower, look.id))} className="-my-1 -ml-1 size-16" />
        )}
        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-center gap-1.5">
            <span className="serif truncate text-lg text-ink" translate="no">
              {bed.name}
            </span>
            {bed.mine && (
              <span className="rounded-full bg-accent-soft px-2 py-0.5 text-xs text-accent">
                {m.garden_mine()}
              </span>
            )}
            {bed.birthday && (
              <span className="flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-xs text-amber-800 dark:bg-amber-950/50 dark:text-amber-200">
                <Cake className="size-3" aria-hidden />
                {m.garden_birthday()}
              </span>
            )}
          </p>
          <p className="mt-0.5 text-sm text-ink" data-testid="garden-card-status">
            {plant
              ? `${m.garden_status({
                  flower: flowerName(plant.flower),
                  stage: stageName[plant.growth.stage]!(),
                })} · `
              : ''}
            {statusText(bed)}
          </p>
          {look && (
            <p
              className="mt-0.5 flex flex-wrap items-center gap-1.5 text-sm text-ink"
              data-testid="garden-card-variety"
            >
              <span className="font-medium">{textOf(look.name)}</span>
              <RarityMark rarity={look.rarity} />
            </p>
          )}
        </div>
        <Button
          variant="quiet"
          size="icon-sm"
          className="shrink-0 rounded-full"
          aria-label={m.garden_close()}
          onClick={onClose}
          data-testid="garden-card-close"
        >
          <X className="size-4" aria-hidden />
        </Button>
      </header>

      {mode === 'view' && (
        <>
          <div className="mt-2 space-y-1 text-xs leading-relaxed text-muted">
            {plant && plant.growth.stage !== 'bloom' && <GrowthBar bed={bed} />}
            {plant?.plantedBy && (
              <p>
                {plant.hybrid
                  ? m.garden_planted_hybrid_by({ name: plant.plantedBy.name })
                  : m.garden_planted_by({ name: plant.plantedBy.name })}
              </p>
            )}
            {plant && (
              <p data-testid="garden-card-waterers">
                {bed.wateredToday.length > 0
                  ? m.garden_watered_today({
                      names: bed.wateredToday.map((entry) => entry.name).join('、'),
                    })
                  : m.garden_nobody_today()}
              </p>
            )}
            {plant && !look && !plant.hybrid && (
              <p className="flex items-start gap-1.5" data-testid="garden-card-chance">
                <Users className="mt-0.5 size-3.5 shrink-0" aria-hidden />
                {m.garden_helpers({
                  count: plant.helpers,
                  chance: Math.round(rareChance(plant.helpers) * 100),
                })}
              </p>
            )}
            {plant && !look && plant.hybrid && <p>{m.garden_hybrid_secret()}</p>}
          </div>
          {bed.bouquets.length > 0 && (
            <ul className="mt-2 flex flex-col gap-1.5" data-testid="garden-bouquets">
              {bed.bouquets.map((bouquet) => (
                <li
                  key={bouquet.id}
                  className="flex items-center gap-2 rounded-[14px] bg-surface/70 px-2.5 py-1.5"
                >
                  <span className="flex shrink-0 -space-x-3.5">
                    {bouquet.stems.slice(0, 3).map((stem, index) => (
                      <Thumb
                        // biome-ignore lint/suspicious/noArrayIndexKey: 同じ花が2本あることもあり、並びは変わらない
                        key={index}
                        src={thumb(varietyKey(stem.flower, stem.variety))}
                        className="size-9"
                      />
                    ))}
                  </span>
                  <span className="min-w-0 text-xs leading-snug text-ink">
                    {bouquet.message && (
                      <span className="block font-medium">{bouquet.message}</span>
                    )}
                    <span className="text-muted">
                      {m.garden_bouquet_from({
                        name: bouquet.from?.name ?? '?',
                        day: formatDay(bouquet.day),
                      })}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          )}
          <div className="mt-3 flex flex-wrap gap-2">
            {plant && (
              <Button
                variant="primary"
                size="sm"
                disabled={busy || bed.wateredByMe}
                onClick={onWater}
                data-testid="garden-water"
              >
                <Droplets className="size-4" aria-hidden />
                {bed.wateredByMe ? m.garden_watered_done() : m.garden_water()}
              </Button>
            )}
            {plant?.canCut && (
              <Button
                variant="outline"
                size="sm"
                disabled={busy}
                onClick={onCut}
                data-testid="garden-cut"
              >
                <Scissors className="size-4" aria-hidden />
                {m.garden_cut({ count: flowers[plant.flower].stems })}
              </Button>
            )}
            {partners.length > 0 && (
              <Button
                variant="outline"
                size="sm"
                disabled={busy || view.crossedToday}
                onClick={() => onMode('cross')}
                data-testid="garden-cross"
              >
                <Dna className="size-4" aria-hidden />
                {view.crossedToday ? m.garden_crossed_today() : m.garden_cross()}
              </Button>
            )}
            {canGive && (
              <Button
                variant="outline"
                size="sm"
                disabled={busy}
                onClick={() => onMode('bouquet')}
                data-testid="garden-bouquet"
              >
                <Gift className="size-4" aria-hidden />
                {m.garden_bouquet()}
              </Button>
            )}
            {bed.canPlant && (
              <Button
                variant={plant ? 'quiet' : 'primary'}
                size="sm"
                disabled={busy}
                onClick={() => onMode('plant')}
                data-testid="garden-plant"
              >
                <Sprout className="size-4" aria-hidden />
                {plant ? m.garden_replant() : m.garden_plant()}
              </Button>
            )}
          </div>
        </>
      )}
      {mode === 'plant' && (
        <SeedPicker
          view={view}
          replanting={!!plant}
          busy={busy}
          thumb={thumb}
          onPlant={onPlant}
          onCancel={() => onMode('view')}
        />
      )}
      {mode === 'cross' && (
        <div className="mt-3 border-t border-line pt-3" data-testid="garden-partners">
          <p className="text-xs leading-relaxed text-muted">{m.garden_cross_lead()}</p>
          <ul className="garden-scroll mt-2 grid max-h-48 gap-1.5 overflow-y-auto">
            {partners.map((partner) => {
              const other = varietyOf(partner.plant!.flower, partner.plant!.variety)!;
              return (
                <li key={partner.personId}>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => onCross(partner.personId)}
                    data-testid="garden-partner"
                    data-person={partner.personId}
                    className="garden-row"
                  >
                    <Thumb
                      src={thumb(varietyKey(partner.plant!.flower, other.id))}
                      className="size-10"
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate">{textOf(other.name)}</span>
                      <span className="block truncate text-xs text-muted" translate="no">
                        {partner.name}
                      </span>
                    </span>
                    <RarityMark rarity={other.rarity} />
                  </button>
                </li>
              );
            })}
          </ul>
          <Back onClick={() => onMode('view')} />
        </div>
      )}
      {mode === 'bouquet' && (
        <BouquetMaker
          view={view}
          busy={busy}
          thumb={thumb}
          onSend={onBouquet}
          onCancel={() => onMode('view')}
        />
      )}
    </section>
  );
}

function Back({ onClick }: { onClick: () => void }) {
  return (
    <Button
      variant="quiet"
      size="sm"
      className="mt-2"
      onClick={onClick}
      data-testid="garden-card-back"
    >
      <ArrowLeft className="size-4" aria-hidden />
      {m.garden_cancel()}
    </Button>
  );
}

/** 咲くまでの道のり（水やりの日の数）。 */
function GrowthBar({ bed }: { bed: GardenBed }) {
  const { growth, flower } = bed.plant!;
  const total =
    growth.stage === 'bud' && growth.wateredDays >= flowers[flower].days
      ? flowers[flower].rebloom
      : flowers[flower].days;
  const done = Math.max(0, total - growth.daysLeft);
  return (
    <span className="flex gap-1 pb-1 pt-0.5" aria-hidden>
      {Array.from({ length: total }, (_, index) => (
        <span
          // biome-ignore lint/suspicious/noArrayIndexKey: 日の数のしるし
          key={index}
          className={cn(
            'h-1.5 flex-1 rounded-full bg-ink/10',
            index < done && 'bg-sky-500 dark:bg-sky-400',
          )}
        />
      ))}
    </span>
  );
}

/** まく種を選ぶ（最初の種はいくらでも。お店の種は持っている数だけ。かけ合わせた種は特別）。 */
function SeedPicker({
  view,
  replanting,
  busy,
  thumb,
  onPlant,
  onCancel,
}: {
  view: GardenView;
  replanting: boolean;
  busy: boolean;
  thumb: (key: string) => string | undefined;
  onPlant: (flower: FlowerId, hybrid: boolean) => void;
  onCancel: () => void;
}) {
  const rows = [
    ...view.hybrids.map((seed) => ({ ...seed, hybrid: true })),
    ...view.seeds.map(({ flower, count }) => ({ flower, count, hybrid: false })),
  ];
  return (
    <div className="mt-3 border-t border-line pt-3" data-testid="garden-seeds">
      {replanting && (
        <p className="mb-2 text-xs text-amber-700 dark:text-amber-300">{m.garden_replant_note()}</p>
      )}
      <ul className="garden-scroll grid max-h-[38vh] grid-cols-2 gap-1.5 overflow-y-auto">
        {rows.map((seed) => {
          const none = seed.count !== null && seed.count <= 0;
          return (
            <li
              key={`${seed.flower}:${seed.hybrid}`}
              className={seed.hybrid ? 'col-span-2' : undefined}
            >
              <button
                type="button"
                disabled={busy || none}
                onClick={() => onPlant(seed.flower, seed.hybrid)}
                data-testid={seed.hybrid ? 'garden-seed-hybrid' : 'garden-seed'}
                data-flower={seed.flower}
                className={cn('garden-row', seed.hybrid && 'garden-row--hybrid')}
              >
                <Thumb
                  src={thumb(varietyKey(seed.flower, flowers[seed.flower].varieties[0]!.id))}
                  hidden={seed.hybrid}
                  className="size-9"
                />
                <span className="min-w-0 flex-1">
                  <span className="block truncate">{flowerName(seed.flower)}</span>
                  <span className="block truncate text-xs text-subtle">
                    {seed.hybrid
                      ? m.garden_seed_hybrid()
                      : seed.flower === FREE_FLOWER || seed.count === null
                        ? m.garden_seed_free()
                        : m.garden_seed_count({ count: seed.count })}
                  </span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      <div className="mt-2 flex items-center justify-between gap-2">
        <p className="text-xs text-muted">{m.garden_seed_hint()}</p>
        <Button variant="quiet" size="sm" onClick={onCancel} data-testid="garden-seed-cancel">
          {m.garden_cancel()}
        </Button>
      </div>
    </div>
  );
}

/** かごの花から3〜7本選び、ひとことを添えて贈る。 */
function BouquetMaker({
  view,
  busy,
  thumb,
  onSend,
  onCancel,
}: {
  view: GardenView;
  busy: boolean;
  thumb: (key: string) => string | undefined;
  onSend: (stems: Stem[], message: string) => void;
  onCancel: () => void;
}) {
  const [stems, setStems] = useState<Stem[]>([]);
  const [message, setMessage] = useState('');
  const used = (stem: Stem) =>
    stems.filter((entry) => entry.flower === stem.flower && entry.variety === stem.variety).length;
  const label = (stem: Stem) =>
    `${flowerName(stem.flower)} ${textOf(varietyOf(stem.flower, stem.variety)!.name)}`;
  return (
    <div className="mt-3 border-t border-line pt-3" data-testid="garden-bouquet-maker">
      <p className="text-xs leading-relaxed text-muted">
        {m.garden_bouquet_lead({ min: BOUQUET_MIN, max: BOUQUET_MAX })}
      </p>
      <div className="mt-2 flex h-16 items-center justify-center rounded-[16px] bg-surface/70 px-2">
        {stems.length === 0 ? (
          <span className="text-xs text-subtle">{m.garden_bouquet_empty()}</span>
        ) : (
          stems.map((stem, index) => (
            <button
              // biome-ignore lint/suspicious/noArrayIndexKey: 同じ花を何本も入れられる
              key={index}
              type="button"
              onClick={() => setStems((old) => old.filter((_, at) => at !== index))}
              aria-label={m.garden_bouquet_remove({ flower: label(stem) })}
              className="-mx-1.5 animate-pop-in"
            >
              <Thumb src={thumb(varietyKey(stem.flower, stem.variety))} className="size-14" />
            </button>
          ))
        )}
      </div>
      <ul className="garden-scroll mt-2 flex max-h-28 flex-wrap gap-1.5 overflow-y-auto">
        {view.basket.map((stem) => {
          const left = stem.count - used(stem);
          return (
            <li key={varietyKey(stem.flower, stem.variety)}>
              <button
                type="button"
                disabled={left <= 0 || stems.length >= BOUQUET_MAX}
                onClick={() =>
                  setStems((old) => [...old, { flower: stem.flower, variety: stem.variety }])
                }
                aria-label={m.garden_bouquet_add({ flower: label(stem), count: left })}
                data-testid="garden-stem"
                className="flex items-center gap-1 rounded-full border border-line bg-surface py-0.5 pl-1 pr-2.5 text-xs text-ink transition-opacity disabled:opacity-40"
              >
                <Thumb src={thumb(varietyKey(stem.flower, stem.variety))} className="size-8" />
                <span className="tabular-nums">× {left}</span>
              </button>
            </li>
          );
        })}
      </ul>
      <input
        value={message}
        onChange={(event) => setMessage(event.target.value)}
        maxLength={BOUQUET_MESSAGE_MAX}
        placeholder={m.garden_bouquet_message()}
        aria-label={m.garden_bouquet_message()}
        data-testid="garden-bouquet-message"
        className="mt-2 w-full rounded-[12px] bg-surface px-3 py-2 text-base text-ink md:text-sm"
      />
      <div className="mt-2 flex items-center justify-between gap-2">
        <Button
          variant="primary"
          size="sm"
          disabled={busy || stems.length < BOUQUET_MIN}
          onClick={() => onSend(stems, message.trim())}
          data-testid="garden-bouquet-send"
        >
          <Gift className="size-4" aria-hidden />
          {m.garden_bouquet_send()}
        </Button>
        <Button variant="quiet" size="sm" onClick={onCancel}>
          {m.garden_cancel()}
        </Button>
      </div>
    </div>
  );
}

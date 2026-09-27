import { type FishRarity, fishing } from '@family-tree/plaza';
import { useQuery } from '@tanstack/react-query';
import { Crown } from 'lucide-react';
import { Spinner } from '@/components/ui/misc';
import { api, type FishingDex } from '@/lib/api';
import * as m from '@/paraglide/messages.js';
import { getLocale } from '@/paraglide/runtime.js';
import { RarityBadge } from '../../ui/Closet';
import { textOf } from '../../ui/ItemIcon';
import { FishPortrait } from './FishPortrait';

/**
 * 魚の図鑑（rnakaa/family-tree#34）。釣った種類は、数・いちばん大きかったもの・初めて釣った日を、
 * まだ釣っていない種類は影と、すんでいる所の手がかりだけを出す。ひみつの魚は、釣るまで出さない。
 * 種類ごとの家族の記録（いちばん大きい魚と、釣った人）も出す。
 */

const rarityOrder: FishRarity[] = ['common', 'uncommon', 'rare', 'epic', 'legendary'];

const distanceLabel: Record<fishing.DistanceZone, () => string> = {
  near: m.fishing_zone_near,
  mid: m.fishing_zone_mid,
  offshore: m.fishing_zone_offshore,
};

const depthLabel: Record<fishing.DepthZone, () => string> = {
  surface: m.fishing_zone_surface,
  middle: m.fishing_zone_middle,
  deep: m.fishing_zone_deep,
  abyss: m.fishing_zone_abyss,
};

const timeLabel: Record<fishing.FishTime, () => string> = {
  morning: m.fishing_time_morning,
  day: m.fishing_time_day,
  evening: m.fishing_time_evening,
  night: m.fishing_time_night,
};

const seasonLabel = {
  spring: m.plaza_season_spring,
  summer: m.plaza_season_summer,
  autumn: m.plaza_season_autumn,
  winter: m.plaza_season_winter,
} as const;

/** まだ釣っていない魚の、すんでいる所の手がかり（近場・水面・夜・夏 など）。 */
function whereText(species: fishing.FishSpecies): string {
  const list = new Intl.ListFormat(getLocale(), { style: 'short', type: 'conjunction' });
  const parts: string[] = [
    m.fishing_where({
      distance: distanceLabel[fishing.distanceZoneOf(species.distance[0])](),
      depth: depthLabel[fishing.depthZoneOf((species.depth[0] + species.depth[1]) / 2)](),
    }),
  ];
  if (species.times) parts.push(list.format(species.times.map((time) => timeLabel[time]())));
  if (species.seasons) {
    parts.push(list.format(species.seasons.map((season) => seasonLabel[season]())));
  }
  return parts.join(' · ');
}

function sizeText(length: number): string {
  return m.fishing_length({ length });
}

function dateText(iso: string): string {
  return new Intl.DateTimeFormat(getLocale(), { dateStyle: 'medium' }).format(new Date(iso));
}

export function FishDex() {
  const dex = useQuery({ queryKey: ['fishing-dex'], queryFn: api.fishingDex });
  if (dex.isPending) {
    return (
      <div className="grid place-items-center py-10">
        <Spinner className="size-5" />
      </div>
    );
  }
  if (dex.isError) {
    return <p className="py-6 text-center text-sm text-danger">{m.dex_error()}</p>;
  }
  return <DexBody dex={dex.data} />;
}

function DexBody({ dex }: { dex: FishingDex }) {
  const mine = new Map(dex.mine.map((entry) => [entry.species, entry]));
  const records = new Map(dex.records.map((entry) => [entry.species, entry]));
  const total = fishing.dexSpecies.length;
  const caught = fishing.dexSpecies.filter((species) => mine.has(species.id)).length;
  const shown = (species: fishing.FishSpecies) => !species.secret || mine.has(species.id);
  return (
    <div data-testid="fish-dex" data-caught={caught}>
      <p className="text-sm leading-relaxed text-muted">{m.dex_lead()}</p>
      <div className="mt-3 flex items-center gap-3">
        <span className="whitespace-nowrap text-sm font-medium text-ink" data-testid="dex-progress">
          {m.dex_progress({ caught, total })}
        </span>
        <span className="h-2 flex-1 overflow-hidden rounded-full bg-sunken">
          <span
            className="block h-full rounded-full bg-accent"
            style={{ width: `${(caught / total) * 100}%` }}
          />
        </span>
      </div>
      {rarityOrder.map((rarity) => {
        const list = fishing.dexSpecies.filter(
          (species) => species.rarity === rarity && shown(species),
        );
        if (list.length === 0) return null;
        return (
          <section key={rarity} className="mt-5">
            <h2 className="mb-2 flex items-center gap-2">
              <RarityBadge rarity={rarity} className="text-xs" />
            </h2>
            <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {list.map((species) => (
                <DexCard
                  key={species.id}
                  species={species}
                  entry={mine.get(species.id)}
                  record={records.get(species.id)}
                />
              ))}
            </ul>
          </section>
        );
      })}
      <section className="mt-5">
        <h2 className="mb-2 text-xs font-medium text-muted">{m.dex_extras()}</h2>
        <ul className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {fishing.extraCatches.map((species) => (
            <DexCard key={species.id} species={species} entry={mine.get(species.id)} />
          ))}
        </ul>
      </section>
    </div>
  );
}

function DexCard({
  species,
  entry,
  record,
}: {
  species: fishing.FishSpecies;
  entry: FishingDex['mine'][number] | undefined;
  record?: FishingDex['records'][number];
}) {
  const caught = !!entry;
  const fish = fishing.kindOf(species) === 'fish';
  return (
    <li
      data-testid="dex-card"
      data-species={species.id}
      data-caught={caught}
      className="flex min-w-0 flex-col rounded-[16px] bg-sunken/60 p-2.5"
    >
      <FishPortrait
        species={species.id}
        shadow={caught ? undefined : 'rgba(46, 58, 78, 0.5)'}
        className="h-16 w-full"
      />
      <p className="mt-1 truncate text-sm font-medium text-ink">
        {caught ? textOf(species.name) : m.dex_unknown()}
      </p>
      {caught && entry ? (
        <>
          <p className="text-xs tabular-nums text-muted">
            {m.dex_count({ count: entry.count })}
            {fish && (
              <>
                {' · '}
                {m.dex_biggest({ size: sizeText(entry.biggest.length) })}
              </>
            )}
          </p>
          <p className="text-xs text-subtle">{m.dex_first({ date: dateText(entry.firstAt) })}</p>
        </>
      ) : (
        fish && <p className="text-xs leading-snug text-subtle">{whereText(species)}</p>
      )}
      {record && (
        <p
          className="mt-1 flex items-start gap-1 text-xs leading-snug text-[#9a6a00] dark:text-[#ffd970]"
          data-testid="dex-record"
        >
          <Crown className="mt-px size-3 shrink-0" aria-hidden />
          <span className="min-w-0">
            {m.dex_record({ size: sizeText(record.length), name: record.name })}
          </span>
        </p>
      )}
    </li>
  );
}

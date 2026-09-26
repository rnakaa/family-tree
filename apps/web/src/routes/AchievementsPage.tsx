import {
  type Achievement,
  type AchievementCategory,
  type AchievementStep,
  type AchievementTier,
  achievementCategories,
  achievements,
  achievementTiers,
  goalOf,
  nextStep,
  SHOWCASE_MAX,
  tierCoins,
} from '@family-tree/plaza';
import type { SessionUser } from '@family-tree/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { ArrowLeft, Lock, Pin, PinOff } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import {
  AchievementBadgeIcon,
  tierBackground,
  tierLabel,
} from '@/components/plaza/achievements/AchievementIcon';
import { usePlaza } from '@/components/plaza/PlazaProvider';
import { textOf } from '@/components/plaza/ui/ItemIcon';
import { PageShell } from '@/components/shell/PageShell';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/misc';
import { type AchievementStatus, ApiError, api, type PlazaProfile } from '@/lib/api';
import { cn } from '@/lib/utils';
import * as m from '@/paraglide/messages.js';
import { getLocale } from '@/paraglide/runtime.js';

const categoryLabel: Record<AchievementCategory, () => string> = {
  first: m.achievement_cat_first,
  social: m.achievement_cat_social,
  games: m.achievement_cat_games,
  fishing: m.achievement_cat_fishing,
  collection: m.achievement_cat_collection,
  seasons: m.achievement_cat_seasons,
  secret: m.achievement_cat_secret,
};

/** 数や距離を、画面の言語で（歩いた距離は km）。 */
function formatAmount(achievement: Achievement, value: number): string {
  const locale = getLocale();
  if (achievement.unit === 'km') {
    return new Intl.NumberFormat(locale, {
      style: 'unit',
      unit: 'kilometer',
      maximumFractionDigits: value < 10_000 ? 1 : 0,
    }).format(value / 1000);
  }
  return new Intl.NumberFormat(locale).format(value);
}

function goalLabel(achievement: Achievement, step: AchievementStep, everyone: number): string {
  if (step.goal === 'everyone') return m.achievement_goal_everyone();
  if (step.goal === 'all') return m.achievement_goal_all();
  if (step.goal === 'half') return m.achievement_goal_half();
  return formatAmount(achievement, goalOf(achievement, step, { everyone }) ?? step.goal);
}

/** とった段階のうち、いちばん上。 */
function bestTier(tiers: Set<AchievementTier> | undefined): AchievementTier | null {
  if (!tiers) return null;
  return [...achievementTiers].reverse().find((tier) => tiers.has(tier)) ?? null;
}

function AchievementCard({
  achievement,
  value,
  tiers,
  everyone,
  pinned,
  pinDisabled,
  onPin,
}: {
  achievement: Achievement;
  value: number;
  tiers: Set<AchievementTier> | undefined;
  everyone: number;
  pinned: boolean;
  pinDisabled: boolean;
  onPin: () => void;
}) {
  const best = bestTier(tiers);
  const hidden = achievement.secret && !best;
  const next = nextStep(achievement, value, { everyone });
  const goal = next?.goal ?? null;
  return (
    <li
      className="flex gap-3 rounded-[18px] border border-hairline bg-surface p-3.5 shadow-soft dark:border-line"
      data-testid="achievement"
      data-id={achievement.id}
      data-tier={best ?? 'none'}
    >
      {hidden ? (
        <span className="grid size-11 shrink-0 place-items-center rounded-full bg-sunken text-subtle">
          <Lock className="size-5" aria-hidden />
        </span>
      ) : (
        <AchievementBadgeIcon icon={achievement.icon} tier={best} size={44} />
      )}
      <div className="min-w-0 flex-1">
        <div className="flex items-start justify-between gap-2">
          <p className="font-medium leading-snug text-ink">
            {hidden ? m.achievement_secret_name() : textOf(achievement.name)}
          </p>
          {best && (
            <button
              type="button"
              onClick={onPin}
              disabled={!pinned && pinDisabled}
              aria-pressed={pinned}
              aria-label={pinned ? m.achievement_unpin() : m.achievement_pin()}
              title={
                !pinned && pinDisabled
                  ? m.achievement_pin_full()
                  : pinned
                    ? m.achievement_unpin()
                    : m.achievement_pin()
              }
              data-testid="achievement-pin"
              className={cn(
                'grid size-8 shrink-0 place-items-center rounded-full transition-colors disabled:opacity-40',
                pinned
                  ? 'bg-accent-soft text-accent'
                  : 'text-muted hover:bg-sunken/70 hover:text-ink',
              )}
            >
              {pinned ? (
                <PinOff className="size-4" aria-hidden />
              ) : (
                <Pin className="size-4" aria-hidden />
              )}
            </button>
          )}
        </div>
        <p className="mt-0.5 text-xs leading-relaxed text-muted">
          {hidden ? m.achievement_secret_hint() : textOf(achievement.description)}
        </p>
        {!hidden && (
          <ol className="mt-2 flex flex-wrap gap-1.5">
            {achievement.steps.map((step) => {
              const reached = tiers?.has(step.tier) ?? false;
              return (
                <li
                  key={step.tier}
                  className={cn(
                    'flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[0.6875rem]',
                    reached ? 'border-transparent bg-sunken text-ink' : 'border-line text-muted',
                  )}
                  data-reached={reached}
                >
                  <span
                    className={cn('size-2.5 rounded-full', !reached && 'opacity-35')}
                    style={{ background: tierBackground[step.tier] }}
                    aria-hidden
                  />
                  <span className="sr-only">{tierLabel[step.tier]()}</span>
                  {goalLabel(achievement, step, everyone)}
                  {step.title && (
                    <span className="text-subtle">{m.quoted({ text: textOf(step.title) })}</span>
                  )}
                </li>
              );
            })}
          </ol>
        )}
        {!hidden && achievement.soon !== undefined && !best ? (
          <p className="mt-2 text-xs text-subtle">{m.achievement_soon()}</p>
        ) : (
          !hidden &&
          next &&
          goal !== null && (
            <div className="mt-2 flex items-center gap-2">
              <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-sunken">
                <div
                  className="h-full rounded-full bg-accent transition-[width] duration-500"
                  style={{ width: `${Math.min(100, (value / goal) * 100)}%` }}
                />
              </div>
              <span className="shrink-0 text-[0.6875rem] tabular-nums text-muted">
                {m.achievement_progress({
                  value: formatAmount(achievement, Math.min(value, goal)),
                  goal: formatAmount(achievement, goal),
                })}
              </span>
            </div>
          )
        )}
        {!next && best && <p className="mt-2 text-xs text-accent">{m.achievement_done()}</p>}
      </div>
    </li>
  );
}

/** 名札の飾り：いまの名札の見本と、称号を選ぶところ。 */
function NameTagEditor({
  me,
  profile,
  titles,
  saving,
  error,
  onTitle,
}: {
  me: SessionUser;
  profile: PlazaProfile;
  titles: { key: string; label: string }[];
  saving: boolean;
  error: string | null;
  onTitle: (title: string | null) => void;
}) {
  const title = titles.find((entry) => entry.key === profile.title);
  return (
    <section
      className="mb-6 rounded-card border border-hairline bg-surface p-4 shadow-soft dark:border-line"
      data-testid="nametag-editor"
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <h2 className="font-medium text-ink">{m.nametag_title()}</h2>
          <p className="mt-1 max-w-md text-xs leading-relaxed text-muted">{m.nametag_hint()}</p>
        </div>
        <div className="flex flex-col items-center gap-1 rounded-[16px] bg-sunken/60 px-5 py-3">
          {title && (
            <span className="plaza-title" data-testid="nametag-preview-title">
              {title.label}
            </span>
          )}
          <span className="plaza-tag plaza-tag--self" data-testid="nametag-preview">
            {profile.badges.map((badge) => {
              const achievement = achievements.find((entry) => entry.id === badge.id);
              return achievement ? (
                <AchievementBadgeIcon
                  key={badge.id}
                  icon={achievement.icon}
                  tier={badge.tier}
                  size={16}
                />
              ) : null;
            })}
            {me.name || me.email}
          </span>
        </div>
      </div>
      <label className="mt-3 flex flex-wrap items-center gap-2 text-sm text-ink">
        {m.nametag_title_label()}
        <select
          value={profile.title ?? ''}
          disabled={saving || titles.length === 0}
          onChange={(event) => onTitle(event.target.value || null)}
          className="min-h-9 rounded-button border border-line bg-surface px-3 text-sm text-ink"
          data-testid="nametag-title"
        >
          <option value="">{m.nametag_title_none()}</option>
          {titles.map((entry) => (
            <option key={entry.key} value={entry.key}>
              {entry.label}
            </option>
          ))}
        </select>
        {saving && <Spinner className="size-4" />}
      </label>
      {titles.length === 0 && <p className="mt-1 text-xs text-subtle">{m.nametag_no_titles()}</p>}
      {error && (
        <p role="alert" className="mt-2 text-xs text-danger">
          {error}
        </p>
      )}
    </section>
  );
}

/**
 * ひろばの実績（rnakaa/family-tree#29）。分類ごとの一覧・進み具合・名札の飾り。
 * ひみつの実績は、とるまで名前も中身も「？？？」。
 */
export function AchievementsPage({ me }: { me: SessionUser }) {
  const queryClient = useQueryClient();
  const { connection, setLocation } = usePlaza();
  // ひろばには立っていない（アバター作りと同じ）。
  // biome-ignore lint/correctness/useExhaustiveDependencies: 開いたときに一度だけ
  useEffect(() => setLocation({ kind: 'away' }), []);
  const status = useQuery({ queryKey: ['plaza-achievements'], queryFn: api.plazaAchievements });
  const [category, setCategory] = useState<AchievementCategory | 'all'>('all');

  const unlocked = useMemo(() => {
    const map = new Map<string, Set<AchievementTier>>();
    for (const row of status.data?.unlocked ?? []) {
      const set = map.get(row.id) ?? new Set<AchievementTier>();
      set.add(row.tier);
      map.set(row.id, set);
    }
    return map;
  }, [status.data]);

  const save = useMutation({
    mutationFn: (profile: { badges: string[]; title: string | null }) =>
      api.savePlazaProfile(profile),
    onSuccess: (profile) => {
      queryClient.setQueryData<AchievementStatus>(['plaza-achievements'], (previous) =>
        previous ? { ...previous, profile } : previous,
      );
      // ひろばのみんなの画面の名札も変える。
      connection.send({ t: 'profile' });
    },
  });

  if (!status.data) {
    return (
      <PageShell title={m.achievements_title()} eyebrow={m.plaza_title()} width="narrow">
        <div className="grid place-items-center py-16">
          {status.isError ? (
            <p className="text-sm text-muted">{m.error_generic()}</p>
          ) : (
            <Spinner className="size-6" />
          )}
        </div>
      </PageShell>
    );
  }

  const { everyone, stats, profile } = status.data;
  const earned = achievements.filter((entry) => unlocked.has(entry.id)).length;
  const coins = (status.data.unlocked ?? []).reduce((sum, row) => sum + tierCoins(row.tier), 0);
  const titles = achievements.flatMap((entry) =>
    entry.steps.flatMap((step) =>
      step.title && unlocked.get(entry.id)?.has(step.tier)
        ? [{ key: `${entry.id}:${step.tier}`, label: textOf(step.title) }]
        : [],
    ),
  );
  const pinnedIds = profile.badges.map((badge) => badge.id);
  const shown = achievements.filter((entry) => category === 'all' || entry.category === category);
  const countIn = (key: AchievementCategory) => {
    const list = achievements.filter((entry) => entry.category === key);
    return `${list.filter((entry) => unlocked.has(entry.id)).length}/${list.length}`;
  };

  const togglePin = (id: string) => {
    const badges = pinnedIds.includes(id)
      ? pinnedIds.filter((entry) => entry !== id)
      : [...pinnedIds, id].slice(0, SHOWCASE_MAX);
    save.mutate({ badges, title: profile.title });
  };

  return (
    <PageShell
      title={m.achievements_title()}
      eyebrow={m.plaza_title()}
      lead={m.achievements_lead()}
      width="narrow"
      actions={
        <Button variant="outline" size="sm" asChild>
          <Link to="/plaza">
            <ArrowLeft className="size-4" aria-hidden />
            {m.avatar_back()}
          </Link>
        </Button>
      }
    >
      <p
        className="-mt-2 mb-4 flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted"
        data-testid="achievements-summary"
      >
        <span>{m.achievements_summary({ count: earned, total: achievements.length })}</span>
        <span>{m.achievements_coins({ count: coins })}</span>
      </p>

      <NameTagEditor
        me={me}
        profile={profile}
        titles={titles}
        saving={save.isPending}
        error={
          save.error
            ? save.error instanceof ApiError
              ? save.error.message
              : m.achievement_failed()
            : null
        }
        onTitle={(title) => save.mutate({ badges: pinnedIds, title })}
      />

      <nav
        aria-label={m.achievements_title()}
        className="no-scrollbar -mx-4 mb-4 flex gap-1.5 overflow-x-auto px-4 sm:mx-0 sm:flex-wrap sm:px-0"
      >
        {(['all', ...achievementCategories] as const).map((key) => (
          <button
            key={key}
            type="button"
            onClick={() => setCategory(key)}
            aria-pressed={category === key}
            data-testid={`achievement-tab-${key}`}
            className={cn(
              'shrink-0 whitespace-nowrap rounded-full border px-3 py-1.5 text-xs transition-colors',
              category === key
                ? 'border-transparent bg-accent text-on-accent'
                : 'border-line text-muted hover:bg-sunken/70 hover:text-ink',
            )}
          >
            {key === 'all' ? m.achievement_cat_all() : categoryLabel[key]()}
            {key !== 'all' && (
              <span className="ml-1.5 tabular-nums opacity-75">{countIn(key)}</span>
            )}
          </button>
        ))}
      </nav>

      <ul className="grid gap-2.5 sm:grid-cols-2">
        {shown.map((achievement) => (
          <AchievementCard
            key={achievement.id}
            achievement={achievement}
            value={stats[achievement.stat] ?? 0}
            tiers={unlocked.get(achievement.id)}
            everyone={everyone}
            pinned={pinnedIds.includes(achievement.id)}
            pinDisabled={pinnedIds.length >= SHOWCASE_MAX || save.isPending}
            onPin={() => togglePin(achievement.id)}
          />
        ))}
      </ul>
    </PageShell>
  );
}

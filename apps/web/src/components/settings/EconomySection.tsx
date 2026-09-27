import { catalog, type EconomyConfig, type ItemRarity, itemRarities } from '@family-tree/plaza';
import type { SessionUser } from '@family-tree/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Coins } from 'lucide-react';
import { useEffect, useId, useMemo, useState } from 'react';
import { catalogName } from '@/components/plaza/ui/ItemIcon';
import { Button } from '@/components/ui/button';
import { Field, Input, Select } from '@/components/ui/field';
import { Skeleton, Spinner } from '@/components/ui/misc';
import { ApiError, api, type EconomyOverview, type EconomyReport } from '@/lib/api';
import { cn } from '@/lib/utils';
import * as m from '@/paraglide/messages.js';
import { getLocale } from '@/paraglide/runtime.js';
import { Row, Section } from './SettingsParts';

const rarityLabel: Record<ItemRarity, () => string> = {
  common: m.wear_rarity_common,
  uncommon: m.wear_rarity_uncommon,
  rare: m.wear_rarity_rare,
  epic: m.wear_rarity_epic,
};

/** 台帳の理由の名前と、グラフの色。 */
const reasons: Record<string, { label: () => string; color: string }> = {
  daily: { label: m.economy_reason_daily, color: '#e3a008' },
  game: { label: m.economy_reason_game, color: '#3b82f6' },
  achievement: { label: m.economy_reason_achievement, color: '#8b5cf6' },
  prize: { label: m.economy_reason_prize, color: '#ec4899' },
  fishing: { label: m.economy_reason_fishing, color: '#06b6d4' },
  tournament: { label: m.economy_reason_tournament, color: '#f97316' },
  admin: { label: m.economy_reason_admin, color: '#6b7280' },
  refund: { label: m.economy_reason_refund, color: '#10b981' },
  purchase: { label: m.economy_reason_purchase, color: '#ef4444' },
  omikuji: { label: m.economy_reason_omikuji, color: '#c9971c' },
  gift: { label: m.economy_reason_gift, color: '#f59e0b' },
};

function reasonOf(key: string) {
  return reasons[key] ?? { label: () => key, color: '#9ca3af' };
}

function number(value: number): string {
  return new Intl.NumberFormat(getLocale()).format(value);
}

function shortDay(day: string): string {
  const [, month, date] = day.split('-');
  return `${Number(month)}/${Number(date)}`;
}

/** 30日の出入り。上に入った量、下に出た量を、理由ごとに積む。 */
function FlowChart({ days }: { days: EconomyReport['days'] }) {
  const width = 600;
  const height = 200;
  const middle = height / 2;
  const column = width / days.length;
  const sum = (values: Record<string, number>) =>
    Object.values(values).reduce((total, value) => total + value, 0);
  const max = Math.max(1, ...days.map((day) => Math.max(sum(day.in), sum(day.out))));
  const scale = (middle - 6) / max;
  const used = [
    ...new Set(days.flatMap((day) => [...Object.keys(day.in), ...Object.keys(day.out)])),
  ];

  return (
    <div data-testid="economy-chart">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="h-44 w-full"
        role="img"
        aria-label={m.economy_flow_title()}
        preserveAspectRatio="none"
      >
        <line x1={0} x2={width} y1={middle} y2={middle} className="stroke-line" strokeWidth={1} />
        {days.map((day, index) => {
          const x = index * column + column * 0.15;
          const barWidth = column * 0.7;
          let up = middle;
          let down = middle;
          return (
            <g key={day.day}>
              {Object.entries(day.in).map(([reason, value]) => {
                const barHeight = value * scale;
                up -= barHeight;
                return (
                  <rect
                    key={`in-${reason}`}
                    x={x}
                    y={up}
                    width={barWidth}
                    height={barHeight}
                    fill={reasonOf(reason).color}
                  >
                    <title>{`${shortDay(day.day)} ${m.economy_flow_in()} ${reasonOf(reason).label()} ${number(value)}`}</title>
                  </rect>
                );
              })}
              {Object.entries(day.out).map(([reason, value]) => {
                const barHeight = value * scale;
                const y = down;
                down += barHeight;
                return (
                  <rect
                    key={`out-${reason}`}
                    x={x}
                    y={y}
                    width={barWidth}
                    height={barHeight}
                    fill={reasonOf(reason).color}
                    opacity={0.55}
                  >
                    <title>{`${shortDay(day.day)} ${m.economy_flow_out()} ${reasonOf(reason).label()} ${number(value)}`}</title>
                  </rect>
                );
              })}
            </g>
          );
        })}
      </svg>
      <div className="mt-1 flex justify-between text-[0.6875rem] text-subtle">
        <span>{shortDay(days[0]?.day ?? '')}</span>
        <span>
          {m.economy_flow_in()} ↑ / {m.economy_flow_out()} ↓
        </span>
        <span>{shortDay(days.at(-1)?.day ?? '')}</span>
      </div>
      {used.length > 0 && (
        <ul className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted">
          {used.map((reason) => (
            <li key={reason} className="flex items-center gap-1.5">
              <span
                className="size-2.5 rounded-sm"
                style={{ background: reasonOf(reason).color }}
                aria-hidden
              />
              {reasonOf(reason).label()}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

type ConfigField = {
  label: () => string;
  get: (config: EconomyConfig) => number;
  set: (config: EconomyConfig, value: number) => void;
  limit: keyof EconomyOverview['limits'];
};

/** 変えられる数の並び（まとまりごと）。 */
const configGroups: { title: () => string; fields: ConfigField[] }[] = [
  {
    title: m.economy_group_stamp,
    fields: [
      {
        label: m.economy_stamp_coins,
        get: (c) => c.dailyStamp.coins,
        set: (c, v) => {
          c.dailyStamp.coins = v;
        },
        limit: 'reward',
      },
      {
        label: m.economy_stamp_bonus,
        get: (c) => c.dailyStamp.bonus,
        set: (c, v) => {
          c.dailyStamp.bonus = v;
        },
        limit: 'reward',
      },
    ],
  },
  {
    title: m.economy_group_board,
    fields: (['chess', 'checkers'] as const).flatMap((game) =>
      (['win', 'draw', 'loss'] as const).map((result) => ({
        label: () =>
          m.economy_board_label({
            game: game === 'chess' ? m.game_chess() : m.game_checkers(),
            result:
              result === 'win'
                ? m.economy_board_win()
                : result === 'draw'
                  ? m.economy_board_draw()
                  : m.economy_board_loss(),
          }),
        get: (c: EconomyConfig) => c.board[game][result],
        set: (c: EconomyConfig, v: number) => {
          c.board[game][result] = v;
        },
        limit: 'reward' as const,
      })),
    ),
  },
  {
    title: m.economy_group_trolley,
    fields: [
      {
        label: m.economy_trolley_per,
        get: (c) => c.trolley.perCorrect,
        set: (c, v) => {
          c.trolley.perCorrect = v;
        },
        limit: 'reward',
      },
      {
        label: m.economy_trolley_bonus,
        get: (c) => c.trolley.allCorrectBonus,
        set: (c, v) => {
          c.trolley.allCorrectBonus = v;
        },
        limit: 'reward',
      },
    ],
  },
  {
    title: m.economy_group_caps,
    fields: [
      {
        label: m.economy_cap_game,
        get: (c) => c.caps.dailyGame,
        set: (c, v) => {
          c.caps.dailyGame = v;
        },
        limit: 'dailyGame',
      },
      {
        label: m.economy_cap_board,
        get: (c) => c.caps.boardGamesPerDay,
        set: (c, v) => {
          c.caps.boardGamesPerDay = v;
        },
        limit: 'perDay',
      },
      {
        label: m.economy_cap_opponent,
        get: (c) => c.caps.sameOpponentPerDay,
        set: (c, v) => {
          c.caps.sameOpponentPerDay = v;
        },
        limit: 'perDay',
      },
      {
        label: m.economy_cap_trolley,
        get: (c) => c.caps.trolleyRunsPerDay,
        set: (c, v) => {
          c.caps.trolleyRunsPerDay = v;
        },
        limit: 'perDay',
      },
    ],
  },
  {
    title: m.economy_group_prices,
    fields: (['wear', 'bait', 'tackle', 'special'] as const).map((kind) => ({
      label:
        kind === 'wear'
          ? m.economy_price_wear
          : kind === 'bait'
            ? m.economy_price_bait
            : kind === 'tackle'
              ? m.economy_price_tackle
              : m.economy_price_special,
      get: (c: EconomyConfig) => c.priceScale[kind],
      set: (c: EconomyConfig, v: number) => {
        c.priceScale[kind] = v;
      },
      limit: 'priceScale' as const,
    })),
  },
];

/** 数を1つ入れる欄。元の値と違うときは、元の値を小さく出す。 */
function NumberField({
  label,
  value,
  fallback,
  min,
  max,
  disabled,
  onChange,
}: {
  label: string;
  value: number;
  fallback: number;
  min: number;
  max: number;
  disabled: boolean;
  onChange: (value: number) => void;
}) {
  const id = useId();
  return (
    <div className="flex min-w-0 flex-col gap-1 text-xs text-ink">
      <label htmlFor={id} className="truncate">
        {label}
      </label>
      <Input
        id={id}
        type="number"
        inputMode="numeric"
        min={min}
        max={max}
        value={Number.isFinite(value) ? value : ''}
        disabled={disabled}
        onChange={(event) => onChange(Math.round(Number(event.target.value)))}
        className={cn(value !== fallback && 'border-accent')}
        data-testid="economy-field"
      />
      {value !== fallback && (
        <span className="text-[0.6875rem] text-subtle">
          {m.economy_default({ value: number(fallback) })}
        </span>
      )}
    </div>
  );
}

function ConfigForm({ overview, canEdit }: { overview: EconomyOverview; canEdit: boolean }) {
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState<EconomyConfig>(() => structuredClone(overview.config));
  useEffect(() => setDraft(structuredClone(overview.config)), [overview.config]);
  const save = useMutation({
    mutationFn: (config: EconomyConfig) => api.savePlazaConfig(config),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['plaza-economy-report'] });
      void queryClient.invalidateQueries({ queryKey: ['plaza-economy'] });
    },
  });
  const changed = JSON.stringify(draft) !== JSON.stringify(overview.config);

  return (
    <Row
      label={m.economy_config_title()}
      description={canEdit ? m.economy_config_hint() : m.economy_config_readonly()}
      stack
    >
      <div className="flex flex-col gap-4" data-testid="economy-config">
        {configGroups.map((group) => (
          <fieldset key={group.title()} className="min-w-0">
            <legend className="mb-2 text-xs font-medium text-muted">{group.title()}</legend>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {group.fields.map((field) => {
                const [min, max] = overview.limits[field.limit];
                const value = field.get(draft);
                const fallback = field.get(overview.defaults);
                return (
                  <NumberField
                    key={field.label()}
                    label={field.label()}
                    value={value}
                    fallback={fallback}
                    min={min}
                    max={max}
                    disabled={!canEdit || save.isPending}
                    onChange={(next) => {
                      const updated = structuredClone(draft);
                      field.set(updated, next);
                      setDraft(updated);
                    }}
                  />
                );
              })}
            </div>
          </fieldset>
        ))}
        {canEdit && (
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="primary"
              size="sm"
              disabled={!changed || save.isPending}
              onClick={() => save.mutate(draft)}
              data-testid="economy-save"
            >
              {save.isPending && <Spinner className="size-3.5" />}
              {m.economy_save()}
            </Button>
            <Button
              variant="quiet"
              size="sm"
              disabled={save.isPending}
              onClick={() => setDraft(structuredClone(overview.defaults))}
            >
              {m.economy_reset()}
            </Button>
            {save.isSuccess && !changed && (
              <span className="text-xs text-accent">{m.economy_saved()}</span>
            )}
            {save.error && (
              <span role="alert" className="text-xs text-danger">
                {save.error instanceof ApiError ? save.error.message : m.economy_failed()}
              </span>
            )}
          </div>
        )}
      </div>
    </Row>
  );
}

/** オーナーが1人のコインと品物を直す（理由を書く。台帳と監査ログに残る）。 */
function AdjustForm() {
  const queryClient = useQueryClient();
  const users = useQuery({ queryKey: ['admin-users'], queryFn: api.users });
  const [userId, setUserId] = useState('');
  const [coins, setCoins] = useState('');
  const [itemId, setItemId] = useState('');
  const [count, setCount] = useState('');
  const [note, setNote] = useState('');
  const [done, setDone] = useState<string | null>(null);
  const items = useMemo(
    () => [...catalog].sort((a, b) => catalogName(a).localeCompare(catalogName(b), getLocale())),
    [],
  );
  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ['plaza-economy-report'] });
  };
  const adjustCoins = useMutation({
    mutationFn: () => api.adjustCoins(userId, { delta: Math.round(Number(coins)), note }),
    onSuccess: (result) => {
      setDone(m.economy_adjust_done_coins({ balance: number(result.balance) }));
      setCoins('');
      refresh();
    },
  });
  const adjustItems = useMutation({
    mutationFn: () => api.adjustItems(userId, { itemId, delta: Math.round(Number(count)), note }),
    onSuccess: (result) => {
      setDone(m.economy_adjust_done_items({ count: result.quantity }));
      setCount('');
      refresh();
    },
  });
  const error = adjustCoins.error ?? adjustItems.error;
  const busy = adjustCoins.isPending || adjustItems.isPending;
  const ready = userId !== '' && note.trim() !== '';

  return (
    <Row label={m.economy_adjust_title()} stack>
      <div className="grid gap-3 sm:grid-cols-2" data-testid="economy-adjust">
        <Field label={m.economy_adjust_member()}>
          {(id) => (
            <Select
              id={id}
              value={userId}
              onChange={(event) => setUserId(event.target.value)}
              data-testid="economy-adjust-member"
            >
              <option value="">—</option>
              {(users.data ?? [])
                .filter((user) => !user.disabledAt)
                .map((user) => (
                  <option key={user.id} value={user.id}>
                    {user.name || user.email}
                  </option>
                ))}
            </Select>
          )}
        </Field>
        <Field label={m.economy_adjust_note()}>
          {(id) => (
            <Input
              id={id}
              value={note}
              maxLength={200}
              onChange={(event) => setNote(event.target.value)}
              data-testid="economy-adjust-note"
            />
          )}
        </Field>
        <div className="flex items-end gap-2">
          <Field label={m.economy_adjust_coins()} className="min-w-0 flex-1">
            {(id) => (
              <Input
                id={id}
                type="number"
                inputMode="numeric"
                value={coins}
                onChange={(event) => setCoins(event.target.value)}
                data-testid="economy-adjust-coins"
              />
            )}
          </Field>
          <Button
            size="sm"
            variant="outline"
            disabled={!ready || !Number(coins) || busy}
            onClick={() => adjustCoins.mutate()}
          >
            {m.economy_adjust_coins_button()}
          </Button>
        </div>
        <div className="flex items-end gap-2">
          <Field label={m.economy_adjust_item()} className="min-w-0 flex-1">
            {(id) => (
              <Select id={id} value={itemId} onChange={(event) => setItemId(event.target.value)}>
                <option value="">—</option>
                {items.map((item) => (
                  <option key={item.id} value={item.id}>
                    {catalogName(item)}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <Field label={m.economy_adjust_count()} className="w-32">
            {(id) => (
              <Input
                id={id}
                type="number"
                inputMode="numeric"
                value={count}
                onChange={(event) => setCount(event.target.value)}
              />
            )}
          </Field>
          <Button
            size="sm"
            variant="outline"
            disabled={!ready || itemId === '' || !Number(count) || busy}
            onClick={() => adjustItems.mutate()}
          >
            {m.economy_adjust_items_button()}
          </Button>
        </div>
        <p className="self-end text-xs" aria-live="polite">
          {error ? (
            <span className="text-danger">
              {error instanceof ApiError ? error.message : m.economy_failed()}
            </span>
          ) : (
            done && <span className="text-accent">{done}</span>
          )}
        </p>
      </div>
    </Row>
  );
}

/**
 * ひろばの経済（rnakaa/family-tree#30）。オーナーと管理者が、コインや品が出回りすぎていないかを見る。
 * 報酬・上限・値段を変えたり、1人のコインや品物を直したりできるのはオーナーだけ。
 */
export function EconomySection({ me }: { me: SessionUser }) {
  const isOwner = me.role === 'owner';
  const overview = useQuery({
    queryKey: ['plaza-economy-report'],
    queryFn: api.plazaEconomyReport,
  });
  const data = overview.data;

  return (
    <Section id="economy" title={m.settings_economy()} icon={<Coins />} lead={m.economy_lead()}>
      {!data ? (
        <div className="p-5">
          <Skeleton className="h-40 w-full" />
        </div>
      ) : (
        <>
          <Row label={m.economy_circulation()} stack>
            <div
              className="grid gap-3 sm:grid-cols-[repeat(3,minmax(0,1fr))]"
              data-testid="economy-summary"
            >
              <div className="rounded-[14px] bg-sunken/60 p-3">
                <p className="text-xs text-muted">{m.economy_circulation()}</p>
                <p
                  className="serif mt-1 text-2xl tabular-nums text-ink"
                  data-testid="economy-total"
                >
                  {number(data.report.circulation.total)}
                </p>
              </div>
              <div className="rounded-[14px] bg-sunken/60 p-3">
                <p className="text-xs text-muted">{m.economy_wallets()}</p>
                <p className="serif mt-1 text-2xl tabular-nums text-ink">
                  {number(data.report.circulation.wallets)}
                </p>
              </div>
              <div className="rounded-[14px] bg-sunken/60 p-3">
                <p className="text-xs text-muted">{m.economy_median()}</p>
                <p className="serif mt-1 text-2xl tabular-nums text-ink">
                  {number(data.report.circulation.median)}
                </p>
              </div>
            </div>
            {data.report.circulation.top.length > 0 && (
              <div>
                <p className="mb-1 text-xs text-muted">{m.economy_top()}</p>
                <ol className="flex flex-col gap-0.5 text-sm">
                  {data.report.circulation.top.map((entry, index) => (
                    <li key={entry.id} className="flex items-center gap-2">
                      <span className="w-4 text-xs text-subtle">{index + 1}</span>
                      <span className="min-w-0 flex-1 truncate text-ink">{entry.name}</span>
                      <span className="tabular-nums text-muted">{number(entry.balance)}</span>
                    </li>
                  ))}
                </ol>
              </div>
            )}
          </Row>
          <Row label={m.economy_flow_title()} stack>
            <FlowChart days={data.report.days} />
          </Row>
          <Row label={m.economy_rarity_title()} stack>
            <ul className="grid gap-1.5 text-sm" data-testid="economy-rarity">
              {itemRarities.map((rarity) => {
                const entry = data.report.rarity.find((row) => row.rarity === rarity);
                const owners = entry?.owners ?? 0;
                const percent = data.report.accounts
                  ? Math.round((owners / data.report.accounts) * 100)
                  : 0;
                return (
                  <li key={rarity} className="flex flex-wrap items-center gap-x-3 gap-y-0.5">
                    <span className="w-24 text-ink">{rarityLabel[rarity]()}</span>
                    <span className="tabular-nums text-muted">
                      {m.economy_rarity_items({ count: number(entry?.items ?? 0) })}
                    </span>
                    <span className="tabular-nums text-muted">
                      {m.economy_rarity_owners({ count: owners, percent })}
                    </span>
                    <span className="h-1.5 min-w-16 flex-1 overflow-hidden rounded-full bg-sunken">
                      <span
                        className="block h-full rounded-full bg-accent"
                        style={{ width: `${percent}%` }}
                      />
                    </span>
                  </li>
                );
              })}
            </ul>
          </Row>
          <Row label={m.economy_recent_title()} stack>
            {data.report.recent.length === 0 ? (
              <p className="text-sm text-muted">{m.economy_recent_empty()}</p>
            ) : (
              <ul className="flex flex-col gap-1 text-sm" data-testid="economy-recent">
                {data.report.recent.map((entry) => (
                  <li key={entry.id} className="flex flex-wrap items-center gap-x-2">
                    <span className="w-24 text-xs tabular-nums text-subtle">
                      {new Date(entry.createdAt).toLocaleString(getLocale(), {
                        month: 'numeric',
                        day: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                    <span className="min-w-0 truncate text-ink">{entry.user.name}</span>
                    <span
                      className={cn(
                        'tabular-nums',
                        entry.delta > 0 ? 'text-accent' : 'text-danger',
                      )}
                    >
                      {entry.delta > 0 ? '+' : ''}
                      {number(entry.delta)}
                    </span>
                    <span className="text-xs text-muted">
                      {reasonOf(entry.reason).label()}
                      {/* 理由（オーナーが書いた文など）は家族のデータなので、訳さない。 */}
                      {entry.ref && <span translate="no"> · {entry.ref}</span>}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Row>
          <ConfigForm overview={data} canEdit={isOwner} />
          {isOwner && <AdjustForm />}
        </>
      )}
    </Section>
  );
}

import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { api, type CoinEntry } from '@/lib/api';
import { cn } from '@/lib/utils';
import * as m from '@/paraglide/messages.js';
import { getLocale } from '@/paraglide/runtime.js';

/** 台帳の理由の言い方。 */
const reasonLabel: Record<string, () => string> = {
  daily: m.coins_reason_daily,
  game: m.coins_reason_game,
  fishing: m.coins_reason_fishing,
  achievement: m.coins_reason_achievement,
  tournament: m.coins_reason_tournament,
  prize: m.coins_reason_prize,
  purchase: m.coins_reason_purchase,
  omikuji: m.coins_reason_omikuji,
  gift: m.coins_reason_gift,
  refund: m.coins_reason_refund,
  admin: m.coins_reason_admin,
};

function Entry({ entry }: { entry: CoinEntry }) {
  const locale = getLocale();
  const when = new Date(entry.createdAt).toLocaleString(locale, {
    month: 'numeric',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
  return (
    <li className="flex items-center gap-3 py-1.5 text-sm" data-testid="coin-entry">
      <span className="min-w-0 flex-1">
        <span className="text-ink">{(reasonLabel[entry.reason] ?? m.coins_reason_other)()}</span>
        <span className="ml-2 text-xs text-subtle">{when}</span>
        {entry.delta === 0 && (
          <span className="ml-2 text-xs text-muted">{m.coins_capped_entry()}</span>
        )}
      </span>
      <span
        className={cn(
          'tabular-nums font-semibold',
          entry.delta > 0 ? 'text-[#9a6a00] dark:text-[#ffd970]' : 'text-muted',
        )}
      >
        {entry.delta > 0 ? `+${entry.delta}` : entry.delta}
      </span>
    </li>
  );
}

/**
 * コインのくわしいこと（rnakaa/family-tree#22）：今日ゲームでもらった量と1日の上限、コインの記録。
 */
export function CoinPanel() {
  const locale = getLocale();
  const wallet = useQuery({ queryKey: ['plaza-wallet'], queryFn: api.plazaWallet });
  const history = useInfiniteQuery({
    queryKey: ['plaza-wallet-history'],
    queryFn: ({ pageParam }) => api.plazaWalletHistory(pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page) => page.next ?? undefined,
  });
  const today = wallet.data?.today;
  const full = !!today && today.earned >= today.cap;
  const resetAt = wallet.data
    ? new Date(wallet.data.resetAt).toLocaleString(locale, {
        month: 'numeric',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
    : '';
  const entries = history.data?.pages.flatMap((page) => page.entries) ?? [];

  return (
    <div className="mt-3 border-t border-line pt-3" data-testid="coin-panel">
      {today && (
        <div>
          <div className="flex items-baseline justify-between text-xs text-muted">
            <span>{m.coins_today()}</span>
            <span className="tabular-nums" data-testid="coin-today">
              {today.earned} / {today.cap}
            </span>
          </div>
          <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-sunken">
            <div
              className="h-full rounded-full bg-[#e3a008]"
              style={{ width: `${Math.min(100, (today.earned / today.cap) * 100)}%` }}
            />
          </div>
          <p className="mt-1.5 text-xs text-muted">
            {full ? m.coins_cap_reached({ time: resetAt }) : m.coins_cap_hint({ time: resetAt })}
          </p>
        </div>
      )}
      <p className="mt-3 text-xs font-medium text-subtle">{m.coins_history()}</p>
      {entries.length === 0 && !history.isLoading ? (
        <p className="py-2 text-sm text-muted">{m.coins_history_empty()}</p>
      ) : (
        <ul className="max-h-60 divide-y divide-line overflow-y-auto">
          {entries.map((entry) => (
            <Entry key={entry.id} entry={entry} />
          ))}
        </ul>
      )}
      {history.hasNextPage && (
        <Button
          variant="quiet"
          size="sm"
          className="mt-1"
          onClick={() => void history.fetchNextPage()}
          disabled={history.isFetchingNextPage}
        >
          {m.coins_history_more()}
        </Button>
      )}
    </div>
  );
}

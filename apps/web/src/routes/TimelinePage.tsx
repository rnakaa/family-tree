import type { SessionUser } from '@family-tree/shared';
import { useQuery } from '@tanstack/react-query';
import { GitFork, UsersRound } from 'lucide-react';
import { useMemo, useState } from 'react';
import { PageShell } from '@/components/shell/PageShell';
import {
  decadeRange,
  erasBetween,
  filterByLine,
  inLine,
  type LineFilter,
} from '@/components/timeline/model';
import { VerticalTimeline } from '@/components/timeline/VerticalTimeline';
import { bloodline } from '@/components/tree/kin';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/card';
import { FilterChip, Skeleton } from '@/components/ui/misc';
import { api } from '@/lib/api';
import type { DisplayContext } from '@/lib/display';
import { useDisplaySettings } from '@/lib/display-settings';
import * as m from '@/paraglide/messages.js';
import { getLocale } from '@/paraglide/runtime.js';

/**
 * 一族の年表（要件 6章「年表表示」）。元号ごとの章に分けて、縦に読む。
 */
export function TimelinePage({ me }: { me: SessionUser }) {
  const [settings] = useDisplaySettings();
  const context: DisplayContext = {
    locale: getLocale() as DisplayContext['locale'],
    calendar: settings.calendar,
  };
  const [line, setLine] = useState<LineFilter | null>(null);

  const timeline = useQuery({ queryKey: ['timeline'], queryFn: api.timeline, staleTime: 60_000 });
  const tree = useQuery({ queryKey: ['tree'], queryFn: api.tree, staleTime: 60_000 });

  const personById = useMemo(
    () => new Map((tree.data?.persons ?? []).map((person) => [person.id, person])),
    [tree.data],
  );

  // 自分の家系（祖先と子孫、その配偶者）。アカウントに人物がつながっていなければ分けない。
  const lineage = useMemo(
    () => (me.personId && tree.data ? bloodline(tree.data, me.personId) : null),
    [me.personId, tree.data],
  );

  const events = useMemo(
    () => filterByLine(timeline.data?.events ?? [], lineage, line),
    [timeline.data, lineage, line],
  );

  const mineCount = useMemo(
    () =>
      lineage ? (timeline.data?.events ?? []).filter((event) => inLine(event, lineage)).length : 0,
    [timeline.data, lineage],
  );
  const total = timeline.data?.events.length ?? 0;

  const range = useMemo(
    () => decadeRange(timeline.data?.events ?? [], tree.data?.persons ?? []),
    [timeline.data, tree.data],
  );
  const eras = useMemo(
    () => erasBetween(range[0], range[1], context.locale),
    [range, context.locale],
  );

  // 押している方をもう一度押すと外れて、全部に戻る。
  const choose = (next: LineFilter) => setLine((current) => (current === next ? null : next));

  const loading = timeline.isLoading || tree.isLoading;

  return (
    <PageShell
      title={m.timeline_title()}
      eyebrow={loading ? undefined : m.timeline_count({ count: events.length })}
      lead={m.timeline_lead()}
      width="wide"
    >
      {timeline.isError ? (
        <EmptyState
          title={m.error_offline()}
          action={<Button onClick={() => timeline.refetch()}>{m.retry()}</Button>}
        />
      ) : loading ? (
        <div className="flex flex-col gap-3">
          <Skeleton className="h-8 w-80" />
          <Skeleton className="h-[26rem]" />
        </div>
      ) : (
        <>
          {lineage && (
            <div className="mb-5 flex flex-wrap gap-1.5">
              <FilterChip active={line === 'mine'} onClick={() => choose('mine')} count={mineCount}>
                <GitFork className="size-3.5" aria-hidden />
                {m.timeline_mine()}
              </FilterChip>
              <FilterChip
                active={line === 'others'}
                onClick={() => choose('others')}
                count={total - mineCount}
              >
                <UsersRound className="size-3.5" aria-hidden />
                {m.timeline_others()}
              </FilterChip>
            </div>
          )}

          {events.length === 0 ? (
            <EmptyState title={m.timeline_empty()} />
          ) : (
            <VerticalTimeline
              events={events}
              personById={personById}
              context={context}
              eras={eras}
            />
          )}
        </>
      )}
    </PageShell>
  );
}

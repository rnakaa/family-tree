import type { SessionUser } from '@family-tree/shared';
import { useQuery } from '@tanstack/react-query';
import { GitFork, UsersRound } from 'lucide-react';
import { useMemo, useState } from 'react';
import { LedText } from '@/components/lights/LedText';
import { filterByLine, inLine, type LineFilter } from '@/components/timeline/model';
import { ScrollTimeline } from '@/components/timeline/ScrollTimeline';
import { bloodline } from '@/components/tree/kin';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/card';
import { FilterChip, Skeleton } from '@/components/ui/misc';
import { api } from '@/lib/api';
import type { DisplayContext } from '@/lib/display';
import { useDisplaySettings } from '@/lib/display-settings';
import * as m from '@/paraglide/messages.js';
import { getLocale } from '@/paraglide/runtime.js';

const ERA_FONT = `https://fonts.googleapis.com/css2?family=Yuji+Syuku&display=swap&text=${encodeURIComponent('江戸明治大正昭和平成令')}`;

/**
 * 一族の年表（要件 6章「年表表示」）。元号ごとの章に分けた、横に長い巻物で読む。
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

  // 押している方をもう一度押すと外れて、全部に戻る。
  const choose = (next: LineFilter) => setLine((current) => (current === next ? null : next));

  const loading = timeline.isLoading || tree.isLoading;

  const header = (
    <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2.5">
      <div className="min-w-0 animate-rise-in">
        <p className="eyebrow mb-1 min-h-4">
          {!loading && !timeline.isError && m.timeline_count({ count: events.length })}
        </p>
        <h1 className="serif text-[1.625rem] leading-tight text-ink md:text-[2.125rem]">
          <LedText>{m.timeline_title()}</LedText>
        </h1>
      </div>
      {lineage && !loading && (
        <div className="flex flex-wrap gap-1.5">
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
    </header>
  );

  // 巻物が画面の高さいっぱいに広がるので、このページは縦には流れない。
  return (
    <main className="flex h-dvh min-h-[34rem] flex-col gap-3 bg-paper px-3 pb-[calc(6.25rem+env(safe-area-inset-bottom))] pt-[max(1rem,env(safe-area-inset-top))] sm:px-5 md:gap-4 md:px-8 md:pb-5 md:pt-[5.75rem]">
      {/* 元号の筆文字（使う漢字だけを取り寄せる）。 */}
      {context.locale === 'ja' && <link rel="stylesheet" href={ERA_FONT} />}
      {header}
      {timeline.isError ? (
        <EmptyState
          title={m.error_offline()}
          action={<Button onClick={() => timeline.refetch()}>{m.retry()}</Button>}
        />
      ) : loading ? (
        <Skeleton className="min-h-0 flex-1" />
      ) : events.length === 0 ? (
        <EmptyState title={m.timeline_empty()} />
      ) : (
        <ScrollTimeline
          events={events}
          personById={personById}
          context={context}
          viewKey={`${context.locale}-${line ?? 'all'}`}
        />
      )}
    </main>
  );
}

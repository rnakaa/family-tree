import type { SessionUser } from '@family-tree/shared';
import { useQuery } from '@tanstack/react-query';
import { Box, ChartGantt, GalleryHorizontalEnd, GalleryVerticalEnd, GitFork } from 'lucide-react';
import { useMemo, useState } from 'react';
import { PageShell } from '@/components/shell/PageShell';
import { HorizontalTimeline } from '@/components/timeline/HorizontalTimeline';
import { Lifelines } from '@/components/timeline/Lifelines';
import {
  decadeRange,
  erasBetween,
  kindColor,
  kindLabel,
  kindOrder,
} from '@/components/timeline/model';
import { TimeCorridor } from '@/components/timeline/TimeCorridor';
import { VerticalTimeline } from '@/components/timeline/VerticalTimeline';
import { bloodline } from '@/components/tree/kin';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/card';
import { FilterChip, SegmentedControl, Skeleton } from '@/components/ui/misc';
import { api, type TimelineKind } from '@/lib/api';
import type { DisplayContext } from '@/lib/display';
import { useDisplaySettings } from '@/lib/display-settings';
import * as m from '@/paraglide/messages.js';
import { getLocale } from '@/paraglide/runtime.js';

type View = 'horizontal' | 'vertical' | 'lifelines' | 'corridor';
const VIEW_KEY = 'family-tree.timeline-view';
const views: View[] = ['horizontal', 'vertical', 'lifelines', 'corridor'];

function savedView(): View {
  try {
    const value = localStorage.getItem(VIEW_KEY);
    if (views.includes(value as View)) return value as View;
  } catch {
    // 読めなくても既定で開く。
  }
  return 'horizontal';
}

/**
 * 一族の年表（要件 6章「年表表示」）。
 * 横に流す・縦に読む・人生の帯・3Dの回廊、の4つの見方を切り替えられる。
 */
export function TimelinePage({ me }: { me: SessionUser }) {
  const [settings] = useDisplaySettings();
  const context: DisplayContext = {
    locale: getLocale() as DisplayContext['locale'],
    calendar: settings.calendar,
  };
  const [kinds, setKinds] = useState<Set<TimelineKind>>(new Set());
  const [mine, setMine] = useState(false);
  const [view, setViewState] = useState<View>(savedView);
  const setView = (next: View) => {
    setViewState(next);
    try {
      localStorage.setItem(VIEW_KEY, next);
    } catch {
      // 保存できなくても切り替えはできる。
    }
  };

  const timeline = useQuery({ queryKey: ['timeline'], queryFn: api.timeline, staleTime: 60_000 });
  const tree = useQuery({ queryKey: ['tree'], queryFn: api.tree, staleTime: 60_000 });

  const personById = useMemo(
    () => new Map((tree.data?.persons ?? []).map((person) => [person.id, person])),
    [tree.data],
  );

  // 自分の家系（祖先と子孫、その配偶者）だけに絞る。
  const lineage = useMemo(
    () => (mine && me.personId && tree.data ? bloodline(tree.data, me.personId) : null),
    [mine, me.personId, tree.data],
  );

  const inLineage = useMemo(
    () =>
      (timeline.data?.events ?? []).filter(
        (event) => !lineage || event.personIds.some((id) => lineage.has(id)),
      ),
    [timeline.data, lineage],
  );

  const events = useMemo(
    () => (kinds.size === 0 ? inLineage : inLineage.filter((event) => kinds.has(event.kind))),
    [inLineage, kinds],
  );

  const counts = useMemo(() => {
    const map = new Map<TimelineKind, number>();
    for (const event of inLineage) map.set(event.kind, (map.get(event.kind) ?? 0) + 1);
    return map;
  }, [inLineage]);

  const range = useMemo(
    () => decadeRange(timeline.data?.events ?? [], tree.data?.persons ?? []),
    [timeline.data, tree.data],
  );
  const eras = useMemo(
    () => erasBetween(range[0], range[1], context.locale),
    [range, context.locale],
  );

  const toggle = (kind: TimelineKind) =>
    setKinds((previous) => {
      const next = new Set(previous);
      if (next.has(kind)) next.delete(kind);
      else next.add(kind);
      return next;
    });

  const loading = timeline.isLoading || tree.isLoading;

  return (
    <PageShell
      title={m.timeline_title()}
      eyebrow={loading ? undefined : m.timeline_count({ count: events.length })}
      lead={m.timeline_lead()}
      width="wide"
      actions={
        <SegmentedControl
          label={m.timeline_view()}
          value={view}
          onChange={setView}
          options={[
            {
              value: 'horizontal',
              label: m.timeline_horizontal(),
              icon: <GalleryHorizontalEnd />,
            },
            { value: 'vertical', label: m.timeline_vertical(), icon: <GalleryVerticalEnd /> },
            { value: 'lifelines', label: m.timeline_lifelines(), icon: <ChartGantt /> },
            { value: 'corridor', label: m.timeline_corridor(), icon: <Box /> },
          ]}
        />
      }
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
          <div className="no-scrollbar -mx-4 mb-5 flex gap-1.5 overflow-x-auto px-4 sm:mx-0 sm:flex-wrap sm:px-0">
            {me.personId && (
              <FilterChip active={mine} onClick={() => setMine((value) => !value)}>
                <GitFork className="size-3.5" aria-hidden />
                {m.timeline_mine()}
              </FilterChip>
            )}
            {view !== 'lifelines' &&
              kindOrder
                .filter((kind) => counts.has(kind))
                .map((kind) => (
                  <FilterChip
                    key={kind}
                    active={kinds.has(kind)}
                    onClick={() => toggle(kind)}
                    color={kindColor[kind]}
                    count={counts.get(kind)}
                  >
                    {kindLabel[kind]()}
                  </FilterChip>
                ))}
          </div>

          {events.length === 0 && view !== 'lifelines' ? (
            <EmptyState title={m.timeline_empty()} />
          ) : view === 'horizontal' ? (
            <HorizontalTimeline
              events={events}
              personById={personById}
              context={context}
              eras={eras}
              range={range}
            />
          ) : view === 'vertical' ? (
            <VerticalTimeline
              events={events}
              personById={personById}
              context={context}
              eras={eras}
            />
          ) : view === 'lifelines' ? (
            tree.data && (
              <Lifelines
                payload={tree.data}
                events={inLineage}
                context={context}
                eras={eras}
                range={range}
                onlyIds={lineage}
              />
            )
          ) : (
            <TimeCorridor events={events} personById={personById} context={context} eras={eras} />
          )}
        </>
      )}
    </PageShell>
  );
}

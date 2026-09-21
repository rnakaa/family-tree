import type { SessionUser } from '@family-tree/shared';
import { roleAtLeast } from '@family-tree/shared/pure';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ReactFlowProvider } from '@xyflow/react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AddPersonDialog, type AddPersonTarget } from '@/components/AddPersonDialog';
import { PersonPanel } from '@/components/person/PersonPanel';
import { QuestionCard } from '@/components/QuestionCard';
import { SearchDialog } from '@/components/SearchDialog';
import { Toolbar } from '@/components/Toolbar';
import { bloodline } from '@/components/tree/kin';
import { TreeCanvas, type TreeCanvasApi } from '@/components/tree/TreeCanvas';
import { useTreeLayout } from '@/components/tree/useTreeLayout';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/misc';
import { api } from '@/lib/api';
import type { DisplayContext } from '@/lib/display';
import { useDisplaySettings } from '@/lib/display-settings';
import { isCompactViewport, prefersReducedMotion } from '@/lib/utils';
import * as m from '@/paraglide/messages.js';
import { getLocale } from '@/paraglide/runtime.js';

const EXPANDED_KEY = 'family-tree.expandedParents';

export function TreePage({
  me,
  focusPersonId,
}: {
  me: SessionUser;
  /** 年表や地図から「この人」を指定して開かれたとき。 */
  focusPersonId?: string | null;
}) {
  const queryClient = useQueryClient();
  const [settings] = useDisplaySettings();
  const [selected, setSelected] = useState<string | null>(null);
  const [highlight, setHighlight] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [minimap, setMinimap] = useState(true);
  const [addTarget, setAddTarget] = useState<AddPersonTarget | null>(null);
  const [compact, setCompact] = useState(isCompactViewport);
  const [staleNotice, setStaleNotice] = useState(false);
  const canvas = useRef<TreeCanvasApi | null>(null);

  const [expandedParents, setExpandedParents] = useState<string[]>(() => {
    try {
      return JSON.parse(localStorage.getItem(EXPANDED_KEY) ?? '[]') as string[];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    const media = window.matchMedia('(max-width: 767px)');
    const onChange = () => setCompact(media.matches);
    media.addEventListener('change', onChange);
    return () => media.removeEventListener('change', onChange);
  }, []);

  const tree = useQuery({ queryKey: ['tree'], queryFn: api.tree, staleTime: 60_000 });

  // 他の人の編集はSSEで届く。すぐ差し替えず、そっと知らせる（要件 10章）。
  useEffect(() => {
    const source = new EventSource('/api/v1/events', { withCredentials: true });
    source.addEventListener('change', () => setStaleNotice(true));
    return () => source.close();
  }, []);

  const context = useMemo<DisplayContext>(
    () => ({ locale: getLocale() as DisplayContext['locale'], calendar: settings.calendar }),
    [settings.calendar],
  );

  const layoutInput = useMemo(
    () => ({ startPersonId: tree.data?.rootPersonId ?? null, expandedParents }),
    [tree.data?.rootPersonId, expandedParents],
  );
  const { result: layout, calculating } = useTreeLayout(tree.data, layoutInput);

  const highlighted = useMemo(() => {
    if (!highlight || !selected || !tree.data) return null;
    return bloodline(tree.data, selected);
  }, [highlight, selected, tree.data]);

  const onExpandParents = useCallback((personId: string) => {
    setExpandedParents((previous) => {
      if (previous.includes(personId)) return previous;
      const next = [...previous, personId];
      try {
        localStorage.setItem(EXPANDED_KEY, JSON.stringify(next));
      } catch {
        // 保存できなくてもその場では開ける。
      }
      return next;
    });
  }, []);

  const openPerson = useCallback((personId: string) => {
    // 対応しているブラウザではアイコンが拡大しながらパネルになる。
    const start = (document as Document & { startViewTransition?: (cb: () => void) => void })
      .startViewTransition;
    if (start && !prefersReducedMotion()) start.call(document, () => setSelected(personId));
    else setSelected(personId);
  }, []);

  const selectAndFocus = useCallback(
    (personId: string) => {
      openPerson(personId);
      canvas.current?.focusPerson(personId);
    },
    [openPerson],
  );

  // 年表や地図から来たときは、その人を開いて寄る。1回だけ。
  const focused = useRef<string | null>(null);
  useEffect(() => {
    if (!focusPersonId || !layout || focused.current === focusPersonId) return;
    focused.current = focusPersonId;
    setSelected(focusPersonId);
    canvas.current?.focusPerson(focusPersonId);
  }, [focusPersonId, layout]);

  const canEdit = roleAtLeast(me.role, 'editor');
  const selectedName = useMemo(() => {
    const person = tree.data?.persons.find((candidate) => candidate.id === selected);
    return person?.given ?? person?.family ?? '';
  }, [tree.data, selected]);

  if (tree.isLoading || (!layout && calculating)) {
    return (
      <div className="grid h-dvh place-items-center">
        <div className="flex flex-col items-center gap-3 text-muted">
          <Spinner />
          <p className="text-sm">{m.loading()}</p>
        </div>
      </div>
    );
  }

  if (tree.isError) {
    return (
      <div className="grid h-dvh place-items-center px-6 text-center">
        <div>
          <p className="text-muted">{m.error_offline()}</p>
          <Button className="mt-4" onClick={() => tree.refetch()}>
            {m.retry()}
          </Button>
        </div>
      </div>
    );
  }

  if (!tree.data || tree.data.persons.length === 0) {
    return (
      <div className="grid h-dvh place-items-center px-6 text-center">
        <div className="max-w-sm">
          <h1 className="serif text-2xl text-ink">{m.app_name()}</h1>
          <p className="mt-3 text-muted">{m.tree_empty()}</p>
          {canEdit && (
            <Button
              variant="primary"
              className="mt-5"
              onClick={() => setAddTarget({ kind: 'standalone' })}
            >
              {m.tree_add_person()}
            </Button>
          )}
          <AddPersonDialog
            target={addTarget}
            onClose={() => setAddTarget(null)}
            onCreated={(id) => setSelected(id)}
          />
        </div>
      </div>
    );
  }

  return (
    <div className="relative h-dvh w-full overflow-hidden">
      <ReactFlowProvider>
        {layout && (
          <TreeCanvas
            payload={tree.data}
            layout={layout}
            context={context}
            selectedPersonId={selected}
            highlightedPersonIds={highlighted}
            showMinimap={minimap}
            initialFocusPersonId={me.personId ?? tree.data.rootPersonId ?? null}
            onSelect={openPerson}
            onExpandParents={onExpandParents}
            onReady={(value) => {
              canvas.current = value;
            }}
          />
        )}
      </ReactFlowProvider>

      <div className="pointer-events-none absolute inset-x-0 top-0 flex justify-center p-3 md:justify-start md:p-4">
        <QuestionCard onOpenPerson={selectAndFocus} />
      </div>

      {staleNotice && (
        <div className="pointer-events-auto absolute left-1/2 top-3 z-20 flex -translate-x-1/2 items-center gap-3 rounded-full border border-line bg-surface px-4 py-2 text-sm shadow-[--shadow-float]">
          <span className="text-muted">{m.tree_someone_edited()}</span>
          <button
            type="button"
            className="font-medium text-accent"
            onClick={async () => {
              setStaleNotice(false);
              await queryClient.invalidateQueries({ queryKey: ['tree'] });
            }}
          >
            {m.tree_reload()}
          </button>
        </div>
      )}

      <div className="pointer-events-none absolute inset-x-0 bottom-3 flex justify-center px-3">
        <Toolbar
          canEdit={canEdit}
          canLocateSelf={!!me.personId}
          onSearch={() => setSearchOpen(true)}
          onLocateSelf={() => me.personId && selectAndFocus(me.personId)}
          onFit={() => canvas.current?.fit()}
          onZoom={(factor) => canvas.current?.zoomBy(factor)}
          onToggleMinimap={() => setMinimap((value) => !value)}
          onAddPerson={() => setAddTarget({ kind: 'standalone' })}
        />
      </div>

      {selected && (
        <div className="pointer-events-none absolute left-3 top-3 z-10 hidden md:block">
          <Button
            variant="outline"
            size="sm"
            className="pointer-events-auto frosted"
            onClick={() => setHighlight((value) => !value)}
          >
            {highlight ? m.tree_highlight_off() : m.tree_highlight()}
          </Button>
        </div>
      )}

      <SearchDialog open={searchOpen} onOpenChange={setSearchOpen} onPick={selectAndFocus} />

      <PersonPanel
        personId={selected}
        payload={tree.data}
        context={context}
        compact={compact}
        canEdit={canEdit}
        selfPersonId={me.personId ?? null}
        onClose={() => setSelected(null)}
        onSelectPerson={selectAndFocus}
        onAddRelative={(personId, kind) =>
          setAddTarget({ kind, personId, personName: selectedName })
        }
      />

      <AddPersonDialog
        target={addTarget}
        onClose={() => setAddTarget(null)}
        onCreated={selectAndFocus}
      />
    </div>
  );
}

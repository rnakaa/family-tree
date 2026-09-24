import type { SessionUser } from '@family-tree/shared';
import { roleAtLeast } from '@family-tree/shared/pure';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ReactFlowProvider } from '@xyflow/react';
import { RefreshCw, Undo2, UserPlus } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AddPersonDialog, type AddPersonTarget } from '@/components/AddPersonDialog';
import { PersonPanel } from '@/components/person/PersonPanel';
import { QuestionCard } from '@/components/QuestionCard';
import { BrandMark } from '@/components/shell/BrandMark';
import { useCommandPalette } from '@/components/shell/CommandPalette';
import { bloodline } from '@/components/tree/kin';
import { TreeCanvas, type TreeCanvasApi } from '@/components/tree/TreeCanvas';
import { TreeControls } from '@/components/tree/TreeControls';
import { useTreeLayout } from '@/components/tree/useTreeLayout';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/misc';
import { api } from '@/lib/api';
import type { DisplayContext } from '@/lib/display';
import { useDisplaySettings } from '@/lib/display-settings';
import { useCompact } from '@/lib/media';
import { rememberPerson } from '@/lib/recent';
import { prefersReducedMotion } from '@/lib/utils';
import * as m from '@/paraglide/messages.js';
import { getLocale } from '@/paraglide/runtime.js';

const EXPANDED_KEY = 'family-tree.expandedParents';
/** PCで詳細パネルが開いているとき、右側の操作をこれだけ左へ寄せる。 */
const PANEL_OFFSET = '452px';

export function TreePage({
  me,
  focusPersonId,
}: {
  me: SessionUser;
  /** 年表や地図から「この人」を指定して開かれたとき。 */
  focusPersonId?: string | null;
}) {
  const queryClient = useQueryClient();
  const palette = useCommandPalette();
  const [settings] = useDisplaySettings();
  const [selected, setSelected] = useState<string | null>(null);
  const [highlight, setHighlight] = useState(false);
  // 全体図は、横に長い家系図だと小さくなりすぎるので、最初は閉じておく（ボタンで開ける）。
  const [minimap, setMinimap] = useState(false);
  const [addTarget, setAddTarget] = useState<AddPersonTarget | null>(null);
  const compact = useCompact();
  const [staleNotice, setStaleNotice] = useState(false);
  const [removed, setRemoved] = useState<{ id: string; name: string } | null>(null);
  const canvas = useRef<TreeCanvasApi | null>(null);

  const [expandedParents, setExpandedParents] = useState<string[]>(() => {
    try {
      return JSON.parse(localStorage.getItem(EXPANDED_KEY) ?? '[]') as string[];
    } catch {
      return [];
    }
  });

  const tree = useQuery({ queryKey: ['tree'], queryFn: api.tree, staleTime: 60_000 });

  // 他の人の編集はSSEで届く。すぐ差し替えず、そっと知らせる（要件 10章）。
  useEffect(() => {
    const source = new EventSource('/api/v1/events', { withCredentials: true });
    source.addEventListener('change', () => setStaleNotice(true));
    return () => source.close();
  }, []);

  // PCで詳細パネルが開いている間は、右上と右下の操作をパネルの左へ寄せる。
  useEffect(() => {
    const root = document.documentElement;
    if (selected && !compact) root.style.setProperty('--panel-offset', PANEL_OFFSET);
    else root.style.removeProperty('--panel-offset');
    return () => {
      root.style.removeProperty('--panel-offset');
    };
  }, [selected, compact]);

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
    rememberPerson(personId);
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

  // 検索（⌘K）で選んだ人へは、ページを移らずにその場で寄る。
  useEffect(() => {
    palette.setPersonHandler(selectAndFocus);
    return () => palette.setPersonHandler(null);
  }, [palette, selectAndFocus]);

  // 年表や地図から来たときは、その人を開いて寄る。1回だけ。
  const focused = useRef<string | null>(null);
  useEffect(() => {
    if (!focusPersonId || !layout || focused.current === focusPersonId) return;
    focused.current = focusPersonId;
    rememberPerson(focusPersonId);
    setSelected(focusPersonId);
    // 最初の位置合わせが済んでから寄る。
    window.setTimeout(() => canvas.current?.focusPerson(focusPersonId), 60);
  }, [focusPersonId, layout]);

  const canEdit = roleAtLeast(me.role, 'editor');
  const selectedName = useMemo(() => {
    const person = tree.data?.persons.find((candidate) => candidate.id === selected);
    return person?.given ?? person?.family ?? '';
  }, [tree.data, selected]);

  if (tree.isLoading || (!layout && calculating)) {
    return <TreeLoading />;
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
      <div className="dot-grid grid h-dvh place-items-center px-6 text-center">
        <div className="max-w-sm animate-rise-in">
          <span className="mx-auto mb-5 grid size-16 place-items-center rounded-[20px] bg-surface text-accent shadow-float">
            <BrandMark className="size-8" />
          </span>
          <h1 className="serif text-3xl text-ink">{m.tree_empty_title()}</h1>
          <p className="mt-3 leading-relaxed text-muted">{m.tree_empty()}</p>
          {canEdit && (
            <Button
              variant="primary"
              size="lg"
              className="mt-6"
              onClick={() => setAddTarget({ kind: 'standalone' })}
            >
              <UserPlus className="size-5" aria-hidden />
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
    <div className="relative h-dvh w-full overflow-hidden bg-paper">
      <ReactFlowProvider>
        {layout && (
          <TreeCanvas
            payload={tree.data}
            layout={layout}
            context={context}
            selectedPersonId={selected}
            selfPersonId={me.personId ?? null}
            highlightedPersonIds={highlighted}
            showMinimap={minimap}
            initialFocusPersonId={focusPersonId ?? me.personId ?? tree.data.rootPersonId ?? null}
            onSelect={openPerson}
            onPaneClick={() => {
              setSelected(null);
              setHighlight(false);
            }}
            onExpandParents={onExpandParents}
            onReady={(value) => {
              canvas.current = value;
            }}
          />
        )}

        <TreeControls
          canEdit={canEdit}
          canLocateSelf={!!me.personId}
          hasSelection={!!selected}
          highlight={highlight}
          minimap={minimap}
          onLocateSelf={() => me.personId && selectAndFocus(me.personId)}
          onFit={() => canvas.current?.fit()}
          onZoom={(factor) => canvas.current?.zoomBy(factor)}
          onResetZoom={() => canvas.current?.resetZoom()}
          onToggleMinimap={() => setMinimap((value) => !value)}
          onToggleHighlight={() => setHighlight((value) => !value)}
          onAddPerson={() => setAddTarget({ kind: 'standalone' })}
        />
      </ReactFlowProvider>

      <div className="pointer-events-none absolute left-3 top-[max(0.75rem,env(safe-area-inset-top))] z-10 md:top-[5.25rem]">
        <QuestionCard onOpenPerson={selectAndFocus} initiallyCollapsed={compact} />
      </div>

      <AnimatePresence>
        {staleNotice && (
          <motion.div
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            className="glass pointer-events-auto absolute left-1/2 top-16 z-20 flex -translate-x-1/2 items-center gap-3 rounded-full py-1.5 pl-4 pr-1.5 text-sm md:top-[5.25rem]"
          >
            <span className="text-muted">{m.tree_someone_edited()}</span>
            <Button
              size="xs"
              variant="primary"
              className="rounded-full"
              onClick={async () => {
                setStaleNotice(false);
                await queryClient.invalidateQueries({ queryKey: ['tree'] });
              }}
            >
              <RefreshCw className="size-3" aria-hidden />
              {m.tree_reload()}
            </Button>
          </motion.div>
        )}
        {removed && (
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 10 }}
            role="status"
            className="glass pointer-events-auto absolute bottom-[calc(6rem+env(safe-area-inset-bottom))] left-1/2 z-30 flex -translate-x-1/2 items-center gap-3 rounded-full py-1.5 pl-4 pr-1.5 text-sm md:bottom-6"
          >
            <span className="text-ink">{m.person_deleted({ name: removed.name })}</span>
            <Button
              size="xs"
              variant="outline"
              className="rounded-full"
              onClick={async () => {
                const target = removed;
                setRemoved(null);
                await api.restorePerson(target.id);
                await queryClient.invalidateQueries({ queryKey: ['tree'] });
                selectAndFocus(target.id);
              }}
            >
              <Undo2 className="size-3" aria-hidden />
              {m.person_restore()}
            </Button>
          </motion.div>
        )}
      </AnimatePresence>

      <PersonPanel
        personId={selected}
        payload={tree.data}
        context={context}
        compact={compact}
        canEdit={canEdit}
        selfPersonId={me.personId ?? null}
        onClose={() => {
          setSelected(null);
          setHighlight(false);
        }}
        onSelectPerson={selectAndFocus}
        onAddRelative={(personId, kind) =>
          setAddTarget({ kind, personId, personName: selectedName })
        }
        onDeleted={(id, name) => {
          setRemoved({ id, name });
          window.setTimeout(
            () => setRemoved((current) => (current?.id === id ? null : current)),
            10_000,
          );
        }}
      />

      <AddPersonDialog
        target={addTarget}
        onClose={() => setAddTarget(null)}
        onCreated={selectAndFocus}
      />
    </div>
  );
}

/** 家系図を組み立てている間。丸と線の骨組みをうっすら見せる。 */
function TreeLoading() {
  return (
    <div className="dot-grid grid h-dvh place-items-center bg-paper">
      <div className="flex flex-col items-center gap-5" role="status" aria-live="polite">
        <div className="flex items-end gap-6 opacity-70">
          {[0, 1, 2].map((index) => (
            <div key={index} className="flex flex-col items-center gap-2">
              <Skeleton className="size-14 rounded-full" />
              <Skeleton className="h-2.5 w-12" />
            </div>
          ))}
        </div>
        <p className="text-sm text-muted">{m.loading()}</p>
      </div>
    </div>
  );
}

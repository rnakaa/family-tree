import type { SessionUser } from '@family-tree/shared';
import { roleAtLeast } from '@family-tree/shared/pure';
import { openCollapsedFor } from '@family-tree/tree-layout';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ReactFlowProvider } from '@xyflow/react';
import { RefreshCw, Undo2, UserPlus } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AddPersonDialog, type AddPersonTarget } from '@/components/AddPersonDialog';
import { PersonPanel } from '@/components/person/PersonPanel';
import { QuestionCard } from '@/components/QuestionCard';
import { useClaimSelf } from '@/components/self/ClaimSelfProvider';
import { BrandMark } from '@/components/shell/BrandMark';
import { useCommandPalette } from '@/components/shell/CommandPalette';
import { useTour } from '@/components/tour/TourProvider';
import { EditBar } from '@/components/tree/edit/EditBar';
import { EditCard } from '@/components/tree/edit/EditCard';
import { EditLayer } from '@/components/tree/edit/EditLayer';
import { lineAt, targetAt } from '@/components/tree/edit/geometry';
import { useTreeEdit } from '@/components/tree/edit/useTreeEdit';
import { bloodline } from '@/components/tree/kin';
import { labelBottoms, NAME_ZOOM, reserved } from '@/components/tree/labels';
import { TreeCanvas, type TreeCanvasApi } from '@/components/tree/TreeCanvas';
import { TreeControls } from '@/components/tree/TreeControls';
import { useTreeLayout } from '@/components/tree/useTreeLayout';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/misc';
import { api } from '@/lib/api';
import { type DisplayContext, nameOf } from '@/lib/display';
import { textScale, useDisplaySettings } from '@/lib/display-settings';
import { useCompact, useMediaQuery } from '@/lib/media';
import { rememberPerson } from '@/lib/recent';
import * as m from '@/paraglide/messages.js';
import { getLocale } from '@/paraglide/runtime.js';

/** 親側を畳んだ人（この端末だけ）。初めは誰も畳まず、先祖まで全員を見せる。 */
const COLLAPSED_KEY = 'family-tree.collapsedParents';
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
  const tour = useTour();
  const claim = useClaimSelf();
  const [staleNotice, setStaleNotice] = useState(false);
  const [removed, setRemoved] = useState<{ id: string; name: string } | null>(null);
  const canvas = useRef<TreeCanvasApi | null>(null);
  /** 人物の編集に書きかけがあれば、移ってよいかをたずねる（PersonPanel が差し替える）。 */
  const leaveGuard = useRef<() => Promise<boolean>>(async () => true);
  /** 足したばかりの人。家系図を描き直してから寄るために覚えておく。 */
  const [justAdded, setJustAdded] = useState<{ id: string; open: boolean } | null>(null);
  /** つないだばかりの自分。「あなた」の印が付いたことを、言葉でも知らせる。 */
  const [welcomed, setWelcomed] = useState<string | null>(null);
  const [restoreFailed, setRestoreFailed] = useState(false);

  /** 畳んだ側にいて、まだ図に出ていない人。開いて並べ直してから寄る。 */
  const [seeking, setSeeking] = useState<string | null>(null);

  const [collapsedParents, setCollapsedParents] = useState<string[]>(() => {
    try {
      return JSON.parse(localStorage.getItem(COLLAPSED_KEY) ?? '[]') as string[];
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
    const open = !!selected && !compact;
    if (open) root.style.setProperty('--panel-offset', PANEL_OFFSET);
    else root.style.removeProperty('--panel-offset');
    // 上の棒も、残った幅に収まる形にたたむ（NavBar の beside）。
    root.toggleAttribute('data-beside', open);
    return () => {
      root.style.removeProperty('--panel-offset');
      root.removeAttribute('data-beside');
    };
  }, [selected, compact]);

  const context = useMemo<DisplayContext>(
    () => ({ locale: getLocale() as DisplayContext['locale'], calendar: settings.calendar }),
    [settings.calendar],
  );

  const labels = useMemo(
    () => labelBottoms(tree.data?.persons ?? [], context, textScale(settings.textSize)),
    [tree.data, context, settings.textSize],
  );
  const layoutInput = useMemo(
    () => ({
      startPersonId: tree.data?.rootPersonId ?? null,
      collapsedParents,
      labelBottoms: reserved(labels),
    }),
    [tree.data?.rootPersonId, collapsedParents, labels],
  );
  const { result: layout, calculating } = useTreeLayout(tree.data, layoutInput);

  const highlighted = useMemo(() => {
    if (!highlight || !selected || !tree.data) return null;
    return bloodline(tree.data, selected);
  }, [highlight, selected, tree.data]);

  useEffect(() => {
    try {
      localStorage.setItem(COLLAPSED_KEY, JSON.stringify(collapsedParents));
    } catch {
      // 保存できなくてもその場では畳める。
    }
  }, [collapsedParents]);

  const onToggleParents = useCallback((personId: string) => {
    // 足したばかりの人がいる側でも、見る人が畳んだなら、開き直さない。
    setJustAdded(null);
    setSeeking(null);
    setCollapsedParents((previous) =>
      previous.includes(personId)
        ? previous.filter((id) => id !== personId)
        : [...previous, personId],
    );
  }, []);

  /** 畳んだ側にいる人を、必ず図に出す。 */
  const uncover = useCallback(
    (personId: string) => {
      const payload = tree.data;
      if (!payload) return;
      setCollapsedParents((previous) => {
        const next = openCollapsedFor(payload, previous, personId);
        return next.length === previous.length ? previous : next;
      });
    },
    [tree.data],
  );

  /** その人へ寄る。畳んだ側にいるなら、開いて並べ直してから寄る。 */
  const goTo = useCallback(
    (personId: string) => {
      if (layout?.primaryNodeByPerson[personId]) {
        canvas.current?.focusPerson(personId);
        return;
      }
      uncover(personId);
      setSeeking(personId);
    },
    [layout, uncover],
  );

  useEffect(() => {
    if (!seeking || !layout?.primaryNodeByPerson[seeking]) return;
    const frame = window.requestAnimationFrame(() => {
      canvas.current?.focusPerson(seeking);
      setSeeking(null);
    });
    return () => window.cancelAnimationFrame(frame);
  }, [seeking, layout]);

  const openPerson = useCallback(
    async (personId: string) => {
      if (personId !== selected && !(await leaveGuard.current())) return false;
      rememberPerson(personId);
      setSelected(personId);
      return true;
    },
    [selected],
  );

  const selectAndFocus = useCallback(
    async (personId: string) => {
      if (await openPerson(personId)) goTo(personId);
    },
    [openPerson, goTo],
  );

  // 図の中で押した人は、詳細パネルに隠れるときだけ寄せる。分身を押したら、その人の本体へ動く。
  const selectAndReveal = useCallback(
    async (personId: string, isGhost: boolean) => {
      if (isGhost) await selectAndFocus(personId);
      else if ((await openPerson(personId)) && !compact) canvas.current?.revealPerson(personId);
    },
    [openPerson, compact, selectAndFocus],
  );

  // 自分を選んだら、その人へ寄る（畳んだ側にいれば開く）。人物のページは開かず、図を見せる。
  const shownPanel = useRef<string | null>(null);
  shownPanel.current = selected;
  const { linked, arrived } = claim;
  useEffect(() => {
    if (!linked) return;
    setJustAdded({ id: linked, open: true });
    setWelcomed(linked);
    arrived();
  }, [linked, arrived]);
  useEffect(() => {
    if (!welcomed) return;
    const timer = window.setTimeout(() => setWelcomed(null), 6000);
    return () => window.clearTimeout(timer);
  }, [welcomed]);

  // 足した人は、家系図の並びを計算し直すまで場所が決まらない。決まってから見せる。
  useEffect(() => {
    if (!justAdded) return;
    if (!layout?.primaryNodeByPerson[justAdded.id]) {
      uncover(justAdded.id);
      return;
    }
    const { id, open } = justAdded;
    const frame = window.requestAnimationFrame(() => {
      if (open) canvas.current?.focusPerson(id, !!shownPanel.current);
      else canvas.current?.revealPerson(id);
    });
    const timer = window.setTimeout(() => setJustAdded(null), 6000);
    return () => {
      window.cancelAnimationFrame(frame);
      window.clearTimeout(timer);
    };
  }, [justAdded, layout, uncover]);

  /** つなぎ替えたばかりの人。並びが変わっても見失わないよう、留めて、少しのあいだ印を付ける。 */
  const [moved, setMoved] = useState<string | null>(null);
  const onChanging = useCallback((personId: string) => {
    canvas.current?.hold(personId);
    setMoved(personId);
  }, []);
  const edit = useTreeEdit({ payload: tree.data, context, onChanging });
  const editing = !!edit?.active;
  const coarse = useMediaQuery('(pointer: coarse)');
  useEffect(() => {
    if (!moved || !layout) return;
    if (!layout.primaryNodeByPerson[moved]) {
      uncover(moved);
      return;
    }
    const frame = window.requestAnimationFrame(() =>
      canvas.current?.revealPerson(moved, !!shownPanel.current),
    );
    return () => window.cancelAnimationFrame(frame);
  }, [moved, layout, uncover]);
  useEffect(() => {
    if (!moved || edit?.busy) return;
    const timer = window.setTimeout(() => setMoved(null), 6000);
    return () => window.clearTimeout(timer);
  }, [moved, edit?.busy]);

  // Esc は、選んでいるものから1つずつ戻り、何も選んでいなければ編集を終える。⌘Z・Ctrl+Z で元に戻す。
  const editRef = useRef(edit);
  editRef.current = edit;
  useEffect(() => {
    if (!editing) return;
    const onKeyDown = (event: KeyboardEvent) => {
      const current = editRef.current;
      // 確認や人物のページが開いているあいだは、そちらの操作にまかせる。
      if (!current || document.querySelector('[role="dialog"], [role="alertdialog"]')) return;
      const typing =
        event.target instanceof HTMLElement && event.target.closest('input, textarea, select');
      // 線を引いているあいだの Esc は、引くのをやめるだけ（EditLayer が受け取る）。
      if (current.dragging) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        if (current.step) current.setStep(null);
        else current.finish();
      } else if (
        !typing &&
        (event.metaKey || event.ctrlKey) &&
        !event.shiftKey &&
        event.key.toLowerCase() === 'z' &&
        current.canUndo
      ) {
        event.preventDefault();
        current.undo();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [editing]);

  /** 編集中に、図の何もない所や線を押したとき。 */
  const onEditPane = (at: { x: number; y: number }, zoom: number) => {
    if (!edit || !layout || zoom < NAME_ZOOM * 0.9) return;
    const reach = (coarse ? 22 : 12) / zoom;
    if (edit.step?.kind === 'pick') {
      const target = edit.targets && targetAt(layout, edit.targets, at, reach);
      if (target) edit.connect(edit.step.grip, target);
      return;
    }
    edit.setStep(lineAt(layout, at, reach));
  };

  const onCreated = useCallback((personId: string, target: AddPersonTarget) => {
    // 家族を続けて足せるように、もとの人を開いたままにする。
    const open = target.kind === 'standalone';
    if (open) {
      rememberPerson(personId);
      setSelected(personId);
    }
    setJustAdded({ id: personId, open });
  }, []);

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
    window.setTimeout(() => goTo(focusPersonId), 60);
  }, [focusPersonId, layout, goTo]);

  const canEdit = roleAtLeast(me.role, 'editor');
  const selectedName = useMemo(() => {
    const person = tree.data?.persons.find((candidate) => candidate.id === selected);
    return person ? nameOf(person, context) || m.unnamed() : '';
  }, [tree.data, selected, context]);

  const welcomedName = useMemo(() => {
    const person = tree.data?.persons.find((candidate) => candidate.id === welcomed);
    return person ? nameOf(person, context) || m.unnamed() : null;
  }, [tree.data, welcomed, context]);

  const parentsSide = useMemo(() => {
    const node = layout?.nodes.find((item) => item.personId === selected && !item.isGhost);
    return node?.hasHiddenParents ? 'folded' : node?.canHideParents ? 'open' : null;
  }, [layout, selected]);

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
            payload={tree.data}
            context={context}
            onClose={() => setAddTarget(null)}
            onCreated={onCreated}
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
            labels={labels}
            context={context}
            selectedPersonId={selected}
            selfPersonId={me.personId ?? null}
            highlightedPersonIds={highlighted}
            showMinimap={minimap}
            initialFocusPersonId={focusPersonId ?? me.personId ?? tree.data.rootPersonId ?? null}
            onSelect={(personId, isGhost) => {
              if (!editing) void selectAndReveal(personId, isGhost);
              else if (edit?.step?.kind === 'pick')
                edit.connect(edit.step.grip, { kind: 'person', personId });
              else edit?.setStep({ kind: 'person', personId });
            }}
            editing={editing}
            reachable={edit?.targets?.persons ?? null}
            markedPersonId={moved}
            onPaneClick={async (at, zoom) => {
              if (editing) {
                onEditPane(at, zoom);
                return;
              }
              if (!(await leaveGuard.current())) return;
              setSelected(null);
              setHighlight(false);
            }}
            onToggleParents={onToggleParents}
            onReady={(value) => {
              canvas.current = value;
            }}
          >
            {editing && edit && <EditLayer edit={edit} layout={layout} />}
          </TreeCanvas>
        )}
        {editing && edit && <EditBar edit={edit} />}

        <TreeControls
          canEdit={canEdit}
          hasSelection={!!selected}
          highlight={highlight}
          minimap={minimap}
          // まだ自分を選んでいない人には、選ぶ画面を開く。
          onLocateSelf={() => (claim.selfId ? selectAndFocus(claim.selfId) : claim.open())}
          onFit={() => canvas.current?.fit()}
          onZoom={(factor) => canvas.current?.zoomBy(factor)}
          onResetZoom={() => canvas.current?.resetZoom()}
          onToggleMinimap={() => setMinimap((value) => !value)}
          onToggleHighlight={() => setHighlight((value) => !value)}
          onAddPerson={() => setAddTarget({ kind: 'standalone' })}
          editing={editing}
          onToggleEdit={() => (editing ? edit?.finish() : edit?.start())}
        />
      </ReactFlowProvider>

      {editing && edit && (
        <EditCard
          edit={edit}
          context={context}
          onShown={(personId, card) => canvas.current?.keepClear(personId, card)}
          onOpenPerson={(personId) => {
            edit.setStep(null);
            void selectAndFocus(personId);
          }}
          onAddChild={(personId, unionId) => {
            edit.setStep(null);
            setAddTarget({
              kind: 'child',
              personId,
              personName: edit.words.name(personId),
              unionId,
            });
          }}
        />
      )}

      <div className="pointer-events-none absolute left-3 top-[max(0.75rem,env(safe-area-inset-top))] z-10 md:top-[5.25rem]">
        <QuestionCard
          onOpenPerson={selectAndFocus}
          busy={editing || !!selected || !!addTarget || tour.active || claim.busy || claim.pending}
        />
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
        {welcomedName && !removed && !tour.active && (
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 10 }}
            role="status"
            data-testid="claim-done"
            className="glass pointer-events-none absolute left-3 right-[5.5rem] bottom-[calc(6rem+env(safe-area-inset-bottom))] z-30 mx-auto w-fit rounded-[20px] px-4 py-2.5 text-balance text-center text-sm text-ink md:right-3 md:bottom-6"
          >
            {m.self_done({ name: welcomedName })}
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
            <span className="text-ink">
              {restoreFailed ? m.error_generic() : m.person_deleted({ name: removed.name })}
            </span>
            <Button
              size="xs"
              variant="outline"
              className="rounded-full"
              onClick={async () => {
                const target = removed;
                try {
                  await api.restorePerson(target.id);
                } catch {
                  setRestoreFailed(true);
                  return;
                }
                setRemoved(null);
                await Promise.all(
                  ['tree', 'person', 'timeline', 'place-map', 'deleted-persons'].map((key) =>
                    queryClient.invalidateQueries({ queryKey: [key] }),
                  ),
                );
                setSelected(target.id);
                setJustAdded({ id: target.id, open: true });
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
        onAddRelative={(personId, kind, unionId) =>
          setAddTarget({ kind, personId, personName: selectedName, unionId })
        }
        justAddedId={justAdded?.id}
        parentsSide={parentsSide}
        onToggleParents={onToggleParents}
        leaveGuard={leaveGuard}
        onDeleted={(id, name) => {
          setRestoreFailed(false);
          setRemoved({ id, name });
          window.setTimeout(
            () => setRemoved((current) => (current?.id === id ? null : current)),
            20_000,
          );
        }}
      />

      <AddPersonDialog
        target={addTarget}
        onClose={() => setAddTarget(null)}
        payload={tree.data}
        context={context}
        onCreated={onCreated}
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

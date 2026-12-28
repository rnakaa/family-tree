import { useStore } from '@xyflow/react';
import { Pencil, Undo2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/misc';
import { useMediaQuery } from '@/lib/media';
import { cn } from '@/lib/utils';
import * as m from '@/paraglide/messages.js';
import { NAME_ZOOM } from '../labels';
import type { TreeEdit } from './useTreeEdit';

const HINT_KEY = 'family-tree.editHintSeen';
const seen = () => {
  try {
    return localStorage.getItem(HINT_KEY) === '1';
  } catch {
    return false;
  }
};

/**
 * 編集中の上の棒。「編集中」「元に戻す」「終わる」と、したことの知らせ。
 * 図のまわりの細い枠と合わせて、見るだけの画面とひと目で区別できるようにする。
 */
export function EditBar({ edit }: { edit: TreeEdit }) {
  const [hint, setHint] = useState(() => !seen());
  const touch = useMediaQuery('(pointer: coarse)');
  const tooFar = useStore((state) => state.transform[2] < NAME_ZOOM * 0.9);
  const { notice, dismissNotice, busy } = edit;

  // 知らせは、しばらくしたら引っ込める（「元に戻す」は棒に残る）。
  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(dismissNotice, notice.tone === 'error' ? 9000 : 7000);
    return () => window.clearTimeout(timer);
  }, [notice, dismissNotice]);

  const dismissHint = () => {
    setHint(false);
    try {
      localStorage.setItem(HINT_KEY, '1');
    } catch {
      // 覚えられなくても、この場では閉じる。
    }
  };

  return (
    <>
      <div className="tree-edit-frame pointer-events-none absolute inset-0 z-10" aria-hidden />
      <div className="tree-edit-bar pointer-events-none fixed z-20 flex flex-col items-center gap-2">
        <section
          aria-label={m.tree_edit_on()}
          className="glass pointer-events-auto flex items-center gap-1.5 rounded-full p-1.5 pl-4"
        >
          <span className="flex items-center gap-2 whitespace-nowrap pr-1 text-sm font-semibold text-accent-strong dark:text-accent">
            {busy ? <Spinner className="size-4" /> : <Pencil className="size-4" aria-hidden />}
            {m.tree_edit_on()}
          </span>
          <Button
            variant="ghost"
            className="rounded-full px-3 text-sm"
            disabled={!edit.canUndo || busy}
            onClick={edit.undo}
          >
            <Undo2 className="size-4" aria-hidden />
            {m.person_restore()}
          </Button>
          <Button variant="primary" className="rounded-full text-sm" onClick={edit.finish}>
            {m.tree_edit_finish()}
          </Button>
        </section>

        <div role="status" className="contents">
          {notice && (
            <p
              key={notice.id}
              className={cn(
                'pointer-events-auto w-fit max-w-full animate-pop-in text-balance rounded-[16px] border border-line bg-surface px-4 py-2 text-center text-sm leading-relaxed shadow-float',
                notice.tone === 'error' ? 'text-danger' : 'text-ink',
              )}
            >
              {notice.text}
            </p>
          )}
          {!notice && !hint && tooFar && (
            <p className="w-fit rounded-[16px] border border-line bg-surface px-4 py-2 text-center text-sm text-muted shadow-float">
              {m.tree_edit_zoom()}
            </p>
          )}
        </div>

        {hint && !notice && !edit.step && (
          <div className="pointer-events-auto flex w-full max-w-[30rem] animate-pop-in items-center gap-3 rounded-[18px] border border-line bg-surface py-2 pl-4 pr-2 shadow-float">
            <p className="min-w-0 flex-1 text-sm leading-relaxed text-ink">
              {touch ? m.tree_edit_hint_touch() : m.tree_edit_hint_mouse()}
            </p>
            <Button variant="outline" className="shrink-0 text-sm" onClick={dismissHint}>
              {m.tree_edit_hint_ok()}
            </Button>
          </div>
        )}
      </div>
    </>
  );
}

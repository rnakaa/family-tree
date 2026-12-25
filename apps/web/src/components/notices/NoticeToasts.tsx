import { X } from 'lucide-react';
import { UpdateNotice } from '@/components/shell/UpdateNotice';
import { Button } from '@/components/ui/button';
import * as m from '@/paraglide/messages.js';
import { viewOf } from './kinds';
import { useNotices } from './NoticeProvider';

/** 一度に出す知らせの数（ほかは「ほかにN件」にまとめる）。 */
const SHOWN = 3;

/** 画面の上に出る小さな知らせ（#31）。押すと、その場所へ行く。 */
export function NoticeToasts() {
  const { toasts, dismiss, go, answer } = useNotices();
  const shown = toasts.slice(-SHOWN);
  return (
    <div className="pointer-events-none fixed inset-x-0 top-[max(0.75rem,env(safe-area-inset-top))] z-[65] flex flex-col items-center gap-2 px-3 md:top-20">
      {/* ダイアログを開くと、ほかの部分は読み上げから外れる。先に置いてある aria-live の中だけは残る。 */}
      <div aria-live="polite" className="contents">
        <UpdateNotice />
      </div>
      {shown.map((notice) => {
        const view = viewOf(notice);
        const target = view.target(notice);
        const detail = view.detail?.(notice);
        return (
          <div
            key={notice.id}
            role={notice.kind === 'invite' || view.answer ? 'alert' : 'status'}
            data-testid={view.testId}
            data-notice={notice.kind}
            className="glass pointer-events-auto flex w-full max-w-md animate-rise-in items-center gap-3 rounded-[20px] p-3"
          >
            {view.icon(notice)}
            <div className="min-w-0 flex-1">
              {view.caption && <p className="text-xs text-muted">{view.caption(notice)}</p>}
              <p className="text-sm leading-snug text-ink">{view.text(notice)}</p>
              {detail && <p className="text-xs text-accent">{detail}</p>}
            </div>
            {target && (
              <Button
                size="sm"
                variant={notice.kind === 'invite' ? 'primary' : 'quiet'}
                onClick={() => void go(notice, target)}
              >
                {view.action()}
              </Button>
            )}
            {view.answer ? (
              // 対決の申し込み（#41）：その場で受ける・ことわる。
              <div className="flex shrink-0 gap-1">
                <Button
                  size="sm"
                  variant="quiet"
                  data-testid="notice-decline"
                  onClick={() => answer(notice, false)}
                >
                  {view.answer.no()}
                </Button>
                <Button
                  size="sm"
                  variant="primary"
                  data-testid="notice-accept"
                  onClick={() => answer(notice, true)}
                >
                  {view.answer.yes()}
                </Button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => dismiss(notice.id)}
                aria-label={view.dismiss?.() ?? m.close()}
                className="grid size-8 shrink-0 place-items-center rounded-full text-muted hover:bg-sunken/70 hover:text-ink"
              >
                <X className="size-4" aria-hidden />
              </button>
            )}
          </div>
        );
      })}
      {toasts.length > SHOWN && (
        <p className="glass pointer-events-auto rounded-full px-4 py-1.5 text-xs text-ink">
          {m.notice_more({ count: toasts.length - SHOWN })}
        </p>
      )}
    </div>
  );
}

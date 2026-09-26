import * as Popover from '@radix-ui/react-popover';
import { Bell } from 'lucide-react';
import { relativeTime } from '@/lib/display';
import { cn } from '@/lib/utils';
import * as m from '@/paraglide/messages.js';
import { getLocale } from '@/paraglide/runtime.js';
import { viewOf } from './kinds';
import { useNotices } from './NoticeProvider';

/**
 * 受信箱（#31）：読んでいない知らせの数と、あとから見られる知らせの一覧。
 * 押すとその場所へ行き、読んだことになる。
 */
export function NoticeBell({
  className,
  iconClassName = 'size-[18px]',
  label,
  testId = 'notice-bell',
}: {
  className?: string;
  iconClassName?: string;
  /** 絵のとなりに「お知らせ」と書く。 */
  label?: boolean;
  testId?: string;
}) {
  const { inbox, go, markRead } = useNotices();
  const unread = inbox?.unread ?? 0;
  const notices = inbox?.notices ?? [];
  return (
    <Popover.Root>
      <Popover.Trigger asChild>
        <button
          type="button"
          aria-label={unread > 0 ? m.notice_inbox_unread({ count: unread }) : m.notice_inbox()}
          data-testid={testId}
          data-unread={unread}
          className={cn('relative', className)}
        >
          <Bell className={iconClassName} aria-hidden />
          {label && <span>{m.notice_inbox()}</span>}
          {unread > 0 && (
            <span className="absolute -right-0.5 -top-0.5 grid min-w-4 place-items-center rounded-full bg-danger px-1 text-[0.625rem] font-bold leading-4 text-white">
              {unread > 9 ? '9+' : unread}
            </span>
          )}
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          align="end"
          sideOffset={8}
          collisionPadding={12}
          className="glass z-[70] w-[min(22rem,calc(100vw-1.5rem))] animate-rise-in rounded-[18px] p-2 shadow-float"
          data-testid="notice-inbox"
        >
          <div className="flex items-center justify-between px-2 pb-1.5 pt-1">
            <p className="text-sm font-medium text-ink">{m.notice_inbox()}</p>
            {unread > 0 && (
              <button
                type="button"
                onClick={() => markRead({ all: true })}
                className="rounded-full px-2 py-1 text-xs text-accent hover:bg-accent-soft"
                data-testid="notice-read-all"
              >
                {m.notice_read_all()}
              </button>
            )}
          </div>
          {notices.length === 0 ? (
            <p className="px-2 py-6 text-center text-sm text-muted">{m.notice_empty()}</p>
          ) : (
            <ul className="flex max-h-[60dvh] flex-col gap-0.5 overflow-y-auto">
              {notices.map((notice) => {
                const view = viewOf(notice);
                const target = view.target(notice);
                return (
                  <li key={notice.id}>
                    <Popover.Close asChild>
                      <button
                        type="button"
                        onClick={() => (target ? void go(notice, target) : undefined)}
                        data-testid="notice-item"
                        data-kind={notice.kind}
                        data-read={notice.readAt ? 'true' : 'false'}
                        className="flex w-full items-center gap-2.5 rounded-[12px] px-2 py-2 text-left transition-colors hover:bg-sunken/70"
                      >
                        <span className="scale-90">{view.icon(notice)}</span>
                        <span className="min-w-0 flex-1">
                          {view.caption && (
                            <span className="block text-[0.6875rem] text-muted">
                              {view.caption(notice)}
                            </span>
                          )}
                          <span className="block text-sm leading-snug text-ink">
                            {view.text(notice)}
                          </span>
                          <span className="block text-[0.6875rem] text-subtle">
                            {relativeTime(notice.createdAt, getLocale())}
                          </span>
                        </span>
                        {!notice.readAt && (
                          <span className="size-2 shrink-0 rounded-full bg-accent" aria-hidden />
                        )}
                      </button>
                    </Popover.Close>
                  </li>
                );
              })}
            </ul>
          )}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

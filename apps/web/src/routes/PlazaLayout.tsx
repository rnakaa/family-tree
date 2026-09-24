import { avatarColor, type GameId } from '@family-tree/plaza';
import { Outlet, useNavigate } from '@tanstack/react-router';
import { Gift, Mail, X } from 'lucide-react';
import { PlazaProvider, usePlaza } from '@/components/plaza/PlazaProvider';
import { Button } from '@/components/ui/button';
import * as m from '@/paraglide/messages.js';

export const gameName: Record<GameId, () => string> = {
  checkers: m.game_checkers,
  chess: m.game_chess,
  trolley: m.game_trolley,
};

/** 招待の知らせ（どの画面にいても、上に出る）。 */
function Invitations() {
  const { invitations, dismissInvitation, online, cover, room, giftNotices, dismissGiftNotice } =
    usePlaza();
  const navigate = useNavigate();
  const visible = invitations.filter((entry) => entry.room.id !== room?.id);
  if (visible.length === 0 && giftNotices.length === 0) return null;
  return (
    <div className="pointer-events-none fixed inset-x-0 top-[max(0.75rem,env(safe-area-inset-top))] z-[65] flex flex-col items-center gap-2 px-3 md:top-20">
      {giftNotices.map((notice) => (
        <div
          key={notice.key}
          role="status"
          data-testid="gift-notice"
          className="glass pointer-events-auto flex w-full max-w-md animate-rise-in items-center gap-3 rounded-[20px] p-3 pl-4"
        >
          <span
            className="grid size-9 shrink-0 place-items-center rounded-full bg-accent-soft text-accent"
            aria-hidden
          >
            <Gift className="size-4" />
          </span>
          <p className="min-w-0 flex-1 text-sm leading-snug text-ink">
            {m.gift_arrived({ name: notice.from.name })}
          </p>
          <button
            type="button"
            onClick={() => dismissGiftNotice(notice.key)}
            aria-label={m.close()}
            className="grid size-8 shrink-0 place-items-center rounded-full text-muted hover:bg-sunken/70 hover:text-ink"
          >
            <X className="size-4" aria-hidden />
          </button>
        </div>
      ))}
      {visible.map((invitation) => {
        const from = online.find((user) => user.id === invitation.from.id);
        return (
          <div
            key={invitation.key}
            role="alert"
            data-testid="invitation"
            className="glass pointer-events-auto flex w-full max-w-md animate-rise-in items-center gap-3 rounded-[20px] p-3 pl-4"
          >
            <span
              className="grid size-9 shrink-0 place-items-center rounded-full text-white"
              style={{ background: from ? avatarColor(from.avatar) : 'var(--color-accent)' }}
              aria-hidden
            >
              <Mail className="size-4" />
            </span>
            <p className="min-w-0 flex-1 text-sm leading-snug text-ink">
              {m.invite_received({
                name: invitation.from.name,
                game: gameName[invitation.room.game](),
              })}
            </p>
            <Button
              size="sm"
              variant="primary"
              onClick={async () => {
                dismissInvitation(invitation.key);
                await cover();
                await navigate({
                  to: '/plaza/$game/$roomId',
                  params: { game: invitation.room.game, roomId: invitation.room.id },
                });
              }}
            >
              {m.invite_go()}
            </Button>
            <button
              type="button"
              onClick={() => dismissInvitation(invitation.key)}
              aria-label={m.invite_later()}
              className="grid size-8 shrink-0 place-items-center rounded-full text-muted hover:bg-sunken/70 hover:text-ink"
            >
              <X className="size-4" aria-hidden />
            </button>
          </div>
        );
      })}
    </div>
  );
}

/** ひろば・アバター作り・部屋の共通の枠。接続はここで1本だけ持つ。 */
export function PlazaLayout() {
  return (
    <PlazaProvider>
      <Outlet />
      <Invitations />
    </PlazaProvider>
  );
}

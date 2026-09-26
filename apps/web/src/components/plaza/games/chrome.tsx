import type { GameReward } from '@family-tree/plaza';
import { type AvatarConfig, avatarColor } from '@family-tree/plaza';
import { Flag, Handshake, RotateCcw, Undo2 } from 'lucide-react';
import type { ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { useConfirm } from '@/components/ui/confirm';
import { cn } from '@/lib/utils';
import * as m from '@/paraglide/messages.js';
import { RewardLine } from './Reward';

/**
 * 盤で遊ぶゲーム（チェッカー・チェス）に共通の画面まわり：
 * 上の2人の名前、下の「だれの番か・引き分け・投了」、終わったときの勝ち負け。
 */

export type Side = 'black' | 'white';

export interface Seat {
  color: Side;
  name: string;
  avatar: AvatarConfig | undefined;
  self: boolean;
  /** いまこの人の番。 */
  active: boolean;
  /** 色の呼び名（「黒」「白」）。 */
  label: string;
}

const reasonText: Record<string, () => string> = {
  'no-moves': m.game_reason_no_moves,
  resign: m.game_reason_resign,
  left: m.game_reason_left,
  agreed: m.game_reason_agreed,
  'no-progress': m.game_reason_no_progress,
  checkmate: m.game_reason_checkmate,
  stalemate: m.game_reason_stalemate,
  repetition: m.game_reason_repetition,
  insufficient: m.game_reason_insufficient,
  'fifty-moves': m.game_reason_fifty_moves,
};

export function PlayersBar({ seats }: { seats: Seat[] }) {
  return (
    <div className="pointer-events-none absolute inset-x-0 top-[calc(max(0.75rem,env(safe-area-inset-top))+3.25rem)] z-10 flex justify-center px-3 md:top-[5.25rem]">
      <div className="glass flex items-center gap-1 rounded-full p-1 text-sm text-ink">
        {seats.map((seat) => (
          <span
            key={seat.color}
            data-testid={`player-${seat.color}`}
            className={cn(
              'flex items-center gap-2 rounded-full py-1.5 pl-1.5 pr-3 transition-colors',
              seat.active && 'bg-accent-soft',
            )}
          >
            <span
              className={cn(
                'grid size-6 place-items-center rounded-full ring-2',
                seat.color === 'black'
                  ? 'bg-[#2e2a35] ring-[#2e2a35]'
                  : 'bg-[#fbf6ec] ring-[#d9d0c0]',
              )}
              aria-hidden
            >
              <span
                className="size-2.5 rounded-full"
                style={{ background: seat.avatar ? avatarColor(seat.avatar) : 'transparent' }}
              />
            </span>
            <span className="max-w-[7rem] truncate">{seat.name}</span>
            <span className="text-xs text-subtle">{seat.self ? m.plaza_you() : seat.label}</span>
          </span>
        ))}
      </div>
    </div>
  );
}

/** 下：だれの番か、引き分けの申し出、投了。 */
export function ControlBar({
  turnText,
  hint,
  myTurn,
  player,
  drawOffer,
  offerer,
  send,
}: {
  turnText: string;
  hint?: ReactNode;
  myTurn: boolean;
  /** 遊んでいる人（観戦ではない）。 */
  player: boolean;
  /** 引き分けの申し出：自分が出した・相手から来た・なし。 */
  drawOffer: 'mine' | 'theirs' | null;
  offerer: string;
  send: (action: Record<string, unknown>) => void;
}) {
  const [confirm, confirmDialog] = useConfirm();
  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-[calc(6rem+env(safe-area-inset-bottom))] z-10 flex flex-col items-center gap-2 px-3 md:bottom-5">
      {drawOffer === 'theirs' && player && (
        <div
          role="alertdialog"
          data-testid="draw-offer"
          className="glass pointer-events-auto flex animate-rise-in items-center gap-2 rounded-[18px] p-2 pl-4 text-sm text-ink"
        >
          <span>{m.game_draw_request({ name: offerer })}</span>
          <Button size="sm" variant="quiet" onClick={() => send({ type: 'decline-draw' })}>
            {m.game_decline()}
          </Button>
          <Button size="sm" variant="primary" onClick={() => send({ type: 'accept-draw' })}>
            {m.game_accept()}
          </Button>
        </div>
      )}
      <div className="glass pointer-events-auto flex items-center gap-1 rounded-full p-1 pl-4 text-sm text-ink">
        <span
          data-testid="turn"
          className={cn('whitespace-nowrap pr-2', myTurn && 'font-medium text-accent')}
        >
          {turnText}
          {hint && <span className="ml-2 text-xs font-normal text-muted">{hint}</span>}
        </span>
        {player && (
          <>
            <Button
              size="sm"
              variant="quiet"
              disabled={drawOffer !== null}
              onClick={() => send({ type: 'offer-draw' })}
              aria-label={m.game_offer_draw()}
            >
              <Handshake className="size-4" aria-hidden />
              <span className="hidden sm:inline">
                {drawOffer === 'mine' ? m.game_draw_offered() : m.game_offer_draw()}
              </span>
            </Button>
            <Button
              size="sm"
              variant="quiet"
              data-testid="resign"
              onClick={async () => {
                if (
                  await confirm({
                    title: m.game_resign_confirm(),
                    confirmLabel: m.game_resign(),
                    danger: true,
                  })
                ) {
                  send({ type: 'resign' });
                }
              }}
            >
              <Flag className="size-4" aria-hidden />
              <span className="hidden sm:inline">{m.game_resign()}</span>
            </Button>
          </>
        )}
      </div>
      {confirmDialog}
    </div>
  );
}

/** 勝ち負け。ホストは「もう一回」「待合へ戻る」を選べる。 */
export function ResultCard({
  winner,
  me,
  winnerName,
  reason,
  isHost,
  send,
  reward,
}: {
  winner: Side | null;
  me: Side | null;
  winnerName: string;
  reason: string | null;
  isHost: boolean;
  send: (action: Record<string, unknown>) => void;
  /** 自分に届いた報酬（#27）。観ている人には出さない。 */
  reward?: GameReward;
}) {
  const title =
    winner === null
      ? m.game_draw()
      : winner === me
        ? m.game_you_win()
        : me
          ? m.game_you_lose()
          : m.game_winner({ name: winnerName });
  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-[calc(6rem+env(safe-area-inset-bottom))] z-10 flex justify-center px-4 md:bottom-8">
      <div
        role="status"
        data-testid="game-result"
        className="glass pointer-events-auto w-full max-w-sm animate-rise-in rounded-[24px] p-5 text-center"
      >
        <p className="serif text-2xl text-ink">{title}</p>
        {reason && reasonText[reason] && (
          <p className="mt-1 text-sm text-muted">{reasonText[reason]()}</p>
        )}
        {me && (
          <div className="mt-3 flex justify-center">
            <RewardLine reward={reward} />
          </div>
        )}
        {isHost ? (
          <div className="mt-4 flex justify-center gap-2">
            <Button variant="quiet" onClick={() => send({ type: 'lobby' })}>
              <Undo2 className="size-4" aria-hidden />
              {m.game_to_lobby()}
            </Button>
            <Button
              variant="primary"
              onClick={() => send({ type: 'rematch' })}
              data-testid="rematch"
            >
              <RotateCcw className="size-4" aria-hidden />
              {m.game_rematch()}
            </Button>
          </div>
        ) : (
          <p className="mt-3 text-sm text-subtle">{m.game_waiting_host()}</p>
        )}
      </div>
    </div>
  );
}

/** 盤のマスの上に重ねる、押せるボタン。位置は SquareProjector が毎回置き直す。 */
export function SquareButton({
  square,
  register,
  label,
  pressed,
  enabled,
  selectable,
  onPress,
  data,
}: {
  square: number;
  register: (square: number, element: HTMLElement | null) => void;
  label: string;
  pressed: boolean;
  enabled: boolean;
  selectable: boolean;
  onPress: () => void;
  data?: Record<`data-${string}`, string>;
}) {
  return (
    <button
      ref={(element) => register(square, element)}
      type="button"
      data-testid={`sq-${square}`}
      {...data}
      aria-label={label}
      aria-pressed={pressed}
      disabled={!enabled}
      onClick={onPress}
      className={cn(
        'absolute left-0 top-0 rounded-[6px] outline-none transition-[box-shadow] focus-visible:shadow-[inset_0_0_0_3px_var(--color-accent)]',
        selectable && 'cursor-pointer hover:shadow-[inset_0_0_0_2px_rgb(255_255_255/0.7)]',
      )}
    />
  );
}

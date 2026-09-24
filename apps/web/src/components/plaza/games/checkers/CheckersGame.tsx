import { avatarColor, checkers, type Emote } from '@family-tree/plaza';
import { Canvas } from '@react-three/fiber';
import { Flag, Handshake, RotateCcw, Undo2 } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { useConfirm } from '@/components/ui/confirm';
import { cn } from '@/lib/utils';
import * as m from '@/paraglide/messages.js';
import type { EmoteSignal } from '../../avatar/Avatar';
import { DustProvider } from '../../avatar/Dust';
import { detectQuality } from '../../quality';
import type { GameViewProps } from '../registry';
import { advance, type DisplayModel, fromState } from './pieces';
import {
  Board,
  CameraFit,
  MarkLayer,
  type Marks,
  PieceMesh,
  Players,
  SquareProjector,
  useAssets,
} from './scene';

type Color = checkers.Color;

const colorName: Record<Color, () => string> = {
  black: m.checkers_black,
  white: m.checkers_white,
};

const reasonText: Record<checkers.EndReason, () => string> = {
  'no-moves': m.game_reason_no_moves,
  resign: m.game_reason_resign,
  left: m.game_reason_left,
  agreed: m.game_reason_agreed,
  'no-progress': m.game_reason_no_progress,
};

/** マスの呼び名（黒から見て左下が a1）。 */
function squareName(index: number): string {
  return `${'abcdefgh'[checkers.colOf(index)]}${8 - checkers.rowOf(index)}`;
}

function startsWith(path: number[], prefix: number[]): boolean {
  return prefix.every((value, index) => path[index] === value);
}

function unique(values: number[]): number[] {
  return [...new Set(values)];
}

function isState(value: unknown): value is checkers.CheckersState {
  return !!value && typeof value === 'object' && 'board' in value && 'turn' in value;
}

/** 盤の3D（コマ・目印・2人）。 */
function Scene({
  model,
  marks,
  lifted,
  side,
  players,
  buttons,
}: {
  model: DisplayModel;
  marks: Marks;
  lifted: { id: number; square: number } | null;
  side: 1 | -1;
  players: Parameters<typeof Players>[0]['players'];
  buttons: React.RefObject<Map<number, HTMLElement>>;
}) {
  const assets = useAssets();
  const version = useRef(0);
  return (
    <>
      <hemisphereLight args={['#fff7ee', '#d8cdb8', 1.15]} />
      <directionalLight position={[4, 10, 6 * side]} intensity={1.35} />
      <CameraFit side={side} version={version} />
      <Board />
      <MarkLayer marks={marks} />
      {model.pieces.map((piece) => (
        <PieceMesh
          key={piece.id}
          piece={piece}
          assets={assets}
          lifted={lifted?.id === piece.id ? lifted.square : null}
        />
      ))}
      <DustProvider>
        <Players players={players} />
      </DustProvider>
      <SquareProjector buttons={buttons} version={version} />
    </>
  );
}

/**
 * チェッカーの対局（rnakaa/family-tree#6）。盤は3Dで、少し斜めから見下ろす。
 * マスの上には押せるボタンを重ねてあり、キーボードや読み上げでも指せる。
 */
export function CheckersGame({ room, state: raw, selfId, send }: GameViewProps) {
  const state = isState(raw) ? raw : null;
  const [quality] = useState(detectQuality);
  const [model, setModel] = useState<DisplayModel | null>(() => (state ? fromState(state) : null));
  const [partial, setPartial] = useState<number[]>([]);
  const buttons = useRef(new Map<number, HTMLElement>());
  const [confirm, confirmDialog] = useConfirm();
  const signals = useRef(new Map<Color, EmoteSignal>());

  // 届いた状態を、動きのある見た目へ進める。
  const ply = state?.ply ?? -1;
  const board = state?.board ?? '';
  // biome-ignore lint/correctness/useExhaustiveDependencies: 手（ply）と盤が変わったときだけ
  useEffect(() => {
    if (!state) return;
    setModel((current) =>
      current ? advance(current, state, performance.now()) : fromState(state),
    );
    setPartial([]);
  }, [ply, board]);

  const me = state ? checkers.colorOf(state, selfId) : null;
  const side: 1 | -1 = me === 'white' ? -1 : 1;
  const playing = state?.status === 'playing';
  const myTurn = !!state && playing && state.turn === me;
  const moves = useMemo(
    () => (state && myTurn ? checkers.legalMoves(checkers.decode(state.board), state.turn) : []),
    [state, myTurn],
  );
  const candidates = moves.filter((move) => startsWith(move.path, partial));
  const movable = unique(moves.map((move) => move.path[0]!));
  const targets =
    partial.length > 0
      ? unique(
          candidates
            .map((move) => move.path[partial.length])
            .filter((square): square is number => square !== undefined),
        )
      : [];
  const mustCapture = moves.some((move) => move.captures.length > 0);

  // 身ぶり：取ったら跳ねる、王になったら回る、勝ったら踊る。
  const react = (color: Color, e: Emote) =>
    signals.current.set(color, { e, at: performance.now() });
  const lastKey = state?.last ? `${state.ply}` : '';
  // biome-ignore lint/correctness/useExhaustiveDependencies: 新しい手が来たときだけ
  useEffect(() => {
    const last = state?.last;
    if (!last) return;
    if (last.crowned) react(last.color, 'spin');
    else if (last.captures.length > 0) react(last.color, 'jump');
  }, [lastKey]);
  const status = state?.status;
  // biome-ignore lint/correctness/useExhaustiveDependencies: 終わったときだけ
  useEffect(() => {
    if (!state || status !== 'over') return;
    const timer = setTimeout(() => {
      if (state.winner) {
        react(state.winner, 'dance');
        react(checkers.opponent(state.winner), 'nod');
      } else {
        react('black', 'wave');
        react('white', 'wave');
      }
    }, 700);
    return () => clearTimeout(timer);
  }, [status]);

  if (!state || !model) return null;

  const nameOf = (color: Color) =>
    room.members.find((member) => member.id === state[color])?.name ?? '?';
  const avatarOf = (color: Color) =>
    room.members.find((member) => member.id === state[color])?.avatar;
  const players = (['black', 'white'] as const).flatMap((color) => {
    const avatar = avatarOf(color);
    return avatar ? [{ color, avatar, signal: () => signals.current.get(color) }] : [];
  });
  const isHost = room.host === selfId;

  const selectedPiece =
    partial.length > 0 ? model.pieces.find((piece) => piece.square === partial[0]) : undefined;
  const lifted = selectedPiece
    ? { id: selectedPiece.id, square: partial[partial.length - 1]! }
    : null;
  const victims =
    partial.length > 0
      ? unique(
          candidates.flatMap((move) => move.captures.slice(partial.length - 1, partial.length)),
        )
      : [];
  const marks: Marks = {
    movable: partial.length === 0 ? movable : [],
    targets,
    victims,
    last: state.last ? [state.last.path[0]!, state.last.path[state.last.path.length - 1]!] : [],
  };

  const choose = (square: number) => {
    if (!myTurn) return;
    if (partial.length > 0 && targets.includes(square)) {
      const next = [...partial, square];
      const rest = candidates.filter((move) => startsWith(move.path, next));
      // 続きが1通りしかないなら、最後まで跳ぶ。
      if (rest.length === 1) {
        send({ type: 'move', path: rest[0]!.path });
        setPartial([]);
      } else {
        setPartial(next);
      }
      return;
    }
    if (partial.length > 1) return;
    if (partial[0] === square) setPartial([]);
    else if (movable.includes(square)) setPartial([square]);
    else setPartial([]);
  };

  const pieces = checkers.decode(state.board);
  const pieceLabel = (square: number) => {
    const piece = pieces[square];
    if (!piece) return m.checkers_empty();
    if (piece.color === 'black')
      return piece.king ? m.checkers_king_black() : m.checkers_piece_black();
    return piece.king ? m.checkers_king_white() : m.checkers_piece_white();
  };
  const darkSquares = Array.from({ length: 64 }, (_, index) => index).filter(checkers.isDark);

  const turnText = !playing
    ? ''
    : myTurn
      ? m.game_your_turn()
      : me
        ? m.game_their_turn({ name: nameOf(state.turn) })
        : m.game_watching_turn({ name: nameOf(state.turn) });

  return (
    <div
      className="absolute inset-0"
      data-testid="checkers"
      data-turn={state.turn}
      data-status={state.status}
    >
      <Canvas
        flat
        dpr={quality.dpr}
        gl={{ antialias: quality.quality !== 'low', alpha: true }}
        camera={{ fov: 38, near: 0.1, far: 120, position: [0, 12, 9] }}
        className="plaza-canvas"
      >
        <Scene
          model={model}
          marks={marks}
          lifted={lifted}
          side={side}
          players={players}
          buttons={buttons}
        />
      </Canvas>

      {/* マスの上に重ねた、押せるボタン */}
      <fieldset
        className="absolute inset-0 m-0 min-w-0 overflow-hidden border-0 p-0"
        aria-label={m.game_checkers()}
      >
        {darkSquares.map((square) => {
          const selectable =
            myTurn &&
            (partial.length === 0
              ? movable.includes(square)
              : targets.includes(square) || partial[0] === square);
          return (
            <button
              key={square}
              ref={(element) => {
                if (element) buttons.current.set(square, element);
                else buttons.current.delete(square);
              }}
              type="button"
              data-testid={`sq-${square}`}
              data-piece={state.board.charAt(square)}
              aria-label={`${squareName(square)} ${pieceLabel(square)}`}
              aria-pressed={partial[0] === square}
              disabled={!myTurn}
              onClick={() => choose(square)}
              className={cn(
                'absolute left-0 top-0 rounded-[6px] outline-none transition-[box-shadow] focus-visible:shadow-[inset_0_0_0_3px_var(--color-accent)]',
                selectable && 'cursor-pointer hover:shadow-[inset_0_0_0_2px_rgb(255_255_255/0.7)]',
              )}
            />
          );
        })}
      </fieldset>

      {/* 上：2人の名前と、どちらの番か */}
      <div className="pointer-events-none absolute inset-x-0 top-[calc(max(0.75rem,env(safe-area-inset-top))+3.25rem)] z-10 flex justify-center px-3 md:top-[5.25rem]">
        <div className="glass flex items-center gap-1 rounded-full p-1 text-sm text-ink">
          {(['black', 'white'] as const).map((color) => {
            const avatar = avatarOf(color);
            const active = playing && state.turn === color;
            return (
              <span
                key={color}
                data-testid={`player-${color}`}
                className={cn(
                  'flex items-center gap-2 rounded-full py-1.5 pl-1.5 pr-3 transition-colors',
                  active && 'bg-accent-soft',
                )}
              >
                <span
                  className={cn(
                    'grid size-6 place-items-center rounded-full ring-2',
                    color === 'black'
                      ? 'bg-[#2e2a35] ring-[#2e2a35]'
                      : 'bg-[#fbf6ec] ring-[#d9d0c0]',
                  )}
                  aria-hidden
                >
                  <span
                    className="size-2.5 rounded-full"
                    style={{ background: avatar ? avatarColor(avatar) : 'transparent' }}
                  />
                </span>
                <span className="max-w-[7rem] truncate">{nameOf(color)}</span>
                <span className="text-xs text-subtle">
                  {state[color] === selfId ? m.plaza_you() : colorName[color]()}
                </span>
              </span>
            );
          })}
        </div>
      </div>

      {/* 下：番と操作 */}
      {playing && (
        <div className="pointer-events-none absolute inset-x-0 bottom-[calc(6rem+env(safe-area-inset-bottom))] z-10 flex flex-col items-center gap-2 px-3 md:bottom-5">
          {state.drawOffer && state.drawOffer !== me && me && (
            <div
              role="alertdialog"
              data-testid="draw-offer"
              className="glass pointer-events-auto flex animate-rise-in items-center gap-2 rounded-[18px] p-2 pl-4 text-sm text-ink"
            >
              <span>{m.game_draw_request({ name: nameOf(state.drawOffer) })}</span>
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
              {myTurn && mustCapture && (
                <span className="ml-2 text-xs text-muted">{m.checkers_must_capture()}</span>
              )}
            </span>
            {me && (
              <>
                <Button
                  size="sm"
                  variant="quiet"
                  disabled={!!state.drawOffer}
                  onClick={() => send({ type: 'offer-draw' })}
                  aria-label={m.game_offer_draw()}
                >
                  <Handshake className="size-4" aria-hidden />
                  <span className="hidden sm:inline">
                    {state.drawOffer === me ? m.game_draw_offered() : m.game_offer_draw()}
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
        </div>
      )}

      {/* 勝ち負け */}
      {!playing && (
        <div className="pointer-events-none absolute inset-x-0 bottom-[calc(6rem+env(safe-area-inset-bottom))] z-10 flex justify-center px-4 md:bottom-8">
          <div
            role="status"
            data-testid="game-result"
            className="glass pointer-events-auto w-full max-w-sm animate-rise-in rounded-[24px] p-5 text-center"
          >
            <p className="serif text-2xl text-ink">
              {state.winner === null
                ? m.game_draw()
                : state.winner === me
                  ? m.game_you_win()
                  : me
                    ? m.game_you_lose()
                    : m.game_winner({ name: nameOf(state.winner) })}
            </p>
            {state.reason && (
              <p className="mt-1 text-sm text-muted">{reasonText[state.reason]()}</p>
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
      )}
      {confirmDialog}
    </div>
  );
}

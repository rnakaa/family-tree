import type { GameReward } from '@family-tree/plaza';
import { chess, type Emote } from '@family-tree/plaza';
import { Canvas } from '@react-three/fiber';
import { X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import * as m from '@/paraglide/messages.js';
import type { EmoteSignal } from '../../avatar/Avatar';
import { DustProvider } from '../../avatar/Dust';
import { frameloopOf, Rest } from '../../look/Rest';
import { RoomLight } from '../../look/RoomLight';
import { detectQuality } from '../../quality';
import { BoardPlayers, CameraFit, MarkLayer, type Marks, SquareProjector } from '../board3d';
import { ControlBar, PlayersBar, ResultCard, SquareButton } from '../chrome';
import type { GameViewProps } from '../registry';
import { advance, type DisplayModel, fromState } from './pieces';
import { Board, ChessPieceMesh, Coordinates, useChessAssets } from './scene';

type Color = chess.Color;

const colorName: Record<Color, () => string> = {
  white: m.chess_white,
  black: m.chess_black,
};

const pieceName: Record<chess.PieceType, () => string> = {
  p: m.chess_pawn,
  n: m.chess_knight,
  b: m.chess_bishop,
  r: m.chess_rook,
  q: m.chess_queen,
  k: m.chess_king,
};

const symbols: Record<Color, Record<chess.Promotion, string>> = {
  white: { q: '♕', r: '♖', b: '♗', n: '♘' },
  black: { q: '♛', r: '♜', b: '♝', n: '♞' },
};

/** 背の高い駒の形がわかるよう、チェッカーより低い角度から見る。 */
const CHESS_PITCH = { wide: 40, tall: 54 };

function isState(value: unknown): value is chess.ChessState {
  return !!value && typeof value === 'object' && 'fen' in value && 'history' in value;
}

function Scene({
  model,
  marks,
  lifted,
  trembling,
  side,
  players,
  buttons,
}: {
  model: DisplayModel;
  marks: Marks;
  lifted: number | null;
  trembling: Color | null;
  side: 1 | -1;
  players: Parameters<typeof BoardPlayers>[0]['players'];
  buttons: React.RefObject<Map<number, HTMLElement>>;
}) {
  const assets = useChessAssets();
  const version = useRef(0);
  return (
    <>
      <RoomLight from={[-7, 11, 4 * side]} />
      <CameraFit side={side} version={version} pitch={CHESS_PITCH} />
      <Board />
      <Coordinates side={side} />
      <MarkLayer marks={marks} />
      {model.pieces.map((piece) => (
        <ChessPieceMesh
          key={piece.id}
          piece={piece}
          assets={assets}
          lifted={lifted === piece.id}
          trembling={piece.type === 'k' && piece.color === trembling && piece.square !== null}
          // ナイトは斜めを向かせて、馬の横顔が見えるようにする。
          facing={piece.color === 'white' ? (Math.PI * 3) / 4 : -Math.PI / 4}
        />
      ))}
      <DustProvider>
        <BoardPlayers players={players} />
      </DustProvider>
      <SquareProjector buttons={buttons} version={version} />
    </>
  );
}

/**
 * チェスの対局（rnakaa/family-tree#7）。判定はサーバー（chess.js）、画面は同じ chess.js で
 * 行けるマスを光らせる。マスの上には押せるボタンを重ねてあり、キーボードでも指せる。
 */
export function ChessGame({ room, state: raw, selfId, send }: GameViewProps) {
  const state = isState(raw) ? raw : null;
  const [quality] = useState(detectQuality);
  const [model, setModel] = useState<DisplayModel | null>(() => (state ? fromState(state) : null));
  const [selected, setSelected] = useState<number | null>(null);
  const [promotion, setPromotion] = useState<{ from: number; to: number } | null>(null);
  const buttons = useRef(new Map<number, HTMLElement>());
  const register = (square: number, element: HTMLElement | null) => {
    if (element) buttons.current.set(square, element);
    else buttons.current.delete(square);
  };
  const signals = useRef(new Map<Color, EmoteSignal>());

  const ply = state?.ply ?? -1;
  const fen = state?.fen ?? '';
  // biome-ignore lint/correctness/useExhaustiveDependencies: 手（ply）と盤が変わったときだけ
  useEffect(() => {
    if (!state) return;
    setModel((current) =>
      current ? advance(current, state, performance.now()) : fromState(state),
    );
    setSelected(null);
    setPromotion(null);
  }, [ply, fen]);

  const me = state
    ? state.white === selfId
      ? 'white'
      : state.black === selfId
        ? 'black'
        : null
    : null;
  const side: 1 | -1 = me === 'black' ? -1 : 1;
  const playing = state?.status === 'playing';
  const myTurn = !!state && playing && state.turn === me;
  const movable = useMemo(
    () => (state && myTurn ? chess.movableSquares(state.fen) : []),
    [state, myTurn],
  );
  const targets = useMemo(
    () => (state && selected !== null ? chess.legalTargets(state.fen, selected) : []),
    [state, selected],
  );

  // 身ぶり：取ったら跳ねる、チェックで手を振る、昇格で回る、勝ったら踊る。
  const react = (color: Color, e: Emote) =>
    signals.current.set(color, { e, at: performance.now() });
  // biome-ignore lint/correctness/useExhaustiveDependencies: 新しい手が来たときだけ
  useEffect(() => {
    const last = state?.last;
    if (!last) return;
    if (last.promotion) react(last.color, 'spin');
    else if (last.captured) react(last.color, 'jump');
    else if (state.check) react(last.color, 'wave');
    else if (last.castle) react(last.color, 'nod');
  }, [ply]);
  const status = state?.status;
  // biome-ignore lint/correctness/useExhaustiveDependencies: 終わったときだけ
  useEffect(() => {
    if (!state || status !== 'over') return;
    const timer = setTimeout(() => {
      if (state.winner) {
        react(state.winner, 'dance');
        react(chess.opponent(state.winner), 'nod');
      } else {
        react('white', 'wave');
        react('black', 'wave');
      }
    }, 800);
    return () => clearTimeout(timer);
  }, [status]);

  if (!state || !model) return null;

  const memberOf = (color: Color) => room.members.find((member) => member.id === state[color]);
  const nameOf = (color: Color) => memberOf(color)?.name ?? '?';
  const players = (['white', 'black'] as const).flatMap((color) => {
    const avatar = memberOf(color)?.avatar;
    return avatar
      ? [{ home: color === 'white', avatar, signal: () => signals.current.get(color) }]
      : [];
  });

  const board = chess.boardFromFen(state.fen);
  const kingInCheck = state.check
    ? board.findIndex((piece) => piece?.type === 'k' && piece.color === state.turn)
    : -1;
  const liftedPiece =
    selected !== null ? model.pieces.find((piece) => piece.square === selected) : undefined;
  const marks: Marks = {
    movable: [],
    targets: targets.filter((target) => !target.capture).map((target) => target.to),
    victims: targets.filter((target) => target.capture).map((target) => target.to),
    last: state.last ? [state.last.from, state.last.to] : [],
    danger: kingInCheck >= 0 ? [kingInCheck] : [],
  };

  const choose = (square: number) => {
    if (!myTurn) return;
    const target = targets.find((candidate) => candidate.to === square);
    if (selected !== null && target) {
      if (target.promotion) {
        setPromotion({ from: selected, to: square });
        return;
      }
      send({ type: 'move', from: chess.squareName(selected), to: chess.squareName(square) });
      setSelected(null);
      return;
    }
    if (selected === square) setSelected(null);
    else if (movable.includes(square)) setSelected(square);
    else setSelected(null);
  };

  const label = (square: number) => {
    const piece = board[square];
    const name = chess.squareName(square);
    if (!piece) return name;
    return `${name} ${m.chess_piece({ color: colorName[piece.color](), piece: pieceName[piece.type]() })}`;
  };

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
      data-testid="chess"
      data-turn={state.turn}
      data-status={state.status}
      data-check={state.check}
    >
      <Canvas
        flat
        shadows={quality.quality === 'low' ? false : 'percentage'}
        dpr={quality.dpr}
        frameloop={frameloopOf(quality)}
        gl={{ antialias: quality.quality !== 'low', alpha: true }}
        camera={{ fov: 38, near: 0.1, far: 120, position: [0, 12, 9] }}
        className="plaza-canvas"
      >
        <Rest quality={quality} />
        <Scene
          model={model}
          marks={marks}
          lifted={liftedPiece?.id ?? null}
          trembling={state.check ? state.turn : null}
          side={side}
          players={players}
          buttons={buttons}
        />
      </Canvas>

      <fieldset
        className="absolute inset-0 m-0 min-w-0 overflow-hidden border-0 p-0"
        aria-label={m.game_chess()}
      >
        {board.map((piece, square) => (
          <SquareButton
            // biome-ignore lint/suspicious/noArrayIndexKey: マスの番号そのもの
            key={square}
            square={square}
            register={register}
            label={label(square)}
            pressed={selected === square}
            enabled={myTurn}
            selectable={
              myTurn && (movable.includes(square) || targets.some((target) => target.to === square))
            }
            onPress={() => choose(square)}
            data={{
              'data-piece': piece
                ? piece.color === 'white'
                  ? piece.type.toUpperCase()
                  : piece.type
                : '.',
            }}
          />
        ))}
      </fieldset>

      <PlayersBar
        seats={(['white', 'black'] as const).map((color) => ({
          color,
          name: nameOf(color),
          avatar: memberOf(color)?.avatar,
          self: state[color] === selfId,
          active: playing && state.turn === color,
          label: colorName[color](),
        }))}
      />

      {promotion && (
        <div className="absolute inset-0 z-20 grid place-items-center bg-black/10 px-4">
          <div
            role="dialog"
            aria-label={m.chess_promote_title()}
            data-testid="promotion"
            className="glass w-full max-w-xs animate-rise-in rounded-[24px] p-4 text-center"
          >
            <div className="flex items-center justify-between">
              <p className="serif pl-1 text-lg text-ink">{m.chess_promote_title()}</p>
              <button
                type="button"
                onClick={() => setPromotion(null)}
                aria-label={m.cancel()}
                className="grid size-9 place-items-center rounded-full text-muted hover:bg-sunken/70 hover:text-ink"
              >
                <X className="size-4" aria-hidden />
              </button>
            </div>
            <div className="mt-3 grid grid-cols-4 gap-2">
              {chess.promotions.map((choice) => (
                <button
                  key={choice}
                  type="button"
                  onClick={() => {
                    send({
                      type: 'move',
                      from: chess.squareName(promotion.from),
                      to: chess.squareName(promotion.to),
                      promotion: choice,
                    });
                    setPromotion(null);
                    setSelected(null);
                  }}
                  className="flex flex-col items-center gap-1 rounded-[14px] bg-sunken/60 py-2 text-ink transition-colors hover:bg-accent-soft"
                >
                  <span className="text-3xl leading-none" aria-hidden>
                    {symbols[me ?? 'white'][choice]}
                  </span>
                  <span className="text-xs">{pieceName[choice]()}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {playing ? (
        <ControlBar
          turnText={turnText}
          hint={
            state.check ? (
              <span className="font-medium text-danger">{m.chess_check()}</span>
            ) : state.last ? (
              `${m.chess_moves({ count: state.ply })} · ${state.last.san}`
            ) : undefined
          }
          myTurn={myTurn}
          player={!!me}
          drawOffer={!state.drawOffer ? null : state.drawOffer === me ? 'mine' : 'theirs'}
          offerer={state.drawOffer ? nameOf(state.drawOffer) : ''}
          send={send}
        />
      ) : (
        <ResultCard
          winner={state.winner}
          me={me}
          winnerName={state.winner ? nameOf(state.winner) : ''}
          reason={state.reason}
          isHost={room.host === selfId}
          send={send}
          reward={(state as { rewards?: Record<string, GameReward> }).rewards?.[selfId]}
        />
      )}
    </div>
  );
}

import type { GameReward } from '@family-tree/plaza';
import { checkers, type Emote } from '@family-tree/plaza';
import { Canvas } from '@react-three/fiber';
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
import { Board, PieceMesh, useAssets } from './scene';

type Color = checkers.Color;

const colorName: Record<Color, () => string> = {
  black: m.checkers_black,
  white: m.checkers_white,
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
  players: Parameters<typeof BoardPlayers>[0]['players'];
  buttons: React.RefObject<Map<number, HTMLElement>>;
}) {
  const assets = useAssets();
  const version = useRef(0);
  return (
    <>
      <RoomLight from={[-7, 11, 4 * side]} />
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
        <BoardPlayers players={players} />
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
  const register = (square: number, element: HTMLElement | null) => {
    if (element) buttons.current.set(square, element);
    else buttons.current.delete(square);
  };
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
    return avatar
      ? [{ home: color === 'black', avatar, signal: () => signals.current.get(color) }]
      : [];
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
        {darkSquares.map((square) => (
          <SquareButton
            key={square}
            square={square}
            register={register}
            label={`${squareName(square)} ${pieceLabel(square)}`}
            pressed={partial[0] === square}
            enabled={myTurn}
            selectable={
              myTurn &&
              (partial.length === 0
                ? movable.includes(square)
                : targets.includes(square) || partial[0] === square)
            }
            onPress={() => choose(square)}
            data={{ 'data-piece': state.board.charAt(square) }}
          />
        ))}
      </fieldset>

      <PlayersBar
        seats={(['black', 'white'] as const).map((color) => ({
          color,
          name: nameOf(color),
          avatar: avatarOf(color),
          self: state[color] === selfId,
          active: playing && state.turn === color,
          label: colorName[color](),
        }))}
      />
      {playing ? (
        <ControlBar
          turnText={turnText}
          hint={myTurn && mustCapture ? m.checkers_must_capture() : undefined}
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
          isHost={isHost}
          send={send}
          reward={(state as { rewards?: Record<string, GameReward> }).rewards?.[selfId]}
        />
      )}
    </div>
  );
}

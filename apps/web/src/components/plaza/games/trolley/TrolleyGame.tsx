import { trolley, wearItem } from '@family-tree/plaza';
import { Canvas, useFrame } from '@react-three/fiber';
import { ChevronLeft, ChevronRight, ChevronsUp, RotateCcw, Undo2 } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import type { Pose } from '@/lib/plaza/state';
import { cn } from '@/lib/utils';
import * as m from '@/paraglide/messages.js';
import { getLocale } from '@/paraglide/runtime.js';
import type { EmoteSignal } from '../../avatar/Avatar';
import { DustProvider } from '../../avatar/Dust';
import { detectQuality } from '../../quality';
import { ItemSwatch, itemName, RarityBadge } from '../../ui/Closet';
import type { GameViewProps } from '../registry';
import { createMotion, type RiderView, TrolleyScene } from './scene';

type State = trolley.TrolleyState;

const categoryLabel: Record<trolley.Category, () => string> = {
  words: m.trolley_category_words,
  kanji: m.trolley_category_kanji,
  english: m.trolley_category_english,
  trivia: m.trolley_category_trivia,
};

/** 人ごとの前後の立ち位置（トロッコの中、-0.55〜0.55）。 */
const LANES = [0.26, -0.26, 0.02, 0.5, -0.5, 0.14];

/** 左右の動く速さ（端から端まで約1.2秒）。 */
const MOVE_SPEED = 1.7;
const DEPTH_SPEED = 1.4;

function isState(value: unknown): value is State {
  return !!value && typeof value === 'object' && 'riders' in value && 'phaseEndsAt' in value;
}

function hashOf(text: string): number {
  let hash = 0;
  for (const char of text) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return hash;
}

/** 自分の操作（キーとボタン）。 */
interface Controls {
  x: number;
  z: number;
  left: boolean;
  right: boolean;
  forward: boolean;
  back: boolean;
  /** 答えのボタンを押したら、その側へ歩いていく。 */
  target: number | null;
}

/** 乗っている人の位置を、毎フレームなめらかに動かす（自分は操作、ほかの人はサーバーの位置へ）。 */
function RiderDriver({
  riders,
  targets,
  selfId,
  controls,
  canMove,
  facing,
}: {
  riders: RiderView[];
  targets: () => Map<string, { x: number; z: number }>;
  selfId: string;
  controls: Controls;
  canMove: () => boolean;
  facing: () => number;
}) {
  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.1);
    const wanted = targets();
    if (canMove()) {
      let vx = (controls.right ? 1 : 0) - (controls.left ? 1 : 0);
      const vz = (controls.back ? 1 : 0) - (controls.forward ? 1 : 0);
      if (vx !== 0) controls.target = null;
      if (controls.target !== null) {
        const gap = controls.target - controls.x;
        vx = Math.abs(gap) < 0.04 ? 0 : Math.sign(gap);
        if (vx === 0) controls.target = null;
      }
      controls.x = Math.max(-1, Math.min(1, controls.x + vx * MOVE_SPEED * dt));
      controls.z = Math.max(-1, Math.min(1, controls.z + vz * DEPTH_SPEED * dt));
    }
    const r = facing();
    for (const rider of riders) {
      const target = rider.id === selfId ? { x: controls.x, z: controls.z } : wanted.get(rider.id);
      if (!target) continue;
      const pose = rider.pose;
      const tx = target.x * 1.0;
      const tz = Math.max(-0.6, Math.min(0.6, rider.lane + target.z * 0.18));
      const k = rider.id === selfId ? 1 : 1 - Math.exp(-10 * dt);
      const nx = pose.x + (tx - pose.x) * k;
      const nz = pose.z + (tz - pose.z) * k;
      const moved = Math.hypot(nx - pose.x, nz - pose.z);
      pose.x = nx;
      pose.z = nz;
      pose.speed = pose.speed + ((dt > 0 ? moved / dt : 0) - pose.speed) * (1 - Math.exp(-12 * dt));
      pose.mode = pose.speed > 0.2 ? 1 : 0;
      pose.r = r;
    }
  });
  return null;
}

/**
 * トロッコ（rnakaa/family-tree#9）。みんなで1台に乗り、左右に寄って2択に答える。
 */
export function TrolleyGame({ room, state: raw, selfId, send }: GameViewProps) {
  const state = isState(raw) ? raw : null;
  const [quality] = useState(detectQuality);
  const offset = useRef(0);
  const [motion] = useState(createMotion);
  const controls = useRef<Controls>({
    x: 0,
    z: 0,
    left: false,
    right: false,
    forward: false,
    back: false,
    target: null,
  }).current;
  const signals = useRef(new Map<string, EmoteSignal>());
  const stateRef = useRef(state);
  stateRef.current = state;
  const [, force] = useState(0);

  // サーバーの時計に合わせる（届いた状態の now と、手元の時計の差）。
  const received = state?.now ?? 0;
  useEffect(() => {
    if (received) offset.current = received - Date.now();
  }, [received]);
  const serverNow = useCallback(() => Date.now() + offset.current, []);

  // 残り時間の数字を出すため、少しずつ描き直す。
  useEffect(() => {
    const timer = setInterval(() => force((value) => value + 1), 200);
    return () => clearInterval(timer);
  }, []);

  // 乗っている人（アバター・位置・身ぶり）。
  const riderViews = useRef(new Map<string, RiderView>());
  // 「もう一回」では画面を作り直さないので、新しい回が始まったら、立ち位置をサーバーの並び
  // （はじめの横一列）から作り直す。前の回の位置のままだと、同じ場所を選んでも動かず位置が
  // 送られないため、サーバーでは別の側に数えられてしまう。
  const lastStatus = useRef(state?.status);
  if (state && lastStatus.current === 'over' && state.status === 'playing') {
    riderViews.current.clear();
    controls.target = null;
  }
  lastStatus.current = state?.status;
  const riders: RiderView[] = [];
  for (const [index, rider] of (state?.riders ?? []).entries()) {
    let view = riderViews.current.get(rider.id);
    const avatar = room.members.find((member) => member.id === rider.id)?.avatar;
    if (!avatar) continue;
    if (!view) {
      const pose: Pose = {
        x: rider.x,
        y: 0,
        z: LANES[index % LANES.length]!,
        r: Math.PI,
        speed: 0,
        mode: 0,
        bornAt: 0,
        lift: 0,
      };
      const hash = hashOf(rider.id);
      view = {
        id: rider.id,
        avatar,
        pose,
        signal: () => signals.current.get(rider.id),
        fling: {
          vx: ((hash % 7) - 3) * 1.1,
          vy: 5 + (hash % 5),
          vz: -1 - (hash % 3),
          spin: 4 + (hash % 5),
        },
        lane: LANES[index % LANES.length]!,
      };
      riderViews.current.set(rider.id, view);
      if (rider.id === selfId) {
        controls.x = rider.x;
        controls.z = rider.z;
      }
    }
    view.avatar = avatar;
    riders.push(view);
  }

  const targets = useCallback(() => {
    const map = new Map<string, { x: number; z: number }>();
    for (const rider of stateRef.current?.riders ?? [])
      map.set(rider.id, { x: rider.x, z: rider.z });
    return map;
  }, []);

  const phase = state?.phase;
  const canMove = useCallback(
    () => stateRef.current?.phase === 'intro' || stateRef.current?.phase === 'question',
    [],
  );
  const facing = useCallback(() => {
    const st = stateRef.current;
    // 正解やゴールのときは、こちらを向いて喜ぶ。
    if (st?.phase === 'goal' || (st?.phase === 'resolve' && st.outcome === 'correct')) return 0;
    return Math.PI;
  }, []);
  const tilt = useCallback(() => {
    const list = stateRef.current?.riders ?? [];
    if (list.length === 0) return 0;
    let sum = 0;
    for (const rider of list) sum += rider.id === selfId ? controls.x : rider.x;
    return sum / list.length;
  }, [controls, selfId]);

  // 自分の位置を、10分の1秒ごとに送る。
  const lastSent = useRef({ x: Number.NaN, z: Number.NaN });
  useEffect(() => {
    const timer = setInterval(() => {
      if (!canMove()) return;
      const { x, z } = controls;
      if (Math.abs(x - lastSent.current.x) < 0.01 && Math.abs(z - lastSent.current.z) < 0.01)
        return;
      lastSent.current = { x, z };
      send({ type: 'move', x: Math.round(x * 100) / 100, z: Math.round(z * 100) / 100 });
    }, 100);
    return () => clearInterval(timer);
  }, [controls, send, canMove]);

  const hop = useCallback(() => {
    if (!canMove()) return;
    signals.current.set(selfId, { e: 'jump', at: performance.now() });
    send({ type: 'hop' });
  }, [send, selfId, canMove]);

  // ほかの人が跳ねたら、その人のアバターも跳ねる。
  const hops = (state?.riders ?? []).map((rider) => `${rider.id}:${rider.hopAt}`).join(',');
  const seenHops = useRef(new Map<string, number>());
  // biome-ignore lint/correctness/useExhaustiveDependencies: 跳ねた時刻が変わったときだけ
  useEffect(() => {
    for (const rider of stateRef.current?.riders ?? []) {
      const seen = seenHops.current.get(rider.id);
      seenHops.current.set(rider.id, rider.hopAt);
      // 新しい回では跳ねた時刻が0に戻るので、増えたときだけ跳ねる。
      if (seen !== undefined && rider.hopAt > seen && rider.id !== selfId) {
        signals.current.set(rider.id, { e: 'jump', at: performance.now() });
      }
    }
  }, [hops]);

  // 正解で跳ねて喜び、ゴールで踊る。
  const outcome = state?.outcome ?? null;
  const round = state?.round ?? 0;
  // biome-ignore lint/correctness/useExhaustiveDependencies: 場面が変わったときだけ
  useEffect(() => {
    const st = stateRef.current;
    if (!st) return;
    const all = (e: EmoteSignal['e'], delay: number) =>
      setTimeout(() => {
        for (const rider of st.riders) signals.current.set(rider.id, { e, at: performance.now() });
      }, delay);
    if (st.phase === 'resolve' && st.outcome === 'correct') {
      const timer = all('jump', 900);
      return () => clearTimeout(timer);
    }
    if (st.phase === 'goal') {
      const timer = all('dance', 2800);
      return () => clearTimeout(timer);
    }
  }, [phase, outcome, round]);

  // キー操作：← → で左右、↑ ↓ で前後、スペースでジャンプ。
  useEffect(() => {
    const set = (event: KeyboardEvent, down: boolean) => {
      const target = event.target as HTMLElement | null;
      if (target && ['INPUT', 'TEXTAREA'].includes(target.tagName)) return;
      switch (event.code) {
        case 'ArrowLeft':
        case 'KeyA':
          controls.left = down;
          break;
        case 'ArrowRight':
        case 'KeyD':
          controls.right = down;
          break;
        case 'ArrowUp':
        case 'KeyW':
          controls.forward = down;
          break;
        case 'ArrowDown':
        case 'KeyS':
          controls.back = down;
          break;
        case 'Space':
          if (down && !event.repeat) hop();
          break;
        default:
          return;
      }
      event.preventDefault();
    };
    const down = (event: KeyboardEvent) => set(event, true);
    const up = (event: KeyboardEvent) => set(event, false);
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
    };
  }, [controls, hop]);

  const memberName = useMemo(
    () => new Map(room.members.map((member) => [member.id, member.name])),
    [room.members],
  );

  if (!state) return null;

  const now = serverNow();
  const remaining = Math.max(0, state.phaseEndsAt - now);
  const seconds = Math.ceil(remaining / 1000);
  const liveVotes = trolley.tally(
    state.riders.map((rider) => ({ x: rider.id === selfId ? controls.x : rider.x })),
  );
  const votes = state.phase === 'question' ? liveVotes : (state.votes ?? liveVotes);
  const sinceResolve = state.phase === 'resolve' ? trolley.RESOLVE_MS - remaining : 0;
  const isHost = room.host === selfId;
  const mine = state.riders.some((rider) => rider.id === selfId);

  const banner =
    state.phase === 'resolve' && sinceResolve > 700
      ? state.outcome === 'correct'
        ? m.trolley_correct()
        : state.outcome === 'wrong'
          ? m.trolley_wrong()
          : state.outcome === 'tie'
            ? m.trolley_tie()
            : m.trolley_none()
      : null;

  const answerButton = (side: trolley.Side) => {
    const text = side === 'left' ? state.question?.left : state.question?.right;
    const count = side === 'left' ? votes.left : votes.right;
    const chosen = state.phase !== 'question' && state.decision === side;
    const correct = state.phase !== 'question' && state.answer === side && state.phase !== 'intro';
    return (
      <button
        type="button"
        data-testid={`side-${side}`}
        disabled={!mine || state.phase !== 'question'}
        onClick={() => {
          // 同じ側を選んだ人どうしが重ならないよう、少しずつ離れて立つ。
          const index = Math.max(
            0,
            state.riders.findIndex((rider) => rider.id === selfId),
          );
          const spread = 0.5 + (index % 3) * 0.2;
          controls.target = side === 'left' ? -spread : spread;
        }}
        className={cn(
          'glass pointer-events-auto flex max-w-[42vw] flex-col gap-1 rounded-[20px] px-4 py-3 text-ink shadow-panel transition-transform active:scale-95 md:max-w-xs',
          side === 'left' ? 'items-start text-left' : 'items-end text-right',
          chosen && 'ring-2 ring-accent',
          correct && 'bg-emerald-100/90 dark:bg-emerald-900/60',
        )}
      >
        <span className="flex items-center gap-1 text-xs text-muted">
          {side === 'left' && <ChevronLeft className="size-4" aria-hidden />}
          {m.trolley_votes({ count })}
          {side === 'right' && <ChevronRight className="size-4" aria-hidden />}
        </span>
        <span className="text-lg font-semibold leading-snug md:text-xl">{text}</span>
      </button>
    );
  };

  return (
    <div
      className="absolute inset-0 overflow-hidden bg-[#1a0d0a]"
      data-testid="trolley"
      data-phase={state.phase}
      data-round={state.round}
      data-outcome={state.outcome ?? ''}
      data-result={state.result ?? ''}
    >
      <Canvas
        flat
        dpr={quality.dpr}
        gl={{ antialias: quality.quality !== 'low' }}
        camera={{ fov: 55, near: 0.1, far: 160, position: [0, 3.6, 6.4] }}
        className="plaza-canvas"
      >
        <DustProvider>
          <TrolleyScene
            state={state}
            serverNow={serverNow}
            motion={motion}
            riders={riders}
            tilt={tilt}
          />
          <RiderDriver
            riders={riders}
            targets={targets}
            selfId={selfId}
            controls={controls}
            canMove={canMove}
            facing={facing}
          />
        </DustProvider>
      </Canvas>

      {/* 上：何問目か・問題 */}
      <div className="pointer-events-none absolute inset-x-0 top-[calc(max(0.75rem,env(safe-area-inset-top))+3.25rem)] z-10 flex flex-col items-center gap-2 px-3 md:top-[5.25rem]">
        <div
          className="flex gap-1.5"
          role="img"
          aria-label={m.trolley_round({
            round: Math.min(state.round + 1, state.rounds),
            total: state.rounds,
          })}
        >
          {Array.from({ length: state.rounds }, (_, index) => (
            <span
              // biome-ignore lint/suspicious/noArrayIndexKey: 何問目かの印
              key={index}
              className={cn(
                'h-2 w-6 rounded-full',
                index < state.round
                  ? 'bg-amber-300'
                  : index === state.round
                    ? 'bg-white'
                    : 'bg-white/30',
              )}
            />
          ))}
        </div>
        {state.phase === 'intro' ? (
          <div className="glass animate-rise-in rounded-[22px] px-5 py-3 text-center text-ink">
            <p className="serif text-xl">{m.trolley_intro_title()}</p>
            <p className="mt-1 text-sm text-muted">{m.trolley_intro()}</p>
            <LanguageNotice language={state.language} />
          </div>
        ) : state.question && state.phase !== 'goal' && state.result !== 'left' ? (
          <div
            className="glass w-full max-w-xl animate-rise-in rounded-[22px] px-5 py-3 text-center text-ink"
            data-testid="question"
          >
            <p className="text-xs text-muted">
              {m.trolley_round({ round: state.round + 1, total: state.rounds })} ·{' '}
              {categoryLabel[state.question.category]()}
            </p>
            <p
              className="mt-1 text-lg font-semibold leading-snug md:text-2xl"
              data-testid="question-text"
            >
              {state.question.text}
            </p>
            <LanguageNotice language={state.language} />
          </div>
        ) : null}
      </div>

      {/* 左右の答え */}
      {state.question && (state.phase === 'question' || state.phase === 'resolve') && (
        <div className="pointer-events-none absolute inset-x-0 top-1/2 z-10 flex -translate-y-1/2 items-center justify-between px-3">
          {answerButton('left')}
          {answerButton('right')}
        </div>
      )}

      {/* 残り5秒からの大きな数字 */}
      {state.phase === 'question' && seconds <= trolley.COUNTDOWN_FROM && seconds > 0 && (
        <div
          className="pointer-events-none absolute inset-0 z-20 grid place-items-center"
          aria-live="assertive"
        >
          <span
            key={seconds}
            data-testid="countdown"
            className="trolley-count select-none text-[9rem] font-black leading-none text-white md:text-[12rem]"
          >
            {seconds}
          </span>
        </div>
      )}

      {banner && (
        <div className="pointer-events-none absolute inset-x-0 top-[38%] z-20 flex justify-center px-4">
          <p
            data-testid="banner"
            className={cn(
              'trolley-banner rounded-[26px] px-7 py-3 text-center text-3xl font-black md:text-5xl',
              state.outcome === 'correct'
                ? 'bg-emerald-400/90 text-white'
                : 'bg-rose-500/90 text-white',
            )}
          >
            {banner}
          </p>
        </div>
      )}

      {/* 下：操作 */}
      {mine && (state.phase === 'intro' || state.phase === 'question') && (
        <div className="pointer-events-none absolute inset-x-0 bottom-[calc(6rem+env(safe-area-inset-bottom))] z-10 flex items-end justify-between gap-3 px-4 md:bottom-6">
          <HoldButton
            label={m.trolley_move_left()}
            onChange={(down) => {
              controls.left = down;
            }}
          >
            <ChevronLeft className="size-8" aria-hidden />
          </HoldButton>
          <div className="flex flex-col items-center gap-2">
            <p className="hidden rounded-full bg-black/40 px-3 py-1 text-xs text-white/85 md:block">
              {m.trolley_keys()}
            </p>
            <button
              type="button"
              onClick={hop}
              className="glass pointer-events-auto grid size-14 place-items-center rounded-full text-ink active:scale-95"
              aria-label={m.trolley_hop()}
            >
              <ChevronsUp className="size-6" aria-hidden />
            </button>
          </div>
          <HoldButton
            label={m.trolley_move_right()}
            onChange={(down) => {
              controls.right = down;
            }}
          >
            <ChevronRight className="size-8" aria-hidden />
          </HoldButton>
        </div>
      )}

      {/* おしまい */}
      {state.status === 'over' && (state.phase !== 'over' || remaining <= 0) && (
        <TrolleyResult
          state={state}
          delay={state.result === 'goal' ? 3200 : 1800}
          names={memberName}
          selfId={selfId}
          isHost={isHost}
          send={send}
        />
      )}
    </div>
  );
}

/** 押しているあいだ動くボタン（スマホ）。 */
function HoldButton({
  label,
  onChange,
  children,
}: {
  label: string;
  onChange: (down: boolean) => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      onPointerDown={(event) => {
        event.currentTarget.setPointerCapture(event.pointerId);
        onChange(true);
      }}
      onPointerUp={() => onChange(false)}
      onPointerCancel={() => onChange(false)}
      onContextMenu={(event) => event.preventDefault()}
      className="glass pointer-events-auto grid size-20 touch-none select-none place-items-center rounded-full text-ink active:scale-95 md:size-16"
    >
      {children}
    </button>
  );
}

const resultTitle: Record<NonNullable<State['result']>, () => string> = {
  goal: m.trolley_result_goal,
  magma: m.trolley_result_magma,
  crash: m.trolley_result_crash,
  left: m.trolley_result_left,
};

function TrolleyResult({
  state,
  delay,
  names,
  selfId,
  isHost,
  send,
}: {
  state: State;
  delay: number;
  names: Map<string, string>;
  selfId: string;
  isHost: boolean;
  send: (action: Record<string, unknown>) => void;
}) {
  // 落ちる・ぶつかる・宝箱が開くところを見せてから出す。
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setShown(true), delay);
    return () => clearTimeout(timer);
  }, [delay]);
  if (!shown || !state.result) return null;
  const prizes = Object.entries(state.prizes);
  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-[calc(6rem+env(safe-area-inset-bottom))] z-30 flex justify-center px-4 md:bottom-8">
      <div
        role="status"
        data-testid="game-result"
        className="glass pointer-events-auto w-full max-w-md animate-rise-in rounded-[26px] p-5 text-center"
      >
        <p className="serif text-2xl text-ink">{resultTitle[state.result]()}</p>
        {state.result !== 'goal' && state.result !== 'left' && (
          <p className="mt-1 text-sm text-muted">
            {m.trolley_reached({ count: state.round, total: state.rounds })}
          </p>
        )}
        {state.result === 'goal' && (
          <ul className="mt-3 flex flex-col gap-1.5 text-left">
            {state.riders.map((rider) => {
              const item = wearItem(state.prizes[rider.id]);
              return (
                <li
                  key={rider.id}
                  data-self={rider.id === selfId}
                  data-testid="prize"
                  className="flex items-center gap-3 rounded-[14px] bg-surface/70 px-3 py-2"
                >
                  {item ? (
                    <ItemSwatch item={item} size={28} />
                  ) : (
                    <span className="size-7 animate-pulse rounded-full bg-sunken" />
                  )}
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm text-ink">
                      {names.get(rider.id) ?? '?'}
                      {rider.id === selfId && (
                        <span className="ml-1 text-xs text-subtle">{m.plaza_you()}</span>
                      )}
                    </span>
                    <span className="block truncate text-xs text-muted" data-testid="prize-item">
                      {item ? itemName(item) : m.trolley_prize_wait()}
                    </span>
                  </span>
                  {item && <RarityBadge rarity={item.rarity} />}
                </li>
              );
            })}
          </ul>
        )}
        {state.result === 'goal' && prizes.length > 0 && (
          <p className="mt-2 text-xs text-subtle">{m.trolley_prize_note()}</p>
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

/**
 * 問題は部屋を作った人の言語で出る。自分の画面の言語と違うときだけ、そのことを小さく知らせる。
 */
function LanguageNotice({ language }: { language: string | null | undefined }) {
  const mine = getLocale();
  if (!language || language === mine) return null;
  let name = language;
  try {
    name = new Intl.DisplayNames([mine], { type: 'language' }).of(language) ?? language;
  } catch {
    // 言語の名前が引けない環境では、言語の記号のまま出す。
  }
  return <p className="mt-1 text-xs text-muted">{m.trolley_language_notice({ language: name })}</p>;
}

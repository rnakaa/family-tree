import { trolley } from '@family-tree/plaza';
import { Canvas, useFrame } from '@react-three/fiber';
import {
  ArrowRight,
  Check,
  ChevronLeft,
  ChevronRight,
  ChevronsUp,
  Flame,
  RotateCcw,
  Undo2,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import type { Pose } from '@/lib/plaza/state';
import { cn } from '@/lib/utils';
import * as m from '@/paraglide/messages.js';
import type { EmoteSignal } from '../../avatar/Avatar';
import { DustProvider } from '../../avatar/Dust';
import { frameloopOf, Rest } from '../../look/Rest';
import { detectQuality } from '../../quality';
import { textOf } from '../../ui/ItemIcon';
import { RewardLine } from '../Reward';
import type { GameViewProps } from '../registry';
import { createMotion, type RiderView, TrolleyScene } from './scene';

type State = trolley.TrolleyState;

const categoryLabel: Record<trolley.Category, () => string> = {
  living: m.trolley_category_living,
  space: m.trolley_category_space,
  earth: m.trolley_category_earth,
  body: m.trolley_category_body,
  food: m.trolley_category_food,
  science: m.trolley_category_science,
  culture: m.trolley_category_culture,
  words: m.trolley_category_words,
  art: m.trolley_category_art,
  numbers: m.trolley_category_numbers,
};

/** 見て答える問題の画像（名前からは答えが分からない）。 */
const imageUrl = (name: string) => `/quiz/${name}.webp`;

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
      // 描くのが遅い端末でも、同じ速さで歩く（コマが長くても、行き先は通り越さない）。
      const time = Math.min(rawDt, 1);
      const vx = (controls.right ? 1 : 0) - (controls.left ? 1 : 0);
      const vz = (controls.back ? 1 : 0) - (controls.forward ? 1 : 0);
      if (vx !== 0) controls.target = null;
      let step = vx * MOVE_SPEED * time;
      if (controls.target !== null) {
        const gap = controls.target - controls.x;
        step = Math.sign(gap) * Math.min(Math.abs(gap), MOVE_SPEED * time);
        if (Math.abs(gap) < 0.04) controls.target = null;
      }
      controls.x = Math.max(-1, Math.min(1, controls.x + step));
      controls.z = Math.max(-1, Math.min(1, controls.z + vz * DEPTH_SPEED * time));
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
 * トロッコ（rnakaa/family-tree#9）。1人でも、みんなでも1台に乗り、左右に寄って2択に答える。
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
  const canMove = useCallback(() => {
    const st = stateRef.current;
    return st?.phase === 'intro' || (st?.phase === 'question' && !st.launched);
  }, []);
  // 次の問題の画像は、出る前に読みこんでおく。
  const nextImage = state?.nextImage;
  useEffect(() => {
    if (nextImage) new Image().src = imageUrl(nextImage);
  }, [nextImage]);

  /** 答えの側へ歩いていく。同じ側を選んだ人どうしが重ならないよう、少しずつ離れて立つ。 */
  const choose = useCallback(
    (side: trolley.Side) => {
      if (!canMove()) return;
      const index = Math.max(
        0,
        (stateRef.current?.riders ?? []).findIndex((rider) => rider.id === selfId),
      );
      const spread = 0.5 + (index % 3) * 0.2;
      controls.target = side === 'left' ? -spread : spread;
      force((value) => value + 1);
    },
    [canMove, controls, selfId],
  );
  /** いま選んでいる側（歩いている途中なら、向かっている側）。 */
  const picked = trolley.sideOf(controls.target ?? controls.x);
  const confirm = useCallback(() => {
    const st = stateRef.current;
    if (st?.phase === 'fact') send({ type: 'ready' });
    else if (st?.phase === 'question') {
      const side = trolley.sideOf(controls.target ?? controls.x);
      if (side) send({ type: 'ready', side });
    }
  }, [controls, send]);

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
      send({
        type: 'move',
        x: Math.round(x * 100) / 100,
        z: Math.round(z * 100) / 100,
        heading: trolley.sideOf(controls.target ?? x),
      });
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

  // キー操作：← → で左右、↑ ↓ で前後、スペースでジャンプ、Enter で「決めた」「次へ」。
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
        case 'Enter':
          if (target?.closest('button, a')) return;
          if (down && !event.repeat) confirm();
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
  }, [controls, hop, confirm]);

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
  const self = state.riders.find((rider) => rider.id === selfId);
  const readyCount = state.riders.filter((rider) => rider.ready).length;
  const question = state.question;
  const answering = state.phase === 'question';
  const asking = question && (answering || state.phase === 'resolve');
  // 落ちた・ぶつかったあとは、いったん暗くして、線路の上へ戻る。
  const curtain =
    state.phase === 'resolve' &&
    state.outcome !== 'correct' &&
    state.lanterns > 0 &&
    remaining < 500;

  const banner =
    state.phase === 'resolve' && sinceResolve > 700 && !curtain
      ? state.outcome === 'correct'
        ? m.trolley_correct()
        : state.outcome === 'wrong'
          ? m.trolley_wrong()
          : state.outcome === 'tie'
            ? m.trolley_tie()
            : m.trolley_none()
      : null;

  const answerButton = (side: trolley.Side) => {
    const count = side === 'left' ? votes.left : votes.right;
    const settled = !answering;
    const chosen = settled ? state.decision === side : picked === side;
    const right = settled && state.answer === side;
    return (
      <button
        type="button"
        data-testid={`side-${side}`}
        data-chosen={chosen}
        aria-pressed={chosen}
        disabled={!self || !answering || state.launched}
        onClick={() => choose(side)}
        className={cn(
          'trolley-plate pointer-events-auto',
          side === 'left' ? 'trolley-plate--left' : 'trolley-plate--right',
          chosen && 'trolley-plate--chosen',
          right && 'trolley-plate--right-answer',
          settled && !right && 'trolley-plate--faded',
        )}
      >
        <span className="flex items-center justify-between gap-2 text-xs font-semibold opacity-80">
          {side === 'left' && <ChevronLeft className="size-4 shrink-0" aria-hidden />}
          <span>{m.trolley_votes({ count })}</span>
          {right ? (
            <Check className="size-4 shrink-0" aria-hidden />
          ) : (
            side === 'right' && <ChevronRight className="size-4 shrink-0" aria-hidden />
          )}
        </span>
        <span className="trolley-plate__text">
          {question ? textOf(side === 'left' ? question.left : question.right) : ''}
        </span>
      </button>
    );
  };

  return (
    <div
      className="trolley absolute inset-0 overflow-hidden bg-[#1a0d0a]"
      data-testid="trolley"
      data-phase={state.phase}
      data-round={state.round}
      data-outcome={state.outcome ?? ''}
      data-result={state.result ?? ''}
      data-lanterns={state.lanterns}
      data-launched={state.launched}
    >
      <Canvas
        flat
        dpr={quality.dpr}
        frameloop={frameloopOf(quality)}
        gl={{ antialias: quality.quality !== 'low' }}
        camera={{ fov: 55, near: 0.1, far: 160, position: [0, 3.6, 6.4] }}
        className="plaza-canvas"
      >
        <Rest quality={quality} />
        <DustProvider>
          <TrolleyScene
            state={state}
            serverNow={serverNow}
            motion={motion}
            riders={riders}
            tilt={tilt}
            embers={quality.quality === 'low' ? 40 : 140}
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

      {/* 上：道のり・ランタン・問題 */}
      <div className="pointer-events-none absolute inset-x-0 top-[calc(max(0.75rem,env(safe-area-inset-top))+3.25rem)] z-10 flex flex-col items-center gap-2 px-3 md:top-[5.25rem]">
        <div className="trolley-hud">
          <Journey state={state} />
          <Lanterns state={state} />
          {state.streak >= 2 && (
            <span key={state.streak} className="trolley-streak" data-testid="streak">
              <Flame className="size-3.5" aria-hidden />
              {m.trolley_streak({ count: state.streak })}
            </span>
          )}
        </div>
        {state.phase === 'intro' ? (
          <div className="trolley-card animate-rise-in px-6 py-4 text-center">
            <p className="serif text-2xl">{m.trolley_intro_title()}</p>
            <p className="mt-1.5 text-sm">{m.trolley_intro()}</p>
            <p className="mt-1 text-xs opacity-70">{m.trolley_intro_lanterns()}</p>
          </div>
        ) : asking ? (
          <div
            key={state.round}
            className={cn(
              'trolley-card trolley-question w-full max-w-xl animate-rise-in',
              question.image && 'trolley-question--picture',
            )}
            data-testid="question"
          >
            {question.image && (
              <img
                src={imageUrl(question.image)}
                alt={m.trolley_image_alt()}
                className="trolley-picture"
                data-testid="question-image"
                draggable={false}
              />
            )}
            <div className="min-w-0 px-4 py-2.5 text-center md:px-5 md:py-3">
              <p className="flex items-center justify-center gap-2 text-xs opacity-70">
                <span>
                  {state.round + 1 === state.rounds
                    ? m.trolley_final()
                    : m.trolley_round({ round: state.round + 1, total: state.rounds })}
                </span>
                <span aria-hidden>·</span>
                <span>{categoryLabel[question.category]()}</span>
                <span
                  className="flex gap-0.5"
                  role="img"
                  aria-label={m.trolley_level({ level: question.level })}
                >
                  {[1, 2, 3].map((step) => (
                    <span
                      key={step}
                      className={cn(
                        'size-1.5 rounded-full bg-current',
                        step > question.level && 'opacity-25',
                      )}
                    />
                  ))}
                </span>
              </p>
              <p
                className="mt-1 text-balance text-lg font-semibold leading-snug md:text-2xl"
                data-testid="question-text"
              >
                {textOf(question.text)}
              </p>
            </div>
            <span
              className="trolley-fuse"
              style={{
                transform: `scaleX(${answering ? remaining / trolley.ANSWER_MS : 0})`,
              }}
              aria-hidden
            />
          </div>
        ) : null}
      </div>

      {/* 左右の答えと「決めた」 */}
      {asking && (
        <div className={cn('trolley-answers', question?.image && 'trolley-answers--picture')}>
          {answerButton('left')}
          {answerButton('right')}
        </div>
      )}

      {/* 残り5秒からの大きな数字 */}
      {answering && !state.launched && seconds <= trolley.COUNTDOWN_FROM && seconds > 0 && (
        <div
          className="pointer-events-none absolute inset-x-0 bottom-[34%] z-20 grid place-items-center md:bottom-[26%]"
          aria-live="assertive"
        >
          <span
            key={seconds}
            data-testid="countdown"
            className="trolley-count select-none text-[7rem] font-black leading-none text-white md:text-[10rem]"
          >
            {seconds}
          </span>
        </div>
      )}
      {state.launched && (
        <p className="trolley-launch" data-testid="launch">
          {m.trolley_launch()}
        </p>
      )}
      <div className="trolley-speedlines" data-on={state.launched} aria-hidden />

      {banner && (
        <div className="pointer-events-none absolute inset-x-0 bottom-[30%] z-20 flex justify-center px-4">
          <p
            data-testid="banner"
            data-good={state.outcome === 'correct'}
            className="trolley-banner text-center text-3xl font-black md:text-5xl"
          >
            {banner}
          </p>
        </div>
      )}
      <div className="trolley-curtain" data-on={curtain} aria-hidden />

      {state.phase === 'fact' && question && state.fact && (
        <FactCard state={state}>
          {self && (
            <Button
              variant="primary"
              block
              disabled={self.ready}
              onClick={confirm}
              data-testid="fact-next"
            >
              {state.riders.length > 1
                ? m.trolley_next_wait({ ready: readyCount, total: state.riders.length })
                : m.trolley_next()}
              <ArrowRight className="size-4" aria-hidden />
            </Button>
          )}
        </FactCard>
      )}

      {/* 下：操作 */}
      {self && (state.phase === 'intro' || (answering && !state.launched)) && (
        <div className="pointer-events-none absolute inset-x-0 bottom-[calc(6rem+env(safe-area-inset-bottom))] z-20 flex flex-col items-center gap-2 px-4 md:bottom-6">
          <p className="hidden rounded-full bg-black/45 px-3 py-1 text-xs text-white/85 md:block">
            {m.trolley_keys()}
          </p>
          <div className="flex items-center gap-3">
            {answering && (
              <button
                type="button"
                onClick={confirm}
                disabled={!picked || self.ready}
                data-testid="lock-in"
                className="trolley-lock pointer-events-auto"
              >
                {self.ready
                  ? m.trolley_lock_wait({ ready: readyCount, total: state.riders.length })
                  : picked
                    ? m.trolley_lock()
                    : m.trolley_pick_first()}
              </button>
            )}
            <button
              type="button"
              onClick={hop}
              className="glass pointer-events-auto grid size-12 place-items-center rounded-full text-ink active:scale-95"
              aria-label={m.trolley_hop()}
            >
              <ChevronsUp className="size-5" aria-hidden />
            </button>
          </div>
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

/** 道のり：駅が10こ並び、トロッコの灯りが進んでいく。 */
function Journey({ state }: { state: State }) {
  const done = state.phase === 'fact' || state.phase === 'goal' ? state.round + 1 : state.round;
  return (
    <span
      className="trolley-journey"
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
          data-state={index < done ? 'done' : index === state.round ? 'now' : 'ahead'}
        />
      ))}
    </span>
  );
}

/** 残っているランタン。 */
function Lanterns({ state }: { state: State }) {
  return (
    <span
      className="trolley-lanterns"
      role="img"
      aria-label={m.trolley_lanterns({ count: state.lanterns, total: state.maxLanterns })}
      data-testid="lanterns"
    >
      {Array.from({ length: state.maxLanterns }, (_, index) => (
        <svg
          // biome-ignore lint/suspicious/noArrayIndexKey: ランタンの並び
          key={index}
          viewBox="0 0 20 26"
          data-lit={index < state.lanterns}
          aria-hidden="true"
        >
          <path d="M6 6a4 4 0 0 1 8 0" className="frame" />
          <rect x="4" y="6" width="12" height="3" rx="1" className="cap" />
          <path d="M5 9h10l1.5 11h-13z" className="glass-pane" />
          <path
            d="M10 11c2.4 2.6 2.6 4.2 2.6 5.2a2.6 2.6 0 0 1-5.2 0c0-1 .2-2.6 2.6-5.2z"
            className="flame"
          />
          <rect x="3" y="20" width="14" height="3.5" rx="1.2" className="cap" />
        </svg>
      ))}
    </span>
  );
}

/** 答えとうんちく。みんなが読み終えたら、すぐ次へ進める。 */
function FactCard({ state, children }: { state: State; children: React.ReactNode }) {
  const question = state.question!;
  const answer = state.answer === 'left' ? question.left : question.right;
  const good = state.outcome === 'correct';
  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-[calc(6rem+env(safe-area-inset-bottom))] top-[calc(max(0.75rem,env(safe-area-inset-top))+6rem)] z-20 flex items-end justify-center px-3 md:bottom-8 md:top-[8.5rem] md:items-center">
      <div
        className="trolley-card trolley-fact pointer-events-auto max-h-full w-full max-w-lg animate-rise-in overflow-y-auto"
        data-testid="fact"
        role="status"
      >
        {question.image && (
          <img
            src={imageUrl(question.image)}
            alt={m.trolley_image_alt()}
            className="trolley-picture trolley-picture--fact"
            draggable={false}
          />
        )}
        <div className="p-5">
          <p className="flex items-center gap-2 text-sm">
            <span className={cn('trolley-seal', good ? 'trolley-seal--good' : 'trolley-seal--bad')}>
              {good ? (
                <Check className="size-4" aria-hidden />
              ) : (
                <X className="size-4" aria-hidden />
              )}
            </span>
            <span className="text-pretty opacity-75">{textOf(question.text)}</span>
          </p>
          <p className="serif mt-2 text-2xl leading-tight md:text-3xl" data-testid="fact-answer">
            {textOf(answer)}
          </p>
          <p className="mt-2.5 text-pretty text-[0.95rem] leading-relaxed" data-testid="fact-text">
            {textOf(state.fact!)}
          </p>
          {(state.relit || !good) && (
            <p
              className={cn(
                'mt-2.5 text-sm font-semibold',
                state.relit ? 'text-amber-700' : 'text-rose-700',
              )}
            >
              {state.relit ? m.trolley_relit() : m.trolley_lantern_lost()}
            </p>
          )}
          <div className="mt-4">{children}</div>
        </div>
      </div>
    </div>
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
  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-[calc(6rem+env(safe-area-inset-bottom))] top-[calc(max(0.75rem,env(safe-area-inset-top))+6.5rem)] z-30 flex items-end justify-center px-3 md:bottom-8 md:top-[8.25rem] md:items-center">
      <div
        role="status"
        data-testid="game-result"
        className="glass trolley-result pointer-events-auto flex max-h-full w-full max-w-lg animate-rise-in flex-col rounded-[26px] p-5 text-center"
      >
        <p className="serif text-2xl text-ink">
          {state.result === 'goal' && state.correct === state.rounds
            ? m.trolley_result_perfect()
            : resultTitle[state.result]()}
        </p>
        {state.result !== 'left' && (
          <p className="mt-1 text-sm text-muted">
            {m.trolley_reached({ count: state.correct, total: state.rounds })}
            {state.bestStreak >= 2 && <> · {m.trolley_best_streak({ count: state.bestStreak })}</>}
          </p>
        )}
        {state.result !== 'left' && (
          <ul className="mt-3 flex flex-col gap-1.5 text-left">
            {state.riders.map((rider) => (
              <li
                key={rider.id}
                data-self={rider.id === selfId}
                data-testid="prize"
                className="flex items-center gap-3 rounded-[14px] bg-surface/70 px-3 py-2"
              >
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm text-ink">
                    {names.get(rider.id) ?? '?'}
                    {rider.id === selfId && (
                      <span className="ml-1 text-xs text-subtle">{m.plaza_you()}</span>
                    )}
                  </span>
                  {state.riders.length > 1 && (
                    <span className="block text-xs text-muted">
                      {m.trolley_rider_score({ count: rider.right })}
                    </span>
                  )}
                  <RewardLine
                    reward={state.rewards[rider.id]}
                    showChest={state.result === 'goal'}
                  />
                </span>
              </li>
            ))}
          </ul>
        )}
        {state.result === 'goal' && (
          <p className="mt-2 text-xs text-subtle">{m.trolley_prize_note()}</p>
        )}
        {state.review && state.review.length > 0 && <Review entries={state.review} />}
        {isHost ? (
          <div className="mt-4 flex shrink-0 justify-center gap-2">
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

/** 振り返り：出た問題と、答えと、うんちく。 */
function Review({ entries }: { entries: trolley.ReviewEntry[] }) {
  return (
    <section className="mt-4 flex min-h-0 flex-1 flex-col text-left" data-testid="review">
      <h3 className="mb-1.5 text-xs font-medium text-muted">{m.trolley_review()}</h3>
      <ol className="scroll-quiet flex min-h-28 flex-col gap-2 overflow-y-auto pr-1">
        {entries.map((entry, index) => {
          const good = entry.outcome === 'correct';
          return (
            <li
              // biome-ignore lint/suspicious/noArrayIndexKey: 出た順のまま変わらない
              key={index}
              data-testid="review-entry"
              data-outcome={entry.outcome}
              className="flex gap-3 rounded-[14px] bg-surface/70 p-3"
            >
              {entry.image && (
                <img
                  src={imageUrl(entry.image)}
                  alt={m.trolley_image_alt()}
                  loading="lazy"
                  className="size-16 shrink-0 rounded-[10px] object-cover"
                />
              )}
              <div className="min-w-0 flex-1">
                <p className="flex items-start gap-1.5 text-xs text-muted">
                  {good ? (
                    <Check className="mt-px size-3.5 shrink-0 text-emerald-600" aria-hidden />
                  ) : (
                    <X className="mt-px size-3.5 shrink-0 text-rose-600" aria-hidden />
                  )}
                  <span>{textOf(entry.text)}</span>
                </p>
                <p className="mt-0.5 font-semibold text-ink">{textOf(entry.correct)}</p>
                <p className="mt-0.5 text-xs leading-relaxed text-muted">{textOf(entry.fact)}</p>
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

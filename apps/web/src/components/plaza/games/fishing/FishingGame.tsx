import { avatarColor, catalogItem, fishing } from '@family-tree/plaza';
import { useQueryClient } from '@tanstack/react-query';
import {
  Anchor,
  BookOpen,
  Coins,
  Crown,
  Gift,
  HandHelping,
  Redo,
  RefreshCw,
  RotateCcw,
  Sailboat,
  Sparkles,
  Timer,
  Undo2,
  UserPlus,
  Wand,
  Zap,
} from 'lucide-react';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Sheet } from '@/components/ui/sheet';
import { useCompact } from '@/lib/media';
import { cn } from '@/lib/utils';
import * as m from '@/paraglide/messages.js';
import { getLocale } from '@/paraglide/runtime.js';
import { Stick } from '../../controls/Joystick';
import { detectQuality } from '../../quality';
import { InvitePanel } from '../../room/InvitePanel';
import { RarityBadge } from '../../ui/Closet';
import { catalogName, ItemIcon, textOf } from '../../ui/ItemIcon';
import type { GameViewProps } from '../registry';
import { type Camera, cameraFor, drawnLength, drawScene, type Scene, seatOf } from './draw';
import { FishDex } from './FishDex';
import { FishPortrait } from './FishPortrait';
import { TackleSheetBody, useCurrentBait } from './TackleSheet';

/**
 * 釣り場（rnakaa/family-tree#33）。横から見た海の中で、エサを動かして魚を釣る。
 * 魚がいつ食いつくか・釣れたかどうかはサーバーが決める。画面が送るのは、投げる力・エサを動かす向き・
 * アワセ・巻いた回数（0.1秒ごとにまとめて）だけ。
 */

/** 対決の釣り場では、釣りの勝負（#41）の点数と残り時間も届く。 */
type State = fishing.FishingState & { contest?: fishing.FishingContest };
type Phase = fishing.FishingPhase;

function isState(value: unknown): value is State {
  return !!value && typeof value === 'object' && 'anglers' in value && 'fish' in value;
}

const coarse = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches;

/** 力は、押しているあいだ 0 → 1 → 0 と行き来する（片道 0.8秒）。 */
const CHARGE_MS = 800;

function powerAt(ms: number): number {
  const t = (ms % (CHARGE_MS * 2)) / CHARGE_MS;
  return t <= 1 ? t : 2 - t;
}

/** エサが飛んでいく時間。 */
const FLIGHT_MS = 650;

/** エサが水の中にあって、動かせる場面。 */
const inWater = new Set<Phase>(['sinking', 'search', 'nibble', 'bite']);

const hints: Record<Phase, () => string> = {
  ready: m.fishing_hint_ready,
  sinking: m.fishing_hint_sinking,
  search: m.fishing_hint_search,
  nibble: m.fishing_hint_nibble,
  bite: m.fishing_hint_bite,
  fight: m.fishing_hint_fight,
  caught: m.fishing_caught,
  escaped: m.fishing_escaped,
  missed: m.fishing_missed,
};

const distanceLabel: Record<fishing.DistanceZone, () => string> = {
  near: m.fishing_zone_near,
  mid: m.fishing_zone_mid,
  offshore: m.fishing_zone_offshore,
};

const depthLabel: Record<fishing.DepthZone, () => string> = {
  surface: m.fishing_zone_surface,
  middle: m.fishing_zone_middle,
  deep: m.fishing_zone_deep,
  abyss: m.fishing_zone_abyss,
};

/** 目標へ近づける（rate が大きいほど、すぐ追いつく）。 */
function approach(from: number, to: number, rate: number, dt: number): number {
  return from + (to - from) * (1 - Math.exp(-rate * dt));
}

function unit(value: number): number {
  return Math.max(-1, Math.min(1, value));
}

/** 自分の操作（キーとスティック）。 */
interface Controls {
  left: boolean;
  right: boolean;
  up: boolean;
  down: boolean;
  /** スティック（-1〜1、y は下が正）。 */
  stick: { x: number; y: number };
}

/** 画面の上でなめらかに動かす物（届いた状態のあいだを埋める）。 */
interface Motion {
  bait: { x: number; y: number } | null;
  /** いっしょに釣っている人のエサ（#36）。 */
  others: Map<string, { x: number; y: number }>;
  fish: Map<number, Scene['fish'][number]>;
  /** 投げたエサが飛んでいるところ。 */
  flight: { x: number; start: number } | null;
  splash: { x: number; at: number } | null;
  /** 力をため始めた時刻（ためていなければ null）。 */
  charge: number | null;
}

export function FishingGame({ room, state: raw, selfId, send }: GameViewProps) {
  const state = isState(raw) ? raw : null;
  const me = state?.anglers.find((angler) => angler.id === selfId) ?? null;
  const phase: Phase = me?.phase ?? 'ready';
  const gear = state?.gear[selfId] ?? fishing.starterGear;
  // 部屋の人の名前と服の色（いっしょに釣る人のエサに添える）。
  const people = new Map(
    room.members.map((member) => [
      member.id,
      { name: member.name, color: member.avatar ? avatarColor(member.avatar) : '#5b7fb8' },
    ]),
  );

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const gaugeRef = useRef<HTMLSpanElement>(null);
  const sendRef = useRef(send);
  sendRef.current = send;
  const phaseRef = useRef(phase);
  phaseRef.current = phase;
  const [charging, setCharging] = useState(false);
  const [dexOpen, setDexOpen] = useState(false);
  const [tackleOpen, setTackleOpen] = useState(false);
  const [inviteOpen, setInviteOpen] = useState(false);
  const currentBait = useCurrentBait();
  const compact = useCompact();
  const queryClient = useQueryClient();
  // 解像度は、ひろばと同じ目安で（GPUのない端末では上げない）。
  const [quality] = useState(detectQuality);
  const controls = useRef<Controls>({
    left: false,
    right: false,
    up: false,
    down: false,
    stick: { x: 0, y: 0 },
  }).current;
  const motion = useRef<Motion>({
    bait: null,
    others: new Map(),
    fish: new Map(),
    flight: null,
    splash: null,
    charge: null,
  }).current;
  // 描く係が毎フレーム読む、いちばん新しい状態。
  const live = useRef({ state, received: performance.now(), selfId, people, gear });
  const offset = useRef(0);
  // biome-ignore lint/correctness/useExhaustiveDependencies: 名前と色は、部屋の人が変わったときに
  useEffect(() => {
    live.current = { state, received: performance.now(), selfId, people, gear };
    if (state) offset.current = state.now - Date.now();
  }, [state, selfId, room.members, gear]);

  // 投げたらエサを1つ使うので、少しあとで持ち物を読み直す（残りの数）。
  useEffect(() => {
    if (phase !== 'sinking') return;
    const timer = setTimeout(
      () => void queryClient.invalidateQueries({ queryKey: ['plaza-inventory'] }),
      800,
    );
    return () => clearTimeout(timer);
  }, [phase, queryClient]);

  // 釣ったものの記録が終わったら、図鑑を読み直す。
  const recordedId = me?.catch?.id ?? null;
  useEffect(() => {
    if (recordedId) void queryClient.invalidateQueries({ queryKey: ['fishing-dex'] });
  }, [recordedId, queryClient]);

  // 場面が変わったとき：投げたのに飛ぶところを見ていなければ（キーで投げた直後など）ここで飛ばす。
  // エサが水から出たら、スティックを離したことにする（スティックが消えて、離したと届かないため）。
  const lastPhase = useRef<Phase | null>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: 場面が変わったときだけ
  useEffect(() => {
    const before = lastPhase.current;
    lastPhase.current = phase;
    const landed = live.current.state?.anglers.find((angler) => angler.id === selfId)?.bait;
    if (before === 'ready' && phase === 'sinking' && landed && !motion.flight) {
      motion.flight = { x: landed.x, start: performance.now() };
    }
    if (phase !== 'ready' && motion.charge !== null) {
      motion.charge = null;
      setCharging(false);
    }
    if (!inWater.has(phase)) controls.stick = { x: 0, y: 0 };
  }, [phase]);

  // 描く（画面の速さで）。
  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    let frame = 0;
    let last = performance.now();
    let camera: Camera | null = null;

    const sceneAt = (now: number, dt: number): Scene => {
      const { state: current, received, selfId: self, people: names, gear: tackle } = live.current;
      const angler = current?.anglers.find((entry) => entry.id === self) ?? null;
      const boat = current?.boat ?? null;
      const tip = seatOf(0, boat).tip;
      let bait: { x: number; y: number } | null = null;
      if (motion.flight) {
        const t = (now - motion.flight.start) / FLIGHT_MS;
        if (t < 1) {
          const span = Math.abs(motion.flight.x - tip.x);
          const lift = Math.sin(Math.PI * t) * (0.6 + Math.min(span, 30) * 0.12);
          bait = {
            x: tip.x + (motion.flight.x - tip.x) * t,
            y: tip.y * (1 - t) - lift,
          };
        } else {
          motion.splash = { x: motion.flight.x, at: now };
          motion.bait = { x: motion.flight.x, y: 0 };
          motion.flight = null;
        }
      }
      if (!bait) {
        const target = angler?.bait ?? null;
        if (!target) motion.bait = null;
        else if (!motion.bait) motion.bait = { ...target };
        else {
          motion.bait = {
            x: approach(motion.bait.x, target.x, 12, dt),
            y: approach(motion.bait.y, target.y, 12, dt),
          };
        }
        bait = motion.bait;
      }
      // 魚は、届いた位置から少し先を読んで、なめらかに追う。
      // つついている魚は、口がエサに届くところに描く（魚は大きめに描くので、サーバーの位置のままだと離れて見える）。
      const since = Math.min(0.25, Math.max(0, (now - received) / 1000));
      const seen = new Set<number>();
      let hooked: Scene['fish'][number] | null = null;
      for (const fish of current?.fish ?? []) {
        seen.add(fish.id);
        const swimming = fish.mode === 'roam' || fish.mode === 'approach' || fish.mode === 'flee';
        const pace = fish.mode === 'flee' ? 2.2 : 1;
        let x = fish.x + (swimming ? fish.vx * pace * since : 0);
        let y = fish.y + (swimming ? fish.vy * since : 0);
        if (bait && (fish.mode === 'nibble' || fish.mode === 'bite')) {
          const facing = fish.vx >= 0 ? 1 : -1;
          const peck = fish.mode === 'nibble' ? Math.max(0, Math.sin(now / 110)) * 0.07 : 0;
          x = bait.x - facing * (drawnLength(fish.length) * 0.45 + 0.03 - peck);
          y = bait.y + 0.12;
        }
        const shown = motion.fish.get(fish.id);
        if (!shown) {
          motion.fish.set(fish.id, { ...fish, x, y, alpha: 0 });
          continue;
        }
        shown.x = approach(shown.x, x, 10, dt);
        shown.y = approach(shown.y, y, 10, dt);
        shown.vx = fish.vx;
        shown.mode = fish.mode;
        shown.alpha = Math.min(1, shown.alpha + dt * 2.5);
        if (fish.mode === 'hooked') hooked = shown;
      }
      for (const id of motion.fish.keys()) if (!seen.has(id)) motion.fish.delete(id);
      // ひっぱり合いでは、糸の先は、かかった魚の口。
      if (hooked && angler?.phase === 'fight') {
        const facing = hooked.vx >= 0 ? 1 : -1;
        bait = { x: hooked.x + facing * drawnLength(hooked.length) * 0.42, y: hooked.y };
      }
      // いっしょに釣っている人（#36）：エサは、届いた位置をなめらかに追う。
      const others: Scene['anglers'] = [];
      for (const entry of current?.anglers ?? []) {
        if (entry.id === self) continue;
        let shown = motion.others.get(entry.id) ?? null;
        if (!entry.bait) motion.others.delete(entry.id);
        else if (!shown) {
          shown = { ...entry.bait };
          motion.others.set(entry.id, shown);
        } else {
          shown.x = approach(shown.x, entry.bait.x, 12, dt);
          shown.y = approach(shown.y, entry.bait.y, 12, dt);
        }
        const person = names.get(entry.id);
        others.push({
          id: entry.id,
          color: person?.color ?? '#5b7fb8',
          name: person?.name ?? '?',
          self: false,
          bait: entry.bait ? shown : null,
          phase: entry.phase,
          progress: entry.progress,
          running: entry.running,
        });
      }
      const mine = names.get(self);
      return {
        anglers: [
          {
            id: self,
            color: mine?.color ?? '#5b7fb8',
            name: mine?.name ?? '',
            self: true,
            bait,
            phase: angler?.phase ?? 'ready',
            progress: angler?.progress ?? 0,
            running: angler?.running ?? false,
          },
          ...others,
        ],
        fish: [...motion.fish.values()],
        aim:
          motion.charge !== null
            ? fishing.castTarget(tackle, powerAt(now - motion.charge), boat)
            : null,
        splash:
          motion.splash && now - motion.splash.at < 900
            ? { x: motion.splash.x, ms: now - motion.splash.at }
            : null,
        boat,
      };
    };

    const draw = (now: number) => {
      frame = requestAnimationFrame(draw);
      const dt = Math.min(0.1, Math.max(0, (now - last) / 1000));
      last = now;
      const width = canvas.clientWidth;
      const height = canvas.clientHeight;
      if (width === 0 || height === 0) return;
      const ratio = Math.min(quality.dpr[1], window.devicePixelRatio || 1);
      const pixelWidth = Math.round(width * ratio);
      const pixelHeight = Math.round(height * ratio);
      if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
        canvas.width = pixelWidth;
        canvas.height = pixelHeight;
      }
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      const scene = sceneAt(now, dt);
      const target = cameraFor(scene, width, height, live.current.gear.castDistance);
      camera = camera
        ? {
            x: approach(camera.x, target.x, 5, dt),
            y: approach(camera.y, target.y, 5, dt),
            scale: approach(camera.scale, target.scale, 4, dt),
          }
        : target;
      drawScene(ctx, width, height, scene, camera, now);
      // 力のゲージは描き直さずに、じかに動かす。
      const gauge = gaugeRef.current;
      if (gauge && motion.charge !== null) {
        gauge.style.setProperty('--power', String(powerAt(now - motion.charge)));
      }
    };
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, [motion, quality]);

  // 動かす向きと、巻いた回数を、0.1秒ごとに送る。
  // エサが水の中にないときは動かせないので、止まったことだけ送る（送る数を、サーバーの上限より少なく保つ）。
  const lastMove = useRef({ dx: 0, dy: 0 });
  const clicks = useRef(0);
  // 手伝う（#36）：大物とひっぱり合っている人と、手伝って巻いた回数。
  const help = useRef<{ target: string | null; clicks: number }>({ target: null, clicks: 0 });
  useEffect(() => {
    const timer = setInterval(() => {
      const water = inWater.has(phaseRef.current);
      const dx = water
        ? unit((controls.right ? 1 : 0) - (controls.left ? 1 : 0) + controls.stick.x)
        : 0;
      const dy = water
        ? unit((controls.down ? 1 : 0) - (controls.up ? 1 : 0) + controls.stick.y)
        : 0;
      const move = { dx: Math.round(dx * 100) / 100, dy: Math.round(dy * 100) / 100 };
      if (move.dx !== lastMove.current.dx || move.dy !== lastMove.current.dy) {
        lastMove.current = move;
        sendRef.current({ type: 'move', ...move });
      }
      if (clicks.current > 0) {
        sendRef.current({ type: 'reel', count: clicks.current });
        clicks.current = 0;
      }
      if (help.current.clicks > 0 && help.current.target) {
        sendRef.current({ type: 'help', target: help.current.target, count: help.current.clicks });
        help.current.clicks = 0;
      }
    }, 100);
    return () => clearInterval(timer);
  }, [controls]);

  // 押す（ボタン・スペース）：場面ごとに、投げる力をためる・アワセる・巻く。
  const actions = useRef({
    press() {
      const current = phaseRef.current;
      if (current === 'ready') {
        if (motion.charge !== null || motion.flight) return;
        motion.charge = performance.now();
        setCharging(true);
      } else if (inWater.has(current)) {
        sendRef.current({ type: 'hook' });
      } else if (current === 'fight') {
        clicks.current += 1;
      }
    },
    /** ためていた力を捨てる（画面の外へ出たとき）。 */
    cancel() {
      if (motion.charge === null) return;
      motion.charge = null;
      setCharging(false);
    },
    release() {
      if (motion.charge === null) return;
      const power = powerAt(performance.now() - motion.charge);
      motion.charge = null;
      setCharging(false);
      if (phaseRef.current !== 'ready') return;
      motion.flight = {
        x: fishing.castTarget(live.current.gear, power, live.current.state?.boat ?? null),
        start: performance.now(),
      };
      sendRef.current({ type: 'cast', power: Math.round(power * 1000) / 1000 });
    },
  }).current;

  // キー：矢印・WASD でエサを動かし、スペースで押す。
  useEffect(() => {
    const key = (event: KeyboardEvent, down: boolean) => {
      const target = event.target as HTMLElement | null;
      if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;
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
          controls.up = down;
          break;
        case 'ArrowDown':
        case 'KeyS':
          controls.down = down;
          break;
        case 'Space':
          if (!event.repeat) {
            if (down) actions.press();
            else actions.release();
          }
          break;
        default:
          return;
      }
      event.preventDefault();
    };
    const down = (event: KeyboardEvent) => key(event, true);
    const up = (event: KeyboardEvent) => key(event, false);
    // 画面の外へ出たら、押しっぱなしのキーを離したことにする。
    const blur = () => {
      controls.left = controls.right = controls.up = controls.down = false;
      actions.cancel();
    };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    window.addEventListener('blur', blur);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('blur', blur);
    };
  }, [controls, actions]);

  const bait = me?.bait ?? null;
  const serverNow = Date.now() + offset.current;
  const fightLeft = me?.fightEndsAt
    ? Math.max(0, Math.ceil((me.fightEndsAt - serverNow) / 1000))
    : 0;
  const again = () => send({ type: 'again' });
  // いっしょに釣る（#36）。
  const isHost = room.host === selfId;
  const crew = state?.anglers.length ?? 1;
  const boat = state?.boat ?? null;
  const hostName = people.get(room.host)?.name ?? '';
  // 釣りの勝負（対決、#41）。
  const contest = state?.contest ?? null;
  const duel = room.kind === 'duel';
  const helpTarget =
    phase === 'fight'
      ? undefined
      : state?.anglers.find(
          (angler) => angler.id !== selfId && angler.phase === 'fight' && angler.big,
        );
  help.current.target = helpTarget?.id ?? null;
  const helpLeft = helpTarget?.fightEndsAt
    ? Math.max(0, Math.ceil((helpTarget.fightEndsAt - serverNow) / 1000))
    : 0;
  // 手伝った人が釣り上げたら、しばらく知らせる。
  const [helped, setHelped] = useState<{ name: string; fish: string } | null>(null);
  const seenCatches = useRef(new Set<string>());
  // biome-ignore lint/correctness/useExhaustiveDependencies: 釣れたものが変わったときだけ
  useEffect(() => {
    for (const angler of state?.anglers ?? []) {
      const fishCatch = angler.catch;
      if (angler.id === selfId || angler.phase !== 'caught' || !fishCatch) continue;
      const key = `${angler.id}:${angler.phaseAt}`;
      if (seenCatches.current.has(key)) continue;
      seenCatches.current.add(key);
      if (!fishCatch.helpers.includes(selfId)) continue;
      const species = fishing.fishSpeciesById(fishCatch.species);
      setHelped({
        name: people.get(angler.id)?.name ?? '',
        fish: species ? textOf(species.name) : fishCatch.species,
      });
    }
  }, [state?.anglers.map((angler) => `${angler.id}:${angler.phase}:${angler.phaseAt}`).join()]);
  useEffect(() => {
    if (!helped) return;
    const timer = setTimeout(() => setHelped(null), 5000);
    return () => clearTimeout(timer);
  }, [helped]);
  // かかっているのが魚でない（海の底の物に引っかかった）か。
  const hookedId = state?.fish.find((fish) => fish.mode === 'hooked')?.species;
  const hookedSpecies = hookedId ? fishing.fishSpeciesById(hookedId) : undefined;
  const snagged = phase === 'fight' && !!hookedSpecies && fishing.kindOf(hookedSpecies) !== 'fish';
  const hint =
    phase === 'fight' && snagged
      ? m.fishing_hint_snag()
      : phase === 'fight' && me?.running
        ? m.fishing_hint_running()
        : hints[phase]();

  return (
    <div
      className="absolute inset-0 select-none overflow-hidden bg-[#0b2a45]"
      data-testid="fishing"
      data-phase={state ? phase : 'loading'}
    >
      <canvas ref={canvasRef} className="absolute inset-0 size-full" aria-hidden />

      {state && me && (
        <>
          {/* 上：エサのいる所と、いまどうするか */}
          <div className="pointer-events-none absolute inset-x-0 top-[calc(max(0.75rem,env(safe-area-inset-top))+3.25rem)] z-10 flex flex-col items-center gap-2 px-3 md:top-[5.25rem]">
            {contest && (
              <ContestBar contest={contest} now={serverNow} people={people} selfId={selfId} />
            )}
            {bait && inWater.has(phase) && (
              <p
                data-testid="fishing-depth"
                className="glass rounded-full px-3 py-1 text-xs tabular-nums text-ink"
              >
                <span className="font-medium">
                  {m.fishing_where({
                    distance: distanceLabel[fishing.distanceZoneOf(bait.x)](),
                    depth: depthLabel[fishing.depthZoneOf(bait.y)](),
                  })}
                </span>
                <span className="mx-1.5 text-subtle">·</span>
                {m.fishing_depth({ depth: bait.y.toFixed(1) })}
                <span className="mx-1.5 text-subtle">·</span>
                {m.fishing_distance({ distance: bait.x.toFixed(1) })}
              </p>
            )}
            {phase === 'fight' && <FightMeter progress={me.progress} secondsLeft={fightLeft} />}
            {helpTarget && (
              <FightMeter
                progress={helpTarget.progress}
                secondsLeft={helpLeft}
                label={m.fishing_help_hint({ name: people.get(helpTarget.id)?.name ?? '' })}
                testId="fishing-help-meter"
              />
            )}
            {phase !== 'caught' && phase !== 'escaped' && (
              <p
                aria-live="polite"
                data-testid="fishing-hint"
                data-running={phase === 'fight' && me.running}
                className={cn(
                  'rounded-full px-4 py-1.5 text-center text-sm font-medium',
                  phase === 'bite'
                    ? 'fishing-bite bg-amber-300 text-lg font-bold text-amber-950'
                    : phase === 'fight' && me.running && !snagged
                      ? 'fishing-bite bg-rose-500 font-bold text-white'
                      : 'bg-black/45 text-white',
                )}
              >
                {hint}
              </p>
            )}
            {/* ボート（#36）：2人以上なら、ホストが沖へ出せる。 */}
            {phase === 'ready' && (
              <div
                className="flex flex-wrap items-center justify-center gap-2"
                data-testid="fishing-crew"
                data-boat={boat ? 'true' : 'false'}
                data-crew={crew}
              >
                {boat && (
                  <span className="glass flex items-center gap-1 rounded-full px-3 py-1 text-xs text-ink">
                    <Anchor className="size-3.5" aria-hidden />
                    {m.fishing_on_boat()}
                  </span>
                )}
                {isHost && !boat && crew >= fishing.FISHING.boatCrew && (
                  <Button
                    variant="primary"
                    size="sm"
                    className="pointer-events-auto"
                    data-testid="fishing-boat"
                    onClick={() => send({ type: 'boat' })}
                  >
                    <Sailboat className="size-4" aria-hidden />
                    {m.fishing_boat()}
                  </Button>
                )}
                {isHost && boat && (
                  <Button
                    variant="outline"
                    size="sm"
                    className="pointer-events-auto"
                    data-testid="fishing-shore"
                    onClick={() => send({ type: 'shore' })}
                  >
                    {m.fishing_shore()}
                  </Button>
                )}
                {!isHost && !boat && crew >= fishing.FISHING.boatCrew && (
                  <span className="rounded-full bg-black/40 px-3 py-1 text-xs text-white">
                    {m.fishing_boat_host({ host: hostName })}
                  </span>
                )}
                {crew < fishing.FISHING.boatCrew && !duel && (
                  <>
                    <span className="rounded-full bg-black/40 px-3 py-1 text-xs text-white">
                      {m.fishing_boat_alone()}
                    </span>
                    <Button
                      variant="outline"
                      size="sm"
                      className="pointer-events-auto"
                      data-testid="fishing-invite-button"
                      onClick={() => setInviteOpen(true)}
                    >
                      <UserPlus className="size-4" aria-hidden />
                      {m.fishing_invite()}
                    </Button>
                  </>
                )}
              </div>
            )}
            {helped && (
              <p
                role="status"
                data-testid="fishing-helped"
                className="glass flex animate-rise-in items-center gap-1.5 rounded-full px-4 py-1.5 text-sm font-medium text-ink"
              >
                <HandHelping className="size-4 text-accent" aria-hidden />
                {m.fishing_helped({ name: helped.name, fish: helped.fish })}
              </p>
            )}
          </div>
          <Sheet
            open={inviteOpen}
            onOpenChange={setInviteOpen}
            title={m.fishing_invite()}
            compact={compact}
          >
            <div className="p-5 pt-6" data-testid="fishing-invite">
              <div className="mb-3 flex items-center justify-end">
                <Button variant="quiet" size="sm" onClick={() => setInviteOpen(false)}>
                  {m.tackle_close()}
                </Button>
              </div>
              <InvitePanel room={room} />
            </div>
          </Sheet>

          {contest?.over && (
            <ContestResult
              contest={contest}
              people={people}
              selfId={selfId}
              isHost={isHost}
              send={send}
            />
          )}

          {/* 右上：釣り道具と図鑑 */}
          <div className="absolute right-3 top-[max(0.75rem,env(safe-area-inset-top))] z-10 flex gap-2 md:top-[5.25rem]">
            <button
              type="button"
              onClick={() => setTackleOpen(true)}
              data-testid="fishing-tackle-button"
              className="glass flex items-center gap-1.5 rounded-full py-2 pl-3 pr-4 text-sm text-ink"
            >
              <Wand className="size-4" aria-hidden />
              {m.fishing_tackle()}
            </button>
            <button
              type="button"
              onClick={() => setDexOpen(true)}
              data-testid="fishing-dex-button"
              className="glass flex items-center gap-1.5 rounded-full py-2 pl-3 pr-4 text-sm text-ink"
            >
              <BookOpen className="size-4" aria-hidden />
              {m.fishing_dex()}
            </button>
          </div>
          <Sheet
            open={tackleOpen}
            onOpenChange={setTackleOpen}
            title={m.tackle_title()}
            compact={compact}
          >
            <div className="p-5 pt-6">
              <div className="mb-3 flex items-center justify-between gap-2">
                <h2 className="serif text-2xl text-ink">{m.tackle_title()}</h2>
                <Button variant="quiet" size="sm" onClick={() => setTackleOpen(false)}>
                  {m.tackle_close()}
                </Button>
              </div>
              <TackleSheetBody onChanged={() => send({ type: 'gear' })} />
            </div>
          </Sheet>
          <Sheet open={dexOpen} onOpenChange={setDexOpen} title={m.dex_title()} compact={compact}>
            <div className="p-5 pt-6">
              <div className="mb-3 flex items-center justify-between gap-2">
                <h2 className="serif text-2xl text-ink">{m.dex_title()}</h2>
                <Button variant="quiet" size="sm" onClick={() => setDexOpen(false)}>
                  {m.dex_close()}
                </Button>
              </div>
              <FishDex />
            </div>
          </Sheet>

          {/* 下：エサを動かすスティック（スマホ）と、押すボタン */}
          {coarse && inWater.has(phase) && (
            <Stick
              label={m.fishing_stick()}
              className="bottom-[calc(6.25rem+env(safe-area-inset-bottom))] left-5 z-20"
              onChange={(x, y) => {
                controls.stick = { x, y };
              }}
            />
          )}
          <div className="pointer-events-none absolute inset-x-0 bottom-[calc(6rem+env(safe-area-inset-bottom))] z-10 flex items-end justify-end gap-3 px-5 md:bottom-6">
            {!coarse && phase !== 'caught' && phase !== 'escaped' && (
              <p className="mr-auto hidden self-center rounded-full bg-black/40 px-3 py-1 text-xs text-white/85 md:block">
                {m.fishing_keys()}
              </p>
            )}
            {phase === 'ready' && (
              <p
                data-testid="fishing-bait"
                className="pointer-events-auto self-center rounded-full bg-black/45 px-3 py-1 text-xs text-white"
              >
                {m.fishing_bait_now({ name: currentBait.name })}
                {currentBait.count !== null && (
                  <span className="ml-1 opacity-80">
                    {m.tackle_bait_count({ count: currentBait.count })}
                  </span>
                )}
              </p>
            )}
            {phase === 'ready' && (
              <button
                type="button"
                data-testid="fishing-cast"
                aria-label={m.fishing_cast()}
                onPointerDown={(event) => {
                  event.currentTarget.setPointerCapture(event.pointerId);
                  actions.press();
                }}
                onPointerUp={() => actions.release()}
                onPointerCancel={() => actions.release()}
                onClick={(event) => {
                  // キーボード（Enter）で押したときは、ほどほどの力で投げる。
                  if (event.detail !== 0 || motion.flight) return;
                  motion.charge = performance.now() - CHARGE_MS / 2;
                  actions.release();
                }}
                onContextMenu={(event) => event.preventDefault()}
                className="fishing-button pointer-events-auto relative grid size-24 touch-none place-items-center rounded-full md:size-20"
              >
                <span
                  ref={gaugeRef}
                  aria-hidden
                  className={cn('fishing-gauge', charging && 'fishing-gauge--on')}
                />
                <span className="flex flex-col items-center gap-0.5 text-sm font-semibold">
                  <Redo className="size-6" aria-hidden />
                  {m.fishing_cast()}
                </span>
              </button>
            )}
            {inWater.has(phase) && (
              <ActionButton
                testId="fishing-hook"
                label={m.fishing_hook()}
                icon={<Zap className="size-6" aria-hidden />}
                tone={phase === 'bite' ? 'bite' : 'plain'}
                onPress={() => actions.press()}
              />
            )}
            {helpTarget && (
              <ActionButton
                testId="fishing-help"
                label={m.fishing_help()}
                icon={<HandHelping className="size-6" aria-hidden />}
                tone="reel"
                onPress={() => {
                  help.current.clicks += 1;
                }}
              />
            )}
            {phase === 'fight' && (
              <ActionButton
                testId="fishing-reel"
                label={m.fishing_reel()}
                icon={<RefreshCw className="size-6" aria-hidden />}
                tone="reel"
                onPress={() => actions.press()}
              />
            )}
          </div>

          {phase === 'caught' && me.catch && (
            <CatchCard
              key={me.phaseAt}
              fishCatch={me.catch}
              helperNames={me.catch.helpers.map((id) => people.get(id)?.name ?? '?')}
              send={send}
              onAgain={again}
            />
          )}
          {phase === 'escaped' && (
            <div className="pointer-events-none absolute inset-x-0 bottom-[calc(6rem+env(safe-area-inset-bottom))] z-20 flex justify-center px-4 md:bottom-8">
              <div
                role="status"
                data-testid="fishing-escaped"
                className="glass pointer-events-auto w-full max-w-sm animate-rise-in rounded-[24px] p-5 text-center"
              >
                <p className="serif text-2xl text-ink">{m.fishing_escaped()}</p>
                <Button
                  variant="primary"
                  className="mt-4"
                  data-testid="fishing-again"
                  onClick={again}
                >
                  <RotateCcw className="size-4" aria-hidden />
                  {m.fishing_again()}
                </Button>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}

/** アワセ・巻く（押すたびに数える）。食いついたときは光り、巻くときは色が変わる。 */
function ActionButton({
  testId,
  label,
  icon,
  tone,
  onPress,
}: {
  testId: string;
  label: string;
  icon: ReactNode;
  tone: 'plain' | 'bite' | 'reel';
  onPress: () => void;
}) {
  return (
    <button
      type="button"
      data-testid={testId}
      onClick={onPress}
      onContextMenu={(event) => event.preventDefault()}
      data-tone={tone}
      className="fishing-button pointer-events-auto grid size-24 touch-manipulation place-items-center rounded-full transition-transform active:scale-90 md:size-20"
    >
      <span className="flex flex-col items-center gap-0.5 text-sm font-semibold">
        {icon}
        {label}
      </span>
    </button>
  );
}

/** ひっぱり合い：どこまで巻けたかと、残りの時間（手伝うときは、手伝う相手のぶん）。 */
function FightMeter({
  progress,
  secondsLeft,
  label,
  testId = 'fishing-fight',
}: {
  progress: number;
  secondsLeft: number;
  label?: string;
  testId?: string;
}) {
  return (
    <div className="glass w-full max-w-sm rounded-[18px] px-4 py-2.5" data-testid={testId}>
      <div className="flex justify-between gap-2 text-xs text-muted">
        <span>{label ?? m.fishing_reeling()}</span>
        <span className="tabular-nums">{m.fishing_time_left({ seconds: secondsLeft })}</span>
      </div>
      <div
        role="progressbar"
        aria-label={m.fishing_reeling()}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(progress * 100)}
        className="mt-1.5 h-3 overflow-hidden rounded-full bg-sunken"
      >
        <div
          className="h-full rounded-full bg-gradient-to-r from-rose-400 via-amber-300 to-emerald-400 transition-[width] duration-100"
          style={{ width: `${Math.round(progress * 100)}%` }}
        />
      </div>
    </div>
  );
}

/** 釣りの勝負（#41）：残り時間と、2人の点数（釣った魚の重さの合計と数）。 */
function ContestBar({
  contest,
  now,
  people,
  selfId,
}: {
  contest: fishing.FishingContest;
  now: number;
  people: Map<string, { name: string; color: string }>;
  selfId: string;
}) {
  const left = Math.max(0, contest.endsAt - now);
  const time = `${Math.floor(left / 60_000)}:${String(Math.floor((left % 60_000) / 1000)).padStart(2, '0')}`;
  return (
    <div
      data-testid="fishing-contest"
      data-over={contest.over}
      className="glass flex flex-wrap items-center justify-center gap-x-3 gap-y-1 rounded-[18px] px-4 py-1.5 text-sm tabular-nums text-ink"
    >
      <span className="flex items-center gap-1 font-medium">
        <Timer className="size-4 text-accent" aria-hidden />
        {contest.over ? m.fishing_contest_over() : m.fishing_contest_left({ time })}
      </span>
      {Object.entries(contest.scores).map(([id, score]) => (
        <span
          key={id}
          data-testid="fishing-contest-score"
          data-player={id}
          className={cn('flex items-center gap-1', id === selfId && 'font-medium')}
        >
          <span
            className="size-2.5 rounded-full"
            style={{ background: people.get(id)?.color }}
            aria-hidden
          />
          <span translate="no">{people.get(id)?.name ?? ''}</span>
          {m.fishing_contest_score({ weight: weightText(score.weight), count: score.count })}
        </span>
      ))}
    </div>
  );
}

/** 釣りの勝負の結果。ホストは「もう一回」「待合へ戻る」を選べる。 */
function ContestResult({
  contest,
  people,
  selfId,
  isHost,
  send,
}: {
  contest: fishing.FishingContest;
  people: Map<string, { name: string; color: string }>;
  selfId: string;
  isHost: boolean;
  send: (action: Record<string, unknown>) => void;
}) {
  const playing = selfId in contest.scores;
  const title =
    contest.winner === null
      ? m.game_draw()
      : !playing
        ? m.game_winner({ name: people.get(contest.winner)?.name ?? '' })
        : contest.winner === selfId
          ? m.game_you_win()
          : m.game_you_lose();
  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-[calc(6rem+env(safe-area-inset-bottom))] z-20 flex justify-center px-4 md:bottom-8">
      <div
        role="status"
        data-testid="fishing-contest-result"
        data-winner={contest.winner ?? ''}
        className="glass pointer-events-auto w-full max-w-sm animate-rise-in rounded-[24px] p-5 text-center"
      >
        <p className="serif text-2xl text-ink">{title}</p>
        <p className="mt-1 text-sm text-muted">{m.fishing_contest_rule()}</p>
        <ul className="mt-3 flex flex-col gap-1 text-sm tabular-nums text-ink">
          {Object.entries(contest.scores)
            .sort(([, a], [, b]) => b.weight - a.weight || b.biggest - a.biggest)
            .map(([id, score]) => (
              <li key={id} className="flex items-center justify-between gap-2">
                <span className="flex min-w-0 items-center gap-1.5">
                  {id === contest.winner && <Crown className="size-4 text-accent" aria-hidden />}
                  <span className="truncate" translate="no">
                    {people.get(id)?.name ?? ''}
                  </span>
                </span>
                <span>
                  {m.fishing_contest_score({
                    weight: weightText(score.weight),
                    count: score.count,
                  })}
                </span>
              </li>
            ))}
        </ul>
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

function weightText(grams: number): string {
  if (grams < 1000) return m.fishing_grams({ weight: grams });
  const kilograms = new Intl.NumberFormat(getLocale(), { maximumFractionDigits: 1 }).format(
    grams / 1000,
  );
  return m.fishing_kilograms({ weight: kilograms });
}

/**
 * 釣れたもののカード。魚なら、とっておくか・はなすかを選ぶ（ウミガメなどは、はなすだけ）。
 * はずれ（長靴など）と宝箱は、見てから次を投げる。
 */
function CatchCard({
  fishCatch,
  helperNames,
  send,
  onAgain,
}: {
  fishCatch: fishing.FishCatch;
  /** 巻くのを手伝ってくれた人の名前（#36）。 */
  helperNames: string[];
  send: (action: Record<string, unknown>) => void;
  onAgain: () => void;
}) {
  const species = fishing.fishSpeciesById(fishCatch.species);
  const recorded = fishCatch.id !== null;
  const isFish = fishCatch.kind === 'fish';
  const releaseOnly = species?.releaseOnly === true;
  // 記録がいつまでも終わらない（サーバーの具合が悪い）ときも、次を投げられるようにする。
  const [late, setLate] = useState(false);
  useEffect(() => {
    if (recorded) return;
    const timer = setTimeout(() => setLate(true), 6000);
    return () => clearTimeout(timer);
  }, [recorded]);
  const title =
    fishCatch.kind === 'junk'
      ? m.fishing_junk()
      : fishCatch.kind === 'treasure'
        ? m.fishing_treasure()
        : m.fishing_caught();
  const choosing = isFish && recorded && fishCatch.kept === null;
  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-[calc(6rem+env(safe-area-inset-bottom))] z-20 flex justify-center px-4 md:bottom-8">
      <div
        role="status"
        data-testid="fishing-catch"
        data-species={fishCatch.species}
        data-kind={fishCatch.kind}
        className="glass pointer-events-auto w-full max-w-sm animate-rise-in rounded-[24px] p-5 text-center"
      >
        <p className="eyebrow">{title}</p>
        <FishPortrait species={fishCatch.species} animate className="mx-auto my-1 h-24 w-48" />
        <p className="serif text-3xl leading-tight text-ink" data-testid="fishing-catch-name">
          {species ? textOf(species.name) : fishCatch.species}
        </p>
        <div className="mt-2 flex flex-wrap items-center justify-center gap-2 text-sm text-muted">
          {isFish && <RarityBadge rarity={fishCatch.rarity} />}
          <span className="tabular-nums">
            {m.fishing_length({ length: fishCatch.length })} · {weightText(fishCatch.weight)}
          </span>
          {isFish && fishCatch.first && (
            <span
              data-testid="fishing-first"
              className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-800 dark:bg-amber-900/50 dark:text-amber-200"
            >
              <Sparkles className="size-3" aria-hidden />
              {m.fishing_first()}
            </span>
          )}
          {fishCatch.record && (
            <span
              data-testid="fishing-record"
              className="inline-flex items-center gap-1 rounded-full bg-sky-100 px-2 py-0.5 text-xs font-semibold text-sky-800 dark:bg-sky-900/50 dark:text-sky-200"
            >
              <Crown className="size-3" aria-hidden />
              {m.fishing_record()}
            </span>
          )}
        </div>
        {isFish && fishCatch.first && (
          <p className="mt-2 flex items-center justify-center gap-1 text-sm">
            {fishCatch.coins > 0 ? (
              <span className="flex items-center gap-1 font-semibold text-[#9a6a00] dark:text-[#ffd970]">
                <Coins className="size-3.5" aria-hidden />
                {m.stamp_reward({ count: fishCatch.coins })}
              </span>
            ) : (
              <span className="text-xs text-muted">{m.reward_capped()}</span>
            )}
          </p>
        )}
        {helperNames.length > 0 && (
          <p
            className="mt-2 flex items-center justify-center gap-1 text-sm text-muted"
            data-testid="fishing-helpers"
          >
            <HandHelping className="size-4 text-accent" aria-hidden />
            {m.fishing_helpers({
              names: new Intl.ListFormat(getLocale(), { style: 'short' }).format(helperNames),
            })}
          </p>
        )}
        {fishCatch.kind === 'junk' && (
          <p className="mt-2 text-sm text-muted">{m.fishing_junk_note()}</p>
        )}
        {fishCatch.kind === 'treasure' &&
          (recorded ? (
            <TreasurePrize prize={fishCatch.prize} />
          ) : (
            !late && <p className="mt-3 text-xs text-muted">{m.trolley_prize_wait()}</p>
          ))}
        {fishCatch.kind !== 'treasure' && !recorded && !late && (
          <p className="mt-3 text-xs text-muted">{m.fishing_recording()}</p>
        )}
        {choosing ? (
          releaseOnly ? (
            <>
              <p className="mt-3 text-xs text-subtle">{m.fishing_release_only()}</p>
              <Button
                variant="primary"
                className="mt-2"
                data-testid="fishing-release"
                onClick={() => send({ type: 'decide', keep: false })}
              >
                {m.fishing_release()}
              </Button>
            </>
          ) : (
            <>
              <p className="mt-3 text-xs text-subtle">{m.fishing_keep_note()}</p>
              <div className="mt-2 flex justify-center gap-2">
                <Button
                  variant="quiet"
                  data-testid="fishing-release"
                  onClick={() => send({ type: 'decide', keep: false })}
                >
                  {m.fishing_release()}
                </Button>
                <Button
                  variant="primary"
                  data-testid="fishing-keep"
                  onClick={() => send({ type: 'decide', keep: true })}
                >
                  {m.fishing_keep()}
                </Button>
              </div>
            </>
          )
        ) : (
          (recorded || late) && (
            <>
              {fishCatch.kept !== null && (
                <p className="mt-3 text-sm text-muted" data-testid="fishing-decided">
                  {fishCatch.kept ? m.fishing_kept() : m.fishing_released()}
                </p>
              )}
              <Button
                variant="primary"
                className="mt-3"
                data-testid="fishing-again"
                onClick={onAgain}
              >
                <RotateCcw className="size-4" aria-hidden />
                {m.fishing_again()}
              </Button>
            </>
          )
        )}
      </div>
    </div>
  );
}

/** 宝箱の中身（コイン・服や特別な品）。その日もう開けていたら、空っぽ。 */
function TreasurePrize({ prize }: { prize: fishing.FishCatch['prize'] }) {
  if (!prize) {
    return (
      <p className="mt-3 text-sm text-muted" data-testid="fishing-prize-empty">
        {m.fishing_treasure_empty()}
      </p>
    );
  }
  const item = prize.item ? catalogItem(prize.item) : undefined;
  return (
    <div
      className="mt-3 flex items-center justify-center gap-2 text-sm"
      data-testid="fishing-prize"
      data-item={prize.item && !prize.duplicate ? prize.item : undefined}
    >
      {item ? (
        <>
          <ItemIcon item={item} size={28} />
          <span className="text-ink">{catalogName(item)}</span>
          <RarityBadge rarity={item.rarity} />
          {prize.duplicate && (
            <span className="text-xs text-muted">{m.chest_duplicate({ count: prize.coins })}</span>
          )}
        </>
      ) : (
        <span className="flex items-center gap-1 font-semibold text-[#9a6a00] dark:text-[#ffd970]">
          <Gift className="size-4" aria-hidden />
          {m.chest_coins({ count: prize.coins })}
        </span>
      )}
    </div>
  );
}

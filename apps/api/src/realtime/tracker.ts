import { type Emote, FOUNTAIN_RADIUS, portals, WALK_RADIUS } from '@family-tree/plaza';
import type { StatUpdate } from '../services/achievements.js';

/**
 * ひろばでの動きから、実績（rnakaa/family-tree#29）の数える物を出す。
 * 書くのは受け取り手（AchievementSink）に任せ、ここでは人ごとの途中の様子
 * （噴水のまわりを回った角度・じっとしている時間など）だけを持つ。
 */

export interface AchievementSink {
  /** 数える物を増やす（受け取り手が、まとめて書く）。 */
  record(userId: string, updates: StatUpdate[]): void;
  /** ひろばにいる（日付と時刻の実績を確かめる）。 */
  present(userId: string, now: number): void;
  /** ひろばを出た・切れた（ためたものを書く）。 */
  flush(userId: string): void;
}

/** 身ぶりを数えるのは1秒に1回まで（連打で稼げないように）。 */
const EMOTE_COUNT_MS = 1000;
/** 噴水のまわりを回ったと数える、噴水のふちからの幅。 */
const LAP_BAND = 5;
/** 噴水のそばで、じっとしている時間。 */
const FOUNTAIN_WAIT_MS = 60_000;
/** 噴水の「そば」（ふちからの距離）。 */
const FOUNTAIN_NEAR = 2.5;
/** 日付と時刻の実績を確かめる間隔。 */
const PRESENCE_MS = 60_000;
/** 1回の動きで数える距離の上限（ワープや、戻されたときの跳びを数えない）。 */
const MAX_STEP = 12;
const TURN = Math.PI * 2;

interface Visit {
  /** 噴水のまわりを回った角度（向きつき）。 */
  lap: number;
  lastAngle: number | null;
  edge: boolean;
  fountainWait: boolean;
  /** 最後に動いた時刻（じっとしている時間を数える）。 */
  stillSince: number;
  lastEmoteAt: number;
  lastPresentAt: number;
  portals: Set<string>;
}

export class PlazaTracker {
  private readonly visits = new Map<string, Visit>();

  constructor(private readonly sink: AchievementSink) {}

  /** ひろばに入った。いっしょにいる人と「会った」ことにし、いまの人数を数える。 */
  entered(userId: string, now: number, others: string[]): void {
    this.visits.set(userId, {
      lap: 0,
      lastAngle: null,
      edge: false,
      fountainWait: false,
      stillSince: now,
      lastEmoteAt: 0,
      lastPresentAt: now,
      portals: new Set(),
    });
    const crowd = others.length + 1;
    this.sink.record(userId, [
      { key: 'visits', add: 1 },
      { key: 'crowd', max: crowd },
      ...others.map((id) => ({ key: 'met' as const, member: id })),
    ]);
    for (const other of others) {
      this.sink.record(other, [
        { key: 'met', member: userId },
        { key: 'crowd', max: crowd },
      ]);
    }
    this.sink.present(userId, now);
  }

  left(userId: string): void {
    if (!this.visits.delete(userId)) return;
    this.sink.flush(userId);
  }

  /** ひろばの中を動いた（サーバーが直したあとの位置）。 */
  moved(
    userId: string,
    from: { x: number; z: number },
    to: { x: number; z: number },
    now: number,
  ): void {
    const visit = this.visits.get(userId);
    if (!visit) return;
    const updates: StatUpdate[] = [];
    const step = Math.hypot(to.x - from.x, to.z - from.z);
    if (step > 0.05) visit.stillSince = now;
    if (step > 0 && step <= MAX_STEP) updates.push({ key: 'walk_m', add: step });
    for (const portal of portals) {
      if (visit.portals.has(portal.id)) continue;
      const { x, z, r } = portal.trigger;
      if (Math.hypot(to.x - x, to.z - z) <= r) {
        visit.portals.add(portal.id);
        updates.push({ key: 'portals', member: portal.id });
      }
    }
    const radius = Math.hypot(to.x, to.z);
    if (!visit.edge && radius >= WALK_RADIUS - 1) {
      visit.edge = true;
      updates.push({ key: 'edge', add: 1 });
    }
    // 噴水のまわりを回った角度を足していく。はなれたら、はじめから。
    if (radius > FOUNTAIN_RADIUS && radius < FOUNTAIN_RADIUS + LAP_BAND) {
      const angle = Math.atan2(to.z, to.x);
      if (visit.lastAngle !== null) {
        let delta = angle - visit.lastAngle;
        if (delta > Math.PI) delta -= TURN;
        if (delta < -Math.PI) delta += TURN;
        visit.lap += delta;
      }
      visit.lastAngle = angle;
      if (Math.abs(visit.lap) >= TURN) {
        visit.lap -= Math.sign(visit.lap) * TURN;
        updates.push({ key: 'fountain_laps', add: 1 });
      }
    } else {
      visit.lastAngle = null;
      visit.lap = 0;
    }
    if (updates.length) this.sink.record(userId, updates);
  }

  emoted(userId: string, emote: Emote, now: number): void {
    const visit = this.visits.get(userId);
    if (!visit || now - visit.lastEmoteAt < EMOTE_COUNT_MS) return;
    visit.lastEmoteAt = now;
    const updates: StatUpdate[] = [{ key: 'emotes', add: 1 }];
    if (emote === 'spin') updates.push({ key: 'spins', add: 1 });
    this.sink.record(userId, updates);
  }

  bubbled(userId: string): void {
    this.sink.record(userId, [{ key: 'bubbles', add: 1 }]);
  }

  /** 対決を申し込んだ、または受けた（#41）。 */
  dueled(userId: string): void {
    this.sink.record(userId, [{ key: 'duels', add: 1 }]);
  }

  /** ベンチに座った（#39）。座った回数と、座ったベンチ。 */
  sat(userId: string, bench: number): void {
    this.sink.record(userId, [
      { key: 'sits', add: 1 },
      { key: 'benches', member: String(bench) },
    ]);
  }

  /** 部屋に人を招いた、または招待を受けて入った。 */
  invited(userId: string): void {
    this.sink.record(userId, [{ key: 'invites', add: 1 }]);
  }

  /** ときどき呼ぶ：噴水のそばでじっとしている人と、日付・時刻の実績。 */
  tick(now: number, present: { id: string; x: number; z: number }[]): void {
    for (const player of present) {
      const visit = this.visits.get(player.id);
      if (!visit) continue;
      const nearFountain = Math.hypot(player.x, player.z) < FOUNTAIN_RADIUS + FOUNTAIN_NEAR;
      if (!visit.fountainWait && nearFountain && now - visit.stillSince >= FOUNTAIN_WAIT_MS) {
        visit.fountainWait = true;
        this.sink.record(player.id, [{ key: 'fountain_wait', add: 1 }]);
      }
      if (now - visit.lastPresentAt >= PRESENCE_MS) {
        visit.lastPresentAt = now;
        this.sink.present(player.id, now);
      }
    }
  }
}

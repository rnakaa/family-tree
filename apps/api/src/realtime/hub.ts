import {
  type AvatarConfig,
  BUBBLE_COOLDOWN_MS,
  type ClientMessage,
  CloseCode,
  type MoveMode,
  type PlayerInfo,
  type PoseTuple,
  RUN_SPEED,
  resolvePosition,
  round2,
  type ServerMessage,
  sanitizeBubble,
  spawnPoint,
  TICK_MS,
} from '@family-tree/plaza';
import { parseClientMessage } from '@family-tree/plaza/server';

/** 1本の接続。WebSocket でもテスト用の偽物でもよい。 */
export interface Peer {
  send(data: string): void;
  close(code: number, reason: string): void;
}

export interface PlazaUser {
  id: string;
  name: string;
  avatar: AvatarConfig;
}

interface Player {
  info: PlayerInfo;
  peer: Peer;
  x: number;
  z: number;
  r: number;
  mode: MoveMode;
  lastMoveAt: number;
  /** 送りすぎを抑える（1秒に20通まで、ためておけるのは40通）。 */
  tokens: number;
  tokensAt: number;
  dropped: number;
  lastEmoteAt: number;
  lastBubbleAt: number;
}

const BUCKET_SIZE = 40;
const REFILL_PER_SECOND = 20;
/** 歩く合図が止まったら、しばらくして立ち止まったことにする。 */
const IDLE_AFTER_MS = 1500;
/** 身ぶりは続けて出しすぎない。 */
const EMOTE_COOLDOWN_MS = 450;

export interface HubOptions {
  now?: () => number;
  /** 位置を配る間隔。テストでは0にして手で tick() を呼ぶ。 */
  tickMs?: number;
  random?: () => number;
  /** 保存し直した見た目を読む（DB）。 */
  loadAvatar?: (userId: string) => Promise<AvatarConfig>;
}

function normalizeAngle(value: number): number {
  const turn = Math.PI * 2;
  return ((((value + Math.PI) % turn) + turn) % turn) - Math.PI;
}

/**
 * ひろばの「いま」。誰がいて、どこに立っているか。
 * 自分の移動は画面が先に動かし（すぐ反応させるため）、ここでは行けない場所や速すぎる移動を直す。
 */
export class PlazaHub {
  private readonly players = new Map<string, Player>();
  private dirty = false;
  private readonly timer: ReturnType<typeof setInterval> | null;
  private readonly now: () => number;
  private readonly random: () => number;
  private readonly loadAvatar: ((userId: string) => Promise<AvatarConfig>) | null;

  constructor(options: HubOptions = {}) {
    this.now = options.now ?? Date.now;
    this.random = options.random ?? Math.random;
    this.loadAvatar = options.loadAvatar ?? null;
    const tickMs = options.tickMs ?? TICK_MS;
    this.timer = tickMs > 0 ? setInterval(() => this.tick(), tickMs) : null;
    this.timer?.unref?.();
  }

  get size(): number {
    return this.players.size;
  }

  connect(user: PlazaUser, peer: Peer): void {
    const now = this.now();
    const previous = this.players.get(user.id);
    if (previous) {
      // 同じ人が別のタブで開いた。アバターは1体のまま、新しいタブへ引き継ぐ。
      this.sendTo(previous.peer, { t: 'replaced' });
      previous.peer.close(CloseCode.replaced, 'replaced');
    }
    const spot = previous ?? { ...spawnPoint(this.random), r: 0 };
    const info: PlayerInfo = {
      id: user.id,
      name: user.name,
      avatar: user.avatar,
      bubble: previous?.info.bubble ?? null,
    };
    const player: Player = {
      info,
      peer,
      x: spot.x,
      z: spot.z,
      r: 'rotation' in spot ? spot.rotation : spot.r,
      mode: 0,
      lastMoveAt: now,
      tokens: BUCKET_SIZE,
      tokensAt: now,
      dropped: 0,
      lastEmoteAt: 0,
      lastBubbleAt: 0,
    };
    this.players.set(user.id, player);

    this.sendTo(peer, {
      t: 'welcome',
      self: user.id,
      players: [...this.players.values()].map((entry) => entry.info),
      poses: [...this.players.values()].map((entry) => this.pose(entry)),
      now,
    });
    if (!previous) {
      this.broadcast({ t: 'join', player: info, pose: this.pose(player) }, user.id);
    }
  }

  /** 接続が切れた。入れ替わった古い接続なら何もしない。 */
  disconnect(userId: string, peer: Peer): void {
    const player = this.players.get(userId);
    if (!player || player.peer !== peer) return;
    this.players.delete(userId);
    this.broadcast({ t: 'leave', id: userId });
  }

  receive(userId: string, peer: Peer, raw: string): void {
    const player = this.players.get(userId);
    if (!player || player.peer !== peer) return;
    if (!this.take(player)) return;
    const message = parseClientMessage(raw);
    if (!message) return;
    this.handle(player, message);
  }

  private take(player: Player): boolean {
    const now = this.now();
    player.tokens = Math.min(
      BUCKET_SIZE,
      player.tokens + ((now - player.tokensAt) / 1000) * REFILL_PER_SECOND,
    );
    player.tokensAt = now;
    if (player.tokens >= 1) {
      player.tokens -= 1;
      return true;
    }
    player.dropped++;
    if (player.dropped > 400) player.peer.close(CloseCode.misbehaving, 'too many messages');
    return false;
  }

  private handle(player: Player, message: ClientMessage): void {
    switch (message.t) {
      case 'ping':
        this.sendTo(player.peer, { t: 'pong', ts: message.ts, now: this.now() });
        return;
      case 'move':
        this.move(player, message);
        return;
      case 'emote': {
        const now = this.now();
        if (now - player.lastEmoteAt < EMOTE_COOLDOWN_MS) return;
        player.lastEmoteAt = now;
        this.broadcast({ t: 'emote', id: player.info.id, e: message.e }, player.info.id);
        return;
      }
      case 'bubble': {
        const now = this.now();
        if (now - player.lastBubbleAt < BUBBLE_COOLDOWN_MS) return;
        player.lastBubbleAt = now;
        const text = sanitizeBubble(message.text);
        if (text === player.info.bubble) return;
        player.info = { ...player.info, bubble: text };
        // 自分にも返して、整えたあとの文を画面に出す。
        this.broadcast({ t: 'bubble', id: player.info.id, text });
        return;
      }
      case 'avatar':
        void this.refreshAvatar(player);
        return;
    }
  }

  private async refreshAvatar(player: Player): Promise<void> {
    if (!this.loadAvatar) return;
    const avatar = await this.loadAvatar(player.info.id).catch(() => null);
    // 読み込んでいるあいだに出ていった・入れ替わったなら配らない。
    if (!avatar || this.players.get(player.info.id) !== player) return;
    player.info = { ...player.info, avatar };
    this.broadcast({ t: 'avatar', id: player.info.id, avatar });
  }

  private move(player: Player, message: Extract<ClientMessage, { t: 'move' }>): void {
    const now = this.now();
    const elapsed = Math.max(16, Math.min(1000, now - player.lastMoveAt));
    // 通信の揺れを見込んで、走る速さより少し余裕を持たせる。
    const allowed = RUN_SPEED * (elapsed / 1000) * 1.4 + 0.75;
    let targetX = message.x;
    let targetZ = message.z;
    const dx = targetX - player.x;
    const dz = targetZ - player.z;
    const distance = Math.hypot(dx, dz);
    let corrected = false;
    if (distance > allowed) {
      targetX = player.x + (dx / distance) * allowed;
      targetZ = player.z + (dz / distance) * allowed;
      corrected = true;
    }
    const spot = resolvePosition(targetX, targetZ);
    if (Math.hypot(spot.x - message.x, spot.z - message.z) > 0.05) corrected = true;

    player.x = spot.x;
    player.z = spot.z;
    player.r = normalizeAngle(message.r);
    player.mode = message.m;
    player.lastMoveAt = now;
    this.dirty = true;
    if (corrected) this.sendTo(player.peer, { t: 'correct', x: round2(spot.x), z: round2(spot.z) });
  }

  /** 動いた人がいれば、全員の位置を配る。 */
  tick(): void {
    const now = this.now();
    for (const player of this.players.values()) {
      if (player.mode !== 0 && now - player.lastMoveAt > IDLE_AFTER_MS) {
        player.mode = 0;
        this.dirty = true;
      }
    }
    if (!this.dirty) return;
    this.dirty = false;
    this.broadcast({
      t: 'state',
      now,
      poses: [...this.players.values()].map((player) => this.pose(player)),
    });
  }

  /** 止めるとき（再起動など）。つなぎ直してもらう。 */
  close(): void {
    if (this.timer) clearInterval(this.timer);
    for (const player of this.players.values()) {
      player.peer.close(CloseCode.restarting, 'restarting');
    }
    this.players.clear();
  }

  private pose(player: Player): PoseTuple {
    return [player.info.id, round2(player.x), round2(player.z), round2(player.r), player.mode];
  }

  private sendTo(peer: Peer, message: ServerMessage): void {
    peer.send(JSON.stringify(message));
  }

  private broadcast(message: ServerMessage, except?: string): void {
    const data = JSON.stringify(message);
    for (const [id, player] of this.players) {
      if (id !== except) player.peer.send(data);
    }
  }
}

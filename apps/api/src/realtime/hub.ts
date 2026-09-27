import { randomUUID } from 'node:crypto';
import {
  type AchievementBadge,
  type AvatarConfig,
  BUBBLE_COOLDOWN_MS,
  type ClientMessage,
  CloseCode,
  DUEL_ANSWER_MS,
  type DuelGame,
  type DuelState,
  type DuelView,
  defaultAvatar,
  type GameId,
  type GameRule,
  type GiftDrop,
  gameRules,
  type MatchKind,
  type MoveMode,
  newRoomId,
  type OnlineUser,
  PAT_COOLDOWN_MS,
  PAT_REACH,
  type PlayerInfo,
  type PlayerPet,
  type PoseTuple,
  portalExit,
  type RoomError,
  type RoomMember,
  type RoomState,
  type RoomView,
  RUN_SPEED,
  resolvePosition,
  round2,
  SEAT_REACH,
  type SeatRef,
  type ServerMessage,
  SITTING,
  sameSeat,
  sanitizeBubble,
  seatSpot,
  spawnPoint,
  standSpot,
  startsAtOnce,
  TICK_MS,
} from '@family-tree/plaza';
import { parseClientMessage } from '@family-tree/plaza/server';
import type { MatchResult } from '../services/matches.js';
import type { PlazaEvent } from '../services/plaza-events.js';
import { type GameSession, noGames, type SessionContext, type SessionFactory } from './games.js';
import { type AchievementSink, PlazaTracker } from './tracker.js';

/** 1本の接続。WebSocket でもテスト用の偽物でもよい。 */
export interface Peer {
  send(data: string): void;
  close(code: number, reason: string): void;
}

export interface PlazaUser {
  id: string;
  name: string;
  avatar: AvatarConfig;
  /** 表示の言語（クイズの問題に使う）。 */
  locale?: string;
  /** 名札の称号と、飾る実績（#29）。 */
  title?: string | null;
  badges?: AchievementBadge[];
  /** 連れて歩いているペット（#44）。 */
  pet?: PlayerPet | null;
}

/** 名札の飾り（#29）と、連れて歩いているペット（#44）。 */
export interface PlazaProfile {
  title: string | null;
  badges: AchievementBadge[];
  pet?: PlayerPet | null;
}

type Where = { kind: 'away' } | { kind: 'plaza' } | { kind: 'room'; roomId: string };

interface Member {
  info: PlayerInfo;
  peer: Peer;
  locale: string | undefined;
  where: Where;
  /** ひろばでの位置（ひろばを離れても覚えておく）。 */
  x: number;
  z: number;
  r: number;
  mode: MoveMode;
  /** 座っているベンチの席（#39）。 */
  seat: SeatRef | null;
  placed: boolean;
  lastMoveAt: number;
  /** 部屋から戻るとき、その入口の前に立たせる。 */
  cameFrom: GameId | null;
  /** 送りすぎを抑える（1秒に20通まで、ためておけるのは40通）。 */
  tokens: number;
  tokensAt: number;
  dropped: number;
  lastEmoteAt: number;
  lastBubbleAt: number;
  /** 最後に、ほかの人のペットをなでた時刻（#44）。 */
  lastPatAt: number;
  invitedAt: Map<string, number>;
}

interface Room {
  id: string;
  game: GameId;
  host: string;
  state: RoomState;
  /** ふだんの部屋か、対決の部屋（2人だけ、#41）か。 */
  kind: MatchKind;
  /** 対決なら、申し込んだ人と受けた人。 */
  duel?: { challenger: string; accepter: string };
  /** トーナメントの試合なら、トーナメントと、組み合わせの表の試合（#42）。 */
  tournament?: { id: string; match: string };
  /** いまの1局を始めた時刻（勝負の記録に使う）。 */
  startedAt: number;
  /** 入った順。前から遊ぶ人の枠を埋め、あふれた人は見る人になる。 */
  members: string[];
  roles: Map<string, RoomMember['role']>;
  /** 通信が切れた時刻（しばらく待ってから外す）。 */
  awaySince: Map<string, number>;
  session: GameSession | null;
}

const BUCKET_SIZE = 40;
const REFILL_PER_SECOND = 20;
/** 歩く合図が止まったら、しばらくして立ち止まったことにする。 */
const IDLE_AFTER_MS = 1500;
/** 身ぶりは続けて出しすぎない。 */
const EMOTE_COOLDOWN_MS = 450;
/** 部屋で通信が切れた人を待つ時間（読み込み直しても戻れるように）。 */
const ROOM_GRACE_MS = 30_000;
/** 同じ相手への招待（と対決の申し込み）は、この間はくり返さない。 */
const INVITE_COOLDOWN_MS = 10_000;

/** 返事を待っている、対決の申し込み（#41）。 */
interface Duel {
  id: string;
  game: DuelGame;
  from: { id: string; name: string };
  to: { id: string; name: string };
  expiresAt: number;
}
/** 招待されてから、これだけのあいだに入ったら「招待を受けて入った」ことにする（実績 #29）。 */
const INVITE_ACCEPT_MS = 5 * 60_000;

export interface HubOptions {
  now?: () => number;
  /** 位置を配る間隔。テストでは0にして手で tick() を呼ぶ。 */
  tickMs?: number;
  random?: () => number;
  /**
   * 1局ごとの乱数を作る（E2E で遊びの乱数を固定するとき、#33）。
   * なければ、ひろばと同じ乱数（random）を使う。
   */
  sessionRandom?: () => () => number;
  /** 保存し直した見た目を読む（DB）。 */
  loadAvatar?: (userId: string) => Promise<AvatarConfig>;
  /** 部屋で遊ぶゲームを作る。 */
  createSession?: SessionFactory;
  /** ゲームの報酬のコインを払う。 */
  reward?: SessionContext['reward'];
  /** 釣った魚の記録係（#33）。 */
  catches?: SessionContext['catches'];
  /** 釣り道具とエサ（#35）。 */
  tackle?: SessionContext['tackle'];
  /** まだ開けていないプレゼント（広場に来たら足元に落とす）。 */
  pendingGifts?: (userId: string) => Promise<GiftDrop[]>;
  /** 実績の数える物の受け取り手（#29）。 */
  achievements?: AchievementSink;
  /** 変えた名札の飾りを読む（DB、#29）。 */
  loadProfile?: (userId: string) => Promise<PlazaProfile>;
  /** ゲームごとの人数の決まり（ふだんはゲームの表から。テストで差しかえる、#32）。 */
  rules?: Partial<Record<GameId, GameRule>>;
  /** 勝負の記録係（#41）。 */
  matches?: { record: (result: MatchResult) => Promise<unknown> };
  /** トーナメント（#42）：自分の遊べる試合を探して、来たことにする。 */
  tournaments?: {
    enter: (
      userId: string,
      tournamentId: string,
    ) => Promise<{ match: string; game: GameId; players: [string, string] } | null>;
  };
}

function normalizeAngle(value: number): number {
  const turn = Math.PI * 2;
  return ((((value + Math.PI) % turn) + turn) % turn) - Math.PI;
}

/**
 * ひろばと部屋の「いま」。誰がつながっていて、ひろばのどこにいるか、どの部屋にいるか。
 * 自分の移動は画面が先に動かし（すぐ反応させるため）、ここでは行けない場所や速すぎる移動を直す。
 */
export class PlazaHub {
  private readonly members = new Map<string, Member>();
  private readonly rooms = new Map<string, Room>();
  /** 部屋で通信が切れた人の見た目（残した席に出すため）。 */
  private readonly remembered = new Map<string, AvatarConfig>();
  private dirty = false;
  private onlineDirty = false;
  private readonly timer: ReturnType<typeof setInterval> | null;
  private readonly now: () => number;
  private readonly random: () => number;
  private readonly sessionRandom: HubOptions['sessionRandom'];
  private readonly loadAvatar: ((userId: string) => Promise<AvatarConfig>) | null;
  private readonly createSession: SessionFactory;
  private readonly reward: SessionContext['reward'];
  private readonly catches: SessionContext['catches'];
  private readonly tackle: SessionContext['tackle'];
  private readonly pendingGifts: HubOptions['pendingGifts'];
  private readonly matches: HubOptions['matches'];
  private readonly tournaments: HubOptions['tournaments'];
  private readonly loadProfile: HubOptions['loadProfile'];
  private readonly rules: Partial<Record<GameId, GameRule>>;
  /** ひろばでの動きから、実績の数える物を出す（#29）。 */
  private readonly tracker: PlazaTracker | null;
  /** 広場に落ちていて、まだ開けられていないプレゼントの箱。 */
  private readonly drops = new Map<string, GiftDrop>();
  /** ベンチの席（`ベンチ:席`）と、そこに座っている人（#39）。 */
  private readonly seated = new Map<string, string>();
  /** 返事を待っている対決の申し込み（#41）。 */
  private readonly duels = new Map<string, Duel>();
  /** トーナメントの試合（組み合わせの表の試合）と、その部屋（#42）。 */
  private readonly tournamentRooms = new Map<string, string>();

  constructor(options: HubOptions = {}) {
    this.now = options.now ?? Date.now;
    this.random = options.random ?? Math.random;
    this.sessionRandom = options.sessionRandom;
    this.loadAvatar = options.loadAvatar ?? null;
    this.createSession = options.createSession ?? noGames;
    this.reward = options.reward;
    this.catches = options.catches;
    this.tackle = options.tackle;
    this.pendingGifts = options.pendingGifts;
    this.matches = options.matches;
    this.tournaments = options.tournaments;
    this.loadProfile = options.loadProfile;
    this.rules = options.rules ?? gameRules;
    this.tracker = options.achievements ? new PlazaTracker(options.achievements) : null;
    const tickMs = options.tickMs ?? TICK_MS;
    this.timer = tickMs > 0 ? setInterval(() => this.tick(), tickMs) : null;
    this.timer?.unref?.();
  }

  get size(): number {
    return this.members.size;
  }

  /** つながった。まだどこにも立っていない（画面が where / room-enter で場所を知らせる）。 */
  connect(user: PlazaUser, peer: Peer): void {
    const now = this.now();
    const previous = this.members.get(user.id);
    if (previous) {
      // 同じ人が別のタブで開いた。新しいタブへ引き継ぎ、古い方は閉じる。
      this.sendTo(previous.peer, { t: 'replaced' });
      previous.peer.close(CloseCode.replaced, 'replaced');
      this.leaveCurrent(previous, false);
    }
    const member: Member = {
      locale: user.locale,
      info: {
        id: user.id,
        name: user.name,
        avatar: user.avatar,
        bubble: previous?.info.bubble ?? null,
        title: user.title ?? null,
        badges: user.badges ?? [],
        pet: user.pet ?? null,
      },
      peer,
      where: { kind: 'away' },
      x: previous?.x ?? 0,
      z: previous?.z ?? 0,
      r: previous?.r ?? 0,
      mode: 0,
      seat: null,
      placed: previous?.placed ?? false,
      lastMoveAt: now,
      cameFrom: previous?.cameFrom ?? null,
      tokens: BUCKET_SIZE,
      tokensAt: now,
      dropped: 0,
      lastEmoteAt: 0,
      lastBubbleAt: 0,
      lastPatAt: 0,
      invitedAt: new Map(),
    };
    this.members.set(user.id, member);
    this.sendTo(peer, { t: 'hello', self: user.id, online: this.onlineUsers() });
    this.onlineDirty = true;
  }

  /** 接続が切れた。入れ替わった古い接続なら何もしない。 */
  disconnect(userId: string, peer: Peer): void {
    const member = this.members.get(userId);
    if (!member || member.peer !== peer) return;
    // 通信が切れた人の対決の申し込みは、取り消す（#41）。
    for (const duel of [...this.duels.values()]) {
      if (duel.from.id === userId || duel.to.id === userId) this.endDuel(duel, 'cancelled');
    }
    this.leaveCurrent(member, true);
    this.members.delete(userId);
    this.onlineDirty = true;
  }

  receive(userId: string, peer: Peer, raw: string): void {
    const member = this.members.get(userId);
    if (!member || member.peer !== peer) return;
    if (!this.take(member)) return;
    const message = parseClientMessage(raw);
    if (!message) return;
    this.handle(member, message);
  }

  private take(member: Member): boolean {
    const now = this.now();
    member.tokens = Math.min(
      BUCKET_SIZE,
      member.tokens + ((now - member.tokensAt) / 1000) * REFILL_PER_SECOND,
    );
    member.tokensAt = now;
    if (member.tokens >= 1) {
      member.tokens -= 1;
      return true;
    }
    member.dropped++;
    if (member.dropped > 400) member.peer.close(CloseCode.misbehaving, 'too many messages');
    return false;
  }

  private handle(member: Member, message: ClientMessage): void {
    const inPlaza = member.where.kind === 'plaza';
    switch (message.t) {
      case 'ping':
        this.sendTo(member.peer, { t: 'pong', ts: message.ts, now: this.now() });
        return;
      case 'where':
        if (message.where === 'plaza') this.enterPlaza(member);
        else this.leaveCurrent(member, false);
        this.onlineDirty = true;
        return;
      case 'move':
        if (inPlaza) this.move(member, message);
        return;
      case 'sit':
        if (inPlaza) this.sit(member, { bench: message.bench, seat: message.seat });
        return;
      case 'stand':
        if (inPlaza) this.unseat(member);
        return;
      case 'emote': {
        const now = this.now();
        if (!inPlaza || now - member.lastEmoteAt < EMOTE_COOLDOWN_MS) return;
        member.lastEmoteAt = now;
        this.broadcastPlaza({ t: 'emote', id: member.info.id, e: message.e }, member.info.id);
        this.tracker?.emoted(member.info.id, message.e, now);
        return;
      }
      case 'bubble': {
        const now = this.now();
        const text = sanitizeBubble(message.text);
        // 出すのは続けて出しすぎないように間引くが、消すのはいつでもできる
        // （出してすぐ「消す」を押したのに、みんなの画面に残らないように）。
        if (text !== null) {
          if (now - member.lastBubbleAt < BUBBLE_COOLDOWN_MS) return;
          member.lastBubbleAt = now;
        }
        if (text === member.info.bubble) return;
        member.info = { ...member.info, bubble: text };
        if (text) this.tracker?.bubbled(member.info.id);
        // 自分にも返して、整えたあとの文を画面に出す。
        if (inPlaza) this.broadcastPlaza({ t: 'bubble', id: member.info.id, text });
        return;
      }
      case 'avatar':
        void this.refreshAvatar(member);
        return;
      case 'profile':
        void this.refreshProfile(member);
        return;
      case 'room-enter':
        this.enterRoom(member, message.game, message.room);
        return;
      case 'room-leave':
        this.leaveCurrent(member, false);
        this.onlineDirty = true;
        return;
      case 'room-start':
        this.startGame(member);
        return;
      case 'invite':
        this.invite(member, message.to);
        return;
      case 'duel':
        this.challenge(member, message.to, message.game);
        return;
      case 'duel-answer':
        this.answerDuel(member, message.id, message.accept);
        return;
      case 'duel-cancel': {
        const duel = this.duels.get(message.id);
        if (duel?.from.id === member.info.id) this.endDuel(duel, 'cancelled');
        return;
      }
      case 'tournament-enter':
        void this.enterTournament(member, message.id);
        return;
      case 'pat': {
        // ほかの人のペットをなでる（#44）。ペットは持ち主のすぐそばにいるので、持ち主の近くで。
        const now = this.now();
        const owner = this.members.get(message.owner);
        if (!inPlaza || !owner || owner === member || owner.where.kind !== 'plaza') return;
        if (!owner.info.pet || now - member.lastPatAt < PAT_COOLDOWN_MS) return;
        if (Math.hypot(owner.x - member.x, owner.z - member.z) > PAT_REACH + 1.5) return;
        member.lastPatAt = now;
        this.broadcastPlaza({ t: 'pat', by: member.info.id, owner: owner.info.id });
        return;
      }
      case 'game':
        this.play(member, message.action);
        return;
    }
  }

  /* ひろば ---------------------------------------------------------------- */

  private enterPlaza(member: Member): void {
    if (member.where.kind === 'plaza') return;
    this.leaveCurrent(member, false);
    const exit = member.cameFrom ? portalExit(member.cameFrom) : null;
    if (exit) {
      member.x = exit.x;
      member.z = exit.z;
      member.r = exit.rotation;
    } else if (!member.placed) {
      const spot = spawnPoint(this.random);
      member.x = spot.x;
      member.z = spot.z;
      member.r = spot.rotation;
    }
    member.placed = true;
    member.cameFrom = null;
    member.mode = 0;
    member.lastMoveAt = this.now();
    member.where = { kind: 'plaza' };
    const plaza = this.plazaMembers();
    this.sendTo(member.peer, {
      t: 'welcome',
      self: member.info.id,
      players: plaza.map((entry) => entry.info),
      poses: plaza.map((entry) => this.pose(entry)),
      now: this.now(),
    });
    this.broadcastPlaza(
      { t: 'join', player: member.info, pose: this.pose(member) },
      member.info.id,
    );
    this.tracker?.entered(
      member.info.id,
      this.now(),
      plaza.flatMap((entry) => (entry === member ? [] : [entry.info.id])),
    );
    // 広場に落ちている箱を見せ、まだ開けていない自分あてのプレゼントを足元に落とす。
    for (const gift of this.drops.values()) {
      this.sendTo(member.peer, { t: 'gift-drop', gift, landed: true });
    }
    void this.dropPending(member);
  }

  private async dropPending(member: Member): Promise<void> {
    if (!this.pendingGifts) return;
    const gifts = await this.pendingGifts(member.info.id).catch(() => []);
    // 読み込んでいるあいだに広場を離れた・入れ替わったなら落とさない。
    if (this.members.get(member.info.id) !== member || member.where.kind !== 'plaza') return;
    for (const gift of gifts) {
      if (!this.drops.has(gift.id)) this.dropGift(gift, false);
    }
  }

  private dropGift(gift: GiftDrop, landed: boolean): void {
    this.drops.set(gift.id, gift);
    this.broadcastPlaza({ t: 'gift-drop', gift, landed });
  }

  /** API（別のプロセスのこともある）からの知らせ。 */
  onEvent(event: PlazaEvent): void {
    switch (event.kind) {
      case 'gift-sent': {
        const target = this.members.get(event.gift.to);
        if (!target) return;
        // 広場にいれば、足元に箱が落ちる（ほかの画面には、知らせ（notice）が届く）。
        if (target.where.kind === 'plaza') this.dropGift(event.gift, false);
        return;
      }
      case 'gift-opened': {
        const dropped = this.drops.delete(event.id);
        const target = this.members.get(event.to);
        if (dropped || target?.where.kind === 'plaza') {
          this.broadcastPlaza({ t: 'gift-open', id: event.id, to: event.to, item: event.item });
        }
        return;
      }
      case 'item-granted':
        return;
      case 'notice': {
        // 本人への知らせ（#31）。ひろば・部屋・アバター作りの、どこにいても届ける。
        const target = this.members.get(event.to);
        if (target) this.sendTo(target.peer, { t: 'notice', notice: event.notice });
        return;
      }
      case 'world':
        // 部屋やアバター作りにいる人も、ひろばに戻ったときの飾りが変わるので、つながっている全員へ。
        this.broadcastAll({ t: 'world' });
        return;
      case 'aquarium':
        // ひろばの水槽の魚が飾りかえられた（#37）。どの画面にいても、次に見るときに新しくなるよう全員へ。
        this.broadcastAll({ t: 'aquarium' });
        return;
      case 'fireworks':
        this.broadcastPlaza({
          t: 'fireworks',
          by: event.by,
          ...(event.reason ? { reason: event.reason } : {}),
        });
        return;
      case 'tournament':
        // 掲示板のトーナメントが動いた（#42）。部屋にいる人も、次に掲示板を見るときのために全員へ。
        this.broadcastAll({ t: 'tournament' });
        return;
      case 'wallet': {
        const target = this.members.get(event.to);
        if (!target) return;
        this.sendTo(target.peer, {
          t: 'wallet',
          balance: event.balance,
          delta: event.delta,
          reason: event.reason,
        });
        return;
      }
    }
  }

  /** いまいる場所（ひろば・部屋）から出る。 */
  private leaveCurrent(member: Member, disconnected: boolean): void {
    const where = member.where;
    if (where.kind === 'plaza') this.unseat(member);
    member.where = { kind: 'away' };
    if (where.kind === 'plaza') {
      this.tracker?.left(member.info.id);
      // その人の箱は一緒に消える（また広場に来たら落ちてくる）。
      for (const [id, gift] of this.drops) {
        if (gift.to === member.info.id) this.drops.delete(id);
      }
      this.broadcastPlaza({ t: 'leave', id: member.info.id });
    } else if (where.kind === 'room') {
      const room = this.rooms.get(where.roomId);
      if (!room) return;
      if (disconnected) {
        // 読み込み直しなら戻ってこられるよう、しばらく席を残す。
        room.awaySince.set(member.info.id, this.now());
        this.broadcastRoom(room);
      } else {
        member.cameFrom = room.game;
        this.removeFromRoom(room, member.info.id);
      }
    }
  }

  /** 名札の飾りを読み直して、ひろばのみんなに配る。 */
  private async refreshProfile(member: Member): Promise<void> {
    if (!this.loadProfile) return;
    const profile = await this.loadProfile(member.info.id).catch(() => null);
    if (!profile || this.members.get(member.info.id) !== member) return;
    const pet = profile.pet ?? null;
    member.info = { ...member.info, title: profile.title, badges: profile.badges, pet };
    if (member.where.kind === 'plaza') {
      this.broadcastPlaza({
        t: 'profile',
        id: member.info.id,
        title: profile.title,
        badges: profile.badges,
        pet,
      });
    }
  }

  private async refreshAvatar(member: Member): Promise<void> {
    if (!this.loadAvatar) return;
    const avatar = await this.loadAvatar(member.info.id).catch(() => null);
    // 読み込んでいるあいだに出ていった・入れ替わったなら配らない。
    if (!avatar || this.members.get(member.info.id) !== member) return;
    member.info = { ...member.info, avatar };
    this.onlineDirty = true;
    if (member.where.kind === 'plaza') {
      this.broadcastPlaza({ t: 'avatar', id: member.info.id, avatar });
    }
  }

  private move(member: Member, message: Extract<ClientMessage, { t: 'move' }>): void {
    // 座ったまま歩こうとしたら、先に立たせる（席の前から歩き出す）。
    this.unseat(member);
    const now = this.now();
    const elapsed = Math.max(16, Math.min(1000, now - member.lastMoveAt));
    // 通信の揺れを見込んで、走る速さより少し余裕を持たせる。
    const allowed = RUN_SPEED * (elapsed / 1000) * 1.4 + 0.75;
    let targetX = message.x;
    let targetZ = message.z;
    const dx = targetX - member.x;
    const dz = targetZ - member.z;
    const distance = Math.hypot(dx, dz);
    let corrected = false;
    if (distance > allowed) {
      targetX = member.x + (dx / distance) * allowed;
      targetZ = member.z + (dz / distance) * allowed;
      corrected = true;
    }
    const spot = resolvePosition(targetX, targetZ);
    if (Math.hypot(spot.x - message.x, spot.z - message.z) > 0.05) corrected = true;

    this.tracker?.moved(member.info.id, { x: member.x, z: member.z }, spot, now);
    member.x = spot.x;
    member.z = spot.z;
    member.r = normalizeAngle(message.r);
    member.mode = message.m;
    member.lastMoveAt = now;
    this.dirty = true;
    if (corrected) {
      this.sendTo(member.peer, { t: 'correct', x: round2(spot.x), z: round2(spot.z) });
    }
  }

  /** ベンチの席に座る（#39）。空いていて、近くにいるときだけ。座れなければ本人に知らせる。 */
  private sit(member: Member, ref: SeatRef): void {
    const spot = seatSpot(ref);
    const key = `${ref.bench}:${ref.seat}`;
    const holder = this.seated.get(key);
    if (
      !spot ||
      (holder !== undefined && holder !== member.info.id) ||
      Math.hypot(member.x - spot.x, member.z - spot.z) > SEAT_REACH
    ) {
      this.sendTo(member.peer, { t: 'sit-denied', bench: ref.bench, seat: ref.seat });
      return;
    }
    if (sameSeat(member.seat, ref)) return;
    // となりの席へ移るときは、前の席を空ける。
    if (member.seat) this.seated.delete(`${member.seat.bench}:${member.seat.seat}`);
    this.seated.set(key, member.info.id);
    member.seat = { bench: ref.bench, seat: ref.seat };
    member.x = spot.x;
    member.z = spot.z;
    member.r = spot.rotation;
    member.mode = SITTING;
    this.dirty = true;
    this.tracker?.sat(member.info.id, ref.bench);
  }

  /** 座っていたら立たせて、席の前に立たせる（立った・歩き出した・出ていった）。 */
  private unseat(member: Member): void {
    const seat = member.seat;
    if (!seat) return;
    member.seat = null;
    const key = `${seat.bench}:${seat.seat}`;
    if (this.seated.get(key) === member.info.id) this.seated.delete(key);
    const spot = standSpot(seat);
    if (spot) {
      member.x = spot.x;
      member.z = spot.z;
    }
    // 最後に歩いた時刻はそのまま（立ってすぐの一歩を、速すぎると直さないように）。
    member.mode = 0;
    this.dirty = true;
  }

  /* 部屋 ------------------------------------------------------------------ */

  private enterRoom(member: Member, game: GameId, roomId?: string): void {
    let room: Room | undefined;
    if (roomId) {
      room = this.rooms.get(roomId);
      if (!room || room.game !== game) {
        this.sendTo(member.peer, { t: 'error', code: 'room-missing' });
        return;
      }
    }
    // 入り直し（読み込み直し・同じ部屋）なら、席はそのまま。
    if (room?.members.includes(member.info.id)) {
      if (member.where.kind !== 'room' || member.where.roomId !== room.id) {
        this.leaveCurrent(member, false);
      }
      room.awaySince.delete(member.info.id);
      member.where = { kind: 'room', roomId: room.id };
      // 対決とトーナメントの部屋は、2人がそろったら、すぐに始まる（#41・#42）。
      if (room.kind !== 'casual' && room.state === 'lobby' && room.awaySince.size === 0) {
        this.beginSession(room);
      }
      this.broadcastRoom(room);
      if (room.session) this.broadcastGame(room);
      this.onlineDirty = true;
      return;
    }
    if (room) {
      // 対決とトーナメントの部屋には、2人のほかは入れない（#41・#42）。
      const error = room.kind !== 'casual' ? 'room-full' : this.joinError(room);
      if (error) {
        this.sendTo(member.peer, { t: 'error', code: error });
        return;
      }
    } else {
      room = [...this.rooms.values()].find(
        (candidate) =>
          candidate.game === game &&
          candidate.kind === 'casual' &&
          candidate.state === 'lobby' &&
          this.playerCount(candidate) < this.ruleOf(game).maxPlayers,
      );
    }
    this.leaveCurrent(member, false);
    if (!room) {
      // 部屋の名前は予測されないよう、いつも本物の乱数で作る。
      let id = newRoomId();
      while (this.rooms.has(id)) id = newRoomId();
      room = {
        id,
        game,
        host: member.info.id,
        state: 'lobby',
        kind: 'casual',
        startedAt: 0,
        members: [],
        roles: new Map(),
        awaySince: new Map(),
        session: null,
      };
      this.rooms.set(id, room);
    }
    // 招待を受けて入った（実績 #29）。
    const now = this.now();
    if (
      room.members.some((id) => {
        const at = this.members.get(id)?.invitedAt.get(member.info.id);
        return at !== undefined && now - at < INVITE_ACCEPT_MS;
      })
    ) {
      this.tracker?.invited(member.info.id);
    }
    room.members.push(member.info.id);
    const rule = this.ruleOf(game);
    const seat = this.playerCount(room) < rule.maxPlayers;
    // 途中から入れるゲーム（#36）は、遊んでいる最中でも、遊ぶ人として加わる。
    const dropIn = room.state === 'playing' && rule.dropIn === true && seat;
    room.roles.set(
      member.info.id,
      (room.state === 'lobby' && seat) || dropIn ? 'player' : 'spectator',
    );
    if (dropIn) room.session?.join?.({ id: member.info.id, name: member.info.name });
    member.where = { kind: 'room', roomId: room.id };
    this.broadcastRoom(room);
    if (dropIn) this.broadcastGame(room);
    else this.sendGame(room, member.peer);
    this.onlineDirty = true;
    // 1人で遊ぶゲームと途中から入れるゲームは、待合を飛ばして、すぐ始める（#32・#36）。
    if (room.state === 'lobby' && startsAtOnce(rule) && room.host === member.info.id) {
      this.startGame(member);
    }
  }

  /** そのゲームの人数の決まり。 */
  private ruleOf(game: GameId): GameRule {
    return this.rules[game] ?? { minPlayers: 2, maxPlayers: 2, spectators: 0 };
  }

  private joinError(room: Room): RoomError | null {
    const rule = this.ruleOf(room.game);
    if (room.members.length >= rule.maxPlayers + rule.spectators) return 'room-full';
    const dropIn = rule.dropIn === true && this.playerCount(room) < rule.maxPlayers;
    if (room.state === 'playing' && rule.spectators === 0 && !dropIn) return 'room-busy';
    return null;
  }

  private playerCount(room: Room): number {
    return room.members.filter((id) => room.roles.get(id) === 'player').length;
  }

  private removeFromRoom(room: Room, userId: string): void {
    const role = room.roles.get(userId);
    room.members = room.members.filter((id) => id !== userId);
    room.roles.delete(userId);
    room.awaySince.delete(userId);
    if (role === 'player') room.session?.leave?.(userId);
    if (room.members.length === 0) {
      this.rooms.delete(room.id);
      return;
    }
    if (room.host === userId) room.host = room.members[0]!;
    if (room.state === 'lobby') this.fillSeats(room);
    this.broadcastRoom(room);
    if (room.session) this.broadcastGame(room);
  }

  /** 待合で、あいた遊ぶ枠を見る人がくり上がって埋める。 */
  private fillSeats(room: Room): void {
    for (const id of room.members) {
      if (this.playerCount(room) >= this.ruleOf(room.game).maxPlayers) break;
      if (room.roles.get(id) === 'spectator') room.roles.set(id, 'player');
    }
  }

  private startGame(member: Member): void {
    const room = this.roomOf(member);
    if (!room) return;
    if (room.host !== member.info.id) {
      this.sendTo(member.peer, { t: 'error', code: 'not-host' });
      return;
    }
    if (room.state !== 'lobby') return;
    const players = room.members.filter(
      (id) => room.roles.get(id) === 'player' && !room.awaySince.has(id),
    );
    if (players.length < this.ruleOf(room.game).minPlayers) {
      this.sendTo(member.peer, { t: 'error', code: 'too-few' });
      return;
    }
    if (!this.beginSession(room)) {
      this.sendTo(member.peer, { t: 'error', code: 'not-ready' });
      return;
    }
    this.broadcastRoom(room);
    this.broadcastGame(room);
  }

  /** いま部屋にいる遊ぶ人で、1局を始める。作れなければ false。 */
  private beginSession(room: Room): boolean {
    const players = room.members.filter(
      (id) => room.roles.get(id) === 'player' && !room.awaySince.has(id),
    );
    const startedAt = this.now();
    const session = this.createSession({
      roomId: room.id,
      game: room.game,
      players: players.map((id) => ({ id, name: this.members.get(id)?.info.name ?? '?' })),
      now: this.now,
      random: this.sessionRandom?.() ?? this.random,
      locale: this.members.get(room.host)?.locale,
      host: () => room.host,
      kind: room.kind,
      // 勝ち負けがついたら、記録する（#41）。
      record: (result) => {
        void this.matches
          ?.record({
            game: room.game,
            kind: room.kind,
            playerIds: result.players,
            winnerId: result.winner,
            startedAt: new Date(startedAt),
            endedAt: new Date(this.now()),
            counted: result.counted,
            duel: room.duel,
            tournament: room.tournament,
          })
          .catch(() => undefined);
      },
      reward: this.reward,
      catches: this.catches,
      tackle: this.tackle,
    });
    if (!session) return false;
    room.session = session;
    room.state = 'playing';
    room.startedAt = startedAt;
    this.onlineDirty = true;
    return true;
  }

  private play(member: Member, action: Record<string, unknown>): void {
    const room = this.roomOf(member);
    if (!room?.session) return;
    // もう一回・待合へ戻る：勝ち負けがついたゲームを片付ける（ホストだけ）。
    if (action.type === 'rematch' || action.type === 'lobby') {
      if (room.host !== member.info.id || room.session.over?.() === false) return;
      room.session = null;
      room.state = 'lobby';
      this.fillSeats(room);
      if (action.type === 'rematch') {
        this.startGame(member);
        // 人数が足りずに始まらなかったときも、待合になったことは知らせる。
        if (room.state === 'lobby') this.broadcastRoom(room);
      } else {
        this.broadcastRoom(room);
      }
      return;
    }
    if (room.session.act(member.info.id, action)) this.broadcastGame(room);
  }

  private invite(member: Member, targets: string[]): void {
    const room = this.roomOf(member);
    // 対決とトーナメントの部屋は2人だけ（#41・#42）。
    if (room?.kind !== 'casual') return;
    const now = this.now();
    let sent = false;
    for (const id of new Set(targets)) {
      const target = this.members.get(id);
      if (!target || id === member.info.id || room.members.includes(id)) continue;
      const last = member.invitedAt.get(id) ?? 0;
      if (now - last < INVITE_COOLDOWN_MS) continue;
      member.invitedAt.set(id, now);
      sent = true;
      // 招待は、その場かぎりの知らせ（受信箱には残さない、#31）。
      this.sendTo(target.peer, {
        t: 'notice',
        notice: {
          id: randomUUID(),
          kind: 'invite',
          payload: {
            from: { id: member.info.id, name: member.info.name },
            room: { id: room.id, game: room.game },
          },
          createdAt: new Date(now).toISOString(),
          readAt: null,
        },
      });
    }
    if (sent) this.tracker?.invited(member.info.id);
  }

  /* 対決の申し込み（#41） -------------------------------------------------- */

  /** 部屋で遊んでいる最中か（申し込めない・受けられない）。 */
  private busy(member: Member): boolean {
    return this.roomOf(member)?.state === 'playing';
  }

  private duelView(duel: Duel, state: DuelState, room?: string): DuelView {
    return {
      id: duel.id,
      game: duel.game,
      from: duel.from,
      to: duel.to,
      state,
      expiresAt: duel.expiresAt,
      ...(room ? { room } : {}),
    };
  }

  /** 申し込んだ人と、申し込まれた人の両方に知らせる。 */
  private sendDuel(duel: Duel, state: DuelState, room?: string): void {
    const message: ServerMessage = { t: 'duel', duel: this.duelView(duel, state, room) };
    for (const id of new Set([duel.from.id, duel.to.id])) {
      const member = this.members.get(id);
      if (member) this.sendTo(member.peer, message);
    }
  }

  /** 対決を申し込む。相手には、ゲームの招待と同じように知らせが出る。 */
  private challenge(member: Member, to: string, game: DuelGame): void {
    const now = this.now();
    const target = this.members.get(to);
    const duel: Duel = {
      id: randomUUID(),
      game,
      from: { id: member.info.id, name: member.info.name },
      to: { id: to, name: target?.info.name ?? '?' },
      expiresAt: now + DUEL_ANSWER_MS,
    };
    // 申し込めなかったことは、申し込んだ人にだけ知らせる。
    const refuse = (state: DuelState) =>
      this.sendTo(member.peer, { t: 'duel', duel: this.duelView(duel, state) });
    if (!target || to === member.info.id) {
      refuse('offline');
      return;
    }
    if (this.busy(target)) {
      refuse('busy');
      return;
    }
    if (this.busy(member)) return;
    // 同じ2人のあいだの申し込みは1つだけ。同じ相手へは、続けて申し込めない。
    for (const other of this.duels.values()) {
      if (
        (other.from.id === member.info.id && other.to.id === to) ||
        (other.from.id === to && other.to.id === member.info.id)
      ) {
        return;
      }
    }
    if (now - (member.invitedAt.get(to) ?? 0) < INVITE_COOLDOWN_MS) return;
    member.invitedAt.set(to, now);
    // 申し込めるのは一度に1人まで（前の申し込みは取り消す）。
    for (const other of [...this.duels.values()]) {
      if (other.from.id === member.info.id) this.endDuel(other, 'cancelled');
    }
    this.duels.set(duel.id, duel);
    this.sendTo(target.peer, {
      t: 'notice',
      notice: {
        id: duel.id,
        kind: 'duel',
        payload: { from: duel.from, game, expiresAt: duel.expiresAt },
        createdAt: new Date(now).toISOString(),
        readAt: null,
      },
    });
    this.sendDuel(duel, 'pending');
    this.tracker?.dueled(member.info.id);
  }

  /** 申し込みに答える。受けたら、2人だけの部屋を作る（2人がそろったら始まる）。 */
  private answerDuel(member: Member, id: string, accept: boolean): void {
    const duel = this.duels.get(id);
    if (!duel || duel.to.id !== member.info.id) return;
    if (!accept) {
      this.endDuel(duel, 'declined');
      return;
    }
    const challenger = this.members.get(duel.from.id);
    if (!challenger) {
      this.endDuel(duel, 'cancelled');
      return;
    }
    if (this.busy(challenger) || this.busy(member)) {
      this.endDuel(duel, 'busy');
      return;
    }
    this.duels.delete(duel.id);
    let roomId = newRoomId();
    while (this.rooms.has(roomId)) roomId = newRoomId();
    const now = this.now();
    // 2人とも、画面が部屋へ移ってくるまでは「来ていない」ことにしておく。
    this.rooms.set(roomId, {
      id: roomId,
      game: duel.game,
      host: duel.from.id,
      state: 'lobby',
      kind: 'duel',
      duel: { challenger: duel.from.id, accepter: duel.to.id },
      startedAt: 0,
      members: [duel.from.id, duel.to.id],
      roles: new Map([
        [duel.from.id, 'player'],
        [duel.to.id, 'player'],
      ]),
      awaySince: new Map([
        [duel.from.id, now],
        [duel.to.id, now],
      ]),
      session: null,
    });
    this.sendDuel(duel, 'accepted', roomId);
    this.tracker?.dueled(member.info.id);
  }

  /**
   * トーナメントの自分の試合の部屋へ（#42）。遊べる試合があれば、2人だけの部屋を作り
   * （もうあれば、その部屋）、部屋の名前を返す。2人がそろうと始まる。
   */
  private async enterTournament(member: Member, tournamentId: string): Promise<void> {
    const found = await this.tournaments?.enter(member.info.id, tournamentId).catch(() => null);
    // 待っているあいだに、切れた・入れ替わった。
    if (this.members.get(member.info.id) !== member) return;
    if (!found) {
      this.sendTo(member.peer, { t: 'tournament-room', game: null, room: null });
      return;
    }
    const existing = this.tournamentRooms.get(found.match);
    let room = existing ? this.rooms.get(existing) : undefined;
    if (!room) {
      let roomId = newRoomId();
      while (this.rooms.has(roomId)) roomId = newRoomId();
      const now = this.now();
      room = {
        id: roomId,
        game: found.game,
        host: found.players[0],
        state: 'lobby',
        kind: 'tournament',
        tournament: { id: tournamentId, match: found.match },
        startedAt: 0,
        members: [...found.players],
        roles: new Map(found.players.map((id) => [id, 'player' as const])),
        awaySince: new Map(found.players.map((id) => [id, now])),
        session: null,
      };
      this.rooms.set(roomId, room);
      this.tournamentRooms.set(found.match, roomId);
    }
    this.sendTo(member.peer, { t: 'tournament-room', game: found.game, room: room.id });
  }

  /** 申し込みを終わりにして、2人に知らせる。 */
  private endDuel(duel: Duel, state: DuelState): void {
    if (!this.duels.delete(duel.id)) return;
    this.sendDuel(duel, state);
  }

  private roomOf(member: Member): Room | undefined {
    return member.where.kind === 'room' ? this.rooms.get(member.where.roomId) : undefined;
  }

  private roomView(room: Room): RoomView {
    return {
      id: room.id,
      game: room.game,
      host: room.host,
      state: room.state,
      kind: room.kind,
      members: room.members.map((id) => {
        const member = this.members.get(id);
        return {
          id,
          name: member?.info.name ?? '?',
          avatar: member?.info.avatar ?? this.fallbackAvatar(id),
          role: room.roles.get(id) ?? 'spectator',
          away: room.awaySince.has(id),
        };
      }),
    };
  }

  private fallbackAvatar(id: string): AvatarConfig {
    return this.remembered.get(id) ?? defaultAvatar(id);
  }

  private broadcastRoom(room: Room): void {
    for (const id of room.members) {
      const member = this.members.get(id);
      if (member) this.remembered.set(id, member.info.avatar);
    }
    const data = JSON.stringify({ t: 'room', room: this.roomView(room) } satisfies ServerMessage);
    for (const id of room.members) {
      const member = this.members.get(id);
      if (member?.where.kind === 'room' && member.where.roomId === room.id) member.peer.send(data);
    }
  }

  private sendGame(room: Room, peer: Peer): void {
    if (!room.session) return;
    this.sendTo(peer, { t: 'game', room: room.id, state: room.session.view() });
  }

  private broadcastGame(room: Room): void {
    if (!room.session) return;
    const data = JSON.stringify({
      t: 'game',
      room: room.id,
      state: room.session.view(),
    } satisfies ServerMessage);
    for (const id of room.members) {
      const member = this.members.get(id);
      if (member?.where.kind === 'room' && member.where.roomId === room.id) member.peer.send(data);
    }
  }

  /* 配信 ------------------------------------------------------------------ */

  /** 動いた人がいれば、全員の位置を配る。部屋の時間切れも見る。 */
  tick(): void {
    const now = this.now();
    const plaza = this.plazaMembers();
    for (const member of plaza) {
      // 座っている人は、じっとしていても座ったまま。
      if (member.seat) continue;
      if (member.mode !== 0 && now - member.lastMoveAt > IDLE_AFTER_MS) {
        member.mode = 0;
        this.dirty = true;
      }
    }
    this.tracker?.tick(
      now,
      plaza.map((member) => ({ id: member.info.id, x: member.x, z: member.z })),
    );
    if (this.dirty) {
      this.dirty = false;
      this.broadcastPlaza({
        t: 'state',
        now,
        poses: this.plazaMembers().map((member) => this.pose(member)),
      });
    }
    // 60秒たっても返事がない申し込みは、取り消す（#41）。
    for (const duel of [...this.duels.values()]) {
      if (now >= duel.expiresAt) this.endDuel(duel, 'expired');
    }
    for (const room of [...this.rooms.values()]) {
      for (const [id, since] of room.awaySince) {
        if (now - since > ROOM_GRACE_MS) this.removeFromRoom(room, id);
      }
      if (room.session?.tick?.(now) && this.rooms.has(room.id)) this.broadcastGame(room);
    }
    if (this.onlineDirty) {
      this.onlineDirty = false;
      const data = JSON.stringify({
        t: 'online',
        users: this.onlineUsers(),
      } satisfies ServerMessage);
      for (const member of this.members.values()) member.peer.send(data);
    }
  }

  /** 止めるとき（再起動など）。つなぎ直してもらう。 */
  close(): void {
    if (this.timer) clearInterval(this.timer);
    for (const member of this.members.values()) {
      member.peer.close(CloseCode.restarting, 'restarting');
    }
    this.members.clear();
    this.rooms.clear();
    this.seated.clear();
    this.duels.clear();
    this.tournamentRooms.clear();
  }

  private onlineUsers(): OnlineUser[] {
    return [...this.members.values()].map((member) => {
      const room = this.roomOf(member);
      return {
        id: member.info.id,
        name: member.info.name,
        avatar: member.info.avatar,
        where: member.where.kind,
        ...(room ? { game: room.game } : {}),
        ...(room?.state === 'playing' ? { playing: true } : {}),
      };
    });
  }

  private plazaMembers(): Member[] {
    return [...this.members.values()].filter((member) => member.where.kind === 'plaza');
  }

  private pose(member: Member): PoseTuple {
    return [member.info.id, round2(member.x), round2(member.z), round2(member.r), member.mode];
  }

  private sendTo(peer: Peer, message: ServerMessage): void {
    peer.send(JSON.stringify(message));
  }

  private broadcastAll(message: ServerMessage): void {
    const data = JSON.stringify(message);
    for (const member of this.members.values()) member.peer.send(data);
  }

  private broadcastPlaza(message: ServerMessage, except?: string): void {
    const data = JSON.stringify(message);
    for (const member of this.plazaMembers()) {
      if (member.info.id !== except) member.peer.send(data);
    }
  }
}

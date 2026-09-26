import {
  type Emote,
  type GiftDrop,
  groundHeight,
  INTERPOLATION_DELAY_MS,
  type MoveMode,
  type PlayerInfo,
  type PoseTuple,
  type ServerMessage,
  type Vec2,
} from '@family-tree/plaza';

/** 描くときに使う、いまの姿勢。毎フレーム書き換えるので React の状態にはしない。 */
export interface Pose {
  x: number;
  y: number;
  z: number;
  /** 向き（Y軸まわり）。 */
  r: number;
  /** 実際に動いている速さ（歩く足の速さに使う）。 */
  speed: number;
  mode: MoveMode;
  /** 入ってきた時刻（降ってくる登場の動きに使う）。 */
  bornAt: number;
  /** 跳ねたり降ってきたりして、地面から浮いている高さ（名前札が一緒に動く）。 */
  lift: number;
}

interface Sample {
  t: number;
  x: number;
  z: number;
  r: number;
  mode: MoveMode;
}

export interface LocalInput {
  /** 画面のスティック（-1〜1）。 */
  stick: Vec2;
  /** キーボードで押している向き。 */
  keys: Set<string>;
  /** 走るキー（Shift）。 */
  run: boolean;
  /** いま向かっている点（タップした行き先や、道順の途中の点）。 */
  target: Vec2 | null;
  /** target のあとに続けて向かう点。最後が行き先。 */
  route: Vec2[];
}

function shortestAngle(from: number, to: number): number {
  const turn = Math.PI * 2;
  return ((((to - from + Math.PI) % turn) + turn) % turn) - Math.PI;
}

/** 広場に落ちているプレゼントの箱。 */
export interface GiftBox {
  gift: GiftDrop;
  x: number;
  z: number;
  droppedAt: number;
  opened: { item: string; at: number } | null;
}

/**
 * ひろばの状態。人の出入り（React が描き直す）と、位置（毎フレーム読む）を分けて持つ。
 */
export class PlazaState {
  selfId: string | null = null;
  readonly players = new Map<string, PlayerInfo>();
  readonly poses = new Map<string, Pose>();
  readonly input: LocalInput = {
    stick: { x: 0, z: 0 },
    keys: new Set(),
    run: false,
    target: null,
    route: [],
  };
  /** サーバーから届いた「ここにいるべき」（自分の位置のずれを直す）。 */
  correction: Vec2 | null = null;
  /** 最後の身ぶり（アバターが毎フレーム見て、新しければ動く）。hop は吹き出しが変わったときの小さな跳ね。 */
  readonly emotes = new Map<string, { e: Emote | 'hop'; at: number }>();
  /** 広場に落ちているプレゼントの箱。 */
  readonly gifts = new Map<string, GiftBox>();

  private readonly tracks = new Map<string, Sample[]>();
  private clockOffset: number | null = null;
  private version = 0;
  private readonly listeners = new Set<() => void>();

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getVersion = (): number => this.version;

  private changed(): void {
    this.version++;
    for (const listener of this.listeners) listener();
  }

  /** いまいる人（自分を先頭に）。 */
  list(): PlayerInfo[] {
    const all = [...this.players.values()];
    return all.sort((a, b) =>
      a.id === this.selfId ? -1 : b.id === this.selfId ? 1 : a.name.localeCompare(b.name),
    );
  }

  handle(message: ServerMessage): void {
    switch (message.t) {
      case 'welcome': {
        this.selfId = message.self;
        this.players.clear();
        this.tracks.clear();
        const keep = new Map(this.poses);
        this.poses.clear();
        this.syncClock(message.now);
        for (const player of message.players) this.players.set(player.id, player);
        for (const pose of message.poses) {
          const previous = keep.get(pose[0]);
          this.place(pose, message.now, previous?.bornAt);
        }
        this.changed();
        return;
      }
      case 'join':
        this.players.set(message.player.id, message.player);
        this.place(message.pose, this.serverNow(), performance.now());
        this.changed();
        return;
      case 'leave':
        this.players.delete(message.id);
        this.poses.delete(message.id);
        this.tracks.delete(message.id);
        for (const [id, box] of this.gifts) {
          if (box.gift.to === message.id) this.gifts.delete(id);
        }
        this.changed();
        return;
      case 'gift-drop':
        this.dropGift(message.gift, message.landed);
        return;
      case 'gift-open': {
        const box = this.gifts.get(message.id);
        if (!box) return;
        box.opened = { item: message.item, at: performance.now() };
        this.playEmote(message.to, 'jump');
        // 中身が出て、しばらくしたら箱は消える。
        setTimeout(() => {
          this.gifts.delete(message.id);
          this.changed();
        }, 4200);
        this.changed();
        return;
      }
      case 'state':
        this.syncClock(message.now);
        for (const pose of message.poses) {
          if (pose[0] === this.selfId) continue;
          this.push(pose, message.now);
        }
        return;
      case 'correct':
        this.correction = { x: message.x, z: message.z };
        return;
      case 'emote':
        this.playEmote(message.id, message.e);
        return;
      case 'bubble': {
        const player = this.players.get(message.id);
        if (!player) return;
        this.players.set(message.id, { ...player, bubble: message.text });
        if (message.text) this.playEmote(message.id, 'hop');
        this.changed();
        return;
      }
      case 'avatar': {
        const player = this.players.get(message.id);
        if (!player) return;
        this.players.set(message.id, { ...player, avatar: message.avatar });
        this.changed();
        return;
      }
      case 'profile': {
        // 名札の称号と、飾る実績（#29）。
        const player = this.players.get(message.id);
        if (!player) return;
        this.players.set(message.id, { ...player, title: message.title, badges: message.badges });
        this.changed();
        return;
      }
      case 'replaced':
      case 'pong':
        return;
    }
  }

  /** ひろばを離れた。次に入ったときの welcome で、いまの様子を受け取り直す。 */
  resetPlaza(): void {
    this.players.clear();
    this.poses.clear();
    this.tracks.clear();
    this.emotes.clear();
    this.gifts.clear();
    this.correction = null;
    this.stopWalking();
    this.changed();
  }

  /** 相手の足元（少し前の右）に箱を落とす。同じ人に何個も来たら、横に並べる。 */
  private dropGift(gift: GiftDrop, landed: boolean): void {
    if (this.gifts.has(gift.id)) return;
    const pose = this.poses.get(gift.to);
    const index = [...this.gifts.values()].filter((box) => box.gift.to === gift.to).length;
    const r = pose?.r ?? 0;
    // 自分の後ろから見るカメラでも隠れないよう、横に落とす。
    const forward = 0.25;
    const side = 0.85 + index * 0.6;
    this.gifts.set(gift.id, {
      gift,
      x: (pose?.x ?? 0) + Math.sin(r) * forward - Math.cos(r) * side,
      z: (pose?.z ?? 0) + Math.cos(r) * forward + Math.sin(r) * side,
      droppedAt: landed ? performance.now() - 10_000 : performance.now(),
      opened: null,
    });
    this.changed();
  }

  /** 道順に沿って歩く（最後の点が行き先）。 */
  walkTo(points: Vec2[]): void {
    this.input.target = points[0] ?? null;
    this.input.route = points.slice(1);
  }

  stopWalking(): void {
    this.input.target = null;
    this.input.route = [];
  }

  playEmote(id: string, e: Emote | 'hop'): void {
    this.emotes.set(id, { e, at: performance.now() });
  }

  private place(pose: PoseTuple, at: number, bornAt = performance.now()): void {
    const [id, x, z, r, mode] = pose;
    this.poses.set(id, { x, z, y: groundHeight(x, z), r, speed: 0, mode, bornAt, lift: 0 });
    this.tracks.set(id, [{ t: at, x, z, r, mode }]);
  }

  private push(pose: PoseTuple, at: number): void {
    const [id, x, z, r, mode] = pose;
    const track = this.tracks.get(id);
    if (!track) {
      this.place(pose, at);
      return;
    }
    track.push({ t: at, x, z, r, mode });
    // 1秒より前のものは要らない。
    while (track.length > 2 && track[1]!.t < at - 1000) track.shift();
  }

  private syncClock(serverNow: number): void {
    const offset = serverNow - Date.now();
    // 届くのが早かった方に合わせる（遅れて届いた分だけ時計がずれないように）。
    this.clockOffset =
      this.clockOffset === null
        ? offset
        : offset > this.clockOffset
          ? offset
          : this.clockOffset * 0.98 + offset * 0.02;
  }

  serverNow(): number {
    return Date.now() + (this.clockOffset ?? 0);
  }

  /** ほかの人の位置を、届いた位置の少し後ろを補間して動かす。毎フレーム呼ぶ。 */
  interpolate(dt: number): void {
    const renderAt = this.serverNow() - INTERPOLATION_DELAY_MS;
    for (const [id, track] of this.tracks) {
      if (id === this.selfId) continue;
      const pose = this.poses.get(id);
      if (!pose || track.length === 0) continue;
      let before = track[0]!;
      let after = track[track.length - 1]!;
      for (let i = 0; i < track.length - 1; i++) {
        if (track[i]!.t <= renderAt && track[i + 1]!.t >= renderAt) {
          before = track[i]!;
          after = track[i + 1]!;
          break;
        }
      }
      const span = after.t - before.t;
      const k = span > 0 ? Math.min(1, Math.max(0, (renderAt - before.t) / span)) : 1;
      const x = before.x + (after.x - before.x) * k;
      const z = before.z + (after.z - before.z) * k;
      const moved = Math.hypot(x - pose.x, z - pose.z);
      const speed = dt > 0 ? moved / dt : 0;
      pose.speed += (Math.min(speed, 8) - pose.speed) * Math.min(1, dt * 10);
      pose.x = x;
      pose.z = z;
      pose.y = groundHeight(x, z);
      pose.r = before.r + shortestAngle(before.r, after.r) * k;
      pose.mode = k < 1 ? before.mode : after.mode;
    }
  }
}

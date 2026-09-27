import {
  CloseCode,
  defaultAvatar,
  fishing,
  type GiftDrop,
  portalExit,
  portals,
  routeToPortal,
  routeToSeat,
  type SeatRef,
  type ServerMessage,
  SITTING,
  seatSpot,
  standSpot,
  WALK_RADIUS,
} from '@family-tree/plaza';
import { describe, expect, it } from 'vitest';
import { createGameSession, type GameSession } from '../src/realtime/games';
import { type Peer, PlazaHub, type PlazaUser } from '../src/realtime/hub';
import type { StatUpdate } from '../src/services/achievements';
import type { MatchResult } from '../src/services/matches';

class FakePeer implements Peer {
  readonly inbox: ServerMessage[] = [];
  closed: { code: number; reason: string } | null = null;
  send(data: string): void {
    this.inbox.push(JSON.parse(data) as ServerMessage);
  }
  close(code: number, reason: string): void {
    this.closed = { code, reason };
  }
  last<T extends ServerMessage['t']>(type: T): Extract<ServerMessage, { t: T }> | undefined {
    return [...this.inbox].reverse().find((message) => message.t === type) as
      | Extract<ServerMessage, { t: T }>
      | undefined;
  }
  count(type: ServerMessage['t']): number {
    return this.inbox.filter((message) => message.t === type).length;
  }
}

/** 遊ぶたびに「動いた回数」を数えるだけのゲーム。 */
function countingGame(): GameSession & { left: string[] } {
  let moves = 0;
  let finished = false;
  const left: string[] = [];
  return {
    left,
    view: () => ({ moves }),
    act: (_user, action) => {
      if (action.type === 'finish') {
        finished = true;
        return true;
      }
      if (action.type !== 'move') return false;
      moves++;
      return true;
    },
    leave: (user) => left.push(user),
    over: () => finished,
  };
}

function setup(
  options: {
    games?: boolean;
    pending?: Record<string, GiftDrop[]>;
    rules?: ConstructorParameters<typeof PlazaHub>[0] extends infer O
      ? O extends { rules?: infer R }
        ? R
        : never
      : never;
  } = {},
) {
  let now = 1_000_000;
  const saved = defaultAvatar('saved');
  saved.parts.hair = 7;
  const sessions: ReturnType<typeof countingGame>[] = [];
  const hub = new PlazaHub({
    now: () => now,
    tickMs: 0,
    random: () => 0.5,
    loadAvatar: async () => saved,
    pendingGifts: options.pending ? async (id) => options.pending?.[id] ?? [] : undefined,
    rules: options.rules,
    createSession: options.games
      ? () => {
          const session = countingGame();
          sessions.push(session);
          return session;
        }
      : undefined,
  });
  return {
    hub,
    sessions,
    advance: (ms: number) => {
      now += ms;
    },
  };
}

const user = (id: string, name: string): PlazaUser => ({ id, name, avatar: defaultAvatar(id) });
const alice = user('alice', 'ありす');
const bob = user('bob', 'ぼぶ');
const carol = user('carol', 'きゃろる');

function send(hub: PlazaHub, who: PlazaUser, peer: FakePeer, message: object): void {
  hub.receive(who.id, peer, JSON.stringify(message));
}

/** つないで、ひろばに立つ。 */
function enter(hub: PlazaHub, who: PlazaUser): FakePeer {
  const peer = new FakePeer();
  hub.connect(who, peer);
  send(hub, who, peer, { t: 'where', where: 'plaza' });
  return peer;
}

/** 少しずつ歩いて、その場所へ行く（速すぎると直されるので）。 */
function walk(
  hub: PlazaHub,
  who: PlazaUser,
  peer: FakePeer,
  advance: (ms: number) => void,
  from: { x: number; z: number },
  to: { x: number; z: number },
): void {
  const steps = Math.max(1, Math.ceil(Math.hypot(to.x - from.x, to.z - from.z) / 2));
  for (let index = 1; index <= steps; index++) {
    advance(400);
    const x = from.x + ((to.x - from.x) * index) / steps;
    const z = from.z + ((to.z - from.z) * index) / steps;
    send(hub, who, peer, { t: 'move', x, z, r: 0, m: 1 });
  }
}

/** 入ってきた場所から、道なりにベンチの席の前まで歩く（#39）。 */
function walkToSeat(
  hub: PlazaHub,
  who: PlazaUser,
  peer: FakePeer,
  advance: (ms: number) => void,
  ref: SeatRef,
): void {
  const start = peer.last('welcome')!.poses.find((pose) => pose[0] === who.id)!;
  let from = { x: start[1], z: start[2] };
  for (const point of routeToSeat(from, ref)) {
    walk(hub, who, peer, advance, from, point);
    from = point;
  }
}

/** 配られた位置のうち、その人のもの。 */
function poseOf(peer: FakePeer, id: string) {
  return peer.last('state')?.poses.find((pose) => pose[0] === id);
}

describe('ひろばの入退室', () => {
  it('つながった直後はどこにも立たず、ひろばを選ぶと位置が届く', () => {
    const { hub } = setup();
    const a = new FakePeer();
    hub.connect(alice, a);
    expect(a.last('hello')?.self).toBe('alice');
    expect(a.last('welcome')).toBeUndefined();
    send(hub, alice, a, { t: 'where', where: 'plaza' });
    expect(a.last('welcome')?.players.map((player) => player.id)).toEqual(['alice']);
  });

  it('入ると、いまいる人と位置が届き、ほかの人には入ってきたことが届く', () => {
    const { hub } = setup();
    const a = enter(hub, alice);
    const b = enter(hub, bob);
    const welcome = b.last('welcome');
    expect(welcome?.players.map((player) => player.id).sort()).toEqual(['alice', 'bob']);
    expect(a.last('join')?.player.name).toBe('ぼぶ');
    expect(b.last('join')).toBeUndefined();
  });

  it('出ると、ほかの人に届く', () => {
    const { hub } = setup();
    const a = enter(hub, alice);
    const b = enter(hub, bob);
    hub.disconnect('bob', b);
    expect(a.last('leave')?.id).toBe('bob');
  });

  it('同じ人が別のタブで開くと、古い方を閉じる', () => {
    const { hub } = setup();
    const first = enter(hub, alice);
    const second = new FakePeer();
    hub.connect(alice, second);
    expect(first.last('replaced')).toBeDefined();
    expect(first.closed?.code).toBe(CloseCode.replaced);
    // 古い接続が後から切れても、新しい方は残る。
    hub.disconnect('alice', first);
    expect(hub.size).toBe(1);
  });

  it('いまログインしている人の一覧が配られる', () => {
    const { hub } = setup();
    const a = enter(hub, alice);
    enter(hub, bob);
    hub.tick();
    expect(
      a
        .last('online')
        ?.users.map((entry) => `${entry.id}:${entry.where}`)
        .sort(),
    ).toEqual(['alice:plaza', 'bob:plaza']);
  });
});

describe('歩く', () => {
  it('動いた位置が次の配信で全員に届く', () => {
    const { hub, advance } = setup();
    const a = enter(hub, alice);
    const b = enter(hub, bob);
    const start = b.last('welcome')!.poses.find((pose) => pose[0] === 'alice')!;
    advance(100);
    send(hub, alice, a, { t: 'move', x: start[1] + 0.2, z: start[2], r: 1, m: 1 });
    hub.tick();
    const pose = b.last('state')?.poses.find((entry) => entry[0] === 'alice');
    expect(pose?.[1]).toBeCloseTo(start[1] + 0.2, 1);
    expect(pose?.[4]).toBe(1);
  });

  it('速すぎる移動は途中までにして、正しい位置を送り返す', () => {
    const { hub, advance } = setup();
    const a = enter(hub, alice);
    const start = a.last('welcome')!.poses[0]!;
    advance(100);
    send(hub, alice, a, { t: 'move', x: start[1] + 20, z: start[2], r: 0, m: 2 });
    expect(a.last('correct')!.x - start[1]).toBeLessThan(2);
  });

  it('歩ける範囲の外へは行けない', () => {
    const { hub, advance } = setup();
    const a = enter(hub, alice);
    for (let i = 0; i < 200; i++) {
      advance(1000);
      send(hub, alice, a, { t: 'move', x: 0, z: 999, r: 0, m: 2 });
    }
    const correct = a.last('correct')!;
    expect(Math.hypot(correct.x, correct.z)).toBeLessThanOrEqual(WALK_RADIUS + 0.01);
  });

  it('歩く合図が途切れたら、しばらくして立ち止まったことにする', () => {
    const { hub, advance } = setup();
    const a = enter(hub, alice);
    const b = enter(hub, bob);
    const start = a.last('welcome')!.poses.find((pose) => pose[0] === 'alice')!;
    advance(100);
    send(hub, alice, a, { t: 'move', x: start[1], z: start[2], r: 0, m: 1 });
    hub.tick();
    advance(2000);
    hub.tick();
    expect(b.last('state')?.poses.find((pose) => pose[0] === 'alice')?.[4]).toBe(0);
  });

  it('壊れたデータや送りすぎは捨てる', () => {
    const { hub } = setup();
    const a = enter(hub, alice);
    hub.receive('alice', a, '{"t":"move","x":"nope"}');
    for (let i = 0; i < 100; i++) send(hub, alice, a, { t: 'ping', ts: i });
    // where と壊れたデータで2通、残りの38通ぶんだけ返事が来る。
    expect(a.count('pong')).toBe(38);
  });
});

describe('ベンチ（#39）', () => {
  const left = { bench: 0, seat: 0 };
  const right = { bench: 0, seat: 1 };

  it('2人が同じベンチに並んで座れる。3人目は座れない', () => {
    const { hub, advance } = setup();
    const a = enter(hub, alice);
    const b = enter(hub, bob);
    const c = enter(hub, carol);
    walkToSeat(hub, alice, a, advance, left);
    walkToSeat(hub, bob, b, advance, right);
    walkToSeat(hub, carol, c, advance, left);
    send(hub, alice, a, { t: 'sit', ...left });
    send(hub, bob, b, { t: 'sit', ...right });
    hub.tick();
    // 座った人は、みんなの画面で席の上に、座った姿で見える。
    for (const [id, ref] of [
      ['alice', left],
      ['bob', right],
    ] as const) {
      const pose = poseOf(c, id)!;
      const spot = seatSpot(ref)!;
      expect(pose[1]).toBeCloseTo(spot.x, 1);
      expect(pose[2]).toBeCloseTo(spot.z, 1);
      expect(pose[3]).toBeCloseTo(spot.rotation, 1);
      expect(pose[4]).toBe(SITTING);
    }
    // 3人目は、どちらの席にも座れない。
    send(hub, carol, c, { t: 'sit', ...left });
    send(hub, carol, c, { t: 'sit', ...right });
    expect(c.count('sit-denied')).toBe(2);
    expect(c.last('sit-denied')).toEqual({ t: 'sit-denied', ...right });
    hub.tick();
    expect(poseOf(a, 'carol')?.[4] ?? 0).not.toBe(SITTING);
    // あとから来た人にも、座っている姿が見える。
    const d = enter(hub, user('dave', 'でいぶ'));
    expect(d.last('welcome')!.poses.find((pose) => pose[0] === 'alice')?.[4]).toBe(SITTING);
  });

  it('遠くからは座れない。ない席にも座れない', () => {
    const { hub } = setup();
    const a = enter(hub, alice);
    send(hub, alice, a, { t: 'sit', ...left });
    send(hub, alice, a, { t: 'sit', bench: 99, seat: 0 });
    send(hub, alice, a, { t: 'sit', bench: 0, seat: 5 });
    expect(a.count('sit-denied')).toBe(3);
  });

  it('座っている人は、じっとしていても座ったまま。身ぶりと吹き出しも使える', () => {
    const { hub, advance } = setup();
    const a = enter(hub, alice);
    const b = enter(hub, bob);
    walkToSeat(hub, alice, a, advance, left);
    send(hub, alice, a, { t: 'sit', ...left });
    advance(5000);
    hub.tick();
    advance(5000);
    hub.tick();
    expect(poseOf(b, 'alice')?.[4]).toBe(SITTING);
    send(hub, alice, a, { t: 'emote', e: 'wave' });
    send(hub, alice, a, { t: 'bubble', text: 'ひと休み' });
    expect(b.last('emote')).toEqual({ t: 'emote', id: 'alice', e: 'wave' });
    expect(b.last('bubble')).toEqual({ t: 'bubble', id: 'alice', text: 'ひと休み' });
  });

  it('立つと席の前に立ち、席が空く。座ったまま歩き出しても立つ', () => {
    const { hub, advance } = setup();
    const a = enter(hub, alice);
    const b = enter(hub, bob);
    walkToSeat(hub, alice, a, advance, left);
    walkToSeat(hub, bob, b, advance, left);
    send(hub, alice, a, { t: 'sit', ...left });
    send(hub, alice, a, { t: 'stand' });
    hub.tick();
    const stand = standSpot(left)!;
    expect(poseOf(b, 'alice')?.[1]).toBeCloseTo(stand.x, 1);
    expect(poseOf(b, 'alice')?.[2]).toBeCloseTo(stand.z, 1);
    expect(poseOf(b, 'alice')?.[4]).toBe(0);
    send(hub, bob, b, { t: 'sit', ...left });
    expect(b.count('sit-denied')).toBe(0);
    // 空いている方に座り直して、そのまま歩き出す。
    send(hub, alice, a, { t: 'sit', ...right });
    advance(100);
    send(hub, alice, a, { t: 'move', x: stand.x, z: stand.z - 0.3, r: 0, m: 1 });
    hub.tick();
    expect(poseOf(b, 'alice')?.[4]).toBe(1);
    expect(a.count('correct')).toBe(0);
    send(hub, bob, b, { t: 'stand' });
    send(hub, bob, b, { t: 'sit', ...right });
    expect(b.count('sit-denied')).toBe(0);
  });

  it('ひろばを離れたり、部屋へ入ったり、通信が切れたりしたら、席を空ける', () => {
    const { hub, advance } = setup({ games: true });
    const b = enter(hub, bob);
    walkToSeat(hub, bob, b, advance, left);
    const tries: [string, (peer: FakePeer) => void][] = [
      ['away', (peer) => send(hub, alice, peer, { t: 'where', where: 'away' })],
      ['room', (peer) => send(hub, alice, peer, { t: 'room-enter', game: 'chess' })],
      ['disconnect', (peer) => hub.disconnect('alice', peer)],
    ];
    for (const [, leave] of tries) {
      const a = enter(hub, alice);
      walkToSeat(hub, alice, a, advance, left);
      send(hub, alice, a, { t: 'sit', ...left });
      send(hub, bob, b, { t: 'sit', ...left });
      expect(b.count('sit-denied')).toBe(1);
      leave(a);
      send(hub, bob, b, { t: 'sit', ...left });
      expect(b.count('sit-denied')).toBe(1);
      send(hub, bob, b, { t: 'stand' });
      hub.disconnect('alice', a);
      b.inbox.length = 0;
    }
  });
});

describe('対決の申し込み（#41）', () => {
  function duelHub() {
    let now = 1_000_000;
    const results: MatchResult[] = [];
    const hub = new PlazaHub({
      now: () => now,
      tickMs: 0,
      random: () => 0.5,
      createSession: createGameSession,
      matches: {
        record: async (result) => {
          results.push(result);
        },
      },
    });
    return {
      hub,
      results,
      advance: (ms: number) => {
        now += ms;
      },
    };
  }

  /** alice が bob に申し込み、bob が受けて、2人が部屋に入る。部屋の id を返す。 */
  function acceptedDuel(
    hub: PlazaHub,
    a: FakePeer,
    b: FakePeer,
    game: 'chess' | 'checkers' | 'fishing' = 'chess',
  ): string {
    send(hub, alice, a, { t: 'duel', to: 'bob', game });
    const id = b.last('notice')!.notice.id;
    send(hub, bob, b, { t: 'duel-answer', id, accept: true });
    const room = a.last('duel')!.duel.room!;
    send(hub, alice, a, { t: 'room-enter', game, room });
    send(hub, bob, b, { t: 'room-enter', game, room });
    return room;
  }

  it('申し込むと相手に知らせが出て、受けると2人だけの部屋ができ、2人がそろうとすぐ始まる', () => {
    const { hub } = duelHub();
    const a = enter(hub, alice);
    const b = enter(hub, bob);
    const c = enter(hub, carol);
    send(hub, alice, a, { t: 'duel', to: 'bob', game: 'chess' });
    const notice = b.last('notice')!.notice;
    expect(notice.kind).toBe('duel');
    expect(notice.payload).toMatchObject({ from: { id: 'alice', name: 'ありす' }, game: 'chess' });
    expect(a.last('duel')!.duel).toMatchObject({ id: notice.id, state: 'pending' });
    expect(b.last('duel')!.duel.state).toBe('pending');

    send(hub, bob, b, { t: 'duel-answer', id: notice.id, accept: true });
    const accepted = a.last('duel')!.duel;
    expect(accepted.state).toBe('accepted');
    expect(b.last('duel')!.duel.room).toBe(accepted.room);
    const room = accepted.room!;

    // 1人目が来ただけでは始まらない。2人がそろうと始まる。
    send(hub, alice, a, { t: 'room-enter', game: 'chess', room });
    expect(a.last('room')!.room).toMatchObject({ id: room, kind: 'duel', state: 'lobby' });
    expect(a.last('game')).toBeUndefined();
    send(hub, bob, b, { t: 'room-enter', game: 'chess', room });
    expect(b.last('room')!.room.state).toBe('playing');
    expect(a.last('game')?.room).toBe(room);
    expect(b.last('room')!.room.members.map((member) => member.role)).toEqual(['player', 'player']);
    // 3人目は入れない。招待もできない。
    send(hub, carol, c, { t: 'room-enter', game: 'chess', room });
    expect(c.last('error')?.code).toBe('room-full');
    send(hub, alice, a, { t: 'invite', to: ['carol'] });
    expect(c.count('notice')).toBe(0);
  });

  it('ことわると2人に知らせる。60秒たっても返事がなければ取り消す', () => {
    const { hub, advance } = duelHub();
    const a = enter(hub, alice);
    const b = enter(hub, bob);
    send(hub, alice, a, { t: 'duel', to: 'bob', game: 'checkers' });
    send(hub, bob, b, { t: 'duel-answer', id: b.last('notice')!.notice.id, accept: false });
    expect(a.last('duel')!.duel.state).toBe('declined');
    expect(b.last('duel')!.duel.state).toBe('declined');

    advance(10_000);
    send(hub, alice, a, { t: 'duel', to: 'bob', game: 'checkers' });
    const id = b.last('notice')!.notice.id;
    advance(59_000);
    hub.tick();
    expect(a.last('duel')!.duel.state).toBe('pending');
    advance(1_000);
    hub.tick();
    expect(a.last('duel')!.duel.state).toBe('expired');
    expect(b.last('duel')!.duel.state).toBe('expired');
    // 時間切れのあとで受けても、部屋はできない。
    send(hub, bob, b, { t: 'duel-answer', id, accept: true });
    expect(b.last('duel')!.duel.state).toBe('expired');
  });

  it('遊んでいる最中の人・いない人には申し込めない。同じ相手へは続けて申し込めない', () => {
    const { hub, advance } = duelHub();
    const a = enter(hub, alice);
    const b = enter(hub, bob);
    const c = enter(hub, carol);
    // bob と carol が、ふだんの部屋でチェスを始める。
    send(hub, bob, b, { t: 'room-enter', game: 'chess' });
    send(hub, carol, c, { t: 'room-enter', game: 'chess', room: b.last('room')!.room.id });
    send(hub, bob, b, { t: 'room-start' });
    expect(b.last('room')!.room.state).toBe('playing');
    expect(a.last('online')).toBeUndefined();
    hub.tick();
    expect(a.last('online')!.users.find((user) => user.id === 'bob')?.playing).toBe(true);
    send(hub, alice, a, { t: 'duel', to: 'bob', game: 'chess' });
    expect(a.last('duel')!.duel.state).toBe('busy');
    expect(b.count('notice')).toBe(0);
    send(hub, alice, a, { t: 'duel', to: 'nobody', game: 'chess' });
    expect(a.last('duel')!.duel.state).toBe('offline');

    // 待合から戻った carol には申し込めるが、すぐには、もう一度申し込めない。
    send(hub, carol, c, { t: 'where', where: 'plaza' });
    send(hub, alice, a, { t: 'duel', to: 'carol', game: 'fishing' });
    const first = c.last('notice')!.notice.id;
    send(hub, alice, a, { t: 'duel-cancel', id: first });
    expect(c.last('duel')!.duel.state).toBe('cancelled');
    send(hub, alice, a, { t: 'duel', to: 'carol', game: 'fishing' });
    expect(c.count('notice')).toBe(1);
    advance(10_000);
    send(hub, alice, a, { t: 'duel', to: 'carol', game: 'fishing' });
    expect(c.count('notice')).toBe(2);
  });

  it('申し込んだ人の通信が切れたら、申し込みを取り消す', () => {
    const { hub } = duelHub();
    const a = enter(hub, alice);
    const b = enter(hub, bob);
    send(hub, alice, a, { t: 'duel', to: 'bob', game: 'chess' });
    hub.disconnect('alice', a);
    expect(b.last('duel')!.duel.state).toBe('cancelled');
  });

  it('対決の勝ち負けを、申し込んだ人と受けた人と一緒に記録する', () => {
    const { hub, results } = duelHub();
    const a = enter(hub, alice);
    const b = enter(hub, bob);
    acceptedDuel(hub, a, b, 'chess');
    send(hub, alice, a, { t: 'game', action: { type: 'resign' } });
    expect(results).toHaveLength(1);
    expect(results[0]).toMatchObject({
      game: 'chess',
      kind: 'duel',
      winnerId: 'bob',
      counted: false,
      duel: { challenger: 'alice', accepter: 'bob' },
    });
    expect(results[0]!.playerIds.sort()).toEqual(['alice', 'bob']);
  });

  it('ふだんの対局も、勝ち負けを記録する', () => {
    const { hub, results } = duelHub();
    const a = enter(hub, alice);
    const b = enter(hub, bob);
    send(hub, alice, a, { t: 'room-enter', game: 'checkers' });
    send(hub, bob, b, { t: 'room-enter', game: 'checkers', room: a.last('room')!.room.id });
    send(hub, alice, a, { t: 'room-start' });
    send(hub, bob, b, { t: 'game', action: { type: 'resign' } });
    expect(results).toHaveLength(1);
    expect(results[0]).toMatchObject({ game: 'checkers', kind: 'casual', winnerId: 'alice' });
    expect(results[0]!.duel).toBeUndefined();
  });

  it('釣りの勝負：時間が来ると、釣った魚の重さの合計で勝ち負けを決めて記録する', () => {
    const { hub, results, advance } = duelHub();
    const a = enter(hub, alice);
    const b = enter(hub, bob);
    const room = acceptedDuel(hub, a, b, 'fishing');
    const state = a.last('game')!.state as { contest: fishing.FishingContest };
    expect(state.contest).toMatchObject({ over: false, winner: null });
    expect(Object.keys(state.contest.scores).sort()).toEqual(['alice', 'bob']);
    // 勝負のあいだは、手伝えない。
    send(hub, bob, b, { t: 'game', action: { type: 'help', target: 'alice', count: 3 } });
    advance(fishing.CONTEST_MS);
    hub.tick();
    const over = a.last('game')!.state as { contest: fishing.FishingContest };
    expect(over.contest.over).toBe(true);
    expect(results).toHaveLength(1);
    expect(results[0]).toMatchObject({ game: 'fishing', kind: 'duel', counted: true });
    expect(a.last('room')!.room.id).toBe(room);
    // 終わったら、投げられない。
    const before = a.count('game');
    send(hub, alice, a, { t: 'game', action: { type: 'cast', power: 0.5 } });
    expect(a.count('game')).toBe(before);
  });
});

describe('トーナメントの試合の部屋（#42）', () => {
  it('遊べる試合があれば2人だけの部屋を作り、2人がそろうと始まる。結果はトーナメントとして記録する', async () => {
    let now = 1_000_000;
    const results: MatchResult[] = [];
    const tournament = '0190a000-0000-7000-8000-000000000001';
    const hub = new PlazaHub({
      now: () => now,
      tickMs: 0,
      random: () => 0.5,
      createSession: createGameSession,
      matches: {
        record: async (result) => {
          results.push(result);
        },
      },
      tournaments: {
        enter: async (userId, id) =>
          id === tournament && userId !== 'carol'
            ? { match: 'bracket-1', game: 'chess', players: ['alice', 'bob'] }
            : null,
      },
    });
    const a = enter(hub, alice);
    const b = enter(hub, bob);
    const c = enter(hub, carol);
    const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
    send(hub, alice, a, { t: 'tournament-enter', id: tournament });
    send(hub, bob, b, { t: 'tournament-enter', id: tournament });
    send(hub, carol, c, { t: 'tournament-enter', id: tournament });
    await settle();
    const room = a.last('tournament-room')!;
    expect(room).toMatchObject({ game: 'chess' });
    expect(b.last('tournament-room')!.room).toBe(room.room);
    expect(c.last('tournament-room')).toEqual({ t: 'tournament-room', game: null, room: null });
    send(hub, alice, a, { t: 'room-enter', game: 'chess', room: room.room! });
    send(hub, bob, b, { t: 'room-enter', game: 'chess', room: room.room! });
    expect(b.last('room')!.room).toMatchObject({ kind: 'tournament', state: 'playing' });
    // ほかの人は入れない。
    send(hub, carol, c, { t: 'room-enter', game: 'chess', room: room.room! });
    expect(c.last('error')?.code).toBe('room-full');
    now += 1000;
    send(hub, bob, b, { t: 'game', action: { type: 'resign' } });
    expect(results[0]).toMatchObject({
      kind: 'tournament',
      winnerId: 'alice',
      tournament: { id: tournament, match: 'bracket-1' },
    });
  });
});

describe('おとものペット（#44）', () => {
  const withPet = (who: PlazaUser): PlazaUser => ({
    ...who,
    pet: { item: 'pet-cat', species: 'cat', name: 'たま' },
  });

  it('連れて歩いているペットは、みんなに見える。近くにいれば、ほかの人のペットをなでられる', () => {
    const { hub, advance } = setup();
    const a = enter(hub, withPet(alice));
    const b = enter(hub, bob);
    expect(b.last('welcome')!.players.find((player) => player.id === 'alice')?.pet).toEqual({
      item: 'pet-cat',
      species: 'cat',
      name: 'たま',
    });
    // 入ってきた場所は同じなので、近い。なでると、みんなに届く。
    send(hub, bob, b, { t: 'pat', owner: 'alice' });
    expect(a.last('pat')).toEqual({ t: 'pat', by: 'bob', owner: 'alice' });
    // 続けてなでるのは、少しあけてから。
    send(hub, bob, b, { t: 'pat', owner: 'alice' });
    expect(a.count('pat')).toBe(1);
    advance(2000);
    send(hub, bob, b, { t: 'pat', owner: 'alice' });
    expect(a.count('pat')).toBe(2);
    // ペットのいない人・自分のペットは、なでられない。
    advance(2000);
    send(hub, alice, a, { t: 'pat', owner: 'bob' });
    send(hub, alice, a, { t: 'pat', owner: 'alice' });
    expect(a.count('pat')).toBe(2);
  });

  it('遠くからは、なでられない', () => {
    const { hub, advance } = setup();
    const a = enter(hub, withPet(alice));
    const b = enter(hub, bob);
    const start = b.last('welcome')!.poses.find((pose) => pose[0] === 'bob')!;
    walk(hub, bob, b, advance, { x: start[1], z: start[2] }, { x: start[1] + 8, z: start[2] - 8 });
    advance(2000);
    send(hub, bob, b, { t: 'pat', owner: 'alice' });
    expect(a.count('pat')).toBe(0);
  });
});

describe('身ぶりと見た目と吹き出し', () => {
  it('身ぶりはほかの人にだけ届き、続けて出しすぎると間引く', () => {
    const { hub, advance } = setup();
    const a = enter(hub, alice);
    const b = enter(hub, bob);
    send(hub, alice, a, { t: 'emote', e: 'wave' });
    send(hub, alice, a, { t: 'emote', e: 'jump' });
    advance(600);
    send(hub, alice, a, { t: 'emote', e: 'spin' });
    const seen = b.inbox.filter((message) => message.t === 'emote');
    expect(seen.map((message) => (message as { e: string }).e)).toEqual(['wave', 'spin']);
    expect(a.count('emote')).toBe(0);
  });

  it('見た目を保存し直すと、読み直してみんなに配る', async () => {
    const { hub } = setup();
    const a = enter(hub, alice);
    const b = enter(hub, bob);
    send(hub, alice, a, { t: 'avatar' });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(b.last('avatar')?.avatar.parts.hair).toBe(7);
  });

  it('吹き出しを出してすぐ消しても、みんなの画面から消える（出すのだけ間引く）', () => {
    const { hub, advance } = setup();
    const a = enter(hub, alice);
    const b = enter(hub, bob);
    send(hub, alice, a, { t: 'bubble', text: 'やっほー' });
    advance(200);
    send(hub, alice, a, { t: 'bubble', text: '' });
    expect(b.last('bubble')).toEqual({ t: 'bubble', id: 'alice', text: null });
    // 続けて出すのは、間を空けないと届かない。
    send(hub, alice, a, { t: 'bubble', text: 'もう一度' });
    expect(b.last('bubble')?.text).toBeNull();
    advance(700);
    send(hub, alice, a, { t: 'bubble', text: 'もう一度' });
    expect(b.last('bubble')?.text).toBe('もう一度');
  });

  it('吹き出しは整えてみんなに届き、あとから来た人にも見える。空で消える', () => {
    const { hub, advance } = setup();
    const a = enter(hub, alice);
    const b = enter(hub, bob);
    send(hub, alice, a, { t: 'bubble', text: '  やあ\nみんな  ' });
    expect(b.last('bubble')).toEqual({ t: 'bubble', id: 'alice', text: 'やあ みんな' });
    const c = enter(hub, carol);
    expect(c.last('welcome')!.players.find((player) => player.id === 'alice')?.bubble).toBe(
      'やあ みんな',
    );
    send(hub, alice, a, { t: 'bubble', text: 'すぐ次' });
    expect(b.last('bubble')?.text).toBe('やあ みんな');
    advance(700);
    send(hub, alice, a, { t: 'bubble', text: '   ' });
    expect(b.last('bubble')?.text).toBeNull();
  });
});

describe('部屋', () => {
  it('入口から入ると部屋ができ、ひろばからは見えなくなる', () => {
    const { hub } = setup();
    const a = enter(hub, alice);
    const b = enter(hub, bob);
    send(hub, alice, a, { t: 'room-enter', game: 'checkers' });
    const room = a.last('room')!.room;
    expect(room.game).toBe('checkers');
    expect(room.host).toBe('alice');
    expect(room.members.map((member) => member.role)).toEqual(['player']);
    expect(b.last('leave')?.id).toBe('alice');
  });

  it('同じ入口から入った人は、空いている待合に入る。あふれたら見る人になる', () => {
    const { hub } = setup();
    const a = enter(hub, alice);
    const b = enter(hub, bob);
    const c = enter(hub, carol);
    send(hub, alice, a, { t: 'room-enter', game: 'chess' });
    const id = a.last('room')!.room.id;
    send(hub, bob, b, { t: 'room-enter', game: 'chess' });
    expect(b.last('room')!.room.id).toBe(id);
    // 遊ぶ枠（2人）が埋まっているので、3人目は新しい部屋へ。
    send(hub, carol, c, { t: 'room-enter', game: 'chess' });
    expect(c.last('room')!.room.id).not.toBe(id);
    // 部屋を指定すれば、見る人として入れる。
    send(hub, carol, c, { t: 'room-enter', game: 'chess', room: id });
    const members = c.last('room')!.room.members;
    expect(members.map((member) => `${member.id}:${member.role}`)).toEqual([
      'alice:player',
      'bob:player',
      'carol:spectator',
    ]);
  });

  it('ない部屋・違うゲームの部屋には入れない', () => {
    const { hub } = setup();
    const a = enter(hub, alice);
    send(hub, alice, a, { t: 'room-enter', game: 'chess', room: 'zzzzzz' });
    expect(a.last('error')?.code).toBe('room-missing');
    send(hub, alice, a, { t: 'room-enter', game: 'chess' });
    const id = a.last('room')!.room.id;
    const b = enter(hub, bob);
    send(hub, bob, b, { t: 'room-enter', game: 'checkers', room: id });
    expect(b.last('error')?.code).toBe('room-missing');
  });

  it('出ると残った人に届き、部屋の主がかわる。だれもいなくなれば部屋は消える', () => {
    const { hub } = setup();
    const a = enter(hub, alice);
    const b = enter(hub, bob);
    send(hub, alice, a, { t: 'room-enter', game: 'trolley' });
    const id = a.last('room')!.room.id;
    send(hub, bob, b, { t: 'room-enter', game: 'trolley', room: id });
    send(hub, alice, a, { t: 'room-leave' });
    const room = b.last('room')!.room;
    expect(room.host).toBe('bob');
    expect(room.members.map((member) => member.id)).toEqual(['bob']);
    send(hub, bob, b, { t: 'room-leave' });
    send(hub, alice, a, { t: 'room-enter', game: 'trolley', room: id });
    expect(a.last('error')?.code).toBe('room-missing');
  });

  it('部屋から戻ると、その入口の前に立つ', () => {
    const { hub } = setup();
    const a = enter(hub, alice);
    send(hub, alice, a, { t: 'room-enter', game: 'checkers' });
    send(hub, alice, a, { t: 'room-leave' });
    send(hub, alice, a, { t: 'where', where: 'plaza' });
    const pose = a.last('welcome')!.poses.find((entry) => entry[0] === 'alice')!;
    const exit = portalExit('checkers')!;
    expect(Math.hypot(pose[1] - exit.x, pose[2] - exit.z)).toBeLessThan(0.05);
  });

  it('読み込み直しで切れても、しばらくは席が残り、戻ってこられる', () => {
    const { hub, advance } = setup();
    const a = enter(hub, alice);
    const b = enter(hub, bob);
    send(hub, alice, a, { t: 'room-enter', game: 'chess' });
    const id = a.last('room')!.room.id;
    send(hub, bob, b, { t: 'room-enter', game: 'chess', room: id });
    hub.disconnect('bob', b);
    expect(a.last('room')!.room.members.find((member) => member.id === 'bob')?.away).toBe(true);

    const again = new FakePeer();
    hub.connect(bob, again);
    send(hub, bob, again, { t: 'room-enter', game: 'chess', room: id });
    const room = again.last('room')!.room;
    expect(room.members.map((member) => `${member.id}:${member.role}:${member.away}`)).toEqual([
      'alice:player:false',
      'bob:player:false',
    ]);

    // 戻ってこなければ、30秒で外す。
    hub.disconnect('bob', again);
    advance(31_000);
    hub.tick();
    expect(a.last('room')!.room.members.map((member) => member.id)).toEqual(['alice']);
  });

  it('招待すると相手に届く。同じ相手へのくり返しは間引く', () => {
    const { hub, advance } = setup();
    const a = enter(hub, alice);
    const b = enter(hub, bob);
    const c = new FakePeer();
    hub.connect(carol, c);
    send(hub, alice, a, { t: 'room-enter', game: 'checkers' });
    const id = a.last('room')!.room.id;
    send(hub, alice, a, { t: 'invite', to: ['bob', 'carol', 'nobody', 'alice'] });
    // 招待は、その場かぎりの知らせ（#31）。
    expect(b.last('notice')?.notice).toMatchObject({
      kind: 'invite',
      payload: { from: { id: 'alice', name: 'ありす' }, room: { id, game: 'checkers' } },
      readAt: null,
    });
    // アバター作りの画面など、ひろばにいない人にも届く。
    expect(c.last('notice')?.notice).toMatchObject({ kind: 'invite', payload: { room: { id } } });
    send(hub, alice, a, { t: 'invite', to: ['bob'] });
    expect(b.count('notice')).toBe(1);
    advance(11_000);
    send(hub, alice, a, { t: 'invite', to: ['bob'] });
    expect(b.count('notice')).toBe(2);
  });

  it('1人で遊ぶゲームは、待合を飛ばして、入ったらすぐ始まる（#32）', () => {
    const { hub, sessions } = setup({
      games: true,
      rules: { chess: { minPlayers: 1, maxPlayers: 1, spectators: 0 } },
    });
    const a = enter(hub, alice);
    send(hub, alice, a, { t: 'room-enter', game: 'chess' });
    expect(a.last('room')?.room.state).toBe('playing');
    expect(sessions).toHaveLength(1);
    expect(a.last('game')).toBeDefined();
    // ほかの人は、その部屋に入れない（ひとりで遊ぶので）。
    const b = enter(hub, bob);
    send(hub, bob, b, { t: 'room-enter', game: 'chess', room: a.last('room')!.room.id });
    expect(b.last('error')?.code).toBe('room-full');
  });

  it('1人から遊べるゲームは、部屋の主が1人でも始められる（#32）', () => {
    const { hub, sessions } = setup({
      games: true,
      rules: { trolley: { minPlayers: 1, maxPlayers: 6, spectators: 0 } },
    });
    const a = enter(hub, alice);
    send(hub, alice, a, { t: 'room-enter', game: 'trolley' });
    // 1人から遊べても、待合はある（ほかの人を待てる）。
    expect(a.last('room')?.room.state).toBe('lobby');
    send(hub, alice, a, { t: 'room-start' });
    expect(a.last('room')?.room.state).toBe('playing');
    expect(sessions).toHaveLength(1);
  });

  it('釣り場は1人で入るとすぐ始まり、かかっていないのに巻いても何も起きない（#33）', () => {
    let now = 1_000_000;
    const hub = new PlazaHub({
      now: () => now,
      tickMs: 0,
      random: () => 0.5,
      createSession: createGameSession,
    });
    const a = enter(hub, alice);
    send(hub, alice, a, { t: 'room-enter', game: 'fishing' });
    expect(a.last('room')?.room.state).toBe('playing');
    const state = () =>
      a.last('game')?.state as { anglers: { id: string; phase: string; catch: unknown }[] };
    expect(state().anglers[0]).toMatchObject({ id: 'alice', phase: 'ready' });
    send(hub, alice, a, { t: 'game', action: { type: 'reel', count: 100 } });
    send(hub, alice, a, { t: 'game', action: { type: 'caught' } });
    expect(state().anglers[0]?.catch).toBeNull();
    send(hub, alice, a, { t: 'game', action: { type: 'cast', power: 0.5 } });
    now += 100;
    hub.tick();
    expect(state().anglers[0]?.phase).toBe('sinking');
  });

  it('釣り場：入ると道具を読み、投げるたびにエサを1つ使い、なくなると、ただのミミズになる（#35）', async () => {
    let now = 1_000_000;
    const used: string[] = [];
    let loads = 0;
    const hub = new PlazaHub({
      now: () => now,
      tickMs: 0,
      random: () => 0.5,
      createSession: createGameSession,
      tackle: {
        load: async () => {
          loads += 1;
          return {
            tackle: fishing.tackleFrom({ rod: 'rod-bamboo', bait: 'bait-shrimp' }),
            bait: { itemId: 'bait-shrimp', count: 1 },
          };
        },
        useBait: async (_userId, itemId) => {
          used.push(itemId);
          return true;
        },
      },
    });
    const a = enter(hub, alice);
    send(hub, alice, a, { t: 'room-enter', game: 'fishing' });
    await new Promise((resolve) => setTimeout(resolve, 0));
    const angler = () => {
      now += 100;
      hub.tick();
      const state = a.last('game')?.state as {
        anglers: { lure: number; baitType: string }[];
        gear: Record<string, { castDistance: number }>;
      };
      return { ...state.anglers[0]!, gear: state.gear.alice! };
    };
    expect(loads).toBe(1);
    expect(angler()).toMatchObject({ baitType: 'shrimp', lure: 1.3, gear: { castDistance: 22 } });
    send(hub, alice, a, { t: 'game', action: { type: 'cast', power: 0.5 } });
    expect(used).toEqual(['bait-shrimp']);
    // 使いきったので、次に投げるときは、ただのミミズ。
    send(hub, alice, a, { t: 'game', action: { type: 'cast', power: 0.5 } });
    expect(angler()).toMatchObject({ baitType: 'worm', lure: 0.8 });
    expect(used).toEqual(['bait-shrimp']);
    // 画面で道具を選び直すと、読み直す。
    send(hub, alice, a, { t: 'game', action: { type: 'gear' } });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(loads).toBe(2);
    expect(angler()).toMatchObject({ baitType: 'shrimp', lure: 1.3 });
  });

  it('1局ごとの乱数を渡すと、どの局も同じ並びの乱数で始まる（E2E で乱数を固定する、#33）', () => {
    const draws: number[][] = [];
    const hub = new PlazaHub({
      tickMs: 0,
      random: () => 0.5,
      sessionRandom: () => {
        let value = 0;
        return () => {
          value += 0.1;
          return value;
        };
      },
      createSession: (context) => {
        draws.push([context.random(), context.random()]);
        return countingGame();
      },
      rules: { trolley: { minPlayers: 1, maxPlayers: 6, spectators: 0 } },
    });
    for (const who of [alice, bob]) {
      const peer = enter(hub, who);
      send(hub, who, peer, { t: 'room-enter', game: 'trolley' });
      send(hub, who, peer, { t: 'room-start' });
    }
    expect(draws).toHaveLength(2);
    expect(draws[1]).toEqual(draws[0]);
    expect(draws[0]?.[0]).toBeCloseTo(0.1, 10);
  });

  it('釣り場は途中から入れる：誘われた人は遊ぶ人として加わり、ボートはホストだけが出せる（#36）', () => {
    let now = 1_000_000;
    const hub = new PlazaHub({
      now: () => now,
      tickMs: 0,
      random: () => 0.5,
      createSession: createGameSession,
    });
    const a = enter(hub, alice);
    const b = enter(hub, bob);
    send(hub, alice, a, { t: 'room-enter', game: 'fishing' });
    const room = a.last('room')!.room;
    expect(room.state).toBe('playing');
    // 部屋の番号を知らずにひろばから入ると、別の釣り場になる（知らない人の釣り場に混ざらない）。
    const c = enter(hub, carol);
    send(hub, carol, c, { t: 'room-enter', game: 'fishing' });
    expect(c.last('room')!.room.id).not.toBe(room.id);
    // 誘われて部屋の番号で入ると、遊んでいる最中でも、遊ぶ人として加わる。
    send(hub, bob, b, { t: 'room-enter', game: 'fishing', room: room.id });
    expect(b.last('error')).toBeUndefined();
    const members = b.last('room')!.room.members;
    expect(members.find((member) => member.id === 'bob')?.role).toBe('player');
    const state = () => {
      now += 100;
      hub.tick();
      return a.last('game')?.state as {
        anglers: { id: string }[];
        boat: { x: number } | null;
      };
    };
    expect(state().anglers.map((angler) => angler.id)).toEqual(['alice', 'bob']);
    // ボートは、ホスト（部屋を作った人）だけが出せる。
    send(hub, bob, b, { t: 'game', action: { type: 'boat' } });
    expect(state().boat).toBeNull();
    send(hub, alice, a, { t: 'game', action: { type: 'boat' } });
    expect(state().boat).not.toBeNull();
    // 1人になったら、岸に戻る。
    send(hub, bob, b, { t: 'where', where: 'plaza' });
    expect(state()).toMatchObject({ boat: null, anglers: [{ id: 'alice' }] });
  });

  it('水槽の魚が飾りかえられたら、どの画面にいる人にも知らせる（#37）', () => {
    const { hub } = setup();
    const a = enter(hub, alice);
    const b = new FakePeer();
    hub.connect(bob, b);
    hub.onEvent({ kind: 'aquarium' });
    expect(a.count('aquarium')).toBe(1);
    expect(b.count('aquarium')).toBe(1);
  });

  it('部屋にいない人は招待できない', () => {
    const { hub } = setup();
    const a = enter(hub, alice);
    const b = enter(hub, bob);
    send(hub, alice, a, { t: 'invite', to: ['bob'] });
    expect(b.count('notice')).toBe(0);
  });

  it('ゲームがまだないときは始められない。人数が足りないときも', () => {
    const { hub } = setup();
    const a = enter(hub, alice);
    send(hub, alice, a, { t: 'room-enter', game: 'checkers' });
    send(hub, alice, a, { t: 'room-start' });
    expect(a.last('error')?.code).toBe('too-few');
    const b = enter(hub, bob);
    send(hub, bob, b, { t: 'room-enter', game: 'checkers', room: a.last('room')!.room.id });
    send(hub, alice, a, { t: 'room-start' });
    expect(a.last('error')?.code).toBe('not-ready');
  });

  it('部屋の主が始めると、遊んだ手がみんなに配られる', () => {
    const { hub, sessions } = setup({ games: true });
    const a = enter(hub, alice);
    const b = enter(hub, bob);
    send(hub, alice, a, { t: 'room-enter', game: 'checkers' });
    const id = a.last('room')!.room.id;
    send(hub, bob, b, { t: 'room-enter', game: 'checkers', room: id });
    send(hub, bob, b, { t: 'room-start' });
    expect(b.last('error')?.code).toBe('not-host');
    send(hub, alice, a, { t: 'room-start' });
    expect(b.last('room')!.room.state).toBe('playing');
    send(hub, bob, b, { t: 'game', action: { type: 'move' } });
    expect(a.last('game')).toEqual({ t: 'game', room: id, state: { moves: 1 } });
    // 遊んでいる人が出ると、ゲームに伝える。
    send(hub, bob, b, { t: 'room-leave' });
    expect(sessions[0]!.left).toEqual(['bob']);
  });

  it('勝ち負けがつくまでは、もう一回も待合へ戻るもできない', () => {
    const { hub, sessions } = setup({ games: true });
    const a = enter(hub, alice);
    const b = enter(hub, bob);
    send(hub, alice, a, { t: 'room-enter', game: 'checkers' });
    const id = a.last('room')!.room.id;
    send(hub, bob, b, { t: 'room-enter', game: 'checkers', room: id });
    send(hub, alice, a, { t: 'room-start' });
    send(hub, alice, a, { t: 'game', action: { type: 'rematch' } });
    expect(sessions).toHaveLength(1);
    expect(a.last('room')!.room.state).toBe('playing');

    send(hub, bob, b, { t: 'game', action: { type: 'finish' } });
    // 主でなければ選べない。
    send(hub, bob, b, { t: 'game', action: { type: 'rematch' } });
    expect(sessions).toHaveLength(1);
    send(hub, alice, a, { t: 'game', action: { type: 'rematch' } });
    expect(sessions).toHaveLength(2);
    expect(b.last('room')!.room.state).toBe('playing');

    send(hub, alice, a, { t: 'game', action: { type: 'finish' } });
    send(hub, alice, a, { t: 'game', action: { type: 'lobby' } });
    expect(b.last('room')!.room.state).toBe('lobby');
  });

  it('待合へ戻ると、見ていた人が遊ぶ枠へくり上がる', () => {
    const { hub } = setup({ games: true });
    const a = enter(hub, alice);
    const b = enter(hub, bob);
    const c = enter(hub, carol);
    send(hub, alice, a, { t: 'room-enter', game: 'checkers' });
    const id = a.last('room')!.room.id;
    send(hub, bob, b, { t: 'room-enter', game: 'checkers', room: id });
    send(hub, alice, a, { t: 'room-start' });
    send(hub, carol, c, { t: 'room-enter', game: 'checkers', room: id });
    expect(c.last('room')!.room.members.find((m) => m.id === 'carol')?.role).toBe('spectator');
    // 遊んでいた人が抜けても、見ていた人はゲームの途中には入らない。
    send(hub, bob, b, { t: 'room-leave' });
    expect(c.last('room')!.room.members.find((m) => m.id === 'carol')?.role).toBe('spectator');
    send(hub, alice, a, { t: 'game', action: { type: 'finish' } });
    send(hub, alice, a, { t: 'game', action: { type: 'lobby' } });
    const room = c.last('room')!.room;
    expect(room.state).toBe('lobby');
    expect(room.members.find((m) => m.id === 'carol')?.role).toBe('player');
  });
});

describe('コインの知らせ（#22）', () => {
  it('残高が変わったら、本人にだけ知らせる（ひろばの外にいても）', () => {
    const { hub } = setup();
    const a = enter(hub, alice);
    const b = new FakePeer();
    hub.connect(bob, b);
    send(hub, bob, b, { t: 'where', where: 'away' });
    hub.onEvent({ kind: 'wallet', to: 'bob', balance: 120, delta: 20, reason: 'daily' });
    expect(b.last('wallet')).toEqual({ t: 'wallet', balance: 120, delta: 20, reason: 'daily' });
    expect(a.last('wallet')).toBeUndefined();
    // つながっていない人には何も送らない。
    hub.onEvent({ kind: 'wallet', to: 'nobody', balance: 5, delta: 5, reason: 'game' });
    expect(a.count('wallet')).toBe(0);
  });
});

describe('プレゼントの箱', () => {
  const box = (id: string, to: string): GiftDrop => ({
    id,
    from: { id: 'alice', name: 'ありす' },
    to,
    message: 'どうぞ',
  });

  it('広場にいる相手へのプレゼントは、みんなの前で足元に落ちる', () => {
    const { hub } = setup();
    const a = enter(hub, alice);
    const b = enter(hub, bob);
    hub.onEvent({ kind: 'gift-sent', gift: box('g1', 'bob') });
    expect(a.last('gift-drop')).toEqual({ t: 'gift-drop', gift: box('g1', 'bob'), landed: false });
    expect(b.last('gift-drop')?.gift.id).toBe('g1');

    // あとから来た人には、もう落ちている箱として見える。
    const c = enter(hub, carol);
    expect(c.last('gift-drop')).toEqual({ t: 'gift-drop', gift: box('g1', 'bob'), landed: true });

    hub.onEvent({ kind: 'gift-opened', id: 'g1', to: 'bob', item: 'straw-hat' });
    expect(c.last('gift-open')).toEqual({ t: 'gift-open', id: 'g1', to: 'bob', item: 'straw-hat' });
    // 開けた箱は、次に来た人にはもう見えない。
    const again = enter(hub, user('dave', 'でいぶ'));
    expect(again.last('gift-drop')).toBeUndefined();
  });

  it('広場の外にいる人には箱を落とさず（知らせは notice で届く）、いない人には何も送らない', () => {
    const { hub } = setup();
    const b = new FakePeer();
    hub.connect(bob, b);
    send(hub, bob, b, { t: 'where', where: 'away' });
    const a = enter(hub, alice);
    hub.onEvent({ kind: 'gift-sent', gift: box('g2', 'bob') });
    expect(b.last('gift-drop')).toBeUndefined();
    expect(a.last('gift-drop')).toBeUndefined();
    hub.onEvent({ kind: 'gift-sent', gift: box('g3', 'nobody') });
    expect(a.count('gift-drop')).toBe(0);
  });

  it('まだ開けていないプレゼントは、広場に来たときに落ちてくる。離れると箱も消える', async () => {
    const { hub } = setup({ pending: { bob: [box('g4', 'bob')] } });
    const a = enter(hub, alice);
    const b = enter(hub, bob);
    await Promise.resolve();
    await Promise.resolve();
    expect(a.last('gift-drop')?.gift.id).toBe('g4');
    send(hub, bob, b, { t: 'where', where: 'away' });
    const c = enter(hub, carol);
    expect(c.last('gift-drop')).toBeUndefined();
  });
});

describe('実績の出来事（#29）', () => {
  function tracked() {
    let now = 1_000_000;
    const records: { user: string; updates: StatUpdate[] }[] = [];
    const present: string[] = [];
    const flushed: string[] = [];
    const profile = {
      title: 'walker:gold',
      badges: [{ id: 'walker', tier: 'gold' as const }],
    };
    const hub = new PlazaHub({
      now: () => now,
      tickMs: 0,
      random: () => 0.5,
      createSession: () => countingGame(),
      achievements: {
        record: (user, updates) => records.push({ user, updates }),
        present: (user) => present.push(user),
        flush: (user) => flushed.push(user),
      },
      loadProfile: async () => profile,
    });
    const updatesOf = (user: string) =>
      records.filter((entry) => entry.user === user).flatMap((entry) => entry.updates);
    const total = (user: string, key: string) =>
      updatesOf(user).reduce(
        (sum, update) => sum + (update.key === key && 'add' in update ? update.add : 0),
        0,
      );
    return {
      hub,
      present,
      flushed,
      profile,
      updatesOf,
      total,
      advance: (ms: number) => {
        now += ms;
      },
    };
  }

  it('ひろばに入ると、来た回数・会った人・いまの人数を数える。出ると、ためたものを書く', () => {
    const { hub, present, flushed, updatesOf } = tracked();
    enter(hub, alice);
    const b = enter(hub, bob);
    expect(updatesOf('bob')).toEqual([
      { key: 'visits', add: 1 },
      { key: 'crowd', max: 2 },
      { key: 'met', member: 'alice' },
    ]);
    expect(updatesOf('alice')).toContainEqual({ key: 'met', member: 'bob' });
    expect(updatesOf('alice')).toContainEqual({ key: 'crowd', max: 2 });
    expect(present).toEqual(['alice', 'bob']);
    hub.disconnect('bob', b);
    expect(flushed).toEqual(['bob']);
  });

  it('身ぶりは1秒に1回まで数え、くるっと回る身ぶりは別にも数える', () => {
    const { hub, total, advance } = tracked();
    const a = enter(hub, alice);
    send(hub, alice, a, { t: 'emote', e: 'spin' });
    advance(500);
    send(hub, alice, a, { t: 'emote', e: 'wave' });
    advance(600);
    send(hub, alice, a, { t: 'emote', e: 'wave' });
    expect(total('alice', 'emotes')).toBe(2);
    expect(total('alice', 'spins')).toBe(1);
  });

  it('歩いた距離・入口の前・噴水のまわりを回った数を数える', () => {
    const { hub, total, updatesOf, advance } = tracked();
    const a = enter(hub, alice);
    const start = a.last('welcome')!.poses.find((pose) => pose[0] === 'alice')!;
    const origin = { x: start[1], z: start[2] };
    // 噴水のまわり（真ん中から5）を、ひと回りと少し歩く（来るまでに逆向きに回った分より多く）。
    const ring = (degrees: number) => ({
      x: Math.cos((degrees / 180) * Math.PI) * 5,
      z: Math.sin((degrees / 180) * Math.PI) * 5,
    });
    walk(hub, alice, a, advance, origin, ring(0));
    let from = ring(0);
    for (let degrees = 15; degrees <= 480; degrees += 15) {
      walk(hub, alice, a, advance, from, ring(degrees));
      from = ring(degrees);
    }
    expect(total('alice', 'fountain_laps')).toBe(1);
    expect(total('alice', 'walk_m')).toBeGreaterThan(30);
    // 入口の前に立つ。
    const portal = portals[0]!;
    for (const point of [...routeToPortal(from, portal.id), portal.trigger]) {
      walk(hub, alice, a, advance, from, point);
      from = { x: point.x, z: point.z };
    }
    expect(updatesOf('alice')).toContainEqual({ key: 'portals', member: portal.id });
  });

  it('ベンチに座ると、座った回数と座ったベンチを数える（#39）', () => {
    const { hub, total, updatesOf, advance } = tracked();
    const a = enter(hub, alice);
    walkToSeat(hub, alice, a, advance, { bench: 1, seat: 1 });
    send(hub, alice, a, { t: 'sit', bench: 1, seat: 1 });
    expect(total('alice', 'sits')).toBe(1);
    expect(updatesOf('alice')).toContainEqual({ key: 'benches', member: '1' });
  });

  it('噴水のそばで1分じっとしていると、ひみつの実績を数える', () => {
    const { hub, total, advance } = tracked();
    const a = enter(hub, alice);
    const start = a.last('welcome')!.poses.find((pose) => pose[0] === 'alice')!;
    walk(hub, alice, a, advance, { x: start[1], z: start[2] }, { x: 4.2, z: 0 });
    advance(30_000);
    hub.tick();
    expect(total('alice', 'fountain_wait')).toBe(0);
    advance(31_000);
    hub.tick();
    hub.tick();
    expect(total('alice', 'fountain_wait')).toBe(1);
  });

  it('部屋に人を招いた人と、招待を受けて入った人を数える', () => {
    const { hub, total } = tracked();
    const a = enter(hub, alice);
    const b = enter(hub, bob);
    send(hub, alice, a, { t: 'room-enter', game: 'checkers' });
    const id = a.last('room')!.room.id;
    send(hub, alice, a, { t: 'invite', to: ['bob'] });
    send(hub, bob, b, { t: 'room-enter', game: 'checkers', room: id });
    expect(total('alice', 'invites')).toBe(1);
    expect(total('bob', 'invites')).toBe(1);
  });

  it('名札の飾りを変えると、読み直してひろばのみんなに配る。実績の知らせは本人にだけ届く', async () => {
    const { hub, profile } = tracked();
    const a = enter(hub, alice);
    const b = enter(hub, bob);
    send(hub, alice, a, { t: 'profile' });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(b.last('profile')).toEqual({ t: 'profile', id: 'alice', ...profile, pet: null });
    const notice = {
      id: 'n1',
      kind: 'achievement' as const,
      payload: { id: 'hello', tier: 'bronze' as const, coins: 10 },
      createdAt: '2026-09-27T00:00:00.000Z',
      readAt: null,
    };
    hub.onEvent({ kind: 'notice', to: 'alice', notice });
    expect(a.last('notice')).toEqual({ t: 'notice', notice });
    expect(b.last('notice')).toBeUndefined();
  });
});

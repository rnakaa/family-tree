import {
  checkers,
  type chess,
  defaultAvatar,
  type GameReward,
  type ServerMessage,
  type subdive,
  trolley,
} from '@family-tree/plaza';
import { describe, expect, it } from 'vitest';
import { createGameSession, type RewardClaim } from '../src/realtime/games';
import { type Peer, PlazaHub, type PlazaUser } from '../src/realtime/hub';
import { questionBank } from '../src/realtime/trolley-questions';

class FakePeer implements Peer {
  inbox: ServerMessage[] = [];
  send(data: string): void {
    this.inbox.push(JSON.parse(data) as ServerMessage);
  }
  close(): void {}
  last<T extends ServerMessage['t']>(type: T): Extract<ServerMessage, { t: T }> | undefined {
    return this.inbox.filter((message) => message.t === type).at(-1) as
      | Extract<ServerMessage, { t: T }>
      | undefined;
  }
}

const user = (id: string): PlazaUser => ({ id, name: id, avatar: defaultAvatar(id) });

function start(
  random = 0.2,
  game: 'checkers' | 'chess' = 'checkers',
  reward?: (claim: RewardClaim) => Promise<GameReward>,
) {
  const hub = new PlazaHub({
    tickMs: 0,
    random: () => random,
    createSession: createGameSession,
    reward,
  });
  const peers = new Map<string, FakePeer>();
  for (const id of ['alice', 'bob']) {
    const peer = new FakePeer();
    peers.set(id, peer);
    hub.connect(user(id), peer);
  }
  const send = (id: string, message: object) =>
    hub.receive(id, peers.get(id)!, JSON.stringify(message));
  send('alice', { t: 'room-enter', game });
  const room = peers.get('alice')!.last('room')!.room.id;
  send('bob', { t: 'room-enter', game, room });
  send('alice', { t: 'room-start' });
  const state = () => peers.get('alice')!.last('game')?.state as checkers.CheckersState;
  return { hub, peers, send, state };
}

describe('チェッカーの対局（サーバー）', () => {
  it('黒と白が2人に割り当てられ、黒から指す', () => {
    const { state } = start();
    expect([state().black, state().white].sort()).toEqual(['alice', 'bob']);
    expect(state().turn).toBe('black');
  });

  it('正しい手だけが通り、みんなに配られる', () => {
    const { send, state, peers } = start();
    const black = state().black;
    const white = state().white;
    const [move] = checkers.legalMoves(checkers.decode(state().board), 'black');
    // 白は先に指せない。
    send(white, { t: 'game', action: { type: 'move', path: move!.path } });
    expect(state().ply).toBe(0);
    // ありえない手も通らない。
    send(black, { t: 'game', action: { type: 'move', path: [0, 9] } });
    expect(state().ply).toBe(0);
    send(black, { t: 'game', action: { type: 'move', path: move!.path } });
    expect(state().ply).toBe(1);
    expect(state().turn).toBe('white');
    expect((peers.get(white)!.last('game')!.state as checkers.CheckersState).ply).toBe(1);
  });

  it('投了すると勝ち負けがつき、もう一回で新しい局になる', () => {
    const { send, state, peers } = start();
    const host = 'alice';
    send(state().white, { t: 'game', action: { type: 'resign' } });
    expect(state().status).toBe('over');
    expect(state().winner).toBe('black');
    send(host, { t: 'game', action: { type: 'rematch' } });
    expect(state().status).toBe('playing');
    expect(state().ply).toBe(0);
    expect(peers.get('bob')!.last('room')!.room.state).toBe('playing');
  });

  it('対局中に抜けると、残った方の勝ち', () => {
    const { send, state, peers } = start();
    const { black, white } = state();
    send(white, { t: 'room-leave' });
    const seen = peers.get(black)!.last('game')!.state as checkers.CheckersState;
    expect(seen.status).toBe('over');
    expect(seen.winner).toBe('black');
    expect(seen.reason).toBe('left');
  });
});

describe('チェスの対局（サーバー）', () => {
  const view = (peer: FakePeer) => peer.last('game')!.state as chess.ChessState;

  it('白から指し、ルールに合わない手は断る', () => {
    const { send, peers } = start(0.2, 'chess');
    const state = view(peers.get('alice')!);
    expect([state.white, state.black].sort()).toEqual(['alice', 'bob']);
    send(state.black, { t: 'game', action: { type: 'move', from: 'e7', to: 'e5' } });
    send(state.white, { t: 'game', action: { type: 'move', from: 'e2', to: 'e5' } });
    expect(view(peers.get('alice')!).ply).toBe(0);
    send(state.white, { t: 'game', action: { type: 'move', from: 'e2', to: 'e4' } });
    expect(view(peers.get('bob')!).history).toEqual(['e4']);
  });

  it('チェックメイトで勝ち負けがつく', () => {
    const { send, peers } = start(0.7, 'chess');
    const { white, black } = view(peers.get('alice')!);
    const moves: [string, string, string][] = [
      [white, 'f2', 'f3'],
      [black, 'e7', 'e5'],
      [white, 'g2', 'g4'],
      [black, 'd8', 'h4'],
    ];
    for (const [who, from, to] of moves) {
      send(who, { t: 'game', action: { type: 'move', from, to } });
    }
    const state = view(peers.get('alice')!);
    expect(state.status).toBe('over');
    expect(state.winner).toBe('black');
    expect(state.reason).toBe('checkmate');
  });
});

describe('対局の報酬（#27）', () => {
  /** 報酬を頼まれたら記録し、勝ちは40・引き分けは20・負けは10を返す（本物は DB で払う）。 */
  function payer() {
    const claims: RewardClaim[] = [];
    const reward = async (claim: RewardClaim): Promise<GameReward> => {
      claims.push(claim);
      const coins = claim.kind === 'board' ? { win: 40, draw: 20, loss: 10 }[claim.result] : 0;
      return { coins, capped: false, chest: null };
    };
    return { claims, reward };
  }

  it('チェッカーで投了すると、勝った人と負けた人に、指した手の数つきで報酬を頼む', async () => {
    const { claims, reward } = payer();
    const { hub, send, state } = start(0.2, 'checkers', reward);
    const { black, white } = state();
    const [move] = checkers.legalMoves(checkers.decode(state().board), 'black');
    send(black, { t: 'game', action: { type: 'move', path: move!.path } });
    send(white, { t: 'game', action: { type: 'resign' } });
    expect(claims).toHaveLength(2);
    expect(claims.find((claim) => claim.userId === black)).toMatchObject({
      kind: 'board',
      game: 'checkers',
      result: 'win',
      opponentId: white,
      moves: 1,
    });
    expect(claims.find((claim) => claim.userId === white)).toMatchObject({ result: 'loss' });
    // 届いた報酬は、次の配り直しで部屋のみんなに見える。
    await Promise.resolve();
    hub.tick();
    const seen = state() as checkers.CheckersState & { rewards: Record<string, GameReward> };
    expect(seen.rewards[black]?.coins).toBe(40);
    expect(seen.rewards[white]?.coins).toBe(10);
  });

  it('チェスのチェックメイトでも報酬を頼み、もう一回の局では別の鍵で頼む', async () => {
    const { claims, reward } = payer();
    const { send, peers } = start(0.7, 'chess', reward);
    const first = peers.get('alice')!.last('game')!.state as chess.ChessState;
    const moves: [string, string, string][] = [
      [first.white, 'f2', 'f3'],
      [first.black, 'e7', 'e5'],
      [first.white, 'g2', 'g4'],
      [first.black, 'd8', 'h4'],
    ];
    for (const [who, from, to] of moves) {
      send(who, { t: 'game', action: { type: 'move', from, to } });
    }
    expect(claims.find((claim) => claim.userId === first.black)).toMatchObject({
      game: 'chess',
      result: 'win',
      moves: 4,
    });
    // 終わったあとに何を送っても、二度は頼まない。
    send(first.white, { t: 'game', action: { type: 'resign' } });
    expect(claims).toHaveLength(2);
    send('alice', { t: 'game', action: { type: 'rematch' } });
    const second = peers.get('alice')!.last('game')!.state as chess.ChessState;
    send(second.white, { t: 'game', action: { type: 'resign' } });
    expect(claims).toHaveLength(4);
    expect(new Set(claims.map((claim) => claim.key)).size).toBe(4);
  });
});

describe('トロッコ（サーバー）', () => {
  function board(locale = 'en') {
    let now = 1_000;
    const claims: RewardClaim[] = [];
    const hub = new PlazaHub({
      tickMs: 0,
      now: () => now,
      random: () => 0.3,
      createSession: createGameSession,
      reward: async (claim) => {
        claims.push(claim);
        return {
          coins: 25,
          capped: false,
          chest: { item: 'crown-gold', coins: 0, duplicate: false },
        };
      },
    });
    const peers = new Map<string, FakePeer>();
    for (const id of ['alice', 'bob']) {
      const peer = new FakePeer();
      peers.set(id, peer);
      hub.connect({ ...user(id), locale: id === 'alice' ? locale : 'ja' }, peer);
    }
    const send = (id: string, message: object) =>
      hub.receive(id, peers.get(id)!, JSON.stringify(message));
    send('alice', { t: 'room-enter', game: 'trolley' });
    const room = peers.get('alice')!.last('room')!.room.id;
    send('bob', { t: 'room-enter', game: 'trolley', room });
    send('alice', { t: 'room-start' });
    const view = () => peers.get('bob')!.last('game')!.state as trolley.TrolleyState;
    const advance = (ms: number) => {
      now += ms;
      hub.tick();
    };
    return { send, view, advance, claims };
  }

  /** いま出ている問題の正しい側（配られる状態には答えがないので、問題集から調べる）。 */
  const rightSide = (state: trolley.TrolleyState): trolley.Side => {
    const entry = questionBank.find((question) => question.text.ja === state.question!.text.ja)!;
    return state.question!.left.ja === entry.correct.ja ? 'left' : 'right';
  };

  it('問題は3つの言語で届き、動いた位置は10分の1秒ごとにまとめて配る', () => {
    const { send, view, advance } = board('en');
    advance(trolley.INTRO_MS);
    expect(questionBank.map((question) => question.text)).toContainEqual(view().question!.text);
    send('alice', { t: 'game', action: { type: 'move', x: -0.7, z: 0 } });
    expect(view().riders.find((rider) => rider.id === 'alice')!.x).not.toBe(-0.7);
    advance(100);
    expect(view().riders.find((rider) => rider.id === 'alice')!.x).toBe(-0.7);
  });

  it('締め切るまで、届くものに答え・うんちく・出典・問題の名前が入っていない', () => {
    const { send, view, advance } = board();
    advance(trolley.INTRO_MS);
    const entry = questionBank.find((question) => question.text.ja === view().question!.text.ja)!;
    const side = rightSide(view());
    const leaked = () => {
      const text = JSON.stringify(view());
      return [entry.id, entry.source, entry.fact.ja, entry.fact.en].filter((it) =>
        text.includes(it),
      );
    };
    expect(view().answer).toBeNull();
    expect(leaked()).toEqual([]);
    send('alice', { t: 'game', action: { type: 'ready', side } });
    send('bob', { t: 'game', action: { type: 'ready', side } });
    advance(100);
    expect(view().launched).toBe(true);
    expect(view().answer).toBeNull();
    expect(leaked()).toEqual([]);
    advance(trolley.LAUNCH_MS);
    expect(view().answer).toBe(side);
  });

  it('最後まで正しい側へ寄ればゴールし、全員に正解の数ぶんの報酬と宝箱を頼む', async () => {
    const { send, view, advance, claims } = board();
    advance(trolley.INTRO_MS);
    for (let round = 0; round < trolley.ROUNDS; round++) {
      const side = rightSide(view());
      send('alice', { t: 'game', action: { type: 'ready', side } });
      send('bob', { t: 'game', action: { type: 'ready', side } });
      advance(trolley.LAUNCH_MS);
      expect(view().outcome).toBe('correct');
      advance(trolley.RESOLVE_MS);
      expect(view().phase).toBe('fact');
      send('alice', { t: 'game', action: { type: 'ready' } });
      send('bob', { t: 'game', action: { type: 'ready' } });
      advance(100);
    }
    expect(view().result).toBe('goal');
    await Promise.resolve();
    await Promise.resolve();
    advance(100);
    expect(claims.map((claim) => claim.userId).sort()).toEqual(['alice', 'bob']);
    expect(claims[0]).toMatchObject({
      kind: 'trolley',
      correct: trolley.ROUNDS,
      rounds: trolley.ROUNDS,
      goal: true,
    });
    // 部屋とゲームの回ごとに鍵がちがう（同じ報酬を二度払わない）。
    expect(new Set(claims.map((claim) => claim.key)).size).toBe(2);
    expect(view().rewards.alice).toEqual({
      coins: 25,
      capped: false,
      chest: { item: 'crown-gold', coins: 0, duplicate: false },
    });
  });
});

describe('潜水艇（サーバー）', () => {
  function startSubdive() {
    let clock = 1_000;
    const hub = new PlazaHub({
      tickMs: 0,
      random: () => 0.4,
      now: () => clock,
      createSession: createGameSession,
    });
    const peers = new Map<string, FakePeer>();
    for (const id of ['alice', 'bob']) {
      const peer = new FakePeer();
      peers.set(id, peer);
      hub.connect(user(id), peer);
    }
    const send = (id: string, message: object) =>
      hub.receive(id, peers.get(id)!, JSON.stringify(message));
    send('alice', { t: 'room-enter', game: 'subdive' });
    const room = peers.get('alice')!.last('room')!.room.id;
    send('bob', { t: 'room-enter', game: 'subdive', room });
    send('alice', { t: 'room-start' });
    const state = (id = 'alice') => peers.get(id)!.last('game')?.state as subdive.SubdiveState;
    const advance = (ms: number) => {
      for (let t = 0; t < ms; t += 100) {
        clock += 100;
        hub.tick();
      }
    };
    return { send, state, advance };
  }

  it('2人で始まり、操作すると潜っていく。動きは2人に配られる', () => {
    const { send, state, advance } = startSubdive();
    expect(
      state()
        .subs.map((sub) => sub.id)
        .sort(),
    ).toEqual(['alice', 'bob']);
    send('alice', { t: 'game', action: { type: 'steer', x: 0, y: 1 } });
    advance(2000);
    const alice = state('bob').subs.find((sub) => sub.id === 'alice')!;
    expect(alice.y).toBeGreaterThan(8);
  });

  it('網を投げると、出来事が届く', () => {
    const { send, state, advance } = startSubdive();
    send('bob', { t: 'game', action: { type: 'net', x: 1, y: 0 } });
    advance(200);
    expect(state().events.some((event) => event.k === 'net' && event.who === 'bob')).toBe(true);
  });
});

import { checkers, defaultAvatar, type ServerMessage } from '@family-tree/plaza';
import { describe, expect, it } from 'vitest';
import { createGameSession } from '../src/realtime/games';
import { type Peer, PlazaHub, type PlazaUser } from '../src/realtime/hub';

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

function start(random = 0.2) {
  const hub = new PlazaHub({ tickMs: 0, random: () => random, createSession: createGameSession });
  const peers = new Map<string, FakePeer>();
  for (const id of ['alice', 'bob']) {
    const peer = new FakePeer();
    peers.set(id, peer);
    hub.connect(user(id), peer);
  }
  const send = (id: string, message: object) =>
    hub.receive(id, peers.get(id)!, JSON.stringify(message));
  send('alice', { t: 'room-enter', game: 'checkers' });
  const room = peers.get('alice')!.last('room')!.room.id;
  send('bob', { t: 'room-enter', game: 'checkers', room });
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

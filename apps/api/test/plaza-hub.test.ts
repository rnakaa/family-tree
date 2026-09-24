import { CloseCode, defaultAvatar, type ServerMessage, WALK_RADIUS } from '@family-tree/plaza';
import { describe, expect, it } from 'vitest';
import { type Peer, PlazaHub } from '../src/realtime/hub';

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
}

function setup() {
  let now = 1_000_000;
  const saved = defaultAvatar('saved');
  saved.parts.hair = 7;
  const hub = new PlazaHub({
    now: () => now,
    tickMs: 0,
    random: () => 0.5,
    loadAvatar: async () => saved,
  });
  return {
    hub,
    advance: (ms: number) => {
      now += ms;
    },
  };
}

const alice = { id: 'alice', name: 'ありす', avatar: defaultAvatar('alice') };
const bob = { id: 'bob', name: 'ぼぶ', avatar: defaultAvatar('bob') };

describe('ひろばの入退室', () => {
  it('入ると、いまいる人と位置が届き、ほかの人には入ってきたことが届く', () => {
    const { hub } = setup();
    const a = new FakePeer();
    const b = new FakePeer();
    hub.connect(alice, a);
    hub.connect(bob, b);

    const welcome = b.last('welcome');
    expect(welcome?.self).toBe('bob');
    expect(welcome?.players.map((player) => player.id).sort()).toEqual(['alice', 'bob']);
    expect(welcome?.poses).toHaveLength(2);
    expect(a.last('join')?.player.name).toBe('ぼぶ');
    // 自分が入ったことは自分には届かない。
    expect(b.last('join')).toBeUndefined();
  });

  it('出ると、ほかの人に届く', () => {
    const { hub } = setup();
    const a = new FakePeer();
    const b = new FakePeer();
    hub.connect(alice, a);
    hub.connect(bob, b);
    hub.disconnect('bob', b);
    expect(a.last('leave')?.id).toBe('bob');
    expect(hub.size).toBe(1);
  });

  it('同じ人が別のタブで開くと、古い方を閉じてアバターは1体のまま', () => {
    const { hub } = setup();
    const first = new FakePeer();
    const second = new FakePeer();
    const b = new FakePeer();
    hub.connect(bob, b);
    hub.connect(alice, first);
    hub.connect(alice, second);

    expect(first.last('replaced')).toBeDefined();
    expect(first.closed?.code).toBe(CloseCode.replaced);
    expect(hub.size).toBe(2);
    // 入れ替わりは「入ってきた」ではないので、ほかの人に2回目のjoinは届かない。
    expect(b.inbox.filter((message) => message.t === 'join')).toHaveLength(1);
    // 古い接続が後から切れても、新しい方は残る。
    hub.disconnect('alice', first);
    expect(hub.size).toBe(2);
    expect(b.last('leave')).toBeUndefined();
  });
});

describe('歩く', () => {
  it('動いた位置が次の配信で全員に届く', () => {
    const { hub, advance } = setup();
    const a = new FakePeer();
    const b = new FakePeer();
    hub.connect(alice, a);
    hub.connect(bob, b);
    const start = b.last('welcome')!.poses.find((pose) => pose[0] === 'alice')!;

    advance(100);
    hub.receive(
      'alice',
      a,
      JSON.stringify({ t: 'move', x: start[1] + 0.2, z: start[2], r: 1, m: 1 }),
    );
    hub.tick();
    const state = b.last('state');
    const pose = state?.poses.find((entry) => entry[0] === 'alice');
    expect(pose?.[1]).toBeCloseTo(start[1] + 0.2, 1);
    expect(pose?.[4]).toBe(1);
  });

  it('速すぎる移動は途中までにして、正しい位置を送り返す', () => {
    const { hub, advance } = setup();
    const a = new FakePeer();
    hub.connect(alice, a);
    const start = a.last('welcome')!.poses[0]!;
    advance(100);
    hub.receive(
      'alice',
      a,
      JSON.stringify({ t: 'move', x: start[1] + 20, z: start[2], r: 0, m: 2 }),
    );
    const correct = a.last('correct');
    expect(correct).toBeDefined();
    expect(correct!.x - start[1]).toBeLessThan(2);
  });

  it('歩ける範囲の外へは行けない', () => {
    const { hub, advance } = setup();
    const a = new FakePeer();
    hub.connect(alice, a);
    for (let i = 0; i < 200; i++) {
      advance(1000);
      hub.receive('alice', a, JSON.stringify({ t: 'move', x: 0, z: 999, r: 0, m: 2 }));
    }
    hub.tick();
    const correct = a.last('correct')!;
    expect(Math.hypot(correct.x, correct.z)).toBeLessThanOrEqual(WALK_RADIUS + 0.01);
  });

  it('歩く合図が途切れたら、しばらくして立ち止まったことにする', () => {
    const { hub, advance } = setup();
    const a = new FakePeer();
    const b = new FakePeer();
    hub.connect(alice, a);
    hub.connect(bob, b);
    const start = a.last('welcome')!.poses.find((pose) => pose[0] === 'alice')!;
    advance(100);
    hub.receive('alice', a, JSON.stringify({ t: 'move', x: start[1], z: start[2], r: 0, m: 1 }));
    hub.tick();
    advance(2000);
    hub.tick();
    expect(b.last('state')?.poses.find((pose) => pose[0] === 'alice')?.[4]).toBe(0);
  });

  it('壊れたデータや送りすぎは捨てる', () => {
    const { hub } = setup();
    const a = new FakePeer();
    hub.connect(alice, a);
    hub.receive('alice', a, '{"t":"move","x":"nope"}');
    for (let i = 0; i < 100; i++) hub.receive('alice', a, JSON.stringify({ t: 'ping', ts: i }));
    // ためておける40通ぶんだけ返事が来る。
    expect(a.inbox.filter((message) => message.t === 'pong')).toHaveLength(39);
  });
});

describe('身ぶりと見た目', () => {
  it('身ぶりはほかの人にだけ届き、続けて出しすぎると間引く', () => {
    const { hub, advance } = setup();
    const a = new FakePeer();
    const b = new FakePeer();
    hub.connect(alice, a);
    hub.connect(bob, b);
    hub.receive('alice', a, JSON.stringify({ t: 'emote', e: 'wave' }));
    hub.receive('alice', a, JSON.stringify({ t: 'emote', e: 'jump' }));
    advance(600);
    hub.receive('alice', a, JSON.stringify({ t: 'emote', e: 'spin' }));
    const seen = b.inbox.filter((message) => message.t === 'emote');
    expect(seen.map((message) => (message as { e: string }).e)).toEqual(['wave', 'spin']);
    expect(a.inbox.some((message) => message.t === 'emote')).toBe(false);
  });

  it('知らない身ぶりは捨てる', () => {
    const { hub } = setup();
    const a = new FakePeer();
    const b = new FakePeer();
    hub.connect(alice, a);
    hub.connect(bob, b);
    hub.receive('alice', a, JSON.stringify({ t: 'emote', e: 'moonwalk' }));
    expect(b.inbox.some((message) => message.t === 'emote')).toBe(false);
  });

  it('見た目を保存し直すと、読み直してみんなに配る', async () => {
    const { hub } = setup();
    const a = new FakePeer();
    const b = new FakePeer();
    hub.connect(alice, a);
    hub.connect(bob, b);
    hub.receive('alice', a, JSON.stringify({ t: 'avatar' }));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(b.last('avatar')?.avatar.parts.hair).toBe(7);
    expect(a.last('avatar')?.id).toBe('alice');
  });
});

describe('吹き出し', () => {
  it('整えた文がみんなに届き、あとから来た人にも見える', () => {
    const { hub } = setup();
    const a = new FakePeer();
    const b = new FakePeer();
    hub.connect(alice, a);
    hub.connect(bob, b);
    hub.receive('alice', a, JSON.stringify({ t: 'bubble', text: '  やあ\nみんな  ' }));
    expect(b.last('bubble')).toEqual({ t: 'bubble', id: 'alice', text: 'やあ みんな' });
    expect(a.last('bubble')?.text).toBe('やあ みんな');

    const c = new FakePeer();
    hub.connect({ id: 'carol', name: 'きゃろる', avatar: defaultAvatar('carol') }, c);
    const welcome = c.last('welcome')!;
    expect(welcome.players.find((player) => player.id === 'alice')?.bubble).toBe('やあ みんな');
  });

  it('空にすると消える。続けて変えすぎると間引く', () => {
    const { hub, advance } = setup();
    const a = new FakePeer();
    const b = new FakePeer();
    hub.connect(alice, a);
    hub.connect(bob, b);
    hub.receive('alice', a, JSON.stringify({ t: 'bubble', text: 'ひとつめ' }));
    hub.receive('alice', a, JSON.stringify({ t: 'bubble', text: 'ふたつめ' }));
    expect(b.last('bubble')?.text).toBe('ひとつめ');
    advance(700);
    hub.receive('alice', a, JSON.stringify({ t: 'bubble', text: '   ' }));
    expect(b.last('bubble')?.text).toBeNull();
  });
});

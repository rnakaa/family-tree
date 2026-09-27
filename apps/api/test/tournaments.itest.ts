import { randomUUID } from 'node:crypto';
import { seededRandom, type TournamentInput, tournamentRewards } from '@family-tree/plaza';
import { and, eq, sql } from 'drizzle-orm';
import { afterAll, describe, expect, it } from 'vitest';
import { auth } from '../src/auth.js';
import { closeDb, getDb, schema } from '../src/db/index.js';
import { ownedItems } from '../src/services/inventory.js';
import {
  advanceTournaments,
  cancelTournament,
  createTournament,
  enterTournamentMatch,
  expireTournaments,
  joinTournament,
  leaveTournament,
  listTournaments,
  type MailSink,
  recordTournamentResult,
  rescheduleTournament,
  TournamentError,
} from '../src/services/tournaments.js';

/**
 * トーナメント（rnakaa/family-tree#42）を、本物の PostgreSQL で確かめる。
 * メールは積む係を差しかえて、誰に何通積んだかを数える。
 */

afterAll(async () => {
  await closeDb();
});

interface Person {
  id: string;
  email: string;
}

async function person(options: { notifyPlaza?: boolean; role?: string } = {}): Promise<Person> {
  await getDb().execute(sql`delete from "rateLimit"`);
  const email = `tournament-${randomUUID().slice(0, 8)}@example.com`;
  await auth.api.signUpEmail({
    body: { email, password: 'familytree-tournament', name: email.slice(11, 19), locale: 'ja' },
  });
  const [row] = await getDb()
    .update(schema.user)
    .set({ notifyPlaza: options.notifyPlaza ?? true, role: options.role ?? 'viewer' })
    .where(eq(schema.user.email, email))
    .returning({ id: schema.user.id });
  return { id: row!.id, email };
}

/** 積んだメール（あて先と、二度送らないための鍵）。 */
function mailbox() {
  const sent: { to: string; subject: string; key: string }[] = [];
  const mail: MailSink = async (to, message, key) => {
    sent.push({ to, subject: message.subject, key });
  };
  return { sent, mail };
}

const HOUR = 60 * 60_000;

function input(start: Date, overrides: Partial<TournamentInput> = {}): TournamentInput {
  return {
    game: 'chess',
    size: 4,
    mode: 'gathering',
    roundHours: 48,
    note: '週末にやりましょう',
    candidates: [new Date(start.getTime() + HOUR).toISOString()],
    ...overrides,
  };
}

describe('トーナメント（#42）', () => {
  it('票が決めた人数に届いた瞬間に、1回だけ開催決定になり、メールが1人1通ずつ積まれる', async () => {
    const now = new Date();
    const [a, b, c, d, e] = [
      await person(),
      await person(),
      await person(),
      await person(),
      await person(),
    ];
    const quiet = await person({ notifyPlaza: false });
    const { sent, mail } = mailbox();
    const early = new Date(now.getTime() + 2 * HOUR);
    const late = new Date(now.getTime() + 26 * HOUR);
    const created = await createTournament(
      getDb(),
      a.id,
      input(now, { candidates: [early.toISOString(), late.toISOString()] }),
      { now },
    );
    expect(created.state).toBe('recruiting');
    expect(created.entrants.map((entrant) => entrant.id)).toEqual([a.id]);
    // 1人が同時に貼れるのは1つまで。
    await expect(createTournament(getDb(), a.id, input(now), { now })).rejects.toThrow(
      TournamentError,
    );

    await joinTournament(getDb(), b.id, created.id, [1], { now, mail });
    await joinTournament(getDb(), c.id, created.id, [0, 1], { now, mail });
    expect(sent).toHaveLength(0);
    // 最後の1枠に、2人が同時に押す。決まるのは1回だけで、あとの人は締め切り。
    const results = await Promise.allSettled([
      joinTournament(getDb(), d.id, created.id, [1], { now, mail, random: seededRandom(1) }),
      joinTournament(getDb(), e.id, created.id, [1], { now, mail, random: seededRandom(1) }),
    ]);
    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    expect(results.filter((result) => result.status === 'rejected')).toHaveLength(1);
    const winner = results.find(
      (result) => result.status === 'fulfilled',
    ) as PromiseFulfilledResult<Awaited<ReturnType<typeof joinTournament>>>;
    expect(winner.value.decided).toBe(true);
    const tournament = winner.value.tournament;
    expect(tournament.state).toBe('decided');
    // 日時は、来られる人がいちばん多い候補。
    expect(tournament.startsAt).toBe(late.toISOString());
    expect(tournament.matches.filter((match) => match.round === 1)).toHaveLength(2);

    // メール：止めていない全員と参加する人に、1人1通ずつ。止めた人には送らない。
    const keys = sent.map((entry) => entry.key);
    expect(new Set(keys).size).toBe(keys.length);
    const to = sent.map((entry) => entry.to);
    for (const entrant of [a, b, c])
      expect(to.filter((email) => email === entrant.email)).toHaveLength(1);
    expect(to).not.toContain(quiet.email);
    expect(sent[0]!.subject).toContain('トーナメント');
    // 決まったあとの「参加したい」は受け付けず、メールもふえない。
    const before = sent.length;
    await expect(joinTournament(getDb(), b.id, created.id, [0], { now, mail })).rejects.toThrow(
      TournamentError,
    );
    expect(sent).toHaveLength(before);
  });

  it('組み合わせの表のとおりに試合が進み、優勝者が決まる（不戦勝の枠もある）', async () => {
    const now = new Date();
    const [a, b, c] = [await person(), await person(), await person()];
    const { mail } = mailbox();
    const created = await createTournament(getDb(), a.id, input(now, { size: 3 }), { now });
    await joinTournament(getDb(), b.id, created.id, [0], { now, mail });
    const { tournament } = await joinTournament(getDb(), c.id, created.id, [0], {
      now,
      mail,
      random: seededRandom(4),
    });
    // 3人なら、4人の表に不戦勝が1つ。不戦勝の人は、はじめから決勝にいる。
    const byes = tournament.matches.filter((match) => match.state === 'bye');
    expect(byes).toHaveLength(1);
    const lucky = byes[0]!.winner!;
    const final = tournament.matches.find((match) => match.round === 2)!;
    expect(final.players).toContain(lucky);

    // 始まる時刻になると、1回戦が遊べるようになる。まだ始まらないうちは入れない。
    expect(await enterTournamentMatch(getDb(), a.id, created.id, { now })).toBeNull();
    const start = new Date(now.getTime() + HOUR);
    await advanceTournaments(getDb(), { now: start });
    const first = tournament.matches.find((match) => match.round === 1 && match.state !== 'bye')!;
    const [p1, p2] = first.players as [string, string];
    const entered = await enterTournamentMatch(getDb(), p1, created.id, { now: start });
    expect(entered).toMatchObject({ match: first.id, game: 'chess' });
    // 不戦勝の人は、決勝の相手が決まるまで入れない。
    expect(await enterTournamentMatch(getDb(), lucky, created.id, { now: start })).toBeNull();

    await recordTournamentResult(
      getDb(),
      { tournamentId: created.id, match: first.id, winnerId: p2, matchId: null },
      { now: start },
    );
    const afterFirst = (await listTournaments(getDb(), { now: start })).find(
      (entry) => entry.id === created.id,
    )!;
    const openFinal = afterFirst.matches.find((match) => match.round === 2)!;
    expect(openFinal.state).toBe('open');
    expect(openFinal.players.sort()).toEqual([lucky, p2].sort());

    await recordTournamentResult(
      getDb(),
      { tournamentId: created.id, match: openFinal.id, winnerId: lucky, matchId: null },
      { now: start },
    );
    const done = (await listTournaments(getDb(), { now: start })).find(
      (entry) => entry.id === created.id,
    )!;
    expect(done.state).toBe('finished');
    expect(done.winner?.id).toBe(lucky);

    // 景品：優勝300・準優勝150・ベスト4は75（4人の表では、1回戦が準決勝）、優勝した人にトロフィーと実績。
    const coins = async (userId: string) => {
      const [row] = await getDb()
        .select({ total: sql<number>`coalesce(sum(${schema.plazaCoinLedger.delta}), 0)::int` })
        .from(schema.plazaCoinLedger)
        .where(
          and(
            eq(schema.plazaCoinLedger.userId, userId),
            eq(schema.plazaCoinLedger.reason, 'tournament'),
          ),
        );
      return row?.total ?? 0;
    };
    expect(await coins(lucky)).toBe(tournamentRewards.winner);
    expect(await coins(p2)).toBe(tournamentRewards.runnerUp);
    expect(await coins(p1)).toBe(tournamentRewards.semifinal);
    expect(await ownedItems(getDb(), lucky)).toContain('trophy');
    const [wins] = await getDb()
      .select({ value: schema.plazaStats.value })
      .from(schema.plazaStats)
      .where(
        and(eq(schema.plazaStats.userId, lucky), eq(schema.plazaStats.key, 'tournament_wins')),
      );
    expect(wins?.value).toBe(1);
    // 同じ結果がもう一度届いても、何も変わらない。
    await recordTournamentResult(
      getDb(),
      { tournamentId: created.id, match: openFinal.id, winnerId: p2, matchId: null },
      { now: start },
    );
    expect(await coins(p2)).toBe(tournamentRewards.runnerUp);
  });

  it('期限までに遊ばなければ、来た方の勝ち。2人とも来ていれば、一度だけ期限をのばす', async () => {
    const now = new Date();
    const [a, b, c, d] = [await person(), await person(), await person(), await person()];
    const { mail } = mailbox();
    const created = await createTournament(
      getDb(),
      a.id,
      input(now, { mode: 'deadline', roundHours: 24 }),
      { now },
    );
    for (const entrant of [b, c, d]) {
      await joinTournament(getDb(), entrant.id, created.id, [0], {
        now,
        mail,
        random: seededRandom(9),
      });
    }
    const start = new Date(now.getTime() + HOUR);
    await advanceTournaments(getDb(), { now: start });
    const list = await listTournaments(getDb(), { now: start });
    const view = list.find((entry) => entry.id === created.id)!;
    const [one, two] = view.matches.filter((match) => match.round === 1);
    expect(one!.state).toBe('open');
    // 1試合目は1人だけ来た。2試合目は2人とも来た。
    await enterTournamentMatch(getDb(), one!.players[0]!, created.id, { now: start });
    await enterTournamentMatch(getDb(), two!.players[0]!, created.id, { now: start });
    await enterTournamentMatch(getDb(), two!.players[1]!, created.id, { now: start });

    const deadline = new Date(start.getTime() + 25 * HOUR);
    await advanceTournaments(getDb(), { now: deadline, random: () => 0.9 });
    const after = (await listTournaments(getDb(), { now: deadline })).find(
      (entry) => entry.id === created.id,
    )!;
    const decidedOne = after.matches.find((match) => match.id === one!.id)!;
    const extendedTwo = after.matches.find((match) => match.id === two!.id)!;
    expect(decidedOne).toMatchObject({ state: 'done', winner: one!.players[0] });
    expect(extendedTwo.state).toBe('open');
    // のばした期限も過ぎたら、くじで決める。
    const later = new Date(deadline.getTime() + 13 * HOUR);
    await advanceTournaments(getDb(), { now: later, random: () => 0.9 });
    const final = (await listTournaments(getDb(), { now: later })).find(
      (entry) => entry.id === created.id,
    )!;
    expect(final.matches.find((match) => match.id === two!.id)).toMatchObject({
      state: 'done',
      winner: two!.players[1],
    });
    expect(final.matches.find((match) => match.round === 2)!.state).toBe('open');
  });

  it('14日たっても集まらなければ消える。やめる・取り消す・日時を変えるの決まり', async () => {
    const now = new Date();
    const [a, b, owner] = [await person(), await person(), await person({ role: 'owner' })];
    const old = await createTournament(getDb(), a.id, input(now, { size: 8 }), { now });
    await expireTournaments(getDb(), new Date(now.getTime() + 15 * 24 * HOUR));
    const [expired] = await getDb()
      .select({ state: schema.plazaTournaments.state })
      .from(schema.plazaTournaments)
      .where(eq(schema.plazaTournaments.id, old.id));
    expect(expired?.state).toBe('expired');

    const { mail } = mailbox();
    const created = await createTournament(getDb(), a.id, input(now, { size: 2 }), { now });
    // 貼った人はやめられない。ほかの人は、決まる前ならやめられる。
    await expect(leaveTournament(getDb(), a.id, created.id)).rejects.toThrow(TournamentError);
    await expect(
      cancelTournament(getDb(), { id: b.id, role: 'viewer' }, created.id, { now }),
    ).rejects.toThrow(TournamentError);
    const { tournament } = await joinTournament(getDb(), b.id, created.id, [0], { now, mail });
    expect(tournament.state).toBe('decided');
    // 日時を変えられるのはオーナーだけ。始まったら、貼った人は取り消せない。
    const moved = new Date(now.getTime() + 5 * HOUR);
    await expect(
      rescheduleTournament(getDb(), { id: a.id, role: 'viewer' }, created.id, moved, { now }),
    ).rejects.toThrow();
    const rescheduled = await rescheduleTournament(
      getDb(),
      { id: owner.id, role: 'owner' },
      created.id,
      moved,
      { now },
    );
    expect(rescheduled.startsAt).toBe(moved.toISOString());
    await expect(
      cancelTournament(getDb(), { id: a.id, role: 'viewer' }, created.id, { now }),
    ).rejects.toThrow(TournamentError);
    const cancelled = await cancelTournament(getDb(), { id: owner.id, role: 'owner' }, created.id, {
      now,
    });
    expect(cancelled.state).toBe('cancelled');
  });
});

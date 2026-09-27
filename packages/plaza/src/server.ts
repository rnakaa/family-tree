import { z } from 'zod';
import { duelGames } from './duels.js';
import { gameIds } from './games/index.js';
import { type ClientMessage, emotes } from './protocol.js';
import { ROOM_ID } from './rooms.js';
import {
  TOURNAMENT_MAX_CANDIDATES,
  TOURNAMENT_MAX_SIZE,
  TOURNAMENT_MIN_SIZE,
  TOURNAMENT_NOTE_MAX,
  tournamentModes,
} from './tournaments.js';
import { giftWraps } from './wardrobe.js';

/**
 * 画面から届いたものを確かめる（サーバー専用。画面の束に zod を入れないよう分けてある）。
 * 形が違うものは黙って捨てる。
 */
const coordinate = z.number().finite().min(-1000).max(1000);

const clientMessage = z.discriminatedUnion('t', [
  z.object({
    t: z.literal('move'),
    x: coordinate,
    z: coordinate,
    r: z.number().finite(),
    m: z.union([z.literal(0), z.literal(1), z.literal(2)]),
  }),
  z.object({
    t: z.literal('sit'),
    bench: z.number().int().min(0).max(100),
    seat: z.number().int().min(0).max(10),
  }),
  z.object({ t: z.literal('stand') }),
  z.object({ t: z.literal('emote'), e: z.enum(emotes) }),
  // 長さは受け取ってから sanitizeBubble で40字に切る。ここでは大きすぎるものだけ弾く。
  z.object({ t: z.literal('bubble'), text: z.string().max(400) }),
  z.object({ t: z.literal('avatar') }),
  z.object({ t: z.literal('profile') }),
  z.object({ t: z.literal('where'), where: z.enum(['plaza', 'away']) }),
  z.object({
    t: z.literal('room-enter'),
    game: z.enum(gameIds),
    room: z.string().regex(ROOM_ID).optional(),
  }),
  z.object({ t: z.literal('room-leave') }),
  z.object({ t: z.literal('room-start') }),
  z.object({ t: z.literal('invite'), to: z.array(z.string().min(1).max(64)).min(1).max(20) }),
  z.object({ t: z.literal('duel'), to: z.string().min(1).max(64), game: z.enum(duelGames) }),
  z.object({ t: z.literal('duel-answer'), id: z.string().min(1).max(64), accept: z.boolean() }),
  z.object({ t: z.literal('duel-cancel'), id: z.string().min(1).max(64) }),
  z.object({ t: z.literal('tournament-enter'), id: z.string().uuid() }),
  z.object({ t: z.literal('pat'), owner: z.string().min(1).max(64) }),
  z.object({ t: z.literal('game'), action: z.record(z.string(), z.unknown()) }),
  z.object({ t: z.literal('ping'), ts: z.number().finite() }),
]);

export function parseClientMessage(raw: string): ClientMessage | null {
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return null;
  }
  const parsed = clientMessage.safeParse(data);
  return parsed.success ? (parsed.data as ClientMessage) : null;
}

/** 見た目の保存（API）。中身は normalizeAvatar で範囲に収めるので、ここでは形だけ見る。 */
export const avatarInputSchema = z.object({
  parts: z.record(z.string(), z.number()),
  adjust: z.record(z.string(), z.number()).optional(),
  body: z.object({ height: z.number(), build: z.number() }).partial().optional(),
  outfit: z.record(z.string(), z.string().max(40).nullable()).optional(),
});

/** プレゼントを贈る（HTTP）。ひとことは整えてから保存する。 */
export const giftInputSchema = z.object({
  to: z.string().min(1).max(64),
  item: z.string().min(1).max(40),
  message: z.string().max(200).optional(),
});

/** お店で買って贈る（#26）。二度押しで二重に買わないよう、押すごとの鍵を付ける。 */
export const giftBuySchema = z.object({
  to: z.string().min(1).max(64),
  itemId: z.string().min(1).max(64),
  message: z.string().max(200).optional(),
  wrap: z.enum(giftWraps).nullish(),
  idempotencyKey: z.string().min(8).max(64),
});

/** トーナメントを貼り出す（#42）。日時の候補が先の日時かは、サーバーが確かめる。 */
export const tournamentInputSchema = z.object({
  game: z.enum(duelGames),
  size: z.number().int().min(TOURNAMENT_MIN_SIZE).max(TOURNAMENT_MAX_SIZE),
  mode: z.enum(tournamentModes),
  roundHours: z.number().int().min(1).max(168).default(48),
  note: z.string().max(TOURNAMENT_NOTE_MAX).default(''),
  candidates: z
    .array(z.iso.datetime({ offset: true }))
    .min(1)
    .max(TOURNAMENT_MAX_CANDIDATES),
});

/** 「参加したい」：来られる日時の候補の番号。 */
export const tournamentEntrySchema = z.object({
  available: z
    .array(
      z
        .number()
        .int()
        .min(0)
        .max(TOURNAMENT_MAX_CANDIDATES - 1),
    )
    .max(3),
});

/** 日時を変える（オーナー）。 */
export const tournamentRescheduleSchema = z.object({
  startsAt: z.iso.datetime({ offset: true }),
});

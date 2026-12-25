import type { AchievementTier } from './achievements.js';
import type { DuelGame } from './duels.js';
import type { GameId } from './games/index.js';
import type { FlowerId } from './garden.js';
import type { TournamentGame } from './tournaments.js';

/**
 * 知らせ（rnakaa/family-tree#31）。形は { id, kind, payload, createdAt } にそろえ、
 * 文は画面の側で3つの言語にする。
 *
 * 知らせの種類を増やすときは：
 * 1. ここの NoticePayloads と noticeRules に1つ足す
 * 2. 画面の文と絵を apps/web/src/components/notices/kinds.tsx に1つ足す
 * 3. サーバーで notify()（apps/api/src/services/notices.ts）を呼ぶ
 */
export interface NoticePayloads {
  /** プレゼントが届いた。 */
  gift: { from: { id: string; name: string }; giftId: string };
  /** ゲームの部屋に招かれた（その場かぎり）。 */
  invite: { from: { id: string; name: string }; room: { id: string; game: GameId } };
  /** 実績をとった（#29）。 */
  achievement: { id: string; tier: AchievementTier; coins: number };
  /** 対決を申し込まれた（その場かぎり、#41）。知らせの id は申し込みの id。 */
  duel: { from: { id: string; name: string }; game: DuelGame; expiresAt: number };
  /**
   * トーナメント（#42）：開催が決まった・自分の試合が始められる・優勝者が決まった・取り消された。
   */
  tournament: {
    tournamentId: string;
    game: TournamentGame;
    event: 'decided' | 'open' | 'won' | 'cancelled' | 'moved';
    startsAt: string | null;
    winner: { id: string; name: string } | null;
  };
  /**
   * みんなの花壇（#45）：自分の花壇に水をもらった（watered）・花が咲いた（bloomed。持ち主と植えた人へ）・
   * 花束が届いた（bouquet。花束の最初の花が flower）。
   * by は水をやった人、person は花壇の人（家系図の人）。own は、受け取る人の花壇か。
   */
  garden: {
    event: 'watered' | 'bloomed' | 'bouquet';
    by: { id: string; name: string };
    person: { id: string; name: string };
    flower: FlowerId;
    own: boolean;
  };
  /** 家族の合言葉（/join）で、新しい人が登録した（オーナーへ）。 */
  joined: { member: { id: string; name: string } };
  /** 家族が、家系図の中の自分を選んだ（オーナーへ）。person の名前は、受け取る人の言語で書く。 */
  claimed: { member: { id: string; name: string }; person: { id: string; name: string } };
}

export type NoticeKind = keyof NoticePayloads;

export type Notice = {
  [K in NoticeKind]: {
    id: string;
    kind: K;
    payload: NoticePayloads[K];
    createdAt: string;
    /** 読んだ時刻（その場かぎりの知らせと、まだ読んでいない知らせは null）。 */
    readAt: string | null;
  };
}[NoticeKind];

export interface NoticeRule {
  /** 受信箱に残す（DB に入れる）。その場かぎりの知らせは残さない。 */
  keep: boolean;
  /** ひろばの外の画面（家系図など）にいても、画面の上に出す。 */
  everywhere: boolean;
  /** 画面の上に出しておく時間。 */
  ms: number;
}

/** 知らせの種類ごとの扱い。 */
export const noticeRules: Record<NoticeKind, NoticeRule> = {
  gift: { keep: true, everywhere: true, ms: 12_000 },
  invite: { keep: false, everywhere: true, ms: 30_000 },
  achievement: { keep: true, everywhere: false, ms: 7_000 },
  duel: { keep: false, everywhere: true, ms: 60_000 },
  tournament: { keep: true, everywhere: true, ms: 12_000 },
  garden: { keep: true, everywhere: false, ms: 9_000 },
  joined: { keep: true, everywhere: true, ms: 15_000 },
  claimed: { keep: true, everywhere: true, ms: 15_000 },
};

export const noticeKinds = Object.keys(noticeRules) as NoticeKind[];

import type { AchievementBadge } from './achievements.js';
import type { AvatarConfig } from './avatar.js';
import type { DuelGame, DuelView } from './duels.js';
import type { GameId } from './games/index.js';
import type { Notice } from './notices.js';
import type { PlayerPet } from './pets.js';
import type { OnlineUser, RoomError, RoomView } from './rooms.js';
import type { GiftDrop } from './wardrobe.js';

/**
 * ひろばの WebSocket でやり取りする形。
 * 位置は1秒に10回ほど届くので、短い配列にして送る量を減らしている。
 */

/** 0: 立ち止まる、1: 歩く、2: 走る */
export type WalkMode = 0 | 1 | 2;
/** 歩き方に「ベンチに座っている」（3、#39）を足したもの。位置を配るときに使う。 */
export type MoveMode = WalkMode | typeof SITTING;
export const SITTING = 3;

/** [人のID, x, z, 向き, 歩き方] */
export type PoseTuple = [id: string, x: number, z: number, rotation: number, mode: MoveMode];

export interface PlayerInfo {
  /** アカウントのID。 */
  id: string;
  name: string;
  avatar: AvatarConfig;
  /** 頭の上の吹き出し（M3）。 */
  bubble: string | null;
  /** 名札に出す称号（`実績のid:段階`、#29）。 */
  title?: string | null;
  /** 名札の横に飾る実績（3つまで、#29）。 */
  badges?: AchievementBadge[];
  /** 連れて歩いているペット（#44）。 */
  pet?: PlayerPet | null;
}

/** 身ぶり。手を振る・ジャンプ・くるっと回る・うなずく・おどる。 */
export const emotes = ['wave', 'jump', 'spin', 'nod', 'dance'] as const;
export type Emote = (typeof emotes)[number];

export type ClientMessage =
  | { t: 'move'; x: number; z: number; r: number; m: WalkMode }
  /** ベンチの席に座る（近くの、空いている席だけ、#39）。 */
  | { t: 'sit'; bench: number; seat: number }
  /** 座っていた席から立つ（席の前に立つ）。 */
  | { t: 'stand' }
  | { t: 'emote'; e: Emote }
  /** 頭の上の吹き出し。空なら消す。 */
  | { t: 'bubble'; text: string }
  /** 見た目を保存したので、DBから読み直してみんなに配ってほしい。 */
  | { t: 'avatar' }
  /** 名札の飾り（称号・実績）を変えたので、読み直してみんなに配ってほしい（#29）。 */
  | { t: 'profile' }
  /** いまどこにいるか。ひろばの画面なら plaza、アバター作りなどは away。 */
  | { t: 'where'; where: 'plaza' | 'away' }
  /** 入口から部屋へ。room を省くと、空いている部屋か新しい部屋に入る。 */
  | { t: 'room-enter'; game: GameId; room?: string }
  | { t: 'room-leave' }
  | { t: 'room-start' }
  /** 部屋へ招待する（いまログインしている人から）。 */
  | { t: 'invite'; to: string[] }
  /** 対決を申し込む（#41）。 */
  | { t: 'duel'; to: string; game: DuelGame }
  /** 申し込みに答える（受ける・ことわる）。 */
  | { t: 'duel-answer'; id: string; accept: boolean }
  /** 自分の申し込みを取り消す。 */
  | { t: 'duel-cancel'; id: string }
  /** トーナメントの自分の試合の部屋へ入る（#42）。 */
  | { t: 'tournament-enter'; id: string }
  /** ほかの人のペットをなでる（近くにいるときだけ、#44）。 */
  | { t: 'pat'; owner: string }
  /** ゲームの一手。中身はゲームごとに確かめる。 */
  | { t: 'game'; action: Record<string, unknown> }
  | { t: 'ping'; ts: number };

export type ServerMessage =
  /** つながった直後。まだひろばには立っていない。 */
  | { t: 'hello'; self: string; online: OnlineUser[] }
  /** ひろばに入った（戻ってきた）ときの、ひろばのいま。 */
  | { t: 'welcome'; self: string; players: PlayerInfo[]; poses: PoseTuple[]; now: number }
  | { t: 'online'; users: OnlineUser[] }
  | { t: 'room'; room: RoomView }
  | { t: 'error'; code: RoomError }
  | { t: 'game'; room: string; state: unknown }
  | { t: 'join'; player: PlayerInfo; pose: PoseTuple }
  | { t: 'leave'; id: string }
  | { t: 'state'; now: number; poses: PoseTuple[] }
  | { t: 'emote'; id: string; e: Emote }
  | { t: 'bubble'; id: string; text: string | null }
  | { t: 'avatar'; id: string; avatar: AvatarConfig }
  /** 名札の飾りが変わった（#29）。 */
  | {
      t: 'profile';
      id: string;
      title: string | null;
      badges: AchievementBadge[];
      /** 連れて歩いているペット（#44）。 */
      pet?: PlayerPet | null;
    }
  /** だれかが、ほかの人のペットをなでた（#44）。 */
  | { t: 'pat'; by: string; owner: string }
  /** 本人への知らせ（招待・プレゼント・実績など、#31）。 */
  | { t: 'notice'; notice: Notice }
  /** 行けない場所へ動こうとしたときに、正しい位置へ戻す。 */
  | { t: 'correct'; x: number; z: number }
  /** その席には座れなかった（先に誰かが座った・遠すぎる、#39）。 */
  | { t: 'sit-denied'; bench: number; seat: number }
  /** プレゼントの箱が、広場にいる相手の足元に落ちてくる（landed なら、もう落ちている）。 */
  | { t: 'gift-drop'; gift: GiftDrop; landed: boolean }
  /** 箱が開いた。中身がぱっと出る。 */
  | { t: 'gift-open'; id: string; to: string; item: string }
  /** 同じ人が別のタブで入り直した。古い方はここで止まる。 */
  | { t: 'replaced' }
  /** コインの残高が変わった（本人だけに届く、#22）。 */
  | { t: 'wallet'; balance: number; delta: number; reason: string }
  /** ひろば全体の効き目（景色・お天気）が変わった。飾りを読み直す（#28）。 */
  | { t: 'world' }
  /** ひろばの水槽の魚が飾りかえられた（#37）。水槽を読み直す。 */
  | { t: 'aquarium' }
  /** 花火が打ち上げられた（打ち上げた人の名前、#28）。トーナメントの優勝なら、優勝した人（#42）。 */
  | { t: 'fireworks'; by: string; reason?: 'tournament' }
  /** 対決の申し込みが動いた（申し込んだ人と、申し込まれた人に届く、#41）。 */
  | { t: 'duel'; duel: DuelView }
  /** トーナメントの試合の部屋（#42）。入れる試合がなければ room は null。 */
  | { t: 'tournament-room'; game: GameId | null; room: string | null }
  /** 掲示板のトーナメントが動いた（読み直す、#42）。 */
  | { t: 'tournament' }
  | { t: 'pong'; ts: number; now: number };

/** 接続を閉じるときの理由（画面が「つなぎ直すか」を決めるのに使う）。 */
export const CloseCode = {
  /** 別のタブで開き直した。自動ではつなぎ直さない。 */
  replaced: 4001,
  /** サーバーの再起動など。つなぎ直してよい。 */
  restarting: 4002,
  /** 送りすぎ・壊れたデータ。 */
  misbehaving: 4003,
} as const;

/** 送る数を小さくする（小数2桁で十分）。 */
export function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

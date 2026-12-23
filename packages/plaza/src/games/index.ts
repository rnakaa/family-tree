/**
 * ゲームの表（rnakaa/family-tree#32）。ゲームを足すときは、ここに1行足す。
 * 入口の場所・人数・名前と説明の文のキー・部屋の床の見た目は、ここにだけ書く。
 * 型（GameId・PortalId）・入口の一覧（world.ts の portals）・人数の決まり（rooms.ts の gameRules）は、
 * この表から作る。
 *
 * 遊べるようにするには、ほかに次が要る（どれかがなければ、部屋には入れるが始められない）：
 * - サーバーの1局：apps/api/src/realtime/games.ts の gameSessions
 * - 画面：apps/web/src/components/plaza/games/registry.ts の gameViews
 * - 名前と説明の文：apps/web/messages の3つの言語（name と lead のキー）
 */

export interface GameEntry {
  id: string;
  /** まだ遊べない入口（「準備中」の看板が立つ）。 */
  soon?: boolean;
  /**
   * ゲームではなく、入ると移る場所（みんなの花壇、#45）。部屋は作らず、その画面（/plaza/花壇）へ移る。
   * 人数などは使わない。
   */
  place?: PlaceId;
  /** 入口の場所（広場の座標）と、建物の大きさ。 */
  portal: { x: number; z: number; size?: number };
  /** 名前と、入口の前で出す説明の、画面の文のキー。 */
  name: string;
  lead: string;
  /** 遊ぶ人数。max が1なら、1人で遊ぶゲーム（待合を飛ばして、すぐ始まる）。 */
  players: { min: number; max: number };
  /**
   * 途中から入れる（#36）。部屋を作った人が入るとすぐ始まり、誘われた人は、遊んでいる最中にも
   * 遊ぶ人として入れる（出ていっても負けにはならない）。
   */
  dropIn?: boolean;
  /** 見ているだけの人を、何人まで入れるか。 */
  spectators: number;
  /** 部屋の床の見た目（board：盤、trolley：線路、plain：何もない床）。 */
  stage: 'board' | 'trolley' | 'plain';
}

/** 入ると移る場所（ゲームの部屋ではない画面）。 */
export type PlaceId = 'garden' | 'deep-line';

/** 北（奥）にトロッコ、その左右にチェスとチェッカー、西にみんなの花壇、東に灯台（1人の釣りゲーム）と潜水艇のドック。 */
export const gameTable = [
  {
    id: 'trolley',
    portal: { x: 0, z: -27, size: 2.2 },
    name: 'game_trolley',
    lead: 'portal_lead_trolley',
    players: { min: 2, max: 6 },
    spectators: 0,
    stage: 'trolley',
  },
  {
    id: 'chess',
    portal: { x: -19.5, z: -18 },
    name: 'game_chess',
    lead: 'portal_lead_duel',
    players: { min: 2, max: 2 },
    spectators: 6,
    stage: 'board',
  },
  {
    id: 'checkers',
    portal: { x: 19.5, z: -18 },
    name: 'game_checkers',
    lead: 'portal_lead_duel',
    players: { min: 2, max: 2 },
    spectators: 6,
    stage: 'board',
  },
  {
    // 生け垣のアーチの先の、みんなの花壇（#45）。家族1人ずつの花壇に、水をやりに行く。
    id: 'garden',
    place: 'garden',
    portal: { x: -26, z: 6 },
    name: 'place_garden',
    lead: 'portal_lead_garden',
    players: { min: 1, max: 1 },
    spectators: 0,
    stage: 'plain',
  },
  {
    // 灯台のとなりの、潜水艇のドック（ディープラインの2人で遊ぶモード、#61）。2人で潜って網で魚をとる。
    id: 'subdive',
    portal: { x: 22, z: 16 },
    name: 'game_subdive',
    lead: 'portal_lead_subdive',
    players: { min: 2, max: 2 },
    spectators: 0,
    stage: 'plain',
  },
  {
    // 灯台の先の、1人の釣りゲーム「ディープライン」（#61）。部屋は作らず、ゲームの画面へ移る
    // （記録は端末に保存する。ひろばとはまだつないでいない）。
    id: 'deep-line',
    place: 'deep-line',
    portal: { x: 26, z: 6 },
    name: 'game_deep_line',
    lead: 'portal_lead_deep_line',
    players: { min: 1, max: 1 },
    spectators: 0,
    stage: 'plain',
  },
] as const satisfies readonly GameEntry[];

type Entry = (typeof gameTable)[number];

/** 入口のID（準備中の入口も含む）。 */
export type PortalId = Entry['id'];
/** 遊べるゲームのID（準備中の入口と、入ると移る場所をのぞく）。 */
export type GameId = Exclude<Entry, { soon: true } | { place: PlaceId }>['id'];

/** 部屋の人数の決まり。 */
export interface GameRule {
  /** 始めるのに要る人数と、遊べる最大の人数。 */
  minPlayers: number;
  maxPlayers: number;
  /** 見ているだけの人を何人まで入れるか。 */
  spectators: number;
  /** 途中から入れる（部屋を作った人が入るとすぐ始まる、#36）。 */
  dropIn?: boolean;
}

/** 遊べるゲームだけ（表から作る。テストでは、ほかの表でも作れる）。 */
export function playableOf<T extends GameEntry>(table: readonly T[]): T[] {
  return table.filter((entry) => !entry.soon && !entry.place);
}

/** 人数の決まり（表から作る）。 */
export function rulesOf(table: readonly GameEntry[]): Record<string, GameRule> {
  return Object.fromEntries(
    playableOf(table).map((entry) => [
      entry.id,
      {
        minPlayers: entry.players.min,
        maxPlayers: entry.players.max,
        spectators: entry.spectators,
        ...(entry.dropIn ? { dropIn: true } : {}),
      },
    ]),
  );
}

export const portalIds = gameTable.map((entry) => entry.id) as PortalId[];
export const gameIds = playableOf<GameEntry>(gameTable).map((entry) => entry.id) as [
  GameId,
  ...GameId[],
];
export const gameRules = rulesOf(gameTable) as Record<GameId, GameRule>;

/** その入口の、表の行。 */
export function gameEntry(id: PortalId): GameEntry {
  return gameTable.find((entry) => entry.id === id)!;
}

/** 遊べるゲームのIDか（表にないIDは、画面でもサーバーでも断る）。 */
export function isGameId(value: string): value is GameId {
  return (gameIds as readonly string[]).includes(value);
}

/** 1人で遊ぶゲーム（待合を飛ばして、入ったらすぐ始まる）。 */
export function soloGame(rule: GameRule): boolean {
  return rule.maxPlayers === 1;
}

/** 部屋を作った人が入ったら、待合を飛ばして、すぐ始まるゲーム（1人のゲームと、途中から入れるゲーム）。 */
export function startsAtOnce(rule: GameRule): boolean {
  return soloGame(rule) || rule.dropIn === true;
}

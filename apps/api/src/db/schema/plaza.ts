import type { AvatarConfig } from '@family-tree/plaza';
import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { uuidv7 } from 'uuidv7';
import { user } from './auth.js';
import { persons } from './genealogy.js';

const created = () => timestamp('created_at', { withTimezone: true }).notNull().defaultNow();
const updated = () =>
  timestamp('updated_at', { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date());

/**
 * ひろばのアバター（rnakaa/family-tree#3）。パーツの番号だけを持つ。
 * アカウントを消したら一緒に消える。
 */
export const plazaAvatars = pgTable('plaza_avatars', {
  userId: text('user_id')
    .primaryKey()
    .references(() => user.id, { onDelete: 'cascade' }),
  config: jsonb('config').$type<AvatarConfig>().notNull(),
  createdAt: created(),
  updatedAt: updated(),
});

/**
 * 持ち物（rnakaa/family-tree#24）。服・特別な品・ペット・花の種など、品物の表（catalog）の品を持つ。
 * 最初からみんなが持っている服（starterItems）は、ここには入れない。
 * 数を持てる品（花の種など）は quantity で数え、使うと減る。期限のある品は expires_at を過ぎると消える。
 */
export const plazaInventory = pgTable(
  'plaza_inventory',
  {
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    itemId: text('item_id').notNull(),
    quantity: integer('quantity').notNull().default(1),
    /** どうやって手に入れたか（gift: プレゼント、reward: 景品、purchase: お店、admin: オーナー）。 */
    source: text('source').notNull(),
    acquiredAt: timestamp('acquired_at', { withTimezone: true }).notNull().defaultNow(),
    expiresAt: timestamp('expires_at', { withTimezone: true }),
  },
  (table) => [
    primaryKey({ columns: [table.userId, table.itemId] }),
    check('plaza_inventory_quantity', sql`${table.quantity} >= 0`),
  ],
);

/**
 * 身につける物・使う物の組み合わせ（#24）。いまはペットだけ。場所（slot）ごとに1つ。
 */
export const plazaLoadout = pgTable(
  'plaza_loadout',
  {
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    slot: text('slot').notNull(),
    itemId: text('item_id').notNull(),
    updatedAt: updated(),
  },
  (table) => [primaryKey({ columns: [table.userId, table.slot] })],
);

/**
 * プレゼント。無料のプレゼント（kind = free）は日本時間で1日1回で、DBの一意制約で守る。
 * お店で買って贈るもの（kind = bought、#26）は、1日10回まで（サービスで数える）。
 * 中身は、相手が開けたときに持ち物へ入る。相手のアカウントが止められたら、開けられていない
 * 買った贈り物のコインは、贈った人に返す（refunded_at）。
 */
export const plazaGifts = pgTable(
  'plaza_gifts',
  {
    id: uuid('id').primaryKey().$defaultFn(uuidv7),
    fromUserId: text('from_user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    toUserId: text('to_user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    itemId: text('item_id').notNull(),
    message: text('message').notNull().default(''),
    /** free: 1日1回の無料のプレゼント ／ bought: お店で買って贈ったもの。 */
    kind: text('kind').notNull().default('free'),
    /** 包み紙の色（なければいつもの色）。 */
    wrap: text('wrap'),
    /** 入る数（いまはいつも1。前は、釣りのエサの袋で10などがあった）。 */
    quantity: integer('quantity').notNull().default(1),
    /** 買って贈ったときに使ったコイン（返すときに使う）。 */
    price: integer('price'),
    /** 贈った日（日本時間）。 */
    giftDay: date('gift_day', { mode: 'string' }).notNull(),
    createdAt: created(),
    openedAt: timestamp('opened_at', { withTimezone: true }),
    /** 開けられないまま相手がいなくなり、コインを返した時刻。 */
    refundedAt: timestamp('refunded_at', { withTimezone: true }),
  },
  (table) => [
    uniqueIndex('plaza_gifts_one_per_day')
      .on(table.fromUserId, table.giftDay)
      .where(sql`${table.kind} = 'free'`),
    index('plaza_gifts_inbox_idx').on(table.toUserId, table.openedAt),
  ],
);

/**
 * コインの財布（rnakaa/family-tree#22）。1人1つ。アカウントを消したら一緒に消える。
 * 残高は、台帳（plaza_coin_ledger）の合計と同じになる。上限は economy.ts の WALLET_MAX。
 */
export const plazaWallets = pgTable(
  'plaza_wallets',
  {
    userId: text('user_id')
      .primaryKey()
      .references(() => user.id, { onDelete: 'cascade' }),
    balance: integer('balance').notNull().default(0),
    updatedAt: updated(),
  },
  (table) => [
    check('plaza_wallets_balance_range', sql`${table.balance} >= 0 and ${table.balance} <= 99999`),
  ],
);

/**
 * コインの台帳。すべての出入りを1行ずつ残し、消さない。
 * 同じ報酬を二度払わないよう、idempotency_key に一意制約を付ける。
 */
export const plazaCoinLedger = pgTable(
  'plaza_coin_ledger',
  {
    id: uuid('id').primaryKey().$defaultFn(uuidv7),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    /** 増えた（マイナスなら減った）量。上限で削られて0の行もある。 */
    delta: integer('delta').notNull(),
    /** daily / game / achievement / tournament / prize / purchase / gift / refund / admin（fishing は前の記録だけ） */
    reason: text('reason').notNull(),
    /** 何の報酬か・何を買ったか（部屋のID・品物のIDなど）。 */
    ref: text('ref'),
    /** 相手（対局の相手・プレゼントの相手・手で直したオーナー）。 */
    counterparty: text('counterparty'),
    /** 1日の上限の組（game など）。上限に数えないものは null。 */
    capGroup: text('cap_group'),
    /** どの日のぶんか（上限を数える1日の区切り）。 */
    day: date('day', { mode: 'string' }).notNull(),
    idempotencyKey: text('idempotency_key').unique(),
    balanceAfter: integer('balance_after').notNull(),
    createdAt: created(),
  },
  (table) => [
    index('plaza_coin_ledger_user_idx').on(table.userId, table.id),
    index('plaza_coin_ledger_day_idx').on(table.userId, table.day, table.capGroup),
  ],
);

/**
 * ひろば全体にかかる効き目（rnakaa/family-tree#28）。景色チケット・お天気玉を使うと1行できる。
 * 同時にかかるのは1つだけで、あとから使ったものは、前のが終わる時刻から始まる（starts_at）。
 * オーナーが取り消すと cancelled_at が入り、あとに並んでいたものが繰り上がる。
 */
export const plazaWorldEffects = pgTable(
  'plaza_world_effects',
  {
    id: uuid('id').primaryKey().$defaultFn(uuidv7),
    /** scenery（景色）／ weather（お天気）。 */
    kind: text('kind').notNull(),
    /** 選んだ景色・お天気（yozakura・rain など）。 */
    variant: text('variant').notNull(),
    /** 使った品。 */
    itemId: text('item_id').notNull(),
    activatedBy: text('activated_by').references(() => user.id, { onDelete: 'set null' }),
    startsAt: timestamp('starts_at', { withTimezone: true }).notNull(),
    endsAt: timestamp('ends_at', { withTimezone: true }).notNull(),
    cancelledAt: timestamp('cancelled_at', { withTimezone: true }),
    cancelledBy: text('cancelled_by'),
    createdAt: created(),
  },
  (table) => [index('plaza_world_effects_time_idx').on(table.endsAt, table.startsAt)],
);

/**
 * 実績（rnakaa/family-tree#29）のために数える物。1人・1つの数える物ごとに1行。
 * 集めた種類の数（会った人・立った入口など）は、集めたもの1つごとに `key/中身` の行も持ち、
 * 同じものを二度数えない（`key` の行が、その種類の数になる）。
 */
export const plazaStats = pgTable(
  'plaza_stats',
  {
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    key: text('key').notNull(),
    value: integer('value').notNull().default(0),
    updatedAt: updated(),
  },
  (table) => [primaryKey({ columns: [table.userId, table.key] })],
);

/** とった実績。段階（銅・銀・金・虹）ごとに1行。報酬のコインは、行ができたときに一度だけ払う。 */
export const plazaAchievements = pgTable(
  'plaza_achievements',
  {
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    achievementId: text('achievement_id').notNull(),
    tier: text('tier').notNull(),
    unlockedAt: timestamp('unlocked_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [primaryKey({ columns: [table.userId, table.achievementId, table.tier] })],
);

/**
 * 名札の飾り（#29）。名札の横に飾る実績（3つまで）と、名札に出す称号。
 * どちらも、とった実績の中からだけ選べる。
 */
export const plazaProfiles = pgTable('plaza_profiles', {
  userId: text('user_id')
    .primaryKey()
    .references(() => user.id, { onDelete: 'cascade' }),
  /** 飾る実績の id（とった中でいちばん上の段階を出す）。 */
  badges: jsonb('badges').$type<string[]>().notNull().default([]),
  /** 称号：`実績のid:段階`（なければ null）。 */
  title: text('title'),
  updatedAt: updated(),
});

/**
 * ひろばの経済の設定（#30）。オーナーが画面から変えた報酬・1日の上限・値段の倍率。
 * key = 'economy' の1行だけ。書いていないところは economy.ts の既定の値になる。
 */
export const plazaConfig = pgTable('plaza_config', {
  key: text('key').primaryKey(),
  value: jsonb('value').$type<Record<string, unknown>>().notNull(),
  updatedBy: text('updated_by').references(() => user.id, { onDelete: 'set null' }),
  updatedAt: updated(),
});

/**
 * 受信箱の知らせ（#31）。プレゼント・実績など、あとから見られるように残す知らせだけ入れる
 * （招待のような、その場かぎりの知らせは入れない。どれを残すかは packages/plaza の noticeRules）。
 */
export const plazaNotices = pgTable(
  'plaza_notices',
  {
    id: uuid('id').primaryKey().$defaultFn(uuidv7),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    kind: text('kind').notNull(),
    payload: jsonb('payload').$type<Record<string, unknown>>().notNull(),
    readAt: timestamp('read_at', { withTimezone: true }),
    createdAt: created(),
  },
  (table) => [index('plaza_notices_user_idx').on(table.userId, table.createdAt)],
);

/**
 * 勝負の記録（#41）。ふだんの対局・対決・トーナメント（#42）の勝ち負けを残す。
 * 2人のあいだの成績（◯勝◯敗）は、ここから数える。winnerId が null なら引き分け。
 */
export const plazaMatches = pgTable(
  'plaza_matches',
  {
    id: uuid('id').primaryKey().$defaultFn(uuidv7),
    game: text('game').notNull(),
    playerIds: text('player_ids').array().notNull(),
    winnerId: text('winner_id'),
    kind: text('kind').notNull(),
    tournamentId: uuid('tournament_id'),
    startedAt: timestamp('started_at', { withTimezone: true }).notNull(),
    endedAt: timestamp('ended_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('plaza_matches_players_idx').using('gin', table.playerIds),
    check('plaza_matches_kind', sql`${table.kind} in ('casual', 'duel', 'tournament')`),
  ],
);

/**
 * トーナメント（#42）。掲示板に貼り出し、参加したい人（票）が決めた人数に届いたら開催が決まる。
 * candidates は開く日時の候補（1〜3個）。開催が決まったら startsAt に1つ選ぶ。
 */
export const plazaTournaments = pgTable(
  'plaza_tournaments',
  {
    id: uuid('id').primaryKey().$defaultFn(uuidv7),
    game: text('game').notNull(),
    size: integer('size').notNull(),
    mode: text('mode').notNull(),
    roundHours: integer('round_hours').notNull().default(48),
    note: text('note').notNull().default(''),
    organizerId: text('organizer_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    candidates: timestamp('candidates', { withTimezone: true }).array().notNull(),
    state: text('state').notNull().default('recruiting'),
    startsAt: timestamp('starts_at', { withTimezone: true }),
    decidedAt: timestamp('decided_at', { withTimezone: true }),
    finishedAt: timestamp('finished_at', { withTimezone: true }),
    winnerId: text('winner_id'),
    createdAt: created(),
  },
  (table) => [
    index('plaza_tournaments_state_idx').on(table.state),
    check(
      'plaza_tournaments_state',
      sql`${table.state} in ('recruiting', 'decided', 'running', 'finished', 'cancelled', 'expired')`,
    ),
    check('plaza_tournaments_mode', sql`${table.mode} in ('gathering', 'deadline')`),
    check('plaza_tournaments_size', sql`${table.size} between 2 and 8`),
  ],
);

/** トーナメントに参加したい人（票）。available は、来られる日時の候補の番号。 */
export const plazaTournamentEntries = pgTable(
  'plaza_tournament_entries',
  {
    tournamentId: uuid('tournament_id')
      .notNull()
      .references(() => plazaTournaments.id, { onDelete: 'cascade' }),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    available: integer('available').array().notNull(),
    joinedAt: timestamp('joined_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [primaryKey({ columns: [table.tournamentId, table.userId] })],
);

/**
 * 組み合わせの表の1試合（#42）。round は1から、slot はその回戦の上から0。
 * 不戦勝は state が bye。遊べるようになったら open と期限（deadline）。came は部屋に来た人。
 */
export const plazaTournamentMatches = pgTable(
  'plaza_tournament_matches',
  {
    id: uuid('id').primaryKey().$defaultFn(uuidv7),
    tournamentId: uuid('tournament_id')
      .notNull()
      .references(() => plazaTournaments.id, { onDelete: 'cascade' }),
    round: integer('round').notNull(),
    slot: integer('slot').notNull(),
    playerA: text('player_a'),
    playerB: text('player_b'),
    winnerId: text('winner_id'),
    state: text('state').notNull().default('waiting'),
    deadline: timestamp('deadline', { withTimezone: true }),
    came: text('came').array().notNull().default(sql`'{}'::text[]`),
    /** 2人とも来たまま期限が来たので、一度だけ期限をのばした。 */
    extended: boolean('extended').notNull().default(false),
    matchId: uuid('match_id'),
  },
  (table) => [
    uniqueIndex('plaza_tournament_matches_slot_idx').on(
      table.tournamentId,
      table.round,
      table.slot,
    ),
    check(
      'plaza_tournament_matches_state',
      sql`${table.state} in ('waiting', 'open', 'done', 'bye')`,
    ),
  ],
);

/**
 * 噴水のおみくじ（#43）。その日（日本時間）の1回目に投げたときの結果だけを残す。
 * message は、ひとことの番号（packages/plaza の omikuji.ts）。
 */
export const plazaFortunes = pgTable(
  'plaza_fortunes',
  {
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    day: date('day', { mode: 'string' }).notNull(),
    fortune: text('fortune').notNull(),
    message: integer('message').notNull(),
    createdAt: created(),
  },
  (table) => [primaryKey({ columns: [table.userId, table.day] })],
);

/** ペットの名前（#44）。持っているペットごとに1つ。名札の下に小さく出す。 */
export const plazaPetNames = pgTable(
  'plaza_pet_names',
  {
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    itemId: text('item_id').notNull(),
    name: text('name').notNull(),
    updatedAt: updated(),
  },
  (table) => [primaryKey({ columns: [table.userId, table.itemId] })],
);

/**
 * みんなの花壇（#45）。家系図の生きている人1人ずつの花壇に、植えてある花（空いている花壇は行がない）。
 * 植えかえると、植えた時刻からあとの水やりだけを数える。
 */
export const plazaGardenBeds = pgTable('plaza_garden_beds', {
  personId: uuid('person_id')
    .primaryKey()
    .references(() => persons.id, { onDelete: 'cascade' }),
  flower: text('flower').notNull(),
  plantedBy: text('planted_by').references(() => user.id, { onDelete: 'set null' }),
  plantedAt: timestamp('planted_at', { withTimezone: true }).notNull().defaultNow(),
  /** 花の色（packages/plaza の varieties）。はじめて咲いた日に決まる。かけ合わせた種は、植えたときに決まっている。 */
  variety: text('variety'),
  /** はじめて咲いた時刻（まだなら null。この列ができる前に咲いた花も null）。 */
  bloomedAt: timestamp('bloomed_at', { withTimezone: true }),
  /** 最後に摘んだときの、水をもらった日の数（摘んでいなければ null）。 */
  cutDays: integer('cut_days'),
  /** かけ合わせた種からの花。 */
  hybrid: boolean('hybrid').notNull().default(false),
});

/** 摘んだ花のかご。花束にして贈ると減る。 */
export const plazaGardenStems = pgTable(
  'plaza_garden_stems',
  {
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    flower: text('flower').notNull(),
    variety: text('variety').notNull(),
    count: integer('count').notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.userId, table.flower, table.variety] }),
    check('plaza_garden_stems_count_check', sql`${table.count} >= 0`),
  ],
);

/** 花壇に飾ってある花束。person_id の人へ、from_user から。 */
export const plazaGardenBouquets = pgTable(
  'plaza_garden_bouquets',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    personId: uuid('person_id')
      .notNull()
      .references(() => persons.id, { onDelete: 'cascade' }),
    fromUser: text('from_user').references(() => user.id, { onDelete: 'cascade' }),
    stems: jsonb('stems').$type<{ flower: string; variety: string }[]>().notNull(),
    message: text('message').notNull().default(''),
    day: date('day', { mode: 'string' }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('plaza_garden_bouquets_day_idx').on(table.day),
    index('plaza_garden_bouquets_from_idx').on(table.fromUser, table.day),
  ],
);

/** かけ合わせた種。1人1日1つ。何色かは、咲くまで画面に出さない。 */
export const plazaGardenHybrids = pgTable(
  'plaza_garden_hybrids',
  {
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    day: date('day', { mode: 'string' }).notNull(),
    flower: text('flower').notNull(),
    variety: text('variety').notNull(),
    /** まいた時刻（まだ持っていれば null）。 */
    plantedAt: timestamp('planted_at', { withTimezone: true }),
  },
  (table) => [primaryKey({ columns: [table.userId, table.day] })],
);

/** 家族の花図鑑。見つけた花の色（kind = flower）と、会った生き物（visitor）。 */
export const plazaGardenFinds = pgTable(
  'plaza_garden_finds',
  {
    kind: text('kind').notNull(),
    key: text('key').notNull(),
    foundBy: text('found_by').references(() => user.id, { onDelete: 'set null' }),
    day: date('day', { mode: 'string' }).notNull(),
  },
  (table) => [primaryKey({ columns: [table.kind, table.key] })],
);

/** 花壇への水やり（#45）。1人が1つの花壇に、1日（日本時間）1回。 */
export const plazaGardenWaterings = pgTable(
  'plaza_garden_waterings',
  {
    personId: uuid('person_id')
      .notNull()
      .references(() => persons.id, { onDelete: 'cascade' }),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    day: date('day', { mode: 'string' }).notNull(),
    wateredAt: timestamp('watered_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    primaryKey({ columns: [table.personId, table.userId, table.day] }),
    index('plaza_garden_waterings_day_idx').on(table.day),
  ],
);

import {
  BOUQUET_MAX,
  BOUQUET_MESSAGE_MAX,
  flowerIds,
  loadoutSlots,
  parseDecorDate,
  wearItem,
} from '@family-tree/plaza';
import {
  avatarInputSchema,
  giftBuySchema,
  giftInputSchema,
  tournamentEntrySchema,
  tournamentInputSchema,
  tournamentRescheduleSchema,
} from '@family-tree/plaza/server';
import { uuidSchema } from '@family-tree/shared';
import { Hono } from 'hono';
import { z } from 'zod';
import { getDb } from '../db/index.js';
import { isProduction } from '../env.js';
import { badRequest, notFound } from '../errors.js';
import { parseBody, parseParams, parseQuery } from '../http.js';
import { errorText } from '../i18n/errors.js';
import type { AppContext, AppVariables } from '../middleware/context.js';
import { currentUser, requireRole } from '../middleware/context.js';
import { doc } from '../openapi.js';
import {
  achievementStatus,
  quietly,
  recordGift,
  recordStats,
  saveProfile,
  syncCollection,
} from '../services/achievements.js';
import { coinHistory, walletSummary } from '../services/coins.js';
import { claimDaily, dailyStatus } from '../services/daily.js';
import { plazaDecor } from '../services/decor.js';
import { deepLineSettings } from '../services/deep-line.js';
import { economyConfig } from '../services/economy-config.js';
import { applySpecial, cancelEffect, upcomingEffects } from '../services/effects.js';
import {
  crossBeds,
  cutBed,
  gardenView,
  giveBouquet,
  meetVisitor,
  plantSeed,
  waterBed,
} from '../services/garden.js';
import { inventory, loadout, ownedItems, setLoadout } from '../services/inventory.js';
import { versusRecord } from '../services/matches.js';
import { listNotices, markGiftNoticeRead, markRead, notify } from '../services/notices.js';
import { omikujiPrice, throwCoin, todaysFortune } from '../services/omikuji.js';
import { listPets, namePet } from '../services/pets.js';
import { loadAvatar, saveAvatar } from '../services/plaza.js';
import { publish } from '../services/plaza-events.js';
import { MAX_PACKS, purchase, storeListing } from '../services/store.js';
import {
  cancelTournament,
  createTournament,
  joinTournament,
  leaveTournament,
  listTournaments,
  rescheduleTournament,
} from '../services/tournaments.js';
import {
  buyGift,
  giftRecipients,
  giftStatus,
  openGift,
  sendGift,
  unopenedGifts,
} from '../services/wardrobe.js';

/** ひろば（rnakaa/family-tree#1）のうち、HTTPで足りるもの。動きは WebSocket（realtime）で扱う。 */
export const plazaRoutes = new Hono<{ Variables: AppVariables }>();

doc({
  method: 'get',
  path: '/api/v1/plaza/avatar',
  summary: '自分のアバター（まだ作っていなければ既定の顔と saved: false）',
  tags: ['plaza'],
});
plazaRoutes.get('/plaza/avatar', async (c) => {
  const user = currentUser(c);
  return c.json(await loadAvatar(getDb(), user.id));
});

doc({
  method: 'put',
  path: '/api/v1/plaza/avatar',
  summary: '自分のアバターを保存する（範囲外の番号は範囲に収める）',
  tags: ['plaza'],
  body: avatarInputSchema,
});
plazaRoutes.put('/plaza/avatar', async (c) => {
  const user = currentUser(c);
  const input = await parseBody(c, avatarInputSchema);
  const avatar = await saveAvatar(getDb(), user.id, input);
  await quietly(recordStats(getDb(), user.id, [{ key: 'avatar_saved', add: 1 }]));
  return c.json({ avatar, saved: true });
});

doc({
  method: 'get',
  path: '/api/v1/plaza/wardrobe',
  summary: '持っている服・今日のプレゼント・まだ開けていないプレゼント',
  tags: ['plaza'],
});
plazaRoutes.get('/plaza/wardrobe', async (c) => {
  const user = currentUser(c);
  const db = getDb();
  const [owned, today, inbox] = await Promise.all([
    ownedItems(db, user.id),
    giftStatus(db, user.id),
    unopenedGifts(db, user.id),
  ]);
  // きせかえの画面なので、服だけを返す（花の種などの持ち物は /plaza/inventory）。
  return c.json({ owned: owned.filter((id) => wearItem(id)), today, inbox });
});

doc({
  method: 'get',
  path: '/api/v1/plaza/gift-recipients',
  summary: 'プレゼントを贈れる家族',
  tags: ['plaza'],
});
plazaRoutes.get('/plaza/gift-recipients', async (c) => {
  const user = currentUser(c);
  return c.json({ people: await giftRecipients(getDb(), user.id) });
});

doc({
  method: 'post',
  path: '/api/v1/plaza/gifts',
  summary: '1日1回のプレゼントを贈る（今日もう贈っていたら 409）',
  tags: ['plaza'],
  body: giftInputSchema,
});
plazaRoutes.post('/plaza/gifts', async (c) => {
  const user = currentUser(c);
  const input = await parseBody(c, giftInputSchema);
  const name = user.name?.trim() || user.email.split('@')[0] || '?';
  const gift = await sendGift(getDb(), { id: user.id, name }, input);
  // 相手が広場にいれば、足元に箱が落ちる。
  await publish({ kind: 'gift-sent', gift });
  // 相手の受信箱にも入れる（ひろばの外にいても、画面の上に知らせる、#31）。
  await quietly(notify(getDb(), gift.to, 'gift', { from: gift.from, giftId: gift.id }));
  await quietly(recordGift(getDb(), { from: user.id, to: gift.to }));
  return c.json({ gift }, 201);
});

doc({
  method: 'post',
  path: '/api/v1/plaza/gifts/buy',
  summary:
    'お店の品を買って家族に贈る（#26。生きている家族だけ。1日10回まで。同じ idempotencyKey では1回だけ）',
  tags: ['plaza'],
  body: giftBuySchema,
});
plazaRoutes.post('/plaza/gifts/buy', async (c) => {
  const user = currentUser(c);
  const input = await parseBody(c, giftBuySchema);
  const name = user.name?.trim() || user.email.split('@')[0] || '?';
  const result = await buyGift(
    getDb(),
    { id: user.id, name },
    {
      to: input.to,
      itemId: input.itemId,
      message: input.message,
      wrap: input.wrap,
      key: input.idempotencyKey,
    },
    dailyNow(c),
  );
  // 相手が広場にいれば、足元に箱が落ちる（いなければ、次に来たときに落ちてくる）。
  if (!result.duplicate) {
    await publish({ kind: 'gift-sent', gift: result.gift });
    const db = getDb();
    await quietly(
      notify(db, result.gift.to, 'gift', { from: result.gift.from, giftId: result.gift.id }),
    );
    await quietly(
      recordGift(db, { from: user.id, to: result.gift.to })
        .then(() => recordStats(db, user.id, [{ key: 'purchases', add: 1 }]))
        .then(() => syncCollection(db, user.id)),
    );
  }
  return c.json(result, result.duplicate ? 200 : 201);
});

doc({
  method: 'post',
  path: '/api/v1/plaza/gifts/{id}/open',
  summary: '届いたプレゼントを開ける（中身がクローゼットに入る）',
  tags: ['plaza'],
});
plazaRoutes.post('/plaza/gifts/:id/open', async (c) => {
  const user = currentUser(c);
  const id = c.req.param('id');
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw notFound(errorText.giftNotFound);
  const { item, firstTime } = await openGift(getDb(), user.id, id);
  if (firstTime) {
    await publish({ kind: 'gift-opened', id, to: user.id, item });
    await quietly(syncCollection(getDb(), user.id));
  }
  // 開けたプレゼントの知らせは、読んだことにする（#31）。
  await quietly(markGiftNoticeRead(getDb(), user.id, id));
  return c.json({ item });
});

doc({
  method: 'get',
  path: '/api/v1/plaza/decor',
  summary: '今日の広場の飾り（季節・お正月・生きている家族の誕生日）。date で別の日を見られる',
  tags: ['plaza'],
});
plazaRoutes.get('/plaza/decor', async (c) => {
  currentUser(c);
  const date = c.req.query('date');
  // 開発用の切り替え：date=YYYY-MM-DD（と THH）で、その日の飾りを見る。
  const at = date ? parseDecorDate(date) : new Date();
  if (!at) throw badRequest(errorText.decorDate);
  // now：効き目の残り時間を、画面の時計のずれ（と開発用の日付）に左右されずに出すため。
  return c.json({ decor: await plazaDecor(getDb(), at, c.get('locale')), now: at.toISOString() });
});

doc({
  method: 'get',
  path: '/api/v1/plaza/economy',
  summary: 'いまの報酬・1日の上限・値段の倍率（オーナーが変えられる、#30）',
  tags: ['plaza'],
});
plazaRoutes.get('/plaza/economy', async (c) => {
  currentUser(c);
  return c.json({ config: await economyConfig(getDb()) });
});

doc({
  method: 'get',
  path: '/api/v1/plaza/wallet',
  summary: 'コインの残高・今日ゲームでもらった量と1日の上限・次に1日の区切りが変わる時刻',
  tags: ['plaza'],
});
plazaRoutes.get('/plaza/wallet', async (c) => {
  const user = currentUser(c);
  return c.json(await walletSummary(getDb(), user.id));
});

const historyQuery = z.object({
  cursor: uuidSchema.optional(),
  limit: z.coerce.number().int().min(1).max(100).default(30),
});

doc({
  method: 'get',
  path: '/api/v1/plaza/wallet/history',
  summary: 'コインの記録（新しい順）。cursor に前のページの next を渡すと続きを読む',
  tags: ['plaza'],
  query: historyQuery,
});
plazaRoutes.get('/plaza/wallet/history', async (c) => {
  const user = currentUser(c);
  const query = parseQuery(c, historyQuery);
  return c.json(await coinHistory(getDb(), user.id, query));
});

/**
 * スタンプカードの「いま」。開発用に ?date=YYYY-MM-DD（と THH）でその日を試せるが、
 * 本番では使わない（好きな日のスタンプとコインを取れてしまうため）。
 */
function dailyNow(c: AppContext): Date {
  const date = c.req.query('date');
  if (!date || isProduction()) return new Date();
  const at = parseDecorDate(date);
  if (!at) throw badRequest(errorText.decorDate);
  return at;
}

doc({
  method: 'get',
  path: '/api/v1/plaza/daily',
  summary: '毎日のスタンプカード：今日押したか・カードのスタンプの数・スタンプ帳の枚数・今日の報酬',
  tags: ['plaza'],
});
plazaRoutes.get('/plaza/daily', async (c) => {
  const user = currentUser(c);
  return c.json(await dailyStatus(getDb(), user.id, dailyNow(c)));
});

doc({
  method: 'post',
  path: '/api/v1/plaza/daily/claim',
  summary: '今日のスタンプを押してコインをもらう（1日1回。2回目は duplicate: true で何もしない）',
  tags: ['plaza'],
});
plazaRoutes.post('/plaza/daily/claim', async (c) => {
  const user = currentUser(c);
  const result = await claimDaily(getDb(), user.id, dailyNow(c));
  // スタンプカードとコインの実績（#29）。
  if (!result.duplicate) await quietly(syncCollection(getDb(), user.id, dailyNow(c)));
  return c.json(result);
});

doc({
  method: 'get',
  path: '/api/v1/plaza/inventory',
  summary: '持ち物（数・期限つき）と、身につけている物・使う物の組み合わせ（#24）',
  tags: ['plaza'],
});
plazaRoutes.get('/plaza/inventory', async (c) => {
  const user = currentUser(c);
  const db = getDb();
  const [items, current] = await Promise.all([inventory(db, user.id), loadout(db, user.id)]);
  return c.json({ items, loadout: current });
});

const loadoutParams = z.object({ slot: z.enum(loadoutSlots) });
const loadoutInput = z.object({ itemId: z.string().min(1).max(64).nullable() });

doc({
  method: 'put',
  path: '/api/v1/plaza/loadout/{slot}',
  summary: 'その場所（いまはペットだけ）に持っている品を置く。null で外す',
  tags: ['plaza'],
  body: loadoutInput,
});
plazaRoutes.put('/plaza/loadout/:slot', async (c) => {
  const user = currentUser(c);
  const { slot } = parseParams(c, loadoutParams);
  const input = await parseBody(c, loadoutInput);
  return c.json({ loadout: await setLoadout(getDb(), user.id, slot, input.itemId) });
});

doc({
  method: 'get',
  path: '/api/v1/plaza/store',
  summary: 'ひろばのお店：今日の品ぞろえ（値段・期間限定の残り時間・持っているか）と今日のおすすめ',
  tags: ['plaza'],
});
plazaRoutes.get('/plaza/store', async (c) => {
  const user = currentUser(c);
  return c.json(await storeListing(getDb(), user.id, dailyNow(c)));
});

const purchaseInput = z.object({
  itemId: z.string().min(1).max(64),
  /** 袋の数（服は1）。 */
  quantity: z.int().min(1).max(MAX_PACKS).default(1),
  /** 1回の「買う」ごとの鍵（二度押しで二重に買わない）。 */
  idempotencyKey: z.string().min(8).max(64),
});

doc({
  method: 'post',
  path: '/api/v1/plaza/store/purchase',
  summary: 'お店で買う（コインを使って品物を入れる。同じ idempotencyKey では1回だけ）',
  tags: ['plaza'],
  body: purchaseInput,
});
plazaRoutes.post('/plaza/store/purchase', async (c) => {
  const user = currentUser(c);
  const input = await parseBody(c, purchaseInput);
  const result = await purchase(
    getDb(),
    user.id,
    { itemId: input.itemId, quantity: input.quantity, key: input.idempotencyKey },
    dailyNow(c),
  );
  if (!result.duplicate) {
    const db = getDb();
    await quietly(
      recordStats(db, user.id, [{ key: 'purchases', add: 1 }]).then(() =>
        syncCollection(db, user.id),
      ),
    );
  }
  return c.json(result);
});

doc({
  method: 'get',
  path: '/api/v1/plaza/notices',
  summary: '受信箱（#31）：残しておく知らせ（プレゼント・実績など）の新しい順と、読んでいない数',
  tags: ['plaza'],
});
plazaRoutes.get('/plaza/notices', async (c) => {
  const user = currentUser(c);
  return c.json(await listNotices(getDb(), user.id));
});

const readInput = z.object({
  ids: z.array(z.string().uuid()).max(100).optional(),
  all: z.boolean().optional(),
});

doc({
  method: 'post',
  path: '/api/v1/plaza/notices/read',
  summary: '知らせを読んだことにする（ids、または all）。読んでいない数を返す（#31）',
  tags: ['plaza'],
  body: readInput,
});
plazaRoutes.post('/plaza/notices/read', async (c) => {
  const user = currentUser(c);
  const input = await parseBody(c, readInput);
  return c.json(await markRead(getDb(), user.id, input));
});

doc({
  method: 'get',
  path: '/api/v1/plaza/achievements',
  summary:
    'ひろばの実績（#29）：数える物のいまの値・とった段階・名札の飾り・家族の人数（「全員」の目標）',
  tags: ['plaza'],
});
plazaRoutes.get('/plaza/achievements', async (c) => {
  const user = currentUser(c);
  return c.json(await achievementStatus(getDb(), user.id));
});

doc({
  method: 'get',
  path: '/api/v1/plaza/matches/versus/{userId}',
  summary: '自分とその人の、これまでの成績（◯勝◯敗◯分、#41）',
  tags: ['plaza'],
});
plazaRoutes.get('/plaza/matches/versus/:userId', async (c) => {
  const user = currentUser(c);
  const { userId } = parseParams(c, z.object({ userId: z.string().min(1).max(64) }));
  return c.json(await versusRecord(getDb(), user.id, userId));
});

doc({
  method: 'get',
  path: '/api/v1/plaza/pets',
  summary: '持っているペットと名前、連れて歩いているペット（#44）',
  tags: ['plaza'],
});
plazaRoutes.get('/plaza/pets', async (c) => {
  const user = currentUser(c);
  return c.json(await listPets(getDb(), user.id));
});

const petNameInput = z.object({ name: z.string().max(100) });

doc({
  method: 'put',
  path: '/api/v1/plaza/pets/{itemId}/name',
  summary: 'ペットに名前を付ける（空なら消す、10字まで、#44）',
  tags: ['plaza'],
  body: petNameInput,
});
plazaRoutes.put('/plaza/pets/:itemId/name', async (c) => {
  const user = currentUser(c);
  const { itemId } = parseParams(c, z.object({ itemId: z.string().min(1).max(64) }));
  const { name } = await parseBody(c, petNameInput);
  return c.json(await namePet(getDb(), user.id, itemId, name));
});

doc({
  method: 'get',
  path: '/api/v1/plaza/omikuji',
  summary: '今日のおみくじ（まだなら null）と、1回の値段（#43）',
  tags: ['plaza'],
});
plazaRoutes.get('/plaza/omikuji', async (c) => {
  const user = currentUser(c);
  const [today, price] = await Promise.all([
    todaysFortune(getDb(), user.id),
    omikujiPrice(getDb()),
  ]);
  return c.json({ today, price });
});

doc({
  method: 'post',
  path: '/api/v1/plaza/omikuji',
  summary: '噴水にコインを投げる。今日の1回目なら、おみくじを引く（#43）',
  tags: ['plaza'],
});
plazaRoutes.post('/plaza/omikuji', async (c) => {
  const user = currentUser(c);
  return c.json(await throwCoin(getDb(), user.id), 201);
});

doc({
  method: 'get',
  path: '/api/v1/plaza/tournaments',
  summary: '掲示板のトーナメント（募集中・開催決定・開催中と、最近終わったもの、#42）',
  tags: ['plaza'],
});
plazaRoutes.get('/plaza/tournaments', async (c) => {
  currentUser(c);
  return c.json({ tournaments: await listTournaments(getDb()) });
});

doc({
  method: 'post',
  path: '/api/v1/plaza/tournaments',
  summary: '「トーナメントをやろう」と貼り出す（1人1つまで、#42）',
  tags: ['plaza'],
  body: tournamentInputSchema,
});
plazaRoutes.post('/plaza/tournaments', async (c) => {
  const user = currentUser(c);
  const input = await parseBody(c, tournamentInputSchema);
  return c.json(await createTournament(getDb(), user.id, input), 201);
});

const tournamentParams = z.object({ id: uuidSchema });

doc({
  method: 'post',
  path: '/api/v1/plaza/tournaments/{id}/entry',
  summary: '「参加したい」（票）。人数がそろったら開催が決まり、全員にメールが届く（#42）',
  tags: ['plaza'],
  body: tournamentEntrySchema,
});
plazaRoutes.post('/plaza/tournaments/:id/entry', async (c) => {
  const user = currentUser(c);
  const { id } = parseParams(c, tournamentParams);
  const { available } = await parseBody(c, tournamentEntrySchema);
  return c.json(await joinTournament(getDb(), user.id, id, available));
});

doc({
  method: 'delete',
  path: '/api/v1/plaza/tournaments/{id}/entry',
  summary: '参加をやめる（募集中だけ、#42）',
  tags: ['plaza'],
});
plazaRoutes.delete('/plaza/tournaments/:id/entry', async (c) => {
  const user = currentUser(c);
  const { id } = parseParams(c, tournamentParams);
  return c.json(await leaveTournament(getDb(), user.id, id));
});

doc({
  method: 'post',
  path: '/api/v1/plaza/tournaments/{id}/cancel',
  summary: '取り消す（募集中なら貼った人、始まってからはオーナー、#42）',
  tags: ['plaza'],
});
plazaRoutes.post('/plaza/tournaments/:id/cancel', async (c) => {
  const user = currentUser(c);
  const { id } = parseParams(c, tournamentParams);
  return c.json(await cancelTournament(getDb(), user, id));
});

doc({
  method: 'patch',
  path: '/api/v1/plaza/tournaments/{id}',
  summary: '日時を変える（オーナー。始まる前だけ、#42）',
  tags: ['plaza'],
  body: tournamentRescheduleSchema,
});
plazaRoutes.patch('/plaza/tournaments/:id', async (c) => {
  const user = currentUser(c);
  const { id } = parseParams(c, tournamentParams);
  const { startsAt } = await parseBody(c, tournamentRescheduleSchema);
  return c.json(await rescheduleTournament(getDb(), user, id, new Date(startsAt)));
});

const profileInput = z.object({
  /** 名札の横に飾る実績の id（3つまで）。 */
  badges: z.array(z.string().min(1).max(64)).max(10),
  /** 称号（`実績のid:段階`）。null で外す。 */
  title: z.string().min(1).max(80).nullable(),
});

doc({
  method: 'put',
  path: '/api/v1/plaza/profile',
  summary: '名札の飾り（#29）：飾る実績（3つまで）と称号。とった実績の中からだけ選べる',
  tags: ['plaza'],
  body: profileInput,
});
plazaRoutes.put('/plaza/profile', async (c) => {
  const user = currentUser(c);
  const input = await parseBody(c, profileInput);
  return c.json(await saveProfile(getDb(), user.id, input));
});

doc({
  method: 'get',
  path: '/api/v1/plaza/effects',
  summary: 'ひろば全体の効き目：いまかかっているものと、順番待ち（#28）',
  tags: ['plaza'],
});
plazaRoutes.get('/plaza/effects', async (c) => {
  currentUser(c);
  const now = dailyNow(c);
  const upcoming = await upcomingEffects(getDb(), now);
  const active = upcoming.find((effect) => Date.parse(effect.startsAt) <= now.getTime()) ?? null;
  return c.json({ active, queue: upcoming.filter((effect) => effect !== active) });
});

const useInput = z.object({
  itemId: z.string().min(1).max(64),
  /** 景色・お天気（花火では使わない）。 */
  variant: z.string().max(40).nullish(),
});

doc({
  method: 'post',
  path: '/api/v1/plaza/effects',
  summary: '特別な品を使う（景色チケット・お天気玉は順番にかかり、花火はその場で打ち上げる、#28）',
  tags: ['plaza'],
  body: useInput,
});
plazaRoutes.post('/plaza/effects', async (c) => {
  const user = currentUser(c);
  const input = await parseBody(c, useInput);
  const name = user.name?.trim() || user.email.split('@')[0] || '?';
  const result = await applySpecial(getDb(), { id: user.id, name }, input, dailyNow(c));
  // ひろばにいる全員の画面へ（景色・お天気は飾りを読み直し、花火はその場で上がる）。
  await publish(result.kind === 'fireworks' ? { kind: 'fireworks', by: name } : { kind: 'world' });
  return c.json(result, 201);
});

doc({
  method: 'delete',
  path: '/api/v1/plaza/effects/{id}',
  summary: 'ひろば全体の効き目を取り消す（オーナー。あとに並んでいたものが繰り上がる）',
  tags: ['plaza'],
});
plazaRoutes.delete('/plaza/effects/:id', requireRole('owner'), async (c) => {
  const user = currentUser(c);
  const { id } = parseParams(c, z.object({ id: uuidSchema }));
  await cancelEffect(getDb(), user, id, dailyNow(c));
  await publish({ kind: 'world' });
  return c.json({ ok: true });
});

doc({
  method: 'get',
  path: '/api/v1/plaza/deep-line',
  summary: 'ディープライン（#61）の自分の設定（道具を全部持つか。デモ用）',
  tags: ['plaza'],
});
plazaRoutes.get('/plaza/deep-line', async (c) => {
  const user = currentUser(c);
  return c.json(await deepLineSettings(getDb(), user.id));
});

doc({
  method: 'get',
  path: '/api/v1/plaza/garden',
  summary:
    'みんなの花壇（#45）：生きている家族1人ずつの花壇・育ち方・今日の水やり・まける種。開発用に date で別の日を見られる',
  tags: ['plaza'],
});
plazaRoutes.get('/plaza/garden', async (c) => {
  const user = currentUser(c);
  return c.json(await gardenView(getDb(), user.id, dailyNow(c), c.get('locale')));
});

const bedParams = z.object({ personId: uuidSchema });

doc({
  method: 'post',
  path: '/api/v1/plaza/garden/{personId}/water',
  summary:
    '花壇に水をやる（1つの花壇に1人1日1回。持ち主に知らせ、咲いたら持ち主と植えた人に知らせる、#45）',
  tags: ['plaza'],
});
plazaRoutes.post('/plaza/garden/:personId/water', async (c) => {
  const user = currentUser(c);
  const { personId } = parseParams(c, bedParams);
  const name = user.name?.trim() || user.email.split('@')[0] || '?';
  return c.json(
    await waterBed(getDb(), { id: user.id, name }, personId, dailyNow(c), c.get('locale')),
  );
});

const plantInput = z.object({
  flower: z.string().min(1).max(32),
  /** 自分がかけ合わせた種をまく。 */
  hybrid: z.boolean().optional(),
});

doc({
  method: 'post',
  path: '/api/v1/plaza/garden/{personId}/plant',
  summary:
    '種をまく（空いている花壇にはだれでも。植えかえは持ち主と植えた人だけ。お店の種は1つ使う、#45）',
  tags: ['plaza'],
  body: plantInput,
});
plazaRoutes.post('/plaza/garden/:personId/plant', async (c) => {
  const user = currentUser(c);
  const { personId } = parseParams(c, bedParams);
  const { flower, hybrid } = await parseBody(c, plantInput);
  const bed = await plantSeed(
    getDb(),
    user.id,
    personId,
    flower,
    dailyNow(c),
    c.get('locale'),
    hybrid,
  );
  return c.json({ bed });
});

doc({
  method: 'post',
  path: '/api/v1/plaza/garden/{personId}/cut',
  summary: '咲いている花を摘んで、かごに入れる（持ち主と植えた人だけ。株は残り、また咲く、#45）',
  tags: ['plaza'],
});
plazaRoutes.post('/plaza/garden/:personId/cut', async (c) => {
  const user = currentUser(c);
  const { personId } = parseParams(c, bedParams);
  return c.json(await cutBed(getDb(), user.id, personId, dailyNow(c), c.get('locale')));
});

const crossInput = z.object({ with: uuidSchema });

doc({
  method: 'post',
  path: '/api/v1/plaza/garden/{personId}/cross',
  summary: '咲いている、同じ花の色ちがいをかけ合わせて、種を1つもらう（1人1日1回、#45）',
  tags: ['plaza'],
  body: crossInput,
});
plazaRoutes.post('/plaza/garden/:personId/cross', async (c) => {
  const user = currentUser(c);
  const { personId } = parseParams(c, bedParams);
  const input = await parseBody(c, crossInput);
  return c.json(
    await crossBeds(getDb(), user.id, personId, input.with, dailyNow(c), c.get('locale')),
  );
});

const bouquetInput = z.object({
  stems: z
    .array(z.object({ flower: z.enum(flowerIds), variety: z.string().min(1).max(32) }))
    .max(BOUQUET_MAX),
  message: z.string().trim().max(BOUQUET_MESSAGE_MAX).default(''),
});

doc({
  method: 'post',
  path: '/api/v1/plaza/garden/{personId}/bouquet',
  summary: 'かごの花で花束をつくり、その人の花壇に飾る（3〜7本、1人1日3つまで。7日飾られる、#45）',
  tags: ['plaza'],
  body: bouquetInput,
});
plazaRoutes.post('/plaza/garden/:personId/bouquet', async (c) => {
  const user = currentUser(c);
  const { personId } = parseParams(c, bedParams);
  const input = await parseBody(c, bouquetInput);
  const name = user.name?.trim() || user.email.split('@')[0] || '?';
  const bed = await giveBouquet(
    getDb(),
    { id: user.id, name },
    personId,
    input,
    dailyNow(c),
    c.get('locale'),
  );
  return c.json({ bed });
});

doc({
  method: 'post',
  path: '/api/v1/plaza/garden/visitors/{id}',
  summary: 'いま庭に来ている生き物に会ったことを、家族の花図鑑に書く（#45）',
  tags: ['plaza'],
});
plazaRoutes.post('/plaza/garden/visitors/:id', async (c) => {
  const user = currentUser(c);
  const { id } = parseParams(c, z.object({ id: z.string().min(1).max(32) }));
  return c.json(await meetVisitor(getDb(), user.id, id, dailyNow(c), c.get('locale')));
});

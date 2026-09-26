import { parseDecorDate } from '@family-tree/plaza';
import { avatarInputSchema, giftInputSchema } from '@family-tree/plaza/server';
import { uuidSchema } from '@family-tree/shared';
import { Hono } from 'hono';
import { z } from 'zod';
import { getDb } from '../db/index.js';
import { isProduction } from '../env.js';
import { badRequest, notFound } from '../errors.js';
import { parseBody, parseQuery } from '../http.js';
import { errorText } from '../i18n/errors.js';
import type { AppContext, AppVariables } from '../middleware/context.js';
import { currentUser } from '../middleware/context.js';
import { doc } from '../openapi.js';
import { coinHistory, walletSummary } from '../services/coins.js';
import { claimDaily, dailyStatus } from '../services/daily.js';
import { plazaDecor } from '../services/decor.js';
import { loadAvatar, saveAvatar } from '../services/plaza.js';
import { publish } from '../services/plaza-events.js';
import {
  giftRecipients,
  giftStatus,
  openGift,
  ownedItems,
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
  return c.json({ owned, today, inbox });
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
  return c.json({ gift }, 201);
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
  if (firstTime) await publish({ kind: 'gift-opened', id, to: user.id, item });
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
  return c.json({ decor: await plazaDecor(getDb(), at, c.get('locale')) });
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
  return c.json(await claimDaily(getDb(), user.id, dailyNow(c)));
});

import { avatarInputSchema } from '@family-tree/plaza/server';
import { Hono } from 'hono';
import { getDb } from '../db/index.js';
import { parseBody } from '../http.js';
import type { AppVariables } from '../middleware/context.js';
import { currentUser } from '../middleware/context.js';
import { doc } from '../openapi.js';
import { loadAvatar, saveAvatar } from '../services/plaza.js';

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

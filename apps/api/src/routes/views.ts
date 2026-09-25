import { Hono } from 'hono';
import { getDb } from '../db/index.js';
import type { AppVariables } from '../middleware/context.js';
import { currentLocale, currentUser } from '../middleware/context.js';
import { doc } from '../openapi.js';
import { buildPlaceMap } from '../services/places.js';
import { buildTimeline, timelineRange } from '../services/timeline.js';

/** 年表と地図（要件 6章の「表示」）。どちらも別ページから使う。 */
export const viewRoutes = new Hono<{ Variables: AppVariables }>();

doc({
  method: 'get',
  path: '/api/v1/timeline',
  summary: '一族の出来事を年順に返す',
  tags: ['tree'],
});
viewRoutes.get('/timeline', async (c) => {
  currentUser(c);
  const db = getDb();
  const [events, range] = await Promise.all([
    buildTimeline(db, currentLocale(c)),
    timelineRange(db),
  ]);
  return c.json({ events, range });
});

doc({
  method: 'get',
  path: '/api/v1/places/map',
  summary: '地図に出す場所（出身地と墓地）',
  tags: ['tree'],
});
viewRoutes.get('/places/map', async (c) => {
  currentUser(c);
  return c.json({ places: await buildPlaceMap(getDb(), currentLocale(c)) });
});

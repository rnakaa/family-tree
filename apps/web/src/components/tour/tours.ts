import type { SessionUser } from '@family-tree/shared';
import { roleAtLeast } from '@family-tree/shared/pure';
import * as m from '@/paraglide/messages.js';

/** 案内の中で使う、その人の事情（役割や、家系図につながっているか）。 */
export interface TourContext {
  me: SessionUser;
  /** 人物を書き足せる（編集者以上）。見るだけの人には、書く手順を出さない。 */
  canEdit: boolean;
}

/**
 * 1つの手順の進み方。
 * - next：「次へ」で進む
 * - click：指した場所を押すと進む（「ここを押してみましょう」）
 * - route：その画面へ移ったら進む（「◯◯へ行きましょう」）
 */
export type Advance = 'next' | 'click' | 'route';

export interface TourStep {
  id: string;
  /** この画面で見せる。違う画面にいれば、先にそこへ移る。 */
  path?: '/start' | '/' | '/timeline' | '/map' | '/plaza' | '/settings';
  /** 指す場所（CSS セレクター）。なければ画面の真ん中に出す。 */
  target?: (context: TourContext) => string | null;
  title: () => string;
  body: (context: TourContext) => string;
  advance: Advance;
  /** advance が route のとき、どの画面に着いたら進むか。 */
  to?: string;
  /** この人には見せない手順。 */
  skip?: (context: TourContext) => boolean;
  /** 開いている人物のページを閉じてから指す（スマホでは、人物のページが下のナビを隠すため）。 */
  closePerson?: boolean;
  /** まわりを暗くしない（地図のように、後ろの動きも見てほしい画面）。 */
  clear?: boolean;
}

export interface Tour {
  id: string;
  /** 中身を大きく変えたら上げる（新しくなったところから、もう一度案内できる）。 */
  version: number;
  steps: TourStep[];
  /** ひとりでに始める画面（なければ、どの画面でも）。 */
  startsOn?: (path: string) => boolean;
  /** 設定から「もう一度見る」を押したときに移る画面。 */
  home?: '/start' | '/plaza';
  /**
   * 始めてよいか（画面がそろい、ほかの案内カードが出ていないか）。
   * だめなら、少し待ってからもう一度たずねる。
   */
  ready?: () => boolean;
}

export function tourContext(me: SessionUser): TourContext {
  return { me, canEdit: roleAtLeast(me.role, 'editor') };
}

/** ナビの行き先。PCは上、スマホは下にあるので、見えている方を指す。 */
const nav = (name: string) => () => `[data-tour="nav-${name}"]`;

/**
 * 初めてログインした人への案内（rnakaa/family-tree#18）。
 * 「ここへ行きましょう」「次はここを押しましょう」と、2つの扉 → 家系図 → 人物 → 年表 → 地図 → ゲームへの移り方 → 設定の順にめぐる。
 */
export const welcomeTour: Tour = {
  id: 'welcome',
  // 2：家系図とゲームの2つに分かれた画面に合わせた。
  version: 2,
  // ゲームの部屋やアバター作りの最中には始めない（遊んでいるところから引き離さない）。
  startsOn: (path) => !/^\/plaza\/.+/.test(path),
  home: '/start',
  steps: [
    {
      id: 'welcome',
      path: '/start',
      title: m.tour_welcome_title,
      body: () => m.tour_welcome_body(),
      advance: 'next',
    },
    {
      id: 'doors',
      path: '/start',
      target: () => '[data-tour="start-family"]',
      title: m.tour_doors_title,
      body: () => m.tour_doors_body(),
      advance: 'route',
      to: '/',
    },
    {
      id: 'me',
      path: '/',
      target: () => '[data-tour="tree-me"]',
      skip: ({ me }) => !me.personId,
      title: m.tour_me_title,
      body: () => m.tour_me_body(),
      advance: 'click',
    },
    {
      id: 'find-me',
      path: '/',
      target: () => '[data-tour="search"]',
      skip: ({ me }) => !!me.personId,
      title: m.tour_find_me_title,
      body: () => m.tour_find_me_body(),
      advance: 'next',
    },
    {
      // 家系図につながっている人は、「自分」を押したときに自分のページが開くので、この手順はいらない。
      id: 'person',
      path: '/',
      target: () => '[data-person-id]:not([data-ghost="true"])',
      skip: ({ me }) => !!me.personId,
      title: m.tour_person_title,
      body: () => m.tour_person_body(),
      advance: 'click',
    },
    {
      id: 'panel',
      target: () => '[data-tour="person-tabs"]',
      title: m.tour_panel_title,
      body: ({ canEdit }) => (canEdit ? m.tour_panel_body_edit() : m.tour_panel_body_view()),
      advance: 'next',
    },
    {
      id: 'go-timeline',
      target: nav('timeline'),
      closePerson: true,
      title: m.tour_go_timeline_title,
      body: () => m.tour_go_timeline_body(),
      advance: 'route',
      to: '/timeline',
    },
    {
      id: 'timeline',
      path: '/timeline',
      target: () => '[data-tour="timeline-era"]',
      title: m.tour_timeline_title,
      // 「自分の家系」で絞れるのは、家系図の中の自分とつながっている人だけ。
      body: ({ me }) => (me.personId ? m.tour_timeline_body() : m.tour_timeline_body_unlinked()),
      advance: 'next',
    },
    {
      id: 'go-map',
      target: nav('map'),
      closePerson: true,
      title: m.tour_go_map_title,
      body: () => m.tour_go_map_body(),
      advance: 'route',
      to: '/map',
    },
    {
      id: 'map',
      path: '/map',
      target: () => '[data-tour="map-panel"]',
      title: m.tour_map_title,
      body: () => m.tour_map_body(),
      advance: 'next',
      clear: true,
    },
    {
      // ひろばの中は3Dの画面や、アバター作りへの誘いと重なるので、移るボタンだけを指す。
      // ひろばの遊び方は、中に入ったときに別の案内（plaza）でする。
      id: 'switch',
      target: nav('switch'),
      closePerson: true,
      title: m.tour_switch_title,
      body: () => m.tour_switch_body(),
      advance: 'next',
    },
    {
      id: 'settings',
      target: nav('settings'),
      closePerson: true,
      title: m.tour_settings_title,
      body: () => m.tour_settings_body(),
      advance: 'next',
    },
    {
      id: 'done',
      title: m.tour_done_title,
      body: () => m.tour_done_body(),
      advance: 'next',
    },
  ],
};

/** スマホやタブレット（指で操作する端末）か。歩き方の説明が変わる。 */
function touchDevice(): boolean {
  return window.matchMedia('(pointer: coarse)').matches;
}

/**
 * 初めてひろばに来た人への遊び方ガイド（rnakaa/family-tree#19）。
 * 3Dの中の物は指さず、画面の上のボタンを順に指す。入口へは「行き先」から歩いていける。
 */
export const plazaTour: Tour = {
  id: 'plaza',
  version: 1,
  startsOn: (path) => path === '/plaza',
  home: '/plaza',
  // 広場につながり、アバターがあるかどうかも分かって（「はじめまして」の誘いが出るかが決まって）、
  // その誘いや届いたプレゼントの知らせなど、ほかのカードが出ていないとき。
  ready: () =>
    !!document.querySelector('[data-plaza-status="open"]:not([data-avatar="loading"])') &&
    !!document.querySelector('[data-tour="plaza-emotes"]') &&
    !document.querySelector('[data-tour-block]'),
  steps: [
    {
      id: 'welcome',
      title: m.tour_plaza_welcome_title,
      body: () => m.tour_plaza_welcome_body(),
      advance: 'next',
    },
    {
      id: 'move',
      target: () => (touchDevice() ? '[data-tour="plaza-joystick"]' : null),
      title: m.tour_plaza_move_title,
      body: () => (touchDevice() ? m.tour_plaza_move_touch() : m.tour_plaza_move_keys()),
      advance: 'next',
    },
    {
      id: 'emotes',
      target: () => '[data-tour="plaza-emotes"]',
      title: m.tour_plaza_emotes_title,
      body: () => m.tour_plaza_emotes_body(),
      advance: 'next',
    },
    {
      id: 'bubble',
      target: () => '[data-tour="plaza-bubble"]',
      title: m.tour_plaza_bubble_title,
      body: () => m.tour_plaza_bubble_body(),
      advance: 'next',
    },
    {
      id: 'places',
      target: () => '[data-tour="plaza-places"]',
      title: m.tour_plaza_places_title,
      body: () => m.tour_plaza_places_body(),
      advance: 'click',
    },
    {
      id: 'portals',
      target: () => '[data-tour="plaza-places-list"]',
      title: m.tour_plaza_portals_title,
      body: () => m.tour_plaza_portals_body(),
      advance: 'next',
    },
    {
      id: 'gift',
      target: () => '[data-tour="plaza-gift"]',
      title: m.tour_plaza_gift_title,
      body: () => m.tour_plaza_gift_body(),
      advance: 'next',
    },
    {
      id: 'avatar',
      target: () => '[data-tour="plaza-avatar"]',
      title: m.tour_plaza_avatar_title,
      body: () => m.tour_plaza_avatar_body(),
      advance: 'next',
    },
    {
      id: 'people',
      target: () => '[data-tour="plaza-people"]',
      title: m.tour_plaza_people_title,
      body: () => m.tour_plaza_people_body(),
      advance: 'next',
    },
    {
      id: 'done',
      title: m.tour_plaza_done_title,
      body: () => m.tour_plaza_done_body(),
      advance: 'next',
    },
  ],
};

export const tours: Record<string, Tour> = {
  [welcomeTour.id]: welcomeTour,
  [plazaTour.id]: plazaTour,
};

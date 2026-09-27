import { catalogItem, isTackle, tackleKinds } from '../../catalog/index.js';
import { freeBait, starterGear, type Tackle } from './pond.js';

/**
 * 釣り道具とエサ（rnakaa/family-tree#35）。選んだ品物（竿・糸・おもり・リール・エサ）から、
 * 釣りに使う数字を作る。持っているかどうかは、呼ぶ側（サーバー）が確かめてから渡す。
 */

/** 選んだ品物の id（場所ごとに1つ。なければ最初の道具・ただのミミズ）。 */
export interface TackleChoice {
  rod?: string;
  line?: string;
  sinker?: string;
  reel?: string;
  bait?: string;
}

export function tackleFrom(choice: TackleChoice): Tackle {
  let gear = { ...starterGear };
  for (const kind of tackleKinds) {
    const id = choice[kind];
    const item = id ? catalogItem(id) : undefined;
    if (item && isTackle(item) && item.kind === kind) gear = { ...gear, ...item.tackle.stats };
  }
  const bait = choice.bait ? catalogItem(choice.bait) : undefined;
  if (bait?.kind !== 'bait') return { gear, ...freeBait };
  return {
    gear,
    bait: bait.bait.type,
    lure: bait.bait.lure,
    ...(bait.bait.season ? { season: bait.bait.season } : {}),
  };
}

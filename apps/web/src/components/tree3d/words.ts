/**
 * 立体の家系図の文言（試作）。本体に入れるときは messages/*.json へ移す。
 * いまは別の仕事が messages を変えているのと、1つの HTML にまとめるため、ここに持つ。
 */
import type { Locale } from '@family-tree/shared/pure';

const ja = {
  whole: '全体を見る',
  me: '自分へ',
  replay: 'もう一度',
  skip: '飛ばす',
  close: '閉じる',
  hintMouse: 'ドラッグで回す　ホイールで近づく　人を押すと寄る',
  hintTouch: '1本指で回す　2本指で近づく・動かす　人を押すと寄る',
  parents: '親',
  spouses: '配偶者',
  children: '子',
  unknownParents: '親は分かっていません',
  noName: '名前未設定',
  born: '生まれ',
  you: '自分',
  region: '立体の家系図',
  noGl: 'この端末では、立体の家系図を表示できません。',
  toFlat: '平面の家系図を見る',
  relation: { adopted: '養子', step: '継子', foster: '里子' } as Record<string, string>,
  parent: { adopted: '養親', step: '継親', foster: '里親' } as Record<string, string>,
  union: { partnership: '事実婚' } as Record<string, string>,
  end: { divorce: '離婚', bereavement: '死別', separation: '別居' } as Record<string, string>,
};
export type Words = typeof ja;

const en: Words = {
  whole: 'See everyone',
  me: 'Go to me',
  replay: 'Play again',
  skip: 'Skip',
  close: 'Close',
  hintMouse: 'Drag to turn · Scroll to come closer · Click a person to visit',
  hintTouch: 'One finger to turn · Two fingers to zoom and move · Tap a person to visit',
  parents: 'Parents',
  spouses: 'Spouse',
  children: 'Children',
  unknownParents: 'Parents not known',
  noName: 'No name yet',
  born: 'born',
  you: 'You',
  region: 'Family tree in 3D',
  noGl: 'This device can’t show the 3D family tree.',
  toFlat: 'Open the flat family tree',
  relation: { adopted: 'adopted', step: 'stepchild', foster: 'foster child' },
  parent: { adopted: 'adoptive parent', step: 'step-parent', foster: 'foster parent' },
  union: { partnership: 'partnership' },
  end: { divorce: 'divorced', bereavement: 'widowed', separation: 'separated' },
};

const ru: Words = {
  whole: 'Всё древо',
  me: 'Ко мне',
  replay: 'Ещё раз',
  skip: 'Пропустить',
  close: 'Закрыть',
  hintMouse: 'Тяните, чтобы повернуть · Колёсико — ближе · Нажмите на человека',
  hintTouch: 'Один палец — повернуть · Два — приблизить и сдвинуть · Нажмите на человека',
  parents: 'Родители',
  spouses: 'Супруги',
  children: 'Дети',
  unknownParents: 'Родители неизвестны',
  noName: 'Без имени',
  born: 'р.',
  you: 'Вы',
  region: 'Объёмное семейное древо',
  noGl: 'Это устройство не может показать объёмное древо.',
  toFlat: 'Открыть обычное древо',
  relation: { adopted: 'усыновлён(а)', step: 'пасынок/падчерица', foster: 'под опекой' },
  parent: { adopted: 'приёмный родитель', step: 'отчим/мачеха', foster: 'опекун' },
  union: { partnership: 'партнёрство' },
  end: { divorce: 'развод', bereavement: 'вдовство', separation: 'раздельно' },
};

export const wordsFor = (locale: Locale): Words =>
  locale === 'ja' ? ja : locale === 'ru' ? ru : en;

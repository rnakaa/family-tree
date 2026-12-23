import { plazaTour, welcomeTour } from './tours';

/**
 * 初めてログインした人の流れ。案内ツアー → アバター作り・ひろばの案内 → 「ライトモードに切り替えますか？」。
 * 最後の質問に答えるまで、灯りの夜で通す。どこまで進んだかは、案内ツアーと同じところ
 * （サーバー）に first-theme という名前で覚えるので、別の端末で開いても続きになる。
 */
export const FIRST_THEME = 'first-theme';

interface Progress {
  version: number;
  step: string | null;
  completedAt: string | null;
  dismissedAt: string | null;
}
export type Progresses = Record<string, Progress | undefined>;

const over = (record: Progress | undefined, version: number) =>
  !!record && record.version >= version && !!(record.completedAt || record.dismissedAt);

/** まだ最初の流れの中か。前からいる人（案内を終えている人）は入らない。 */
export function inFirstNight(tours: Progresses): boolean {
  const record = tours[FIRST_THEME];
  return record ? !over(record, 1) : !over(tours.welcome, welcomeTour.version);
}

/**
 * 案内ツアーのあとに出すもの。
 * plaza はアバター作りへの誘い、theme は最後の質問、null はまだ何も出さない。
 */
export function nextQuestion(
  tours: Progresses,
  path: string,
  later: string[],
): 'plaza' | 'theme' | null {
  if (!tours[FIRST_THEME] || !inFirstNight(tours)) return null;
  if (!over(tours.welcome, welcomeTour.version)) return null;
  const plazaOver = over(tours.plaza, plazaTour.version) || later.includes(plazaTour.id);
  if (plazaOver) return /^\/plaza\/.+/.test(path) ? null : 'theme';
  // ひろばにいるあいだは、ひろばの案内が終わるのを待つ。
  if (path.startsWith('/plaza')) return null;
  // 「案内をやめる」を選んだ人は、これ以上引き止めない。
  const declined = !!tours.welcome?.dismissedAt || tours[FIRST_THEME]?.step === 'asked';
  return declined ? 'theme' : 'plaza';
}

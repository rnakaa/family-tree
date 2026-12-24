import { getDisplaySettings } from './display-settings';

/** 最初の演出を、この端末で見終えた印。 */
const KEY = 'family-tree.opening-seen';

/**
 * 初めて来た端末か（最初の演出を見せるか）。
 * 「明るい」を自分で選んだことがある端末は、初めてではないので出さない。
 */
export function firstVisit(): boolean {
  try {
    return localStorage.getItem(KEY) === null && getDisplaySettings().theme !== 'light';
  } catch {
    // 覚えられない端末で、開くたびに待たせない。
    return false;
  }
}

export function rememberVisit(): void {
  try {
    localStorage.setItem(KEY, '1');
  } catch {
    // 覚えられなくても、先へは進める。
  }
}

/** 次に開いたときに、もう一度最初から見せる（新しい人が招待で来たとき）。 */
export function forgetVisit(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {
    // 消せなくても困らない。
  }
}

/**
 * アプリの2つの側。家系図（家系図・年表・地図・人物）と、ゲーム（ひろば・部屋・花壇・釣り・実績）。
 * 端末ごとに、最後に使っていた側を覚える。設定など、どちらでもない画面では変えない。
 */
export type Side = 'family' | 'games';

const SIDE_KEY = 'family-tree.side';
/** ログインしたあと、まだどちらも選んでいない印。 */
const CHOOSE_KEY = 'family-tree.choose';

const FAMILY = ['/', '/timeline', '/map', '/people'];

/** その画面が、どちらの側か。どちらでもなければ null。 */
export function sideOf(path: string): Side | null {
  if (path === '/plaza' || path.startsWith('/plaza/')) return 'games';
  return FAMILY.includes(path.length > 1 ? path.replace(/\/$/, '') : path) ? 'family' : null;
}

export function lastSide(): Side | null {
  try {
    const value = localStorage.getItem(SIDE_KEY);
    return value === 'family' || value === 'games' ? value : null;
  } catch {
    return null;
  }
}

export function rememberSide(side: Side): void {
  try {
    localStorage.setItem(SIDE_KEY, side);
    localStorage.removeItem(CHOOSE_KEY);
  } catch {
    // 覚えられなくても、画面は開ける。
  }
}

/** ログインした。次に / を開いても、選ぶ画面から始める。 */
export function askSide(): void {
  try {
    localStorage.setItem(CHOOSE_KEY, '1');
  } catch {
    // 覚えられなくても、いまは選ぶ画面へ進む。
  }
}

/**
 * アプリを開き直したとき（/ を直に開いたとき）に、行く画面。
 * 前に使っていた側へ直接入り、まだ選んでいなければ選ぶ画面へ。null なら、そのまま家系図。
 */
export function resumeAt(): '/start' | '/plaza' | null {
  let undecided = true;
  try {
    undecided = localStorage.getItem(CHOOSE_KEY) !== null;
  } catch {
    // 覚えられない端末では、毎回選んでもらう。
  }
  const side = lastSide();
  if (undecided || !side) return '/start';
  return side === 'games' ? '/plaza' : null;
}

/**
 * ログインのあとに戻る先。開こうとしていた画面がはっきりしているときだけ、そこへ戻す
 * （メールの案内や、人物へのリンクから来た人が迷子にならないように）。よそのサイトへは飛ばさない。
 */
export function returnTarget(value: unknown): string | undefined {
  if (typeof value !== 'string' || !/^\/(?![/\\])/.test(value)) return undefined;
  const { origin, pathname, search, hash } = new URL(value, 'https://here.invalid');
  if (origin !== 'https://here.invalid') return undefined;
  if (/^\/(login|start|invite|reset-password)(\/|$)/.test(pathname)) return undefined;
  const target = pathname + search + hash;
  return target === '/' ? undefined : target;
}

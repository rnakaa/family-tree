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

/** 覚えられない端末でも、開いているあいだは迷わせないための控え。 */
let current: Side | null = null;

export function lastSide(): Side | null {
  if (current) return current;
  try {
    const value = localStorage.getItem(SIDE_KEY);
    return value === 'family' || value === 'games' ? value : null;
  } catch {
    return null;
  }
}

export function rememberSide(side: Side): void {
  current = side;
  try {
    localStorage.setItem(SIDE_KEY, side);
    localStorage.removeItem(CHOOSE_KEY);
  } catch {
    // 覚えられなくても、画面は開ける。
  }
}

/** ログインした。次に / を開いても、選ぶ画面から始める。 */
export function askSide(): void {
  current = null;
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
  if (undecided()) return '/start';
  return lastSide() === 'games' ? '/plaza' : null;
}

/** ログインしてから、まだどちらの側も選んでいないか。 */
export function undecided(): boolean {
  if (current) return false;
  try {
    return localStorage.getItem(CHOOSE_KEY) !== null || !lastSide();
  } catch {
    // 覚えられない端末では、開くたびに選んでもらう。
    return true;
  }
}

/** この端末で、だれかがログインしたことがあるか（ログイン画面で「はじめての方」を控えめにする）。 */
export function usedBefore(): boolean {
  try {
    return localStorage.getItem(CHOOSE_KEY) !== null || localStorage.getItem(SIDE_KEY) !== null;
  } catch {
    return false;
  }
}

/**
 * 新しく登録した人を迎える用意（招待リンクと、合言葉の登録で使う）。前にこの端末を使った人の
 * 「もう見た」の印を消す。このあと /start へ移ると、選ぶ画面と、はじめての案内が始まる。
 */
export function welcomeNewcomer(): void {
  askSide();
  try {
    localStorage.removeItem('family-tree.map-lights-seen');
    localStorage.removeItem('family-tree.plaza-avatar-prompt');
    sessionStorage.removeItem('family-tree.tour-later');
  } catch {
    // 消せなくても、登録はできる。
  }
}

/**
 * ログインのあとに戻る先。開こうとしていた画面がはっきりしているときだけ、そこへ戻す
 * （メールの案内や、人物へのリンクから来た人が迷子にならないように）。よそのサイトへは飛ばさない。
 */
export function returnTarget(value: unknown): string | undefined {
  if (typeof value !== 'string' || !/^\/(?![/\\])/.test(value)) return undefined;
  const { origin, pathname, search, hash } = new URL(value, 'https://here.invalid');
  if (origin !== 'https://here.invalid') return undefined;
  if (/^\/(login|start|join|invite|reset-password)(\/|$)/.test(pathname)) return undefined;
  const target = pathname + search + hash;
  return target === '/' ? undefined : target;
}

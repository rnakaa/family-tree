/**
 * アプリの2つの側。家系図（家系図・年表・地図・人物）と、ゲーム（ひろば・部屋・花壇・釣り・実績）。
 * 端末ごとに、最後に使っていた側を覚える。設定など、どちらでもない画面では変えない。
 */
export type Side = 'family' | 'games';

const SIDE_KEY = 'family-tree.side';
/** この端末で、ゲームの側を開いたことがある印。 */
const GAMES_KEY = 'family-tree.games-found';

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
    if (side === 'games') localStorage.setItem(GAMES_KEY, '1');
  } catch {
    // 覚えられなくても、画面は開ける。
  }
}

/**
 * アプリを開き直したとき（/ を直に開いたとき）に、行く画面。
 * 前にゲームの側を使っていたら、ひろばへ直接入る。null なら、そのまま家系図。
 */
export function resumeAt(): '/plaza' | null {
  return lastSide() === 'games' ? '/plaza' : null;
}

/** この端末で、ゲームの側を開いたことがあるか（まだなら、移るボタンをそっと光らせる）。 */
export function gamesFound(): boolean {
  if (current === 'games') return true;
  try {
    return localStorage.getItem(GAMES_KEY) !== null;
  } catch {
    // 覚えられない端末では、光らせたままにしない。
    return true;
  }
}

/** この端末で、だれかがログインしたことがあるか（ログイン画面で「はじめての方」を控えめにする）。 */
export function usedBefore(): boolean {
  try {
    return localStorage.getItem(SIDE_KEY) !== null;
  } catch {
    return false;
  }
}

/**
 * 新しく登録した人を迎える用意（招待リンクと、合言葉の登録で使う）。前にこの端末を使った人の
 * 「もう見た」の印を消す。このあと / へ移ると、家系図が開いて、はじめての案内が始まる。
 */
export function welcomeNewcomer(): void {
  rememberSide('family');
  try {
    localStorage.removeItem(GAMES_KEY);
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

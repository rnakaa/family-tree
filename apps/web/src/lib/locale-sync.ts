import type { SessionUser } from '@family-tree/shared';
import type { QueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import {
  baseLocale,
  extractLocaleFromNavigator,
  getLocale,
  isLocale,
  type Locale,
  localStorageKey,
  setLocale,
} from '@/paraglide/runtime.js';

/**
 * この端末の言語を、どうやって決めたかの印。
 * Paraglide は、ブラウザの言語から自動で決めた言語も localStorage に書くので、
 * それだけでは「自分で選んだ」のかどうか分からない。
 * - 'chosen'  言語の切り替えで、自分で選んだ
 * - 'account' アカウントの言語に合わせた
 */
const HOW_KEY = 'family-tree.locale-source';

function readHow(): string | null {
  try {
    return localStorage.getItem(HOW_KEY);
  } catch {
    return null;
  }
}

function writeHow(how: 'chosen' | 'account'): boolean {
  try {
    localStorage.setItem(HOW_KEY, how);
    return true;
  } catch {
    return false;
  }
}

/** 言語の切り替えで選んだ。ログインしていれば、次に開いたときにアカウントにも覚えてもらう。 */
export function chooseLocale(locale: Locale): void {
  writeHow('chosen');
  setLocale(locale);
}

/** この端末で自分で選んだ言語（選んでいなければ null）。 */
function chosenOnDevice(): Locale | null {
  let stored: string | null = null;
  try {
    stored = localStorage.getItem(localStorageKey);
  } catch {
    return null;
  }
  if (!stored || !isLocale(stored)) return null;
  const how = readHow();
  if (how === 'chosen') return stored;
  if (how === 'account') return null;
  // 印がないのは、この仕組みより前に使っていた端末。ブラウザの言語から自動で決まる言語と
  // 違う言語が入っているなら、そのころに自分で選んだものとして扱う。
  const automatic = extractLocaleFromNavigator() ?? baseLocale;
  return stored !== automatic ? stored : null;
}

/**
 * 画面の言語とアカウントの言語をそろえる（rnakaa/family-tree#16）。
 * アカウントの言語は、メールやひろばのクイズの言語に使われる。
 *
 * - この端末で自分で言語を選んでいなければ、アカウントの言語で開き直す（初めてログインした端末など）
 * - 自分で選んだ言語がアカウントと違えば、アカウントに覚えておく（最後に選んだ言語が効く）
 */
export function syncLocale(me: SessionUser, queryClient: QueryClient): void {
  const chosen = chosenOnDevice();
  if (!chosen) {
    if (me.locale === getLocale()) return;
    // localStorage が使えない端末では、開き直しても言語を覚えられないので何もしない。
    if (writeHow('account')) setLocale(me.locale);
    return;
  }
  if (chosen === me.locale) return;
  void api
    .updateMe({ locale: chosen })
    .then((updated) => queryClient.setQueryData(['me'], updated))
    .catch(() => undefined);
}

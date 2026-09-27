import type { SessionUser } from '@family-tree/shared';
import type { QueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { getLocale } from '@/paraglide/runtime.js';

/**
 * アカウントの言語を、画面の言語にそろえる（rnakaa/family-tree#16）。
 *
 * 画面の言語は端末で決める（言語の切り替えで選んだもの、なければブラウザの言語）。
 * アカウントの言語は、メールやひろばのクイズに使われるので、いま見ている画面の言語を覚えておく。
 * そうしないと、画面は英語なのにメールやクイズだけ日本語、ということが起きる。
 */
export function syncLocale(me: SessionUser, queryClient: QueryClient): void {
  const shown = getLocale();
  if (shown === me.locale) return;
  void api
    .updateMe({ locale: shown })
    .then((updated) => queryClient.setQueryData(['me'], updated))
    .catch(() => undefined);
}

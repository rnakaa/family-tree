import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { RouterProvider } from '@tanstack/react-router';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { ApiError } from '@/lib/api';
import { watchForUpdates } from '@/lib/app-update';
import { applyDisplaySettings, getDisplaySettings } from '@/lib/display-settings';
import * as m from '@/paraglide/messages.js';
import { getLocale } from '@/paraglide/runtime.js';
import { buildRouter } from '@/router';
import './fonts.css';
import './styles.css';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      retry: (failureCount, error) => {
        // 認証・権限のエラーは繰り返しても無駄なので、すぐあきらめる。
        if (error instanceof ApiError && error.status >= 400 && error.status < 500) return false;
        return failureCount < 2;
      },
      refetchOnWindowFocus: false,
    },
  },
});

applyDisplaySettings(getDisplaySettings());

// 読み上げや翻訳の判断に使われるので、ページの言語とタブの題名を、選んだ言語にそろえる。
document.documentElement.lang = getLocale();
document.title = m.app_name();
// ホーム画面に追加したときの名前も、選んだ言語にする（vite.config.ts で言語ごとに作る）。
document
  .querySelector('link[rel="manifest"]')
  ?.setAttribute('href', `/manifest.${getLocale()}.webmanifest`);

const router = buildRouter(queryClient);
watchForUpdates(router, queryClient);
const container = document.getElementById('root');
if (!container) throw new Error('#root が見つかりません');

createRoot(container).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  </StrictMode>,
);

// 画面が出る前にテーマ・文字サイズ・タブの名前を当てて、白い点滅を防ぐ。
// 本番の CSP（script-src 'self'）では、HTML に直接書いたスクリプトは動かないので、別のファイルにしてある。
try {
  const saved = JSON.parse(localStorage.getItem('family-tree.display') || '{}');
  // ログイン前の扉と、初めての案内のあいだは、灯りの夜で見せる（lib/display-settings.ts の holdNight）。
  const night =
    localStorage.getItem('family-tree.first-night') === '1' ||
    /^\/(login|invite|join|reset-password)/.test(location.pathname);
  if (night) document.documentElement.setAttribute('data-first-night', '');
  // 地図は、いつも夜で見せる（同じファイルの mapNight）。
  const map = /^\/map\/?$/.test(location.pathname);
  if (map) document.documentElement.setAttribute('data-map-night', '');
  const dark =
    map ||
    saved.theme === 'dark' ||
    (saved.theme !== 'light' && (night || matchMedia('(prefers-color-scheme: dark)').matches));
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  document.documentElement.dataset.motion =
    saved.motion === 'reduce' ||
    (saved.motion !== 'full' && matchMedia('(prefers-reduced-motion: reduce)').matches)
      ? 'reduce'
      : 'full';
  // 言語は、選んだもの、なければ端末の言語を先頭から見て、はじめに当たったもの。どれも無ければ英語。
  // ここで決めて覚えておくので、画面（paraglide）もタブの名前もマニフェストも、同じ言語になる。
  const names = { ja: '家系図', en: 'Family Tree', ru: 'Корни' };
  const locale = [localStorage.getItem('PARAGLIDE_LOCALE'), ...navigator.languages]
    .map((tag) => (tag || '').slice(0, 2).toLowerCase())
    .find((tag) => tag in names);
  document.title = names[locale || 'en'];
  document.documentElement.lang = locale || 'en';
  localStorage.setItem('PARAGLIDE_LOCALE', locale || 'en');
  if (saved.textSize === 'large') document.documentElement.dataset.textSize = 'large';
} catch {}
// 新しい版が出た直後は、最初の部品がもう無くて、画面が真っ白になることがある。一度だけ読み込み直す
// （そのあとの部品は lib/app-update.ts が見る。続けてくり返さない印も、同じものを使う）。
addEventListener(
  'error',
  (event) => {
    const { target } = event;
    if (!(target instanceof HTMLScriptElement) || !target.src.includes('/assets/')) return;
    try {
      const key = 'family-tree.update-recovered';
      if (Date.now() - Number(sessionStorage.getItem(key) || 0) < 600000) return;
      sessionStorage.setItem(key, String(Date.now()));
    } catch {
      return;
    }
    const worker = navigator.serviceWorker?.getRegistration().then((found) => found?.unregister());
    Promise.resolve(worker)
      .catch(() => undefined)
      .then(() => location.reload());
  },
  true,
);

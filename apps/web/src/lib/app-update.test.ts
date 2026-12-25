import { afterEach, describe, expect, it } from 'vitest';
import { inTheMiddle, isMissingPart, versionIn } from './app-update';

const page = (script: string, style = 'index-S1.css') => `<!doctype html><html><head>
  <link rel="icon" href="/favicon.svg" /><script src="/boot.js"></script>
  <script type="module" crossorigin src="/assets/${script}"></script>
  <link rel="modulepreload" crossorigin href="/assets/motion-M1.js">
  <link rel="stylesheet" crossorigin href="/assets/${style}"></head></html>`;

describe('版の見分け', () => {
  it('部品の名前が1つでも違えば、違う版。同じなら（前の版に戻しても）同じ版', () => {
    const first = versionIn(page('index-A1.js'));
    expect(versionIn(page('index-A1.js'))).toBe(first);
    expect(versionIn(page('index-B2.js'))).not.toBe(first);
    expect(versionIn(page('index-A1.js', 'index-S2.css'))).not.toBe(first);
  });

  it('アプリの画面でないもの（つながらないときのページなど）は、版とみなさない', () => {
    expect(versionIn('<html><body>502 Bad Gateway</body></html>')).toBeNull();
    expect(versionIn('{"error":"x"}')).toBeNull();
    expect(versionIn('<script type="module" src="/src/main.tsx"></script>')).toBeNull();
  });
});

describe('途中かどうか', () => {
  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('ダイアログを開いているあいだは、途中', () => {
    expect(inTheMiddle()).toBe(false);
    document.body.innerHTML = '<div role="dialog"></div>';
    expect(inTheMiddle()).toBe(true);
  });
});

it('部品が読めなかった失敗だけを、読み込み直しの対象にする', () => {
  for (const message of [
    'Failed to fetch dynamically imported module: https://x/assets/a.js',
    'error loading dynamically imported module: https://x/assets/a.js',
    'Importing a module script failed.',
    'Unable to preload CSS for /assets/a.css',
  ])
    expect(isMissingPart(new TypeError(message))).toBe(true);
  expect(isMissingPart(new Error("Cannot read properties of undefined (reading 'id')"))).toBe(
    false,
  );
});

/**
 * 立体の家系図の見本を、1つの HTML にまとめる（試作）。架空の家族だけが入る。
 * スクリプト・見た目・使う文字の書体を全部中に入れるので、外への通信はない。
 *
 *   tsx scripts/tree3d-html.ts <書き出す先の .html>
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import react from '@vitejs/plugin-react';
import { build, type Rollup } from 'vite';
import { demoFamily } from '../src/components/tree3d/demo/family.ts';
import { wordsFor } from '../src/components/tree3d/words.ts';

const out = process.argv[2];
if (!out) throw new Error('書き出す先を渡してください');
const at = (path: string) => fileURLToPath(new URL(path, import.meta.url));

const result = (await build({
  configFile: false,
  logLevel: 'warn',
  root: at('..'),
  plugins: [react()],
  resolve: { alias: { '@': at('../src') } },
  define: { 'process.env.NODE_ENV': '"production"' },
  build: {
    write: false,
    target: 'es2022',
    lib: { entry: at('../src/components/tree3d/demo/main.tsx'), formats: ['iife'], name: 'demo' },
  },
})) as Rollup.RollupOutput[];
const output = [result].flat()[0]!.output;
const script = output.find((file) => file.type === 'chunk')!.code;
const style = output
  .flatMap((file) =>
    file.type === 'asset' && file.fileName.endsWith('.css') ? [String(file.source)] : [],
  )
  .join('');

// 出てくる文字の範囲だけ、書体を入れる。
const text = new Set(
  JSON.stringify([
    ...[70, 200, 500].map((count) => demoFamily(count).persons),
    ...(['ja', 'en', 'ru'] as const).map(wordsFor),
  ]) + '日本語 English Русский 0123456789–?—·・',
);
const codes = [...text].map((char) => char.codePointAt(0)!);
const modules = at('../node_modules/');
function faces(css: string): string {
  const folder = css.slice(0, css.lastIndexOf('/'));
  return [...readFileSync(modules + css, 'utf8').matchAll(/@font-face\s*\{([^}]*)\}/g)]
    .flatMap(([, body = '']) => {
      const file = body.match(/url\(\.\/(files\/[^)]+\.woff2)\)/)?.[1];
      const range = body.match(/unicode-range:\s*([^;]+);/)?.[1];
      if (!file || !range) return [];
      const used = range.split(',').some((part) => {
        const [from, to = from] = part
          .trim()
          .slice(2)
          .split('-')
          .map((hex) => Number.parseInt(hex, 16));
        return codes.some((code) => code >= from! && code <= to!);
      });
      if (!used) return [];
      const data = readFileSync(`${modules}${folder}/${file}`).toString('base64');
      const name = body.match(/font-family:\s*'([^']+)'/)![1]!.replace(' Variable', '');
      const weight = body.match(/font-weight:\s*([^;]+);/)![1];
      return [
        `@font-face{font-family:"${name}";font-weight:${weight};src:url(data:font/woff2;base64,${data}) format("woff2");unicode-range:${range}}`,
      ];
    })
    .join('');
}
const fonts =
  faces('@fontsource/shippori-mincho/500.css') + faces('@fontsource-variable/noto-serif/index.css');

const about =
  '家系図アプリの、立体（3D）の家系図の試作です。世代ごとに1つの光の輪になり、上の先祖から下の子や孫へ、光の筋が流れ落ちます。' +
  '回す・近づく・人を押して親や子を見ることができ、人数は70・200・500人に切り替えられます。出てくる家族は、すべて架空です。';
const html = `<!DOCTYPE html>
<html lang="ja">
<head>
<meta charset="utf-8">
<title>立体の家系図（試作・架空の家族）</title>
<meta name="claude:search" content="${about}">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="color-scheme" content="dark">
<style>${fonts}${style}</style>
</head>
<body>
<div id="root"></div>
<script>${script.replaceAll('</script', '<\\/script')}</script>
</body>
</html>
`;
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, html);
const kb = (n: number) => `${Math.round(n / 1024)}KB`;
console.log(
  `${out}: ${kb(html.length)}（書体 ${kb(fonts.length)}、スクリプト ${kb(script.length)}・圧縮後 ${kb(gzipSync(script).length)}）`,
);

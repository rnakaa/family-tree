import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { Plugin } from 'vite';

/**
 * 画面の書体を、自分のサーバーから配る（外の Google Fonts には頼らない）。
 *
 * `src/fonts.css` の中身を、@fontsource の CSS から組み立てる。文字の範囲ごとに分かれた
 * ファイルなので、ブラウザは画面に出ている文字のぶんだけを取りに行く。
 * そのまま読み込まないのは、次の3つのため。
 * - 書体名を変えない（可変書体の @fontsource は「Inter Variable」のような名前になっている）
 * - 太さの当たり方を今までとそろえる（Noto Sans JP の 600 は、700 の字で出る）
 * - 一覧を小さくする（使わない woff を省き、同じ文字の範囲を隣に並べて圧縮が効くようにする）
 */

const modules = fileURLToPath(new URL('../node_modules/', import.meta.url));

interface Source {
  family: string;
  /** 使う太さごとの CSS。可変書体は、1つのファイルを太さの範囲で使い回す。 */
  faces: { css: string; weight: string }[];
  /** この文字を含む範囲だけを使う。 */
  only?: string;
}

const variable = (family: string, name: string, ...weights: string[]): Source => ({
  family,
  faces: weights.map((weight) => ({ css: `@fontsource-variable/${name}/index.css`, weight })),
});

const sources: Source[] = [
  variable('Inter', 'inter', '400 600'),
  variable('Noto Serif', 'noto-serif', '400 600'),
  variable('Noto Sans JP', 'noto-sans-jp', '400 500', '700'),
  variable('Noto Serif JP', 'noto-serif-jp', '400 600'),
  {
    family: 'Shippori Mincho',
    faces: ['400', '500', '600'].map((weight) => ({
      css: `@fontsource/shippori-mincho/${weight}.css`,
      weight,
    })),
  },
  // 年表の元号の筆文字だけに使う。
  {
    family: 'Yuji Syuku',
    faces: [{ css: '@fontsource/yuji-syuku/400.css', weight: '400' }],
    only: '江戸明治大正昭和平成令',
  },
];

interface Slice {
  file: string;
  range: string;
}

function slicesOf(css: string): Slice[] {
  const folder = css.slice(0, css.lastIndexOf('/'));
  const text = readFileSync(modules + css, 'utf8');
  return [...text.matchAll(/@font-face\s*\{([^}]*)\}/g)].map(([, body = '']) => {
    const file = body.match(/url\(\.\/(files\/[^)]+\.woff2)\)/)?.[1];
    const range = body.match(/unicode-range:\s*([^;]+);/)?.[1];
    if (!file || !range) throw new Error(`${css} の書き方が変わっています`);
    return { file: `${folder}/${file}`, range };
  });
}

/** unicode-range（`U+4E00-4E05,U+3042`）に、その文字が入っているか。 */
export function covers(range: string, letter: string): boolean {
  const code = letter.codePointAt(0)!;
  return range.split(',').some((part) => {
    const [from = '', to = from] = part.trim().slice(2).split('-');
    return code >= Number.parseInt(from, 16) && code <= Number.parseInt(to, 16);
  });
}

export function fontCss(): string {
  // 同じ範囲の @font-face をまとめる。範囲の並びは、書体の中での元の順のまま。
  const byRange = new Map<string, string[]>();
  for (const { family, faces, only } of sources)
    for (const { css, weight } of faces)
      for (const { file, range } of slicesOf(css)) {
        if (only && ![...only].some((letter) => covers(range, letter))) continue;
        const face = `@font-face{font-family:"${family}";font-style:normal;font-display:swap;font-weight:${weight};src:url("../node_modules/${file}") format("woff2");unicode-range:${range}}`;
        const list = byRange.get(range);
        if (list) list.push(face);
        else byRange.set(range, [face]);
      }
  return [...byRange.values()].flat().join('\n');
}

/** 書体のライセンス（OFL）は、書体と一緒に配る決まりなので、まとめて書き出す。 */
function licenses(): string {
  const packages = sources.flatMap(({ family, faces }) => {
    const css = faces[0]!.css;
    return [{ family, folder: css.slice(0, css.lastIndexOf('/')) }];
  });
  return packages
    .map(
      ({ family, folder }) => `${family}\n\n${readFileSync(`${modules}${folder}/LICENSE`, 'utf8')}`,
    )
    .join(`\n\n${'='.repeat(72)}\n\n`);
}

export function selfHostedFonts(): Plugin {
  return {
    name: 'self-hosted-fonts',
    enforce: 'pre',
    load(id) {
      return id.split('?')[0]!.endsWith('/src/fonts.css') ? fontCss() : null;
    },
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'fonts-license.txt', source: licenses() });
    },
  };
}

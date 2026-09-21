import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * 訳漏れをCIで見つける（要件 6章）。
 * 基準の言語にあって他の言語にない文言、逆に余っている文言の両方を報告する。
 */
const settings = JSON.parse(readFileSync('project.inlang/settings.json', 'utf8')) as {
  baseLocale: string;
  locales: string[];
};

const dir = 'messages';
const files = readdirSync(dir).filter((name) => name.endsWith('.json'));
const catalogs = new Map<string, Record<string, unknown>>();
for (const file of files) {
  const locale = file.replace(/\.json$/, '');
  catalogs.set(locale, JSON.parse(readFileSync(join(dir, file), 'utf8')));
}

const base = catalogs.get(settings.baseLocale);
if (!base) {
  console.error(`基準の言語 ${settings.baseLocale} の翻訳ファイルがありません`);
  process.exit(1);
}
const baseKeys = Object.keys(base).filter((key) => !key.startsWith('$'));

let failed = false;
for (const locale of settings.locales) {
  if (locale === settings.baseLocale) continue;
  const catalog = catalogs.get(locale);
  if (!catalog) {
    console.error(`${locale}: 翻訳ファイルがありません`);
    failed = true;
    continue;
  }
  const keys = new Set(Object.keys(catalog).filter((key) => !key.startsWith('$')));
  const missing = baseKeys.filter((key) => !keys.has(key));
  const extra = [...keys].filter((key) => !baseKeys.includes(key));
  const empty = baseKeys.filter((key) => keys.has(key) && String(catalog[key] ?? '').trim() === '');
  if (missing.length > 0) {
    console.error(`${locale}: 訳がありません (${missing.length}件)\n  ${missing.join('\n  ')}`);
    failed = true;
  }
  if (empty.length > 0) {
    console.error(`${locale}: 訳が空です (${empty.length}件)\n  ${empty.join('\n  ')}`);
    failed = true;
  }
  if (extra.length > 0) {
    console.warn(
      `${locale}: 基準にない文言があります (${extra.length}件)\n  ${extra.join('\n  ')}`,
    );
  }
  if (missing.length === 0 && empty.length === 0) {
    console.log(`${locale}: ${baseKeys.length}件すべて訳されています`);
  }
}

// 差し込みの変数（{name} など）がそろっているかも見る。
for (const locale of settings.locales) {
  const catalog = catalogs.get(locale);
  if (!catalog || locale === settings.baseLocale) continue;
  for (const key of baseKeys) {
    const variables = (value: unknown) =>
      new Set([...String(value ?? '').matchAll(/\{(\w+)\}/g)].map((m) => m[1]));
    const wanted = variables(base[key]);
    const got = variables(catalog[key]);
    const diff = [...wanted].filter((v) => !got.has(v));
    if (diff.length > 0) {
      console.error(`${locale}.${key}: 差し込み {${diff.join('}, {')}} が訳にありません`);
      failed = true;
    }
  }
}

process.exit(failed ? 1 : 0);

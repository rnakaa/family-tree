/**
 * 検証ライブラリ（zod）を含まない入口。
 * 画面側はここから読み込むことで、バンドルを軽く保てる
 * （要件 12章「4G回線のスマホで3秒以内」）。
 */
export * from './date-core.js';
export * from './enums-core.js';
export * from './family-name.js';
export * from './name-core.js';
export * from './name-match.js';
export * from './passphrase.js';
export * from './tree-core.js';

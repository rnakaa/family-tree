/**
 * 値の定義だけを持つモジュール。zodに依存しないので、
 * 画面側は検証ライブラリを読み込まずに型と定数を使える。
 */

/** 権限。上位ほど強い（要件 5章「権限」）。 */
export const roles = ['owner', 'admin', 'editor', 'viewer'] as const;
export type Role = (typeof roles)[number];

const roleRank: Record<Role, number> = { viewer: 0, editor: 1, admin: 2, owner: 3 };

/** `role` が `required` 以上の権限を持つか。 */
export function roleAtLeast(role: Role, required: Role): boolean {
  return roleRank[role] >= roleRank[required];
}

/** 夫婦（家族単位）の種別。 */
export const unionTypes = ['marriage', 'partnership', 'unknown'] as const;
export type UnionType = (typeof unionTypes)[number];

/** 夫婦関係の終わり方。 */
export const unionEndReasons = ['divorce', 'bereavement', 'separation'] as const;
export type UnionEndReason = (typeof unionEndReasons)[number];

/** 親子関係の種別（実子・養子・継子・里子）。 */
export const childRelations = ['biological', 'adopted', 'step', 'foster'] as const;
export type ChildRelation = (typeof childRelations)[number];

/** 項目ごとの公開範囲。 */
export const visibilities = ['family', 'editors', 'private'] as const;
export type Visibility = (typeof visibilities)[number];

/** 期間を持つプロフィール項目の種別。 */
export const factKinds = [
  'education',
  'occupation',
  'residence',
  'certification',
  /** 結婚記念日や受賞など、その人にとって大事な日。 */
  'milestone',
  'other',
] as const;
export type FactKind = (typeof factKinds)[number];

/** 連絡先・SNSの種別。 */
export const contactKinds = [
  'phone',
  'email',
  'address',
  'line',
  'instagram',
  'x',
  'facebook',
  'linkedin',
  'youtube',
  'website',
  'other',
] as const;
export type ContactKind = (typeof contactKinds)[number];

/** 質問の回答形式。 */
export const answerTypes = ['short', 'long', 'choice', 'photo'] as const;
export type AnswerType = (typeof answerTypes)[number];

/** 質問に答えるのは本人か家族か。 */
export const questionTargets = ['self', 'family', 'both'] as const;
export type QuestionTarget = (typeof questionTargets)[number];

/** 対応言語。翻訳ファイルを足すだけで増やせる（要件 6章）。 */
export const locales = ['ja', 'en', 'ru'] as const;
export type Locale = (typeof locales)[number];
export const defaultLocale: Locale = 'ja';

/** SNSのURLからサービスを判定する（要件 7章「SNS」）。 */
export function detectContactKind(url: string): ContactKind {
  const host = safeHost(url);
  if (!host) return 'other';
  if (host.endsWith('instagram.com')) return 'instagram';
  if (host === 'x.com' || host.endsWith('.x.com') || host.endsWith('twitter.com')) return 'x';
  if (host.endsWith('facebook.com') || host.endsWith('fb.com')) return 'facebook';
  if (host.endsWith('linkedin.com')) return 'linkedin';
  if (host.endsWith('youtube.com') || host === 'youtu.be') return 'youtube';
  if (host.endsWith('line.me')) return 'line';
  return 'website';
}

function safeHost(url: string): string | null {
  try {
    return new URL(url.includes('://') ? url : `https://${url}`).hostname
      .toLowerCase()
      .replace(/^www\./, '');
  } catch {
    return null;
  }
}

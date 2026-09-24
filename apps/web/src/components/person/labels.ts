import type {
  ChildRelation,
  ContactKind,
  FactKind,
  UnionEndReason,
  UnionType,
  Visibility,
} from '@family-tree/shared/pure';
import * as m from '@/paraglide/messages.js';

/** 画面に出す言葉。値の種類ごとにまとめておき、どの画面でも同じ言い方にそろえる。 */

export const childRelationLabel: Record<ChildRelation, () => string> = {
  biological: m.relation_biological,
  adopted: m.relation_adopted,
  step: m.relation_step,
  foster: m.relation_foster,
};

/** 子から見た親の呼び方（実親・養親・継親・里親）。 */
export const parentRelationLabel: Record<ChildRelation, () => string> = {
  biological: m.parent_relation_biological,
  adopted: m.parent_relation_adopted,
  step: m.parent_relation_step,
  foster: m.parent_relation_foster,
};

export const unionTypeLabel: Record<UnionType, () => string> = {
  marriage: m.union_marriage,
  partnership: m.union_partnership,
  unknown: m.union_unknown,
};

export const endReasonLabel: Record<UnionEndReason, () => string> = {
  divorce: m.union_divorce,
  bereavement: m.union_bereavement,
  separation: m.union_separation,
};

export const factKindLabel: Record<FactKind, () => string> = {
  education: m.fact_kind_education,
  occupation: m.fact_kind_occupation,
  residence: m.fact_kind_residence,
  certification: m.fact_kind_certification,
  milestone: m.fact_kind_milestone,
  other: m.fact_kind_other,
};

export const contactKindLabel: Record<ContactKind, () => string> = {
  phone: m.contact_kind_phone,
  email: m.contact_kind_email,
  address: m.contact_kind_address,
  line: () => 'LINE',
  instagram: () => 'Instagram',
  x: () => 'X',
  facebook: () => 'Facebook',
  linkedin: () => 'LinkedIn',
  youtube: () => 'YouTube',
  website: m.contact_kind_website,
  other: m.contact_kind_other,
};

export const visibilityLabel: Record<Visibility, () => string> = {
  family: m.visibility_family,
  editors: m.visibility_editors,
  private: m.visibility_private,
};

export const handednessLabel: Record<string, () => string> = {
  right: m.hand_right,
  left: m.hand_left,
  both: m.hand_both,
};

/** 他言語の表記の種類。言語コードのほか、かな・ローマ字も選べる。 */
export const scriptOptions: { value: string; label: () => string }[] = [
  { value: 'en', label: () => 'English' },
  { value: 'ru', label: () => 'Русский' },
  { value: 'zh', label: () => '中文' },
  { value: 'ko', label: () => '한국어' },
  { value: 'pt', label: () => 'Português' },
  { value: 'other', label: m.variant_other },
];

export function scriptLabel(script: string): string {
  return scriptOptions.find((option) => option.value === script)?.label() ?? script;
}

/** 連絡先をたたいたときの行き先。住所やその他は開かない。 */
export function contactHref(kind: string, value: string): string | null {
  const trimmed = value.trim();
  switch (kind) {
    case 'phone':
      return `tel:${trimmed.replace(/[^\d+]/g, '')}`;
    case 'email':
      return `mailto:${trimmed}`;
    case 'address':
    case 'other':
      return null;
    default:
      if (/^https?:\/\//i.test(trimmed)) return trimmed;
      if (/^[\w.-]+\.[a-z]{2,}(\/|$)/i.test(trimmed)) return `https://${trimmed}`;
      return null;
  }
}

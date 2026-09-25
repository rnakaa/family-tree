import type { Locale, PersonNames } from '@family-tree/shared/pure';
import { avatarTone, initialOf } from '@/lib/display';
import { cn } from '@/lib/utils';

export interface AvatarPerson extends Partial<PersonNames> {
  id: string;
  avatarUrl?: string | null;
  isLiving?: boolean;
}

/**
 * 人物の丸いアイコン。写真があれば写真、なければ頭文字と落ち着いた色（要件 6章）。
 * 故人は写真の彩度を少しだけ落とす（白黒や「†」は使わない、要件 9章）。
 */
export function PersonAvatar({
  person,
  locale,
  size = 36,
  className,
  ring = false,
}: {
  person: AvatarPerson;
  locale: Locale;
  size?: number;
  className?: string;
  /** 白い縁を付ける（重ねて並べるとき）。 */
  ring?: boolean;
}) {
  const tone = avatarTone(person.id);
  const style = { width: size, height: size, fontSize: Math.max(10, size * 0.42) };
  const names = { variants: [], aliases: [], formerFamilyNames: [], ...person };
  return (
    <span
      className={cn(
        'serif relative inline-grid shrink-0 select-none place-items-center overflow-hidden rounded-full leading-none',
        ring && 'ring-2 ring-surface',
        className,
      )}
      style={
        person.avatarUrl ? style : { ...style, background: tone.background, color: tone.color }
      }
      aria-hidden
      // 名前の頭文字はデータなので、ブラウザの自動翻訳にかけない。
      translate="no"
    >
      {person.avatarUrl ? (
        <img
          src={person.avatarUrl}
          alt=""
          loading="lazy"
          decoding="async"
          className={cn('size-full object-cover', person.isLiving === false && 'saturate-[0.65]')}
        />
      ) : (
        initialOf(names, locale)
      )}
    </span>
  );
}

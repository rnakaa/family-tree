import type { AmbiguousDate } from '@family-tree/shared/pure';
import { Link } from '@tanstack/react-router';
import { memo } from 'react';
import { PersonAvatar } from '@/components/PersonAvatar';
import type { TimelineEvent, TimelineKind } from '@/lib/api';
import { type DisplayContext, formatDate, nameOf } from '@/lib/display';
import * as m from '@/paraglide/messages.js';
import { detailOf, kindColor, kindLabel, type PersonIndex, peopleOf } from './model';
import { isCard } from './scroll-layout';
import { Tate } from './Tate';

/** 出来事の種類の判子（日本語は漢字1文字、ほかの言語は頭文字）。 */
const seal: Record<TimelineKind, () => string> = {
  birth: m.timeline_seal_birth,
  death: m.timeline_seal_death,
  marriage: m.timeline_seal_marriage,
  separation: m.timeline_seal_separation,
  education: m.timeline_seal_education,
  occupation: m.timeline_seal_occupation,
  residence: m.timeline_seal_residence,
  certification: m.timeline_seal_certification,
  other: m.timeline_seal_other,
};

/** 年より細かいことが分からない日付。年は見出しにあるので、言い回しだけを出す。 */
const vague = {
  about: m.timeline_about,
  before: m.timeline_before,
  after: m.timeline_after,
};

function isoDate({ year, month, day }: AmbiguousDate): string {
  const two = (value: number) => String(value).padStart(2, '0');
  return [String(year).padStart(4, '0'), month && two(month), month && day && two(day)]
    .filter(Boolean)
    .join('-');
}

/** 年は見出しにあるので、月日が分かるときは月日だけ。年しか分からなければ出さない。 */
function dayLabel(date: AmbiguousDate, context: DisplayContext): string {
  const full = formatDate(date, context);
  if (date.text && full === date.text) return full;
  if (!date.month) return date.qualifier === 'exact' ? '' : vague[date.qualifier]();
  if (date.qualifier !== 'exact') return full;
  if (context.locale === 'ja') return full.replace(/^.*?年/, '');
  return full.replace(new RegExp(`\\s*${date.year}$`), '');
}

/** 名前が長いときは、1行に収まるように字を小さくする。それでも長ければ「…」（title で全部読める）。 */
function nameScale(name: string, room: number): number {
  const letters = [...name].reduce((sum, ch) => sum + (ch.charCodeAt(0) < 0x2000 ? 0.58 : 1), 0);
  return Math.max(0.68, Math.min(1, room / letters));
}

/**
 * 巻物に置く出来事1件。生まれる・結婚・亡くなるは紙の札に、ほかは紙にじかに書いた字にして、
 * 出来事の重みが見て分かるようにする。人の名前を押すと、家系図のその人へ飛ぶ。
 */
export const EventStrip = memo(function EventStrip({
  event,
  personById,
  context,
  letters,
  onLeave,
}: {
  event: TimelineEvent;
  personById: PersonIndex;
  context: DisplayContext;
  /** 名前の1行に入る文字数（全角）。 */
  letters: number;
  /** 人のページへ移る直前（読んでいたところを覚えておく）。 */
  onLeave: () => void;
}) {
  const people = peopleOf(event, personById);
  const detail = detailOf(event);
  const day = dayLabel(event.date as AmbiguousDate, context);
  return (
    <article
      data-kind={event.kind}
      className={isCard(event) ? 'strip strip--card' : 'strip'}
      style={{ '--kind': kindColor[event.kind] } as React.CSSProperties}
    >
      {event.kind === 'marriage' && <Mizuhiki />}
      {event.kind === 'birth' && <Blossom />}
      <p className="strip__meta">
        <span className="strip__seal" aria-hidden>
          {seal[event.kind]()}
        </span>
        <span className="strip__kind">{kindLabel[event.kind]()}</span>
        {day && (
          <time dateTime={isoDate(event.date as AmbiguousDate)}>
            <Tate>{day}</Tate>
          </time>
        )}
      </p>
      {people.map((person) => {
        const name = nameOf(person, context) || m.unnamed();
        return (
          <Link
            key={person.id}
            to="/"
            search={{ person: person.id }}
            draggable={false}
            onClick={onLeave}
            title={name}
            className="strip__person"
          >
            <PersonAvatar person={person} locale={context.locale} size={26} />
            <span
              className="strip__name"
              style={{ '--fit': nameScale(name, letters) } as React.CSSProperties}
            >
              {name}
            </span>
          </Link>
        );
      })}
      {detail && (
        <p className="strip__detail" title={detail}>
          <Tate>{detail}</Tate>
        </p>
      )}
    </article>
  );
});

/** 結婚の札にかける、紅白の水引（あわじ結び）。 */
function Mizuhiki() {
  return (
    <svg viewBox="0 0 64 26" className="strip__mizuhiki" aria-hidden>
      {[0, 2.2, 4.4].map((d) => (
        <g key={d} className={d === 2.2 ? 'is-white' : undefined}>
          <path
            d={`M0 ${9 + d}C14 ${9 + d} 20 ${3 + d} 28 ${3 + d}s12 ${15 - d * 1.6} 4 ${17 - d}`}
          />
          <path
            d={`M64 ${9 + d}C50 ${9 + d} 44 ${3 + d} 36 ${3 + d}s-12 ${15 - d * 1.6} -4 ${17 - d}`}
          />
        </g>
      ))}
    </svg>
  );
}

/** 生まれた札の隅の、梅の花。 */
function Blossom() {
  return (
    <svg viewBox="-12 -12 24 24" className="strip__blossom" aria-hidden>
      {[0, 72, 144, 216, 288].map((angle) => (
        <circle key={angle} cx="0" cy="-5.6" r="4.6" transform={`rotate(${angle})`} />
      ))}
      <circle r="1.7" className="is-core" />
    </svg>
  );
}

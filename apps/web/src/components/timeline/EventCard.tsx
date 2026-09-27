import type { AmbiguousDate } from '@family-tree/shared/pure';
import { Link } from '@tanstack/react-router';
import { Cake, Heart } from 'lucide-react';
import { PersonAvatar } from '@/components/PersonAvatar';
import type { TimelineEvent } from '@/lib/api';
import { type DisplayContext, formatDate, nameOf } from '@/lib/display';
import { cn } from '@/lib/utils';
import * as m from '@/paraglide/messages.js';
import { detailOf, kindColor, kindLabel, type PersonIndex, peopleOf } from './model';

/**
 * 年表の出来事1件。人の顔と名前、何があったか、いつか。
 * 人をたたくと家系図のその人へ飛ぶ。
 */
export function EventCard({
  event,
  personById,
  context,
  className,
  showDate = true,
}: {
  event: TimelineEvent;
  personById: PersonIndex;
  context: DisplayContext;
  className?: string;
  showDate?: boolean;
}) {
  const people = peopleOf(event, personById);
  const detail = detailOf(event);
  const color = kindColor[event.kind];
  // 誕生と結婚だけ、縁を華やかにする。
  const festive = event.kind === 'birth' || event.kind === 'marriage' ? event.kind : null;
  return (
    <article
      data-kind={event.kind}
      className={cn(
        'group relative overflow-hidden rounded-[16px] p-3 shadow-xs transition-[box-shadow,transform] duration-200 hover:-translate-y-0.5 hover:shadow-soft',
        festive ? 'event-festive' : 'border border-hairline bg-surface dark:border-line',
        className,
      )}
    >
      {festive && <FestiveMark kind={festive} />}
      <span
        className="absolute inset-y-0 left-0 w-[3px]"
        style={{ background: color }}
        aria-hidden
      />
      <div
        className={cn(
          'flex items-center gap-1.5 pl-1 text-[0.6875rem] text-muted',
          festive && 'pr-8 sm:pr-20',
        )}
      >
        <span className="whitespace-nowrap font-medium" style={{ color }}>
          {kindLabel[event.kind]()}
        </span>
        {showDate && (
          <>
            <span aria-hidden>·</span>
            <time dateTime={String(event.date.year)} className="year whitespace-nowrap">
              {formatDate(event.date as AmbiguousDate, context)}
            </time>
          </>
        )}
      </div>
      <div className="mt-1.5 flex flex-col gap-1 pl-1">
        {people.map((person) => (
          <Link
            key={person.id}
            to="/"
            search={{ person: person.id }}
            className="flex min-w-0 items-center gap-2 text-ink transition-colors hover:text-accent"
          >
            <PersonAvatar person={person} locale={context.locale} size={24} />
            <span className="serif truncate text-[0.95rem]">
              {nameOf(person, context) || m.unnamed()}
            </span>
          </Link>
        ))}
        {detail && <p className="truncate text-xs text-muted">{detail}</p>}
      </div>
    </article>
  );
}

/**
 * 誕生と結婚のカードの右上の飾り。小さな印と、紙吹雪（誕生は星と丸、結婚はハート）。
 * 読み上げには要らないので隠す。
 */
function FestiveMark({ kind }: { kind: 'birth' | 'marriage' }) {
  const Icon = kind === 'birth' ? Cake : Heart;
  return (
    <span className="pointer-events-none absolute right-2.5 top-2.5 flex items-center" aria-hidden>
      <svg
        viewBox="0 0 44 18"
        className="event-festive-confetti mr-1 hidden h-[18px] w-11 sm:block"
        aria-hidden
      >
        {kind === 'birth' ? (
          <>
            <circle cx="5" cy="12" r="1.8" />
            <path d="M16 3.5l1 2.2 2.4.3-1.8 1.6.5 2.4-2.1-1.2-2.1 1.2.5-2.4-1.8-1.6 2.4-.3z" />
            <circle cx="27" cy="14" r="1.4" />
            <rect x="34" y="4" width="3.4" height="3.4" rx="0.8" transform="rotate(24 35.7 5.7)" />
          </>
        ) : (
          <>
            <path d="M6 14.5c-2.6-1.8-4-3.2-4-4.8A2 2 0 0 1 6 9a2 2 0 0 1 4 .7c0 1.6-1.4 3-4 4.8z" />
            <circle cx="17" cy="5" r="1.5" />
            <path d="M28 9.8c-1.9-1.3-2.9-2.3-2.9-3.5a1.45 1.45 0 0 1 2.9-.5 1.45 1.45 0 0 1 2.9.5c0 1.2-1 2.2-2.9 3.5z" />
            <circle cx="38" cy="13" r="1.3" />
          </>
        )}
      </svg>
      <span className="event-festive-badge grid size-[22px] place-items-center rounded-full">
        <Icon className="size-3" strokeWidth={2.4} />
      </span>
    </span>
  );
}

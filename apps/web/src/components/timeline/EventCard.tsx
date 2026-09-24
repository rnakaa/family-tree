import type { AmbiguousDate } from '@family-tree/shared/pure';
import { Link } from '@tanstack/react-router';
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
  return (
    <article
      className={cn(
        'group relative overflow-hidden rounded-[16px] border border-hairline bg-surface p-3 shadow-xs transition-[box-shadow,transform] duration-200 hover:-translate-y-0.5 hover:shadow-soft dark:border-line',
        className,
      )}
    >
      <span
        className="absolute inset-y-0 left-0 w-[3px]"
        style={{ background: color }}
        aria-hidden
      />
      <div className="flex items-center gap-1.5 pl-1 text-[0.6875rem] text-muted">
        <span className="font-medium" style={{ color }}>
          {kindLabel[event.kind]()}
        </span>
        {showDate && (
          <>
            <span aria-hidden>·</span>
            <time dateTime={String(event.date.year)} className="year">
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

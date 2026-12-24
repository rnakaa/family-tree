import type { TreePayload } from '@family-tree/shared/pure';
import { type CSSProperties, useMemo } from 'react';
import { PersonAvatar } from '@/components/PersonAvatar';
import { nameOf } from '@/lib/display';
import { useDisplaySettings } from '@/lib/display-settings';
import { useCompact, useMediaQuery } from '@/lib/media';
import { cn } from '@/lib/utils';
import { getLocale } from '@/paraglide/runtime.js';
import { kinArt } from './kin-art';

/** 選ぶ画面の「家系図」の絵。その人の本当の家族が、線でつながっていく。 */
export function KinArt({ tree, centerId }: { tree: TreePayload; centerId: string }) {
  const compact = useCompact();
  // タブレットの縦向きでは、扉が細いので、人を減らして間を空ける。
  const narrow = useMediaQuery('(max-width: 1023px)');
  const { spots, lines } = useMemo(() => kinArt(tree, centerId, narrow), [tree, centerId, narrow]);
  const [settings] = useDisplaySettings();
  const locale = getLocale();
  return (
    <div className="relative size-full" aria-hidden>
      {lines.map(({ x, y, w, h }, index) => (
        <span
          key={`${x} ${y} ${w}`}
          className="start-branch"
          data-down={h > 0 || undefined}
          style={
            {
              left: `${x}%`,
              top: `${y}%`,
              width: h > 0 ? undefined : `${w}%`,
              height: h > 0 ? `${h}%` : undefined,
              '--delay': `${0.35 + index * 0.09}s`,
            } as CSSProperties
          }
        />
      ))}
      {spots.map(({ person, x, y, self }, index) => (
        <span
          key={person.id}
          className="absolute -translate-x-1/2 -translate-y-1/2"
          style={{ left: `${x}%`, top: `${y}%` }}
        >
          <span
            className="flex animate-pop-in flex-col items-center"
            style={{ animationDelay: `${0.25 + index * 0.1}s` }}
          >
            <span
              className={cn(
                'start-face rounded-full transition-transform duration-500 ease-[var(--ease-out-expo)]',
                self && 'start-face-self',
              )}
            >
              <PersonAvatar
                person={person}
                locale={locale}
                size={compact ? (self ? 52 : 42) : self ? 78 : 62}
              />
            </span>
            <span
              className="absolute top-full mt-2.5 hidden max-w-[6rem] truncate whitespace-nowrap text-sm text-muted md:block"
              translate="no"
            >
              {nameOf(person, { locale, calendar: settings.calendar }, true)}
            </span>
          </span>
        </span>
      ))}
    </div>
  );
}

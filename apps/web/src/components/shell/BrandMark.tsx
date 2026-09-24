import { cn } from '@/lib/utils';

/**
 * アプリの印。家系図の線そのもの（夫婦を結ぶ線と、その中点から子へ下りる線）を形にした。
 * 木の絵は使わない（要件 9章「やらないこと」）。
 */
export function BrandMark({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={cn('size-6', className)}
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
      aria-hidden
    >
      <circle cx="6" cy="6.5" r="3" fill="currentColor" stroke="none" />
      <circle cx="18" cy="6.5" r="3" fill="currentColor" stroke="none" opacity={0.55} />
      <path d="M9 6.5h6M12 6.5v7.5" />
      <circle cx="12" cy="18" r="3" fill="currentColor" stroke="none" opacity={0.8} />
    </svg>
  );
}

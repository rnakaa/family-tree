import * as Switch from '@radix-ui/react-switch';
import * as Tooltip from '@radix-ui/react-tooltip';
import { motion } from 'motion/react';
import { type ReactNode, useId } from 'react';
import { cn } from '@/lib/utils';

export function Spinner({ className }: { className?: string }) {
  return (
    <span
      role="status"
      aria-live="polite"
      className={cn(
        'inline-block size-5 animate-spin rounded-full border-2 border-line border-t-accent',
        className,
      )}
    />
  );
}

/** 読み込み中の骨組み。 */
export function Skeleton({ className }: { className?: string }) {
  return <span aria-hidden className={cn('skeleton block', className)} />;
}

export function Hint({
  label,
  children,
  side = 'top',
  shortcut,
}: {
  label: string;
  children: ReactNode;
  side?: 'top' | 'bottom' | 'left' | 'right';
  shortcut?: string;
}) {
  return (
    <Tooltip.Root delayDuration={350}>
      <Tooltip.Trigger asChild>{children}</Tooltip.Trigger>
      <Tooltip.Portal>
        <Tooltip.Content
          side={side}
          sideOffset={8}
          className="z-50 flex animate-pop-in items-center gap-2 rounded-[10px] bg-ink px-2.5 py-1.5 text-xs text-paper shadow-float"
        >
          {label}
          {shortcut && <Kbd className="border-white/20 bg-white/10 text-paper">{shortcut}</Kbd>}
        </Tooltip.Content>
      </Tooltip.Portal>
    </Tooltip.Root>
  );
}

export const HintProvider = Tooltip.Provider;

export function Kbd({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <kbd
      className={cn(
        'inline-flex min-w-5 items-center justify-center rounded-[5px] border border-line bg-sunken px-1 font-sans text-[0.625rem] font-medium text-muted',
        className,
      )}
    >
      {children}
    </kbd>
  );
}

export function Toggle({
  checked,
  onCheckedChange,
  label,
  description,
}: {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  label: string;
  description?: string;
}) {
  return (
    <div className="flex items-center justify-between gap-4 py-1">
      <span className="flex flex-col">
        <span className="text-[0.95rem] text-ink">{label}</span>
        {description && <span className="text-xs leading-relaxed text-muted">{description}</span>}
      </span>
      <Switch.Root
        checked={checked}
        onCheckedChange={onCheckedChange}
        aria-label={label}
        className="relative h-7 w-12 shrink-0 rounded-full bg-sunken shadow-[inset_0_0_0_1px_var(--color-line)] transition-colors duration-200 data-[state=checked]:bg-accent data-[state=checked]:shadow-none"
      >
        <Switch.Thumb className="block size-6 translate-x-0.5 rounded-full bg-white shadow-[0_1px_3px_rgb(0_0_0/0.2)] transition-transform duration-200 ease-[var(--ease-spring)] data-[state=checked]:translate-x-[1.375rem]" />
      </Switch.Root>
    </div>
  );
}

/**
 * いくつかの中から1つを選ぶ。選んだところへ白い面がすっと動く。
 * 中身はラジオボタンなので、指でもキーボードでも読み上げでも使える。
 */
export function SegmentedControl<T extends string>({
  value,
  onChange,
  options,
  label,
  size = 'md',
  className,
}: {
  value: T;
  onChange: (value: T) => void;
  options: { value: T; label: string; icon?: ReactNode }[];
  label: string;
  size?: 'sm' | 'md';
  className?: string;
}) {
  const name = useId();
  return (
    <fieldset
      className={cn(
        'inline-flex min-w-0 max-w-full flex-wrap rounded-[13px] bg-sunken p-1 shadow-[inset_0_0_0_1px_var(--color-hairline)]',
        className,
      )}
    >
      <legend className="sr-only">{label}</legend>
      {options.map((option) => {
        const active = value === option.value;
        return (
          <label
            key={option.value}
            className={cn(
              'relative flex cursor-pointer items-center justify-center gap-1.5 rounded-[9px] px-3 transition-colors',
              size === 'sm' ? 'min-h-8 text-xs' : 'min-h-9 text-sm',
              'has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-[var(--color-accent)]',
              active ? 'font-medium text-ink' : 'text-muted hover:text-ink',
            )}
          >
            {active && (
              <motion.span
                layoutId={`segment-${name}`}
                className="absolute inset-0 rounded-[9px] bg-surface shadow-[0_1px_2px_rgb(0_0_0/0.08),0_1px_6px_-2px_rgb(0_0_0/0.1)] dark:bg-raised"
                transition={{ type: 'spring', stiffness: 420, damping: 36 }}
                aria-hidden
              />
            )}
            <input
              type="radio"
              name={name}
              value={option.value}
              checked={active}
              onChange={() => onChange(option.value)}
              // 目には見えないが、ラベル全体を覆うので指でもキーボードでも押せる。
              className="absolute inset-0 z-10 cursor-pointer appearance-none opacity-0"
            />
            {option.icon && (
              <span className="relative [&_svg]:size-4" aria-hidden>
                {option.icon}
              </span>
            )}
            <span className="relative whitespace-nowrap">{option.label}</span>
          </label>
        );
      })}
    </fieldset>
  );
}

/**
 * 絞り込みの札。押すと色が付き、もう一度押すと外れる。
 */
export function FilterChip({
  active,
  onClick,
  color,
  count,
  children,
}: {
  active: boolean;
  onClick: () => void;
  color?: string;
  count?: number;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        'inline-flex min-h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-3 text-xs transition-[background-color,border-color,color,box-shadow] duration-150 active:scale-[0.97]',
        active
          ? 'border-transparent bg-ink text-paper shadow-soft'
          : 'border-line bg-surface text-muted hover:border-[color-mix(in_oklab,var(--color-ink)_20%,transparent)] hover:text-ink',
      )}
    >
      {color && (
        <span
          className="size-2 rounded-full"
          style={{
            background: color,
            boxShadow: active ? '0 0 0 2px rgb(255 255 255 / 0.25)' : undefined,
          }}
          aria-hidden
        />
      )}
      {children}
      {count !== undefined && (
        <span className={cn('year tabular', active ? 'text-paper/70' : 'text-subtle')}>
          {count}
        </span>
      )}
    </button>
  );
}

/** 小さな札（続柄・種類など）。 */
export function Badge({
  children,
  tone = 'neutral',
  className,
}: {
  children: ReactNode;
  tone?: 'neutral' | 'accent' | 'outline';
  className?: string;
}) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[0.6875rem] leading-5',
        tone === 'accent' && 'bg-accent-soft text-accent-strong dark:text-accent',
        tone === 'neutral' && 'bg-sunken text-muted',
        tone === 'outline' && 'border border-line text-muted',
        className,
      )}
    >
      {children}
    </span>
  );
}

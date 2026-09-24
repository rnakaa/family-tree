import { Slot } from '@radix-ui/react-slot';
import { cva, type VariantProps } from 'class-variance-authority';
import type { ButtonHTMLAttributes } from 'react';
import { cn } from '@/lib/utils';

/**
 * ボタンは角丸12px、装飾は最小限（要件 9章）。
 * 押したときにわずかに沈み、離すと戻る。タップ領域は44px以上を守る（要件 12章）。
 */
const button = cva(
  'relative inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-button font-medium outline-offset-2 transition-[background-color,color,box-shadow,transform,opacity] duration-150 ease-out select-none disabled:pointer-events-none disabled:opacity-45 active:scale-[0.97]',
  {
    variants: {
      variant: {
        primary:
          'bg-accent text-on-accent shadow-[inset_0_1px_0_rgb(255_255_255/0.18),0_1px_2px_rgb(0_0_0/0.12),0_4px_12px_-4px_color-mix(in_oklab,var(--color-accent)_55%,transparent)] hover:brightness-[1.06]',
        outline:
          'border border-line bg-surface text-ink shadow-xs hover:border-[color-mix(in_oklab,var(--color-ink)_18%,transparent)] hover:bg-raised',
        ghost: 'text-ink hover:bg-sunken/80',
        quiet: 'text-muted hover:bg-sunken/80 hover:text-ink',
        glass: 'glass text-ink hover:bg-surface',
        danger:
          'border border-line bg-surface text-danger shadow-xs hover:border-danger/40 hover:bg-danger/5',
      },
      size: {
        md: 'min-h-11 px-4 text-[0.95rem]',
        lg: 'min-h-12 px-5 text-base',
        sm: 'min-h-9 px-3 text-sm',
        xs: 'min-h-7 rounded-[9px] px-2.5 text-xs',
        icon: 'size-11 p-0',
        'icon-sm': 'size-9 p-0',
      },
      block: { true: 'w-full', false: '' },
    },
    defaultVariants: { variant: 'outline', size: 'md', block: false },
  },
);

export interface ButtonProps
  extends ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof button> {
  asChild?: boolean;
}

export function Button({ className, variant, size, block, asChild, ...props }: ButtonProps) {
  const Component = asChild ? Slot : 'button';
  return <Component className={cn(button({ variant, size, block }), className)} {...props} />;
}

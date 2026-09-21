import { Slot } from '@radix-ui/react-slot';
import { cva, type VariantProps } from 'class-variance-authority';
import type { ButtonHTMLAttributes } from 'react';
import { cn } from '@/lib/utils';

/**
 * ボタンは角丸8px、装飾は最小限（要件 9章）。
 * タップ領域は44px以上を守る（要件 12章 アクセシビリティ）。
 */
const button = cva(
  'inline-flex items-center justify-center gap-2 rounded-[--radius-button] font-medium transition-[background-color,color,box-shadow,transform] duration-150 disabled:pointer-events-none disabled:opacity-45 active:scale-[0.985] select-none',
  {
    variants: {
      variant: {
        primary: 'bg-accent text-white hover:brightness-110 dark:text-[#12140f]',
        outline: 'border border-line bg-surface text-ink hover:bg-accent-soft',
        ghost: 'text-ink hover:bg-accent-soft',
        quiet: 'text-muted hover:text-ink hover:bg-accent-soft',
        danger:
          'border border-line text-ink hover:bg-red-50 hover:text-red-700 dark:hover:bg-red-950/40',
      },
      size: {
        md: 'min-h-11 px-4 text-[0.95rem]',
        lg: 'min-h-12 px-5 text-base',
        sm: 'min-h-9 px-3 text-sm',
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

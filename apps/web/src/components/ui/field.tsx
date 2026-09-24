import * as Label from '@radix-ui/react-label';
import { ChevronDown } from 'lucide-react';
import type {
  InputHTMLAttributes,
  ReactNode,
  SelectHTMLAttributes,
  TextareaHTMLAttributes,
} from 'react';
import { useId } from 'react';
import { cn } from '@/lib/utils';

const control =
  'w-full rounded-button border border-line bg-surface px-3.5 py-3 text-[1rem] text-ink shadow-xs placeholder:text-subtle transition-[border-color,box-shadow] duration-150 hover:border-[color-mix(in_oklab,var(--color-ink)_20%,transparent)] focus:border-accent focus:outline-none focus:ring-4 focus:ring-accent/15 disabled:opacity-50';

export interface FieldProps {
  label: string;
  hint?: ReactNode;
  error?: string | null;
  children: (id: string) => ReactNode;
  className?: string;
}

export function Field({ label, hint, error, children, className }: FieldProps) {
  const id = useId();
  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      <Label.Root htmlFor={id} className="text-sm font-medium text-muted">
        {label}
      </Label.Root>
      {children(id)}
      {hint && !error && <p className="text-xs leading-relaxed text-subtle">{hint}</p>}
      {error && (
        <p role="alert" className="text-xs leading-relaxed text-danger">
          {error}
        </p>
      )}
    </div>
  );
}

export function Input({ className, ...props }: InputHTMLAttributes<HTMLInputElement>) {
  return <input className={cn(control, className)} {...props} />;
}

export function Textarea({ className, ...props }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <textarea
      className={cn(control, 'min-h-28 resize-y leading-relaxed [field-sizing:content]', className)}
      {...props}
    />
  );
}

/** 端末標準の選択肢。見た目だけをそろえ、操作はOSに任せる（スマホで一番迷わない）。 */
export function Select({ className, children, ...props }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <div className="relative">
      <select className={cn(control, 'appearance-none pr-10', className)} {...props}>
        {children}
      </select>
      <ChevronDown
        className="pointer-events-none absolute right-3.5 top-1/2 size-4 -translate-y-1/2 text-muted"
        aria-hidden
      />
    </div>
  );
}

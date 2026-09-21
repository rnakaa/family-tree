import * as Dialog from '@radix-ui/react-dialog';
import type { ReactNode } from 'react';
import { Drawer } from 'vaul';
import { cn } from '@/lib/utils';

export interface SheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  children: ReactNode;
  /** スマホでは下から出るシート、PCでは右側のパネル（要件 6章）。 */
  compact: boolean;
  className?: string;
}

export function Sheet({ open, onOpenChange, title, children, compact, className }: SheetProps) {
  if (compact) {
    return (
      <Drawer.Root open={open} onOpenChange={onOpenChange} shouldScaleBackground={false}>
        <Drawer.Portal>
          <Drawer.Overlay className="fixed inset-0 z-40 bg-black/25" />
          <Drawer.Content
            className={cn(
              'fixed inset-x-0 bottom-0 z-50 flex max-h-[92dvh] flex-col rounded-t-[--radius-sheet] border-t border-line bg-surface shadow-[--shadow-panel] outline-none',
              className,
            )}
          >
            <div className="mx-auto mt-3 h-1 w-10 shrink-0 rounded-full bg-line" aria-hidden />
            <Drawer.Title className="sr-only">{title}</Drawer.Title>
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">{children}</div>
          </Drawer.Content>
        </Drawer.Portal>
      </Drawer.Root>
    );
  }

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange} modal={false}>
      <Dialog.Portal>
        <Dialog.Content
          className={cn(
            'fixed inset-y-3 right-3 z-40 flex w-[min(420px,calc(100vw-1.5rem))] flex-col overflow-hidden rounded-[--radius-card] border border-line bg-surface shadow-[--shadow-panel] outline-none',
            'data-[state=open]:animate-in data-[state=open]:slide-in-from-right-4 data-[state=open]:fade-in',
            className,
          )}
          onInteractOutside={(event) => event.preventDefault()}
        >
          <Dialog.Title className="sr-only">{title}</Dialog.Title>
          <div className="min-h-0 flex-1 overflow-y-auto">{children}</div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

export const Modal = Dialog;

export function ModalContent({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <Dialog.Portal>
      <Dialog.Overlay className="fixed inset-0 z-40 bg-black/25 backdrop-blur-[2px]" />
      <Dialog.Content
        className={cn(
          'fixed left-1/2 top-1/2 z-50 w-[min(520px,calc(100vw-2rem))] max-h-[90dvh] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-[--radius-card] border border-line bg-surface p-6 shadow-[--shadow-panel] outline-none',
          className,
        )}
      >
        {children}
      </Dialog.Content>
    </Dialog.Portal>
  );
}

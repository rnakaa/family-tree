import * as Dialog from '@radix-ui/react-dialog';
import { type ReactNode, useCallback, useRef, useState } from 'react';
import * as m from '@/paraglide/messages.js';
import { Button } from './button';
import { ModalContent } from './sheet';

interface ConfirmOptions {
  title: string;
  body?: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
}

/**
 * 取り返しのつきにくい操作の前に、ひと呼吸おく確認。
 * `const [confirm, dialog] = useConfirm()` として、dialog を描画しておく。
 */
export function useConfirm(): [(options: ConfirmOptions) => Promise<boolean>, ReactNode] {
  const [options, setOptions] = useState<ConfirmOptions | null>(null);
  const resolver = useRef<((value: boolean) => void) | null>(null);

  const confirm = useCallback((next: ConfirmOptions) => {
    setOptions(next);
    return new Promise<boolean>((resolve) => {
      resolver.current = resolve;
    });
  }, []);

  const settle = (value: boolean) => {
    resolver.current?.(value);
    resolver.current = null;
    setOptions(null);
  };

  const dialog = (
    <Dialog.Root open={options !== null} onOpenChange={(open) => !open && settle(false)}>
      <ModalContent className="w-[min(420px,calc(100vw-2rem))]">
        <Dialog.Title className="serif text-xl text-ink">{options?.title}</Dialog.Title>
        {options?.body && (
          <Dialog.Description asChild>
            <div className="mt-2 text-sm leading-relaxed text-muted">{options.body}</div>
          </Dialog.Description>
        )}
        <div className="mt-6 flex justify-end gap-2">
          <Button variant="ghost" onClick={() => settle(false)} autoFocus={options?.danger}>
            {options?.cancelLabel ?? m.cancel()}
          </Button>
          <Button
            variant={options?.danger ? 'danger' : 'primary'}
            onClick={() => settle(true)}
            autoFocus={!options?.danger}
          >
            {options?.confirmLabel ?? m.ok()}
          </Button>
        </div>
      </ModalContent>
    </Dialog.Root>
  );

  return [confirm, dialog];
}

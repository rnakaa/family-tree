import * as Dialog from '@radix-ui/react-dialog';
import {
  type ComponentProps,
  createContext,
  type ReactNode,
  use,
  useEffect,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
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
  /**
   * スマホのシートで、うしろの画面を暗くしてふさぐか（既定はふさぐ）。
   * ふさがないときは暗くせず、うしろを押しても閉じない（案内のカードを押すときなど）。
   */
  modal?: boolean;
  /** false のあいだは、下へ引いても、うしろを押しても閉じない（書きかけがあるとき）。 */
  dismissible?: boolean;
}

export function Sheet({
  open,
  onOpenChange,
  title,
  children,
  compact,
  className,
  modal = true,
  dismissible = true,
}: SheetProps) {
  if (compact) {
    return (
      <Drawer.Root
        open={open}
        onOpenChange={onOpenChange}
        shouldScaleBackground={false}
        modal={modal}
        dismissible={dismissible}
      >
        <Drawer.Portal>
          <Drawer.Overlay className="fixed inset-0 z-40 bg-black/30 backdrop-blur-[1px]" />
          {/* overflow-hidden だと、欄へ飛ぶときに中身ごとずれて、上の目次が隠れてしまう。 */}
          <Drawer.Content
            className={cn(
              'fixed inset-x-0 bottom-0 z-50 flex max-h-[94dvh] flex-col overflow-clip rounded-t-sheet bg-surface shadow-panel outline-none',
              className,
            )}
          >
            <div
              className="absolute left-1/2 top-2 z-20 h-1.5 w-11 -translate-x-1/2 rounded-full bg-white/80 shadow-[0_0_0_1px_rgb(0_0_0/0.06)] mix-blend-luminosity"
              aria-hidden
            />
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
            'fixed inset-y-3 right-3 z-40 flex w-[min(440px,calc(100vw-1.5rem))] animate-panel-in flex-col overflow-hidden rounded-[22px] border border-hairline bg-surface shadow-panel outline-none dark:border-line',
            className,
          )}
          onInteractOutside={(event) => event.preventDefault()}
        >
          <Dialog.Title className="sr-only">{title}</Dialog.Title>
          <div className="scroll-quiet min-h-0 flex-1 overflow-y-auto">{children}</div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

export const Modal = Dialog;

export function ModalContent({
  className,
  children,
  ...props
}: ComponentProps<typeof Dialog.Content>) {
  return (
    <Dialog.Portal>
      <Dialog.Overlay className="fixed inset-0 z-40 animate-fade-in bg-black/30 backdrop-blur-[3px]" />
      <Dialog.Content
        className={cn(
          'fixed left-1/2 top-1/2 z-50 max-h-[90dvh] w-[min(520px,calc(100vw-2rem))] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-[22px] border border-hairline bg-surface p-6 shadow-panel outline-none dark:border-line',
          className,
        )}
        {...props}
      >
        <div className="animate-pop-in">{children}</div>
      </Dialog.Content>
    </Dialog.Portal>
  );
}

const ActionsSlot = createContext<HTMLElement | null>(null);

/**
 * 中身が長くなる窓。中身だけがスクロールし、`ModalActions` に書いたボタンは、いつも窓の下に見えている。
 * スマホでキーボードが出ているあいだは、残った画面の中に窓を収める。
 */
export function ModalWithActions({ children }: { children: ReactNode }) {
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  const body = useRef<HTMLDivElement>(null);
  const room = useRoomAboveKeyboard();
  const height = room?.height;

  // 窓が縮むと、書いている欄がボタンの帯の下へ回ることがあるので、見えるところへ戻す。
  useEffect(() => {
    const field = document.activeElement;
    if (height && field && body.current?.contains(field)) field.scrollIntoView({ block: 'center' });
  }, [height]);

  return (
    <Dialog.Portal>
      <Dialog.Overlay className="fixed inset-0 z-40 animate-fade-in bg-black/30 backdrop-blur-[3px]" />
      <Dialog.Content
        className="fixed left-1/2 top-1/2 z-50 flex max-h-[90dvh] w-[min(520px,calc(100vw-2rem))] -translate-x-1/2 -translate-y-1/2 flex-col overflow-clip rounded-[22px] border border-hairline bg-surface shadow-panel outline-none dark:border-line"
        style={room ? { top: room.top + room.height / 2, maxHeight: room.height - 16 } : undefined}
      >
        <ActionsSlot value={slot}>
          <div
            ref={body}
            data-modal-body
            className="min-h-0 flex-1 scroll-py-6 overflow-y-auto overscroll-contain p-6 pb-5"
          >
            <div className="animate-pop-in">{children}</div>
          </div>
        </ActionsSlot>
        <div
          ref={setSlot}
          className="flex shrink-0 flex-col gap-2 border-t border-hairline px-6 py-3 empty:hidden dark:border-line"
        />
      </Dialog.Content>
    </Dialog.Portal>
  );
}

/** 窓の下に、いつも見えているボタンの帯。`ModalWithActions` の中で使う。 */
export function ModalActions({ children }: { children: ReactNode }) {
  const slot = use(ActionsSlot);
  return slot && createPortal(children, slot);
}

/** キーボードが画面の下を隠しているあいだの、残った画面。隠していなければ null。 */
function useRoomAboveKeyboard(): { top: number; height: number } | null {
  const [room, setRoom] = useState<{ top: number; height: number } | null>(null);
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;
    const update = () => {
      const { offsetTop: top, height, scale } = viewport;
      // 指で拡大しているときも小さくなるが、そのときは窓を動かさない。棒の出入りくらいの差も除く。
      const covered = scale < 1.05 && window.innerHeight - height > 120;
      setRoom((now) =>
        !covered ? null : now?.top === top && now.height === height ? now : { top, height },
      );
    };
    viewport.addEventListener('resize', update);
    viewport.addEventListener('scroll', update);
    update();
    return () => {
      viewport.removeEventListener('resize', update);
      viewport.removeEventListener('scroll', update);
    };
  }, []);
  return room;
}

import { useStore } from '@xyflow/react';
import { Frame, GitFork, Locate, Maximize2, Minus, Pencil, Plus, UserPlus } from 'lucide-react';
import type { ReactNode } from 'react';
import { Hint } from '@/components/ui/misc';
import { cn } from '@/lib/utils';
import * as m from '@/paraglide/messages.js';

export interface TreeControlsProps {
  canEdit: boolean;
  hasSelection: boolean;
  highlight: boolean;
  minimap: boolean;
  onLocateSelf: () => void;
  onFit: () => void;
  onZoom: (factor: number) => void;
  onResetZoom: () => void;
  onToggleMinimap: () => void;
  onToggleHighlight: () => void;
  onAddPerson: () => void;
  editing: boolean;
  onToggleEdit: () => void;
}

function ControlButton({
  label,
  onClick,
  children,
  disabled,
  pressed,
  className,
  shortcut,
  tour,
}: {
  label: string;
  onClick: () => void;
  children: ReactNode;
  disabled?: boolean;
  pressed?: boolean;
  className?: string;
  shortcut?: string;
  /** 案内ツアーの目印。 */
  tour?: string;
}) {
  return (
    <Hint label={label} side="left" shortcut={shortcut}>
      <button
        type="button"
        onClick={onClick}
        disabled={disabled}
        aria-label={label}
        aria-pressed={pressed}
        data-tour={tour}
        className={cn(
          'grid size-11 place-items-center rounded-[12px] text-ink transition-[background-color,color,transform] duration-150 hover:bg-sunken/80 active:scale-95 disabled:opacity-35 [&_svg]:size-[19px]',
          pressed && 'bg-accent-soft text-accent-strong dark:text-accent',
          className,
        )}
      >
        {children}
      </button>
    </Hint>
  );
}

/**
 * 家系図の操作（要件 8章「キャンバス操作」）。
 * 地図アプリと同じく右下にまとめ、親指でも届くようにする。
 * PCでは詳細パネルが開くと、その左へ寄る。
 */
export function TreeControls(props: TreeControlsProps) {
  return (
    <div
      className="pointer-events-none fixed bottom-[calc(5.75rem+env(safe-area-inset-bottom))] right-3 z-20 flex flex-col items-end gap-2 transition-[margin] duration-300 ease-[var(--ease-out-expo)] md:bottom-5 md:right-5"
      style={{ marginRight: 'var(--panel-offset, 0px)' }}
    >
      {props.hasSelection && (
        <div className="glass pointer-events-auto hidden animate-pop-in rounded-[16px] p-1 md:block">
          <ControlButton
            label={props.highlight ? m.tree_highlight_off() : m.tree_highlight()}
            onClick={props.onToggleHighlight}
            pressed={props.highlight}
          >
            <GitFork />
          </ControlButton>
        </div>
      )}

      <div className="glass pointer-events-auto flex flex-col rounded-[16px] p-1">
        <div className="hidden flex-col md:flex">
          <ControlButton label={m.tree_zoom_in()} onClick={() => props.onZoom(1.25)} shortcut="+">
            <Plus />
          </ControlButton>
          <Hint label={m.tree_zoom_reset()} side="left">
            <button
              type="button"
              onClick={props.onResetZoom}
              className="year min-h-7 rounded-[8px] text-[0.6875rem] font-medium text-muted transition-colors hover:bg-sunken/80 hover:text-ink"
              aria-label={m.tree_zoom_reset()}
            >
              <ZoomReadout />
            </button>
          </Hint>
          <ControlButton label={m.tree_zoom_out()} onClick={() => props.onZoom(0.8)} shortcut="−">
            <Minus />
          </ControlButton>
          <span className="mx-2 my-1 h-px bg-line" aria-hidden />
        </div>
        <ControlButton label={m.tree_fit()} onClick={props.onFit} shortcut="⇧1">
          <Maximize2 />
        </ControlButton>
        <ControlButton label={m.tree_me()} tour="tree-me" onClick={props.onLocateSelf}>
          <Locate />
        </ControlButton>
        <div className="hidden md:block">
          <ControlButton
            label={m.tree_minimap()}
            onClick={props.onToggleMinimap}
            pressed={props.minimap}
          >
            <Frame />
          </ControlButton>
        </div>
      </div>

      {props.canEdit && (
        <Hint label={m.tree_edit_open()} side="left">
          <button
            type="button"
            onClick={props.onToggleEdit}
            aria-pressed={props.editing}
            className={cn(
              'glass pointer-events-auto flex h-14 min-w-14 flex-col items-center justify-center gap-0.5 rounded-[18px] px-1.5 text-ink transition-[background-color,color,transform] duration-150 hover:bg-surface active:scale-95',
              props.editing && 'bg-accent text-on-accent hover:bg-accent dark:bg-accent',
            )}
          >
            <Pencil className="size-[19px]" aria-hidden />
            <span className="text-[0.6875rem] font-medium leading-tight">{m.edit()}</span>
          </button>
        </Hint>
      )}

      {props.canEdit && (
        <Hint label={m.tree_add_person()} side="left">
          <button
            type="button"
            onClick={props.onAddPerson}
            aria-label={m.tree_add_person()}
            className="pointer-events-auto grid size-14 place-items-center rounded-[18px] bg-accent text-on-accent shadow-[inset_0_1px_0_rgb(255_255_255/0.2),0_10px_30px_-8px_color-mix(in_oklab,var(--color-accent)_70%,transparent)] transition-transform duration-150 hover:scale-[1.04] active:scale-95"
          >
            <UserPlus className="size-6" aria-hidden />
          </button>
        </Hint>
      )}
    </div>
  );
}

/** いまの拡大率。React Flow の状態から直接読むので、動かしている間も親を描き直さない。 */
function ZoomReadout() {
  const zoom = useStore((state) => state.transform[2]);
  return <>{Math.round(zoom * 100)}%</>;
}

import { Link } from '@tanstack/react-router';
import {
  CalendarRange,
  Frame,
  Locate,
  Map as MapIcon,
  Maximize2,
  Minus,
  Plus,
  Search,
  Settings,
  UserPlus,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Hint } from '@/components/ui/misc';
import * as m from '@/paraglide/messages.js';

export interface ToolbarProps {
  onSearch: () => void;
  onLocateSelf: () => void;
  onFit: () => void;
  onZoom: (factor: number) => void;
  onAddPerson: () => void;
  onToggleMinimap: () => void;
  canLocateSelf: boolean;
  canEdit: boolean;
}

/**
 * 画面下部中央に浮かぶ小さな操作バー（要件 9章）。
 * 半透明＋すりガラスで、家系図の邪魔をしない。
 */
export function Toolbar({
  onSearch,
  onLocateSelf,
  onFit,
  onZoom,
  onAddPerson,
  onToggleMinimap,
  canLocateSelf,
  canEdit,
}: ToolbarProps) {
  return (
    <nav
      aria-label={m.app_name()}
      className="frosted pointer-events-auto flex items-center gap-1 rounded-full border border-line p-1.5 shadow-[--shadow-float]"
      style={{ marginBottom: 'env(safe-area-inset-bottom)' }}
    >
      <Hint label={m.search()}>
        <Button
          variant="ghost"
          size="icon"
          onClick={onSearch}
          aria-label={m.search()}
          className="rounded-full"
        >
          <Search className="size-5" aria-hidden />
        </Button>
      </Hint>

      <Hint label={m.tree_me()}>
        <Button
          variant="ghost"
          size="icon"
          onClick={onLocateSelf}
          disabled={!canLocateSelf}
          aria-label={m.tree_me()}
          className="rounded-full"
        >
          <Locate className="size-5" aria-hidden />
        </Button>
      </Hint>

      <Hint label={m.tree_fit()}>
        <Button
          variant="ghost"
          size="icon"
          onClick={onFit}
          aria-label={m.tree_fit()}
          className="rounded-full"
        >
          <Maximize2 className="size-5" aria-hidden />
        </Button>
      </Hint>

      <span className="mx-0.5 hidden h-6 w-px bg-line sm:block" aria-hidden />

      <div className="hidden items-center sm:flex">
        <Hint label={m.tree_zoom_out()}>
          <Button
            variant="ghost"
            size="icon"
            onClick={() => onZoom(0.8)}
            aria-label={m.tree_zoom_out()}
            className="rounded-full"
          >
            <Minus className="size-5" aria-hidden />
          </Button>
        </Hint>
        <Hint label={m.tree_zoom_in()}>
          <Button
            variant="ghost"
            size="icon"
            onClick={() => onZoom(1.25)}
            aria-label={m.tree_zoom_in()}
            className="rounded-full"
          >
            <Plus className="size-5" aria-hidden />
          </Button>
        </Hint>
        <Hint label={m.tree_minimap()}>
          <Button
            variant="ghost"
            size="icon"
            onClick={onToggleMinimap}
            aria-label={m.tree_minimap()}
            className="rounded-full"
          >
            <Frame className="size-5" aria-hidden />
          </Button>
        </Hint>
      </div>

      {canEdit && (
        <>
          <span className="mx-0.5 h-6 w-px bg-line" aria-hidden />
          <Hint label={m.tree_add_person()}>
            <Button
              variant="primary"
              size="icon"
              onClick={onAddPerson}
              aria-label={m.tree_add_person()}
              className="rounded-full"
            >
              <UserPlus className="size-5" aria-hidden />
            </Button>
          </Hint>
        </>
      )}

      <span className="mx-0.5 h-6 w-px bg-line" aria-hidden />

      <Hint label={m.nav_timeline()}>
        <Button variant="ghost" size="icon" asChild className="rounded-full">
          <Link to="/timeline" aria-label={m.nav_timeline()}>
            <CalendarRange className="size-5" aria-hidden />
          </Link>
        </Button>
      </Hint>

      <Hint label={m.nav_map()}>
        <Button variant="ghost" size="icon" asChild className="rounded-full">
          <Link to="/map" aria-label={m.nav_map()}>
            <MapIcon className="size-5" aria-hidden />
          </Link>
        </Button>
      </Hint>

      <Hint label={m.settings()}>
        <Button variant="ghost" size="icon" asChild className="rounded-full">
          <Link to="/settings" aria-label={m.settings()}>
            <Settings className="size-5" aria-hidden />
          </Link>
        </Button>
      </Hint>
    </nav>
  );
}

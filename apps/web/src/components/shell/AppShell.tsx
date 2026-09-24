import type { SessionUser } from '@family-tree/shared';
import type { ReactNode } from 'react';
import { CommandPaletteProvider } from './CommandPalette';
import { NavBar } from './NavBar';

/** ログイン後の画面すべてに共通する枠。移動の棒と、どこからでも開ける検索。 */
export function AppShell({ me, children }: { me: SessionUser; children: ReactNode }) {
  return (
    <CommandPaletteProvider me={me}>
      <NavBar />
      {children}
    </CommandPaletteProvider>
  );
}

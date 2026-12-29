import type { Locale } from '@family-tree/shared/pure';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { useCallback, useMemo } from 'react';
import { PageFallback } from '@/components/shell/PageShell';
import { useTreeLayout } from '@/components/tree/useTreeLayout';
import { Tree3D } from '@/components/tree3d/Tree3D';
import { api } from '@/lib/api';
import { useDisplaySettings } from '@/lib/display-settings';
import { getLocale } from '@/paraglide/runtime.js';

/** 立体の家系図（試作）。まだどこからもリンクしていない。/tree-3d を直接開いた人にだけ届く。 */
export function Tree3DPage() {
  const tree = useQuery({ queryKey: ['tree'], queryFn: api.tree });
  const [settings] = useDisplaySettings();
  const navigate = useNavigate();
  const input = useMemo(
    () => ({ startPersonId: tree.data?.rootPersonId ?? null }),
    [tree.data?.rootPersonId],
  );
  const { result } = useTreeLayout(tree.data, input);
  const onFlat = useCallback(
    () => void navigate({ to: '/', search: { person: undefined } }),
    [navigate],
  );
  if (!tree.data || !result) return <PageFallback />;
  return (
    <div className="fixed inset-0 bg-[#080607] pb-[calc(5rem+env(safe-area-inset-bottom))] md:pb-0 md:pt-20">
      <Tree3D
        payload={tree.data}
        layout={result}
        locale={getLocale() as Locale}
        calendar={settings.calendar}
        onFlat={onFlat}
      />
    </div>
  );
}

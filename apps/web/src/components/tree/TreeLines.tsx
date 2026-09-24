import type { LayoutResult } from '@family-tree/tree-layout';
import { useStore, ViewportPortal } from '@xyflow/react';
import { memo, useMemo } from 'react';
import { divorceMarks, familyPaths, marriagePath } from './lines';

// 婚姻線はアイコンの白い縁の下にもぐらせる（線はアイコンの下に敷いている）。
const ICON_RADIUS = 30;
const MARGIN = 600;

export interface TreeLinesProps {
  layout: LayoutResult;
  /** 強調表示（選んだ人の祖先と子孫）。空なら全部くっきり。 */
  highlighted: Set<string> | null;
}

/**
 * 線は自分で描く（要件 3章・8章）。React Flow のビューポートの中に
 * SVGを1枚だけ置き、画面に入っている線だけを描く。
 */
export const TreeLines = memo(function TreeLines({ layout, highlighted }: TreeLinesProps) {
  const [x, y, zoom] = useStore((state) => state.transform);
  const width = useStore((state) => state.width);
  const height = useStore((state) => state.height);

  const view = useMemo(
    () => ({
      left: (-x - MARGIN) / zoom,
      right: (-x + width + MARGIN) / zoom,
      top: (-y - MARGIN) / zoom,
      bottom: (-y + height + MARGIN) / zoom,
    }),
    [x, y, zoom, width, height],
  );

  const nodeById = useMemo(() => new Map(layout.nodes.map((node) => [node.id, node])), [layout]);

  const families = useMemo(
    () =>
      layout.families.filter(
        (edge) =>
          edge.right >= view.left &&
          edge.left <= view.right &&
          edge.childTopY >= view.top &&
          edge.originY <= view.bottom,
      ),
    [layout, view],
  );

  const marriages = useMemo(
    () =>
      layout.marriages.filter(
        (edge) =>
          edge.x2 >= view.left &&
          edge.x1 <= view.right &&
          edge.y >= view.top &&
          edge.y <= view.bottom,
      ),
    [layout, view],
  );

  const dim = (ids: (string | null | undefined)[]) =>
    highlighted ? (ids.some((id) => id && highlighted.has(id)) ? 1 : 0.16) : 1;
  // 強調しているときは、つながっている線だけをアクセント色にする。
  const tint = (opacity: number) =>
    highlighted && opacity === 1 ? { stroke: 'var(--color-accent)', strokeWidth: 2 } : {};

  return (
    <ViewportPortal>
      <svg
        className="pointer-events-none absolute left-0 top-0 overflow-visible"
        width={1}
        height={1}
        aria-hidden
      >
        <g
          fill="none"
          stroke="var(--color-branch)"
          strokeWidth={1.5}
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          {families.map((edge) => {
            const paths = familyPaths(edge);
            const opacity = dim(edge.links.map((link) => link.childNodeId));
            return (
              <g key={edge.id} opacity={opacity} {...tint(opacity)}>
                <path d={paths.spine} />
                {paths.branches.map((branch) => (
                  <path
                    key={branch.key}
                    d={branch.d}
                    strokeDasharray={branch.dashed ? '5 4' : undefined}
                  />
                ))}
              </g>
            );
          })}

          {marriages.map((edge) => {
            const a = nodeById.get(edge.aNodeId);
            const b = nodeById.get(edge.bNodeId);
            const opacity = dim([a?.id, b?.id]);
            return (
              <g key={edge.id} opacity={opacity} {...tint(opacity)}>
                <path
                  d={marriagePath(edge, ICON_RADIUS)}
                  strokeDasharray={edge.type === 'partnership' ? '5 4' : undefined}
                />
                {edge.endReason === 'divorce' &&
                  divorceMarks(edge).map((mark) => (
                    <line key={`${edge.id}-${mark.x1}`} {...mark} strokeWidth={1.5} />
                  ))}
              </g>
            );
          })}

          {layout.extraParentLinks.map((link) => (
            <path
              key={link.id}
              d={`M ${link.fromX} ${link.fromY} C ${link.fromX} ${(link.fromY + link.toY) / 2} ${link.toX} ${(link.fromY + link.toY) / 2} ${link.toX} ${link.toY}`}
              strokeDasharray="4 5"
              opacity={0.7}
            />
          ))}
        </g>
      </svg>
    </ViewportPortal>
  );
});

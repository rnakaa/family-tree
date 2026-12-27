import {
  defaultLayoutOptions,
  type LayoutResult,
  type MarriageEdge,
} from '@family-tree/tree-layout';
import { type ReactFlowState, useStore, ViewportPortal } from '@xyflow/react';
import { memo, useMemo } from 'react';
import { FULL_ZOOM, type LabelBottoms, NAME_ZOOM } from './labels';
import {
  childPath,
  divorceMarks,
  familyPaths,
  type Hop,
  hopFor,
  marriagePath,
  ownMarriages,
  samePersonPath,
} from './lines';

// 婚姻線はアイコンの白い縁の下にもぐらせる（線はアイコンの下に敷いている）。
const ICON_RADIUS = 34;
const { iconDiameter: ICON, labelGap: LABEL_GAP } = defaultLayoutOptions;
const MARGIN = 600;
/** 見えている範囲は、この刻み（画面の px）で見る。少し動いただけでは、線を選び直さない。 */
const STEP = 300;

/** 見えている範囲（図の座標）を文字にしたもの。同じ文字のあいだは描き直さない。 */
function viewKey({ transform: [x, y, zoom], width, height }: ReactFlowState): string {
  // 拡大率は 2 の何乗かで刻む（1/4 乗ごと）。
  const level = 2 ** (Math.floor(Math.log2(zoom) * 4) / 4);
  const snap = (value: number) => Math.floor(value / STEP) * STEP;
  return [
    (snap(-x) - MARGIN) / level,
    (snap(-x + width) + STEP + MARGIN) / level,
    (snap(-y) - MARGIN) / level,
    (snap(-y + height) + STEP + MARGIN) / level,
    level,
  ].join(' ');
}

type Detail = 'near' | 'far' | 'dot';

/** PersonNode と同じ段。名前の大きさが変わると、線の始まりも変わる。 */
function detailOf({ transform }: ReactFlowState): Detail {
  const zoom = transform[2];
  if (zoom >= FULL_ZOOM) return 'near';
  return zoom >= NAME_ZOOM ? 'far' : 'dot';
}

/** 線の始まり。片親なら名前のすぐ下から。名前を出さない遠目では、丸からつなげる。 */
function startY(
  line: { attachY: number; soloParentId: string | null },
  fallback: number,
  detail: Detail,
  labels: LabelBottoms,
): number {
  if (line.soloParentId === null || detail === 'dot') return line.attachY;
  const label = labels[line.soloParentId];
  return label ? line.attachY - ICON + label[detail] + LABEL_GAP : fallback;
}

export interface TreeLinesProps {
  layout: LayoutResult;
  labels: LabelBottoms;
  /** 強調表示（選んだ人の祖先と子孫）。空なら全部くっきり。 */
  highlighted: Set<string> | null;
  /** 自分と祖先。ここへつながる線は、いつも少し濃くする。 */
  ownNodeIds: Set<string> | null;
}

/** 夫婦の線と、離婚の印。色と太さは、置いた先の <g> に合わせる。 */
function MarriageLine({ edge, hop, width }: { edge: MarriageEdge; hop: Hop; width?: number }) {
  // 太い線では、丸い端がすき間を埋めないよう、そのぶん間をあける。
  const dash = width ? `5 ${width + 2.25}` : '5 4';
  return (
    <>
      <path
        d={marriagePath(edge, ICON_RADIUS, hop)}
        strokeDasharray={edge.type === 'partnership' ? dash : undefined}
      />
      {edge.endReason === 'divorce' &&
        divorceMarks(edge).map((mark) => (
          <line key={`${edge.id}-${mark.x1}`} {...mark} strokeWidth={1.5} />
        ))}
    </>
  );
}

/**
 * 線は自分で描く（要件 3章・8章）。React Flow のビューポートの中に
 * SVGを1枚だけ置き、画面に入っている線だけを描く。
 */
export const TreeLines = memo(function TreeLines({
  layout,
  labels,
  highlighted,
  ownNodeIds,
}: TreeLinesProps) {
  const key = useStore(viewKey);
  const view = useMemo(() => {
    const [left, right, top, bottom, level] = key.split(' ').map(Number) as [
      number,
      number,
      number,
      number,
      number,
    ];
    return { left, right, top, bottom, level, far: level < 0.2 };
  }, [key]);

  const nodeById = useMemo(() => new Map(layout.nodes.map((node) => [node.id, node])), [layout]);

  const families = useMemo(
    () =>
      layout.families.filter(
        (edge) =>
          edge.right >= view.left &&
          edge.left <= view.right &&
          edge.childTopY >= view.top &&
          edge.attachY <= view.bottom,
      ),
    [layout, view],
  );

  const detail = useStore(detailOf);
  const lines = useMemo(
    () =>
      families.map((edge) => ({ ...edge, originY: startY(edge, edge.originY, detail, labels) })),
    [families, detail, labels],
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

  const hop = hopFor(view.level);

  // 自分へつながる道。強調しているあいだは、そちらを優先する。
  const ownIds = highlighted ? null : ownNodeIds;
  const ownCouples = useMemo(() => ownMarriages(layout, ownIds), [layout, ownIds]);
  const ownWidth = Math.max(2.5, 1.9 / view.level);
  const isOwn = (link: { childNodeId: string }) => !!ownIds?.has(link.childNodeId);

  const samePerson = useMemo(
    () =>
      layout.samePersonLinks.filter(
        ({ x1, x2, y, y1, y2 }) =>
          Math.max(x1, x2) >= view.left &&
          Math.min(x1, x2) <= view.right &&
          Math.max(y1, y2) >= view.top &&
          y <= view.bottom,
      ),
    [layout, view],
  );

  const dim = (ids: (string | null | undefined)[]) =>
    highlighted ? (ids.some((id) => id && highlighted.has(id)) ? 1 : 0.16) : 1;
  // 強調しているときは、つながっている線だけをアクセント色にする。
  const tint = (opacity: number) =>
    highlighted && opacity === 1 ? { stroke: 'var(--color-accent)', strokeWidth: 2.25 } : {};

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
          stroke="var(--tree-line)"
          // 縮めても線が消えないよう、画面での太さを保つ（図の中で、そのぶん太く描く）。
          strokeWidth={Math.max(1.75, 1.1 / view.level)}
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          {lines.map((edge) => {
            const paths = familyPaths(edge, hop);
            const opacity = dim(edge.links.map((link) => link.childNodeId));
            return (
              <g key={edge.id} opacity={opacity} {...tint(opacity)}>
                <path d={paths.spine} />
                {paths.branches.map((branch) => (
                  <path
                    key={branch.key}
                    d={branch.d}
                    strokeDasharray={branch.dashed && !view.far ? '5 4' : undefined}
                  />
                ))}
              </g>
            );
          })}

          {/* 光る夫婦の線は、下に重ねず、あとで1本だけ描く（破線のすき間から下の線が見えないように）。 */}
          {marriages
            .filter((edge) => !ownCouples.has(edge.id))
            .map((edge) => {
              const opacity = dim([nodeById.get(edge.aNodeId)?.id, nodeById.get(edge.bNodeId)?.id]);
              return (
                <g key={edge.id} opacity={opacity} {...tint(opacity)}>
                  <MarriageLine edge={edge} hop={hop} />
                </g>
              );
            })}

          {/* 2か所に出ている同じ人。点線の橋で結び、別の家系図に見えないようにする。 */}
          {samePerson.map((link) => {
            const width = Math.max(2, 1.4 / view.level);
            return (
              <path
                key={link.id}
                d={samePersonPath(link)}
                className="tree-line--same"
                strokeWidth={width}
                strokeDasharray={`${width * 2.5} ${width * 3}`}
                opacity={dim([link.ghostNodeId, link.primaryNodeId])}
              />
            );
          })}

          {/* 夫婦の線から子へ分かれるところの、小さな結び目。 */}
          {!view.far &&
            lines
              .filter((edge) => !edge.links.some(isOwn))
              .map((edge) => (
                <circle
                  key={`knot-${edge.id}`}
                  cx={edge.originX}
                  cy={edge.originY}
                  r={3.25}
                  className="tree-knot"
                  opacity={dim(edge.links.map((link) => link.childNodeId))}
                />
              ))}

          {layout.extraParentLinks.map((link) => {
            const fromY = startY(link, link.fromY, detail, labels);
            const midY = (fromY + link.toY) / 2;
            return (
              <path
                key={link.id}
                d={`M ${link.fromX} ${fromY} C ${link.fromX} ${midY} ${link.toX} ${midY} ${link.toX} ${link.toY}`}
                strokeDasharray="4 5"
                opacity={0.7}
              />
            );
          })}

          {/* 自分へつながる道。光らない線や結び目に隠れないよう、いちばん上に描く。 */}
          {ownIds && (
            <g className="tree-line--own" strokeWidth={ownWidth}>
              {marriages
                .filter((edge) => ownCouples.has(edge.id))
                .map((edge) => (
                  <MarriageLine key={edge.id} edge={edge} hop={hop} width={ownWidth} />
                ))}
              {lines.flatMap((edge) =>
                edge.links
                  .filter(isOwn)
                  .map((link) => (
                    <path
                      key={`${edge.id}-${link.childNodeId}`}
                      d={childPath(edge, link, hop)}
                      strokeDasharray={link.relation === 'biological' ? undefined : '5 4'}
                    />
                  )),
              )}
              {!view.far &&
                lines
                  .filter((edge) => edge.links.some(isOwn))
                  .map((edge) => (
                    <circle
                      key={`knot-${edge.id}`}
                      cx={edge.originX}
                      cy={edge.originY}
                      r={3.25}
                      className="tree-knot"
                    />
                  ))}
            </g>
          )}
        </g>
      </svg>
    </ViewportPortal>
  );
});

import { defaultLayoutOptions, type LayoutResult } from '@family-tree/tree-layout';
import { type ReactFlowState, useStore, ViewportPortal } from '@xyflow/react';
import { memo, useMemo } from 'react';
import { FULL_ZOOM, type LabelBottoms, NAME_ZOOM } from './labels';
import {
  childPath,
  divorceMark,
  familyPaths,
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

export interface TreeView {
  left: number;
  right: number;
  top: number;
  bottom: number;
  /** 拡大率（1/4 乗ごとに刻んだもの）。 */
  level: number;
  far: boolean;
}

/** 見えている範囲。少し動いただけでは変わらないので、これを使う部品は描き直しが少ない。 */
export function useTreeView(): TreeView {
  const key = useStore(viewKey);
  return useMemo(() => {
    const [left, right, top, bottom, level] = key.split(' ').map(Number) as [
      number,
      number,
      number,
      number,
      number,
    ];
    return { left, right, top, bottom, level, far: level < 0.2 };
  }, [key]);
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
  const view = useTreeView();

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

  /** 子への線が下りるところ。離婚の印を、そこに重ねる。結び目は、印に埋もれるので描かない。 */
  const stems = useMemo(
    () => new Map(lines.map((edge) => [edge.id.slice(2), { x: edge.originX, y: edge.originY }])),
    [lines],
  );
  const divorced = useMemo(
    () =>
      new Set(
        marriages.filter((edge) => edge.endReason === 'divorce').map((edge) => `f-${edge.id}`),
      ),
    [marriages],
  );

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
          {/* 2か所に出ている同じ人。親子や夫婦の線と間違えないよう、淡い光の帯で結ぶ。 */}
          {samePerson.map((link) => {
            const width = Math.max(1, 0.7 / view.level);
            return (
              <g
                key={link.id}
                className="tree-line--same"
                opacity={dim([link.ghostNodeId, link.primaryNodeId])}
              >
                {[13, 8, 4].map((step) => (
                  <path key={step} d={samePersonPath(link)} strokeWidth={width * step} />
                ))}
              </g>
            );
          })}

          {lines.map((edge) => {
            const paths = familyPaths(edge, hop);
            const opacity = dim(edge.links.map((link) => link.childNodeId));
            return (
              <g key={edge.id} opacity={opacity} {...tint(opacity)}>
                <path d={paths.spine} />
                {paths.branches.map((branch) => (
                  <path key={branch.key} d={branch.d} />
                ))}
              </g>
            );
          })}

          {/* 光る夫婦の線は、下に重ねず、あとで1本だけ描く。 */}
          {marriages
            .filter((edge) => !ownCouples.has(edge.id))
            .map((edge) => {
              const opacity = dim([nodeById.get(edge.aNodeId)?.id, nodeById.get(edge.bNodeId)?.id]);
              return (
                <g key={edge.id} opacity={opacity} {...tint(opacity)}>
                  <path d={marriagePath(edge, ICON_RADIUS, hop)} />
                </g>
              );
            })}

          {/* 夫婦の線から子へ分かれるところの、小さな結び目。 */}
          {!view.far &&
            lines
              .filter((edge) => !edge.links.some(isOwn) && !divorced.has(edge.id))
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
                opacity={dim([link.childNodeId])}
              />
            );
          })}

          {/* 自分へつながる道。光らない線や結び目に隠れないよう、いちばん上に描く。 */}
          {ownIds && (
            <g className="tree-line--own" strokeWidth={ownWidth}>
              {marriages
                .filter((edge) => ownCouples.has(edge.id))
                .map((edge) => (
                  <path key={edge.id} d={marriagePath(edge, ICON_RADIUS, hop)} />
                ))}
              {lines.flatMap((edge) =>
                edge.links
                  .filter(isOwn)
                  .map((link) => (
                    <path key={`${edge.id}-${link.childNodeId}`} d={childPath(edge, link, hop)} />
                  )),
              )}
              {!view.far &&
                lines
                  .filter((edge) => edge.links.some(isOwn) && !divorced.has(edge.id))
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

          {/* 離婚の印。光る道よりも上に描く。線は切らない（子との縁は切れていないので）。 */}
          {marriages
            .filter((edge) => edge.endReason === 'divorce')
            .map((edge) => {
              const stem = stems.get(edge.id);
              const mark = divorceMark(edge, stem ?? null, view.level);
              return (
                <path
                  key={edge.id}
                  d={mark.d}
                  className="tree-divorce"
                  data-divorce={edge.unionId}
                  strokeWidth={mark.stroke}
                  opacity={dim([edge.aNodeId, edge.bNodeId])}
                />
              );
            })}
        </g>
      </svg>
    </ViewportPortal>
  );
});

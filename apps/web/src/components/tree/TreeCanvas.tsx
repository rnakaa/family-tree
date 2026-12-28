import type { TreePayload } from '@family-tree/shared/pure';
import type { LayoutResult } from '@family-tree/tree-layout';
import { defaultLayoutOptions } from '@family-tree/tree-layout';
import {
  Background,
  BackgroundVariant,
  MiniMap,
  type Node,
  ReactFlow,
  type ReactFlowInstance,
  useReactFlow,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { DisplayContext } from '@/lib/display';
import { prefersReducedMotion } from '@/lib/utils';
import * as m from '@/paraglide/messages.js';
import { clearOf, closeFamily, elders, frameFamily, type Pane, reveal } from './framing';
import { bloodline } from './kin';
import type { LabelBottoms } from './labels';
import { PersonNode, type PersonNodeData } from './PersonNode';
import './tree.css';
import { TreeLines } from './TreeLines';
import { UnionNotes } from './UnionNotes';

const nodeTypes = { person: PersonNode };
// ノードの箱の大きさは配置計算と必ず同じ値を使う。
// ここがずれると、アイコンだけが線からずれて見える。
const NODE_WIDTH = defaultLayoutOptions.nodeWidth;
const NODE_HEIGHT = defaultLayoutOptions.nodeHeight;
const ICON = defaultLayoutOptions.iconDiameter;
/** 横に広い家系図でも、「全体」で端まで入るところまで縮められる。 */
const MIN_ZOOM = 0.015;
/** スマホの「全体」は、ここまでしか縮めない。 */
const SMALLEST_USEFUL = 0.05;
/** PCの詳細パネルの幅（右の余白を含む）。 */
const PANEL = 480;

const easeInOut = (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);
const easeOut = (t: number) => 1 - (1 - t) ** 3;

/** 見せてよい範囲の外側の余白。 */
const paddingOf = (pane: Pane) => ({
  left: `${pane.left}px` as const,
  top: `${pane.top}px` as const,
  right: `${window.innerWidth - pane.right}px` as const,
  bottom: `${window.innerHeight - pane.bottom}px` as const,
});

export interface TreeCanvasProps {
  payload: TreePayload;
  layout: LayoutResult;
  /** 名前の下端。片親の線をその下から描く。 */
  labels: LabelBottoms;
  context: DisplayContext;
  selectedPersonId: string | null;
  /** ログインしている本人（アイコンに小さな印を付ける）。 */
  selfPersonId?: string | null;
  highlightedPersonIds: Set<string> | null;
  showMinimap: boolean;
  /** 最初に画面の真ん中に置く人物。ログイン直後に自分の位置が出るようにする（要件 5章）。 */
  initialFocusPersonId?: string | null;
  /** isGhost は、同じ人がもう1か所に出ているほう（分身）を押したとき。 */
  onSelect: (personId: string, isGhost: boolean) => void;
  /** 何もないところ（か線の上）をたたいたとき。図の座標と、いまの拡大率も渡す。 */
  onPaneClick?: (at: { x: number; y: number }, zoom: number) => void;
  /** 親側を畳む・また開く。 */
  onToggleParents: (personId: string) => void;
  onReady?: (api: TreeCanvasApi) => void;
  /** 編集中。図に重ねる部品（つまみなど）は children で渡す。 */
  editing?: boolean;
  /** つなぐ先を選んでいるあいだの、つなげる人。ほかの人は暗くする。 */
  reachable?: Set<string> | null;
  /** つなぎ替えたばかりの人。 */
  markedPersonId?: string | null;
  children?: ReactNode;
}

export interface TreeCanvasApi {
  /** 弧を描くように、いったん引いてから寄る（要件 8章）。 */
  focusPerson: (personId: string, withPanel?: boolean) => void;
  /** 詳細パネルに隠れるときだけ、見えるところまで寄せる。 */
  revealPerson: (personId: string, withPanel?: boolean) => void;
  /** 編集中のカードに隠れるときだけ、カードの外へずらす。 */
  keepClear: (personId: string, card: Pane) => void;
  /** これから並びが変わる。この人を、画面の同じところに留める。 */
  hold: (personId: string) => void;
  fit: () => void;
  zoomBy: (factor: number) => void;
  resetZoom: () => void;
}

export function TreeCanvas({
  payload,
  layout,
  labels,
  context,
  selectedPersonId,
  selfPersonId,
  highlightedPersonIds,
  showMinimap,
  initialFocusPersonId,
  onSelect,
  onPaneClick,
  onToggleParents,
  onReady,
  editing = false,
  reachable = null,
  markedPersonId = null,
  children,
}: TreeCanvasProps) {
  const flow = useReactFlow();
  const [instance, setInstance] = useState<ReactFlowInstance | null>(null);
  const fittedFor = useRef<string | null>(null);

  const personById = useMemo(
    () => new Map(payload.persons.map((person) => [person.id, person])),
    [payload],
  );

  const highlightedNodeIds = useMemo(() => {
    if (!highlightedPersonIds) return null;
    const ids = new Set<string>();
    for (const node of layout.nodes) if (highlightedPersonIds.has(node.personId)) ids.add(node.id);
    return ids;
  }, [highlightedPersonIds, layout]);

  // 自分へつながる道（自分と、親・祖父母…）。線を少し濃くして、どこから来たかが目で追えるようにする。
  const ownNodeIds = useMemo(() => {
    if (!selfPersonId) return null;
    const line = bloodline(payload, selfPersonId, 'ancestors');
    return new Set(layout.nodes.filter((node) => line.has(node.personId)).map((node) => node.id));
  }, [payload, layout, selfPersonId]);

  /** 畳んだ・開いた人。図を並べ直しても、画面の同じところに留める。 */
  const held = useRef<string | null>(null);
  const toggleParents = useCallback(
    (personId: string) => {
      held.current = personId;
      onToggleParents(personId);
    },
    [onToggleParents],
  );

  const nodes = useMemo<Node<PersonNodeData>[]>(() => {
    return layout.nodes.flatMap((node) => {
      const person = personById.get(node.personId);
      if (!person) return [];
      return [
        {
          id: node.id,
          type: 'person' as const,
          position: { x: node.x - NODE_WIDTH / 2, y: node.y - ICON / 2 },
          // 大きさを先に伝える。伝えないと React Flow は、内容が変わるたびに
          // 大きさを測ろうとして全員を描き直し、人数が多いと画面が固まる。
          measured: { width: NODE_WIDTH, height: NODE_HEIGHT },
          handles: [],
          draggable: false,
          selectable: true,
          data: {
            person,
            context,
            isGhost: node.isGhost,
            hasHiddenParents: node.hasHiddenParents,
            // 編集中は、線のつまみと重なるので、畳むボタンを出さない。
            canHideParents: node.canHideParents && !editing,
            selected: selectedPersonId === node.personId,
            isSelf: !!selfPersonId && selfPersonId === node.personId,
            dimmed: reachable
              ? !reachable.has(node.personId)
              : highlightedNodeIds
                ? !highlightedNodeIds.has(node.id)
                : false,
            marked: markedPersonId === node.personId,
            onToggleParents: toggleParents,
          },
        },
      ];
    });
  }, [
    layout,
    personById,
    context,
    selectedPersonId,
    selfPersonId,
    highlightedNodeIds,
    toggleParents,
    editing,
    reachable,
    markedPersonId,
  ]);

  /** ナビと詳細パネルに隠れない範囲。 */
  const paneOf = useCallback(
    (withPanel: boolean): Pane => {
      const { innerWidth: width, innerHeight: height } = window;
      if (width < 768)
        return { left: 8, top: editing ? 92 : 76, right: width - 8, bottom: height - 112 };
      // 編集中は、上の棒の下に人が隠れないようにする。
      return {
        left: 24,
        top: editing ? 150 : 92,
        right: width - (withPanel ? PANEL : 92),
        bottom: height - 28,
      };
    },
    [editing],
  );

  const focusPerson = useCallback(
    (personId: string, withPanel = true) => {
      const node = layout.nodes.find((item) => item.id === layout.primaryNodeByPerson[personId]);
      if (!node) return;
      const pane = paneOf(withPanel);
      const zoom = Math.min(1.15, Math.max(1, flow.getZoom()));
      const now = flow.getViewport();
      const to = {
        x: (pane.left + pane.right) / 2 - node.x * zoom,
        y: pane.top + (pane.bottom - pane.top) * 0.46 - node.y * zoom,
        zoom,
      };
      // 遠い人ほど、少し長くかける。間を引いて見せるのは、d3 の補間に任せる。
      const far = Math.hypot(to.x - now.x, to.y - now.y) / Math.max(window.innerWidth, 1);
      const duration = prefersReducedMotion() ? 0 : Math.min(1400, 480 + far * 260);
      void flow.setViewport(to, { duration, ease: easeInOut });
    },
    [flow, layout, paneOf],
  );

  const api = useMemo<TreeCanvasApi>(
    () => ({
      focusPerson,
      hold: (personId) => {
        held.current = personId;
      },
      keepClear: (personId, card) => {
        const node = layout.nodes.find((item) => item.id === layout.primaryNodeByPerson[personId]);
        const to = node && clearOf(flow.getViewport(), node, card);
        if (to)
          void flow.setViewport(to, { duration: prefersReducedMotion() ? 0 : 320, ease: easeOut });
      },
      revealPerson: (personId, withPanel = true) => {
        const node = layout.nodes.find((item) => item.id === layout.primaryNodeByPerson[personId]);
        const to = node && reveal(flow.getViewport(), node, paneOf(withPanel));
        if (to)
          void flow.setViewport(to, { duration: prefersReducedMotion() ? 0 : 420, ease: easeOut });
      },
      fit: () => {
        const pane = paneOf(false);
        // スマホで横に長い家系図を全部入れると点も見えないので、自分のまわりを広く見せるところで止める。
        const room = (pane.right - pane.left) / layout.bounds.width;
        if (room < SMALLEST_USEFUL && window.innerWidth < 768) {
          const me = layout.nodes.find(
            (item) => selfPersonId && item.id === layout.primaryNodeByPerson[selfPersonId],
          );
          const { minX, maxX, minY, maxY } = layout.bounds;
          void flow.setCenter(me?.x ?? (minX + maxX) / 2, (minY + maxY) / 2, {
            zoom: SMALLEST_USEFUL,
            duration: prefersReducedMotion() ? 0 : 700,
            ease: easeInOut,
          });
          return;
        }
        void flow.fitView({
          duration: prefersReducedMotion() ? 0 : 700,
          ease: easeInOut,
          minZoom: MIN_ZOOM,
          maxZoom: 1.1,
          padding: paddingOf(pane),
        });
      },
      zoomBy: (factor: number) =>
        flow.zoomTo(Math.min(4, Math.max(MIN_ZOOM, flow.getZoom() * factor)), { duration: 220 }),
      resetZoom: () => flow.zoomTo(1, { duration: prefersReducedMotion() ? 0 : 240 }),
    }),
    [flow, focusPerson, layout, paneOf, selfPersonId],
  );

  useEffect(() => {
    onReady?.(api);
  }, [api, onReady]);

  // 最初に開いたときだけ位置を決める。編集のたびに図を動かさない。
  useEffect(() => {
    if (!instance) return;
    if (fittedFor.current !== null) return;
    fittedFor.current = 'done';
    const pane = paneOf(false);
    const view =
      initialFocusPersonId &&
      frameFamily(layout, initialFocusPersonId, closeFamily(payload, initialFocusPersonId), pane, {
        min: window.innerWidth < 768 ? 0.6 : 0.74,
        above: elders(payload, initialFocusPersonId),
      });
    if (view) void instance.setViewport(view);
    // 上の棒や操作の下に、いちばん上の先祖が隠れないようにする。
    else
      void instance.fitView({
        padding: paddingOf(pane),
        duration: 0,
        minZoom: MIN_ZOOM,
        maxZoom: 1.1,
      });
  }, [instance, layout, payload, initialFocusPersonId, paneOf]);

  // 先祖が増えると、全員の座標が下や右へずれる。見ていた人（畳んだ人・選んでいる人・
  // 画面の真ん中に近い人の順）を同じところに留めて、図が飛んだように見せない。
  const shown = useRef(layout);
  useEffect(() => {
    const before = shown.current;
    shown.current = layout;
    if (before === layout || fittedFor.current === null) return;
    const placeIn = (from: LayoutResult, personId: string | null) => {
      const id = personId && from.primaryNodeByPerson[personId];
      return id ? from.nodes.find((node) => node.id === id) : undefined;
    };
    const view = flow.getViewport();
    const centerX = (window.innerWidth / 2 - view.x) / view.zoom;
    const centerY = (window.innerHeight / 2 - view.y) / view.zoom;
    const nearest = before.nodes
      .filter((node) => !node.isGhost && layout.primaryNodeByPerson[node.personId])
      .reduce<{ id: string; far: number } | null>((best, node) => {
        const far = Math.hypot(node.x - centerX, node.y - centerY);
        return !best || far < best.far ? { id: node.personId, far } : best;
      }, null);
    for (const id of [held.current, selectedPersonId, nearest?.id ?? null]) {
      const from = placeIn(before, id);
      const to = placeIn(layout, id);
      if (!from || !to) continue;
      const dx = (from.x - to.x) * view.zoom;
      const dy = (from.y - to.y) * view.zoom;
      if (dx || dy) void flow.setViewport({ ...view, x: view.x + dx, y: view.y + dy });
      break;
    }
    held.current = null;
  }, [flow, layout, selectedPersonId]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (
        event.target instanceof HTMLElement &&
        ['INPUT', 'TEXTAREA'].includes(event.target.tagName)
      )
        return;
      if (event.shiftKey && event.key === '!') api.fit();
      else if (event.key === '+' || event.key === '=') api.zoomBy(1.25);
      else if (event.key === '-') api.zoomBy(0.8);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [api]);

  return (
    <ReactFlow
      nodes={nodes}
      edges={[]}
      nodeTypes={nodeTypes}
      onInit={setInstance}
      onNodeClick={(_, node) => {
        const data = node.data as PersonNodeData;
        onSelect(data.person.id, data.isGhost);
      }}
      onPaneClick={(event) =>
        onPaneClick?.(
          flow.screenToFlowPosition({ x: event.clientX, y: event.clientY }),
          flow.getZoom(),
        )
      }
      onlyRenderVisibleElements
      minZoom={MIN_ZOOM}
      maxZoom={4}
      zoomOnDoubleClick
      panOnScroll
      panOnDrag
      selectionOnDrag={false}
      nodesDraggable={false}
      nodesConnectable={false}
      elementsSelectable
      proOptions={{ hideAttribution: true }}
      className="tree-canvas"
      aria-label={m.nav_tree()}
    >
      <Background variant={BackgroundVariant.Dots} gap={28} size={1.2} color="var(--tree-dot)" />
      <TreeLines
        labels={labels}
        layout={layout}
        highlighted={highlightedNodeIds}
        ownNodeIds={ownNodeIds}
      />
      {!editing && <UnionNotes payload={payload} layout={layout} context={context} />}
      {children}
      {showMinimap && (
        <MiniMap
          pannable
          zoomable
          position="bottom-left"
          className="!bottom-3 !left-3 hidden md:block"
          nodeStrokeWidth={0}
          nodeBorderRadius={20}
          ariaLabel={null}
        />
      )}
    </ReactFlow>
  );
}

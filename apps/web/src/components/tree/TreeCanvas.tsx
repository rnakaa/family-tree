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
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { DisplayContext } from '@/lib/display';
import { prefersReducedMotion } from '@/lib/utils';
import * as m from '@/paraglide/messages.js';
import { PersonNode, type PersonNodeData } from './PersonNode';
import { TreeLines } from './TreeLines';

const nodeTypes = { person: PersonNode };
// ノードの箱の大きさは配置計算と必ず同じ値を使う。
// ここがずれると、アイコンだけが線からずれて見える。
const NODE_WIDTH = defaultLayoutOptions.nodeWidth;
const ICON = defaultLayoutOptions.iconDiameter;

export interface TreeCanvasProps {
  payload: TreePayload;
  layout: LayoutResult;
  context: DisplayContext;
  selectedPersonId: string | null;
  /** ログインしている本人（アイコンに小さな印を付ける）。 */
  selfPersonId?: string | null;
  highlightedPersonIds: Set<string> | null;
  showMinimap: boolean;
  /** 最初に画面の真ん中に置く人物。ログイン直後に自分の位置が出るようにする（要件 5章）。 */
  initialFocusPersonId?: string | null;
  onSelect: (personId: string) => void;
  /** 何もないところをたたいたとき（選択を外す）。 */
  onPaneClick?: () => void;
  onExpandParents: (personId: string) => void;
  onReady?: (api: TreeCanvasApi) => void;
}

export interface TreeCanvasApi {
  /** 一度引いてから寄る、落ち着いた移動（要件 8章）。 */
  focusPerson: (personId: string) => void;
  fit: () => void;
  zoomBy: (factor: number) => void;
  resetZoom: () => void;
}

export function TreeCanvas({
  payload,
  layout,
  context,
  selectedPersonId,
  selfPersonId,
  highlightedPersonIds,
  showMinimap,
  initialFocusPersonId,
  onSelect,
  onPaneClick,
  onExpandParents,
  onReady,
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

  const nodes = useMemo<Node<PersonNodeData>[]>(() => {
    return layout.nodes.flatMap((node) => {
      const person = personById.get(node.personId);
      if (!person) return [];
      return [
        {
          id: node.id,
          type: 'person' as const,
          position: { x: node.x - NODE_WIDTH / 2, y: node.y - ICON / 2 },
          draggable: false,
          selectable: true,
          data: {
            person,
            context,
            isGhost: node.isGhost,
            hasHiddenParents: node.hasHiddenParents,
            selected: selectedPersonId === node.personId,
            isSelf: !!selfPersonId && selfPersonId === node.personId,
            dimmed: highlightedNodeIds ? !highlightedNodeIds.has(node.id) : false,
            onExpandParents,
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
    onExpandParents,
  ]);

  const focusPerson = useCallback(
    (personId: string) => {
      const nodeId = layout.primaryNodeByPerson[personId];
      const node = layout.nodes.find((candidate) => candidate.id === nodeId);
      if (!node) return;
      if (prefersReducedMotion()) {
        flow.setCenter(node.x, node.y, { zoom: 1, duration: 0 });
        return;
      }
      // いったん引いて全体の位置関係を見せてから、目的の人に寄る。
      const current = flow.getZoom();
      flow.zoomTo(Math.max(0.28, current * 0.55), { duration: 240 });
      window.setTimeout(() => flow.setCenter(node.x, node.y, { zoom: 1, duration: 560 }), 260);
    },
    [flow, layout],
  );

  const api = useMemo<TreeCanvasApi>(
    () => ({
      focusPerson,
      fit: () => flow.fitView({ duration: prefersReducedMotion() ? 0 : 420, padding: 0.18 }),
      zoomBy: (factor: number) =>
        flow.zoomTo(Math.min(4, Math.max(0.05, flow.getZoom() * factor)), { duration: 180 }),
      resetZoom: () => flow.zoomTo(1, { duration: prefersReducedMotion() ? 0 : 240 }),
    }),
    [flow, focusPerson],
  );

  useEffect(() => {
    onReady?.(api);
  }, [api, onReady]);

  // 最初に開いたときだけ位置を決める。編集のたびに図を動かさない。
  useEffect(() => {
    if (!instance) return;
    if (fittedFor.current !== null) return;
    fittedFor.current = 'done';
    const nodeId = initialFocusPersonId
      ? layout.primaryNodeByPerson[initialFocusPersonId]
      : undefined;
    const node = nodeId ? layout.nodes.find((candidate) => candidate.id === nodeId) : undefined;
    if (node) instance.setCenter(node.x, node.y, { zoom: 0.9, duration: 0 });
    else instance.fitView({ padding: 0.18, duration: 0 });
  }, [instance, layout, initialFocusPersonId]);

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
        onSelect(data.person.id);
      }}
      onPaneClick={onPaneClick}
      onlyRenderVisibleElements
      minZoom={0.05}
      maxZoom={4}
      zoomOnDoubleClick
      panOnScroll
      panOnDrag
      selectionOnDrag={false}
      nodesDraggable={false}
      nodesConnectable={false}
      elementsSelectable
      proOptions={{ hideAttribution: true }}
      className="bg-paper"
      aria-label={m.nav_tree()}
    >
      <Background
        variant={BackgroundVariant.Dots}
        gap={26}
        size={1.3}
        color="color-mix(in oklab, var(--color-ink) 16%, transparent)"
      />
      <TreeLines layout={layout} highlighted={highlightedNodeIds} />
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

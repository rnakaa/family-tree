import { defaultLayoutOptions, type LayoutResult } from '@family-tree/tree-layout';
import { useReactFlow, useStore } from '@xyflow/react';
import { Link2 } from 'lucide-react';
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useMediaQuery } from '@/lib/media';
import { cn } from '@/lib/utils';
import * as m from '@/paraglide/messages.js';
import { NAME_ZOOM } from '../labels';
import { childPath, marriagePath } from '../lines';
import { useTreeView } from '../TreeLines';
import { coupleMiddles, dragPath, edgePan, type Point, targetAt } from './geometry';
import { type Grip, outcomeOf, type Target } from './links';
import type { TreeEdit } from './useTreeEdit';
import { parentsText } from './words';

const ICON = defaultLayoutOptions.iconDiameter;
const RADIUS = ICON / 2;
/** これだけ動かしたら、押したのではなく、引いている。 */
const DRAG_START = 5;
/** つなぐ先が、これだけ近ければ吸い付く（画面の px）。 */
const SNAP = 26;

/**
 * 人のつまみを出す所（丸の右下）。名前にも、夫婦の線にも重ならない。
 * 小さく見ているときは、丸の真ん中を押せるように、つまみのほうを外へ離す。
 */
const personGrip = (node: Point, size: number): Point => {
  const far = Math.max(RADIUS * 1.08, RADIUS * 0.45 + size / 2);
  return { x: node.x + far * 0.74, y: node.y + far * 0.67 };
};

/**
 * 編集中だけ、図の上に重ねるもの。線のつまみ、選んだ線の光、つなげる先の光、引いている線。
 * どの線も実線で描く。点線や破線は使わない（オーナーの決定）。
 */
export function EditLayer(props: { edit: TreeEdit; layout: LayoutResult }) {
  // React Flow の ViewportPortal は、線を人の丸の下に敷くために使っている。つまみは丸の手前に
  // 出したいので、図の座標の入れ物に、じかに置く。
  const viewport = useStore((state) => state.domNode?.querySelector('.react-flow__viewport'));
  return viewport ? createPortal(<Handles {...props} />, viewport) : null;
}

function Handles({ edit, layout }: { edit: TreeEdit; layout: LayoutResult }) {
  const view = useTreeView();
  const coarse = useMediaQuery('(pointer: coarse)');
  const root = useRef<HTMLDivElement>(null);
  const [hovered, setHovered] = useState<string | null>(null);
  const { step, dragging, family, words, targets } = edit;

  const shown = useCallback(
    ({ x, y }: Point) => x >= view.left && x <= view.right && y >= view.top && y <= view.bottom,
    [view],
  );
  const middles = useMemo(() => coupleMiddles(layout), [layout]);
  const nodeOf = useCallback(
    (personId: string) =>
      layout.nodes.find((node) => node.id === layout.primaryNodeByPerson[personId]),
    [layout],
  );
  const begin = useGrab(edit, layout, root);

  // マウスが乗っている人にだけ、つまみを出す。全員に出すと図がうるさい。
  useEffect(() => {
    const canvas = root.current?.closest('.tree-canvas');
    if (!canvas) return;
    const over = (event: Event) => {
      if ((event as PointerEvent).pointerType === 'touch' || !(event.target instanceof Element))
        return;
      if (event.target.closest('[data-person-grip]')) return;
      setHovered(event.target.closest('.react-flow__node')?.getAttribute('data-id') ?? null);
    };
    canvas.addEventListener('pointerover', over);
    return () => canvas.removeEventListener('pointerover', over);
  }, []);

  const near = view.level >= NAME_ZOOM * 0.9;
  const picking = !!dragging || step?.kind === 'pick';
  const px = (size: number) => size / view.level;
  const target = coarse ? 44 : 28;

  /** 選んでいる線。引いているあいだは、これから離れる線。 */
  const held = dragging ?? (step?.kind === 'pick' ? step.grip : null);
  const lit = held?.kind === 'link' ? held : step;
  const glow: { key: string; d: string }[] = [];
  if (lit?.kind === 'link' || lit?.kind === 'family') {
    for (const edge of layout.families)
      if (edge.unionId === lit.unionId)
        for (const link of edge.links)
          if (lit.kind === 'family' || link.childPersonId === lit.childId)
            glow.push({ key: `${edge.id}-${link.childNodeId}`, d: childPath(edge, link) });
    if (lit.kind === 'link')
      for (const link of layout.extraParentLinks)
        if (link.unionId === lit.unionId && link.childNodeId.startsWith(lit.childId))
          glow.push({
            key: link.id,
            d: dragPath({ x: link.fromX, y: link.fromY }, { x: link.toX, y: link.toY }),
          });
  } else if (lit?.kind === 'couple' || lit?.kind === 'record') {
    for (const edge of layout.marriages)
      if (edge.unionId === lit.unionId) glow.push({ key: edge.id, d: marriagePath(edge, RADIUS) });
  }

  const childGrips = useMemo(
    () =>
      [
        ...layout.families.flatMap((edge) =>
          edge.links.map((link) => ({
            key: `${edge.id}-${link.childNodeId}`,
            childId: link.childPersonId,
            unionId: edge.unionId,
            x: link.x,
            y: link.topY,
          })),
        ),
        ...layout.extraParentLinks.map((link) => ({
          key: link.id,
          childId: link.childNodeId.replace(/#\d+$/, ''),
          unionId: link.unionId,
          x: link.toX,
          y: link.toY,
        })),
      ].filter(shown),
    [layout, shown],
  );

  const personIds = new Set([hovered, step?.kind === 'person' ? nodeOf(step.personId)?.id : null]);

  return (
    <div ref={root} className="tree-edit">
      <svg
        className="pointer-events-none absolute left-0 top-0 overflow-visible"
        width={1}
        height={1}
        aria-hidden
      >
        <g fill="none" strokeLinecap="round" strokeLinejoin="round">
          {glow.map(({ key, d }) => (
            <path key={key} d={d} className="tree-edit__chosen" strokeWidth={Math.max(11, px(9))} />
          ))}
          {targets &&
            layout.marriages
              .filter(
                (edge) =>
                  targets.unions.has(edge.unionId) &&
                  edge.x2 >= view.left &&
                  edge.x1 <= view.right &&
                  shown({ x: Math.max(view.left, Math.min(view.right, edge.x1)), y: edge.y }),
              )
              .map((edge) => (
                <path
                  key={edge.id}
                  d={marriagePath(edge, RADIUS)}
                  className="tree-edit__target"
                  data-edit-target={edge.unionId}
                  strokeWidth={Math.max(13, px(10))}
                />
              ))}
          {targets &&
            layout.nodes
              .filter((node) => targets.persons.has(node.personId) && shown(node))
              .map((node) => (
                <circle
                  key={node.id}
                  cx={node.x}
                  cy={node.y}
                  r={RADIUS + 7}
                  className="tree-edit__target tree-edit__target--person"
                  strokeWidth={3.5}
                />
              ))}
        </g>
      </svg>

      {near && !picking && (
        <>
          {[...middles.entries()]
            .filter(([, at]) => shown(at))
            .map(([id, at]) => (
              <GripButton
                key={id}
                at={at}
                size={px(target)}
                label={m.tree_edit_line_couple({
                  couple: parentsText(family, at.unionId, words),
                })}
                pressed={step?.kind === 'couple' && step.unionId === at.unionId}
                onClick={() => edit.setStep({ kind: 'couple', unionId: at.unionId })}
              >
                <span
                  className={cn(
                    'tree-edit__knob tree-edit__knob--couple',
                    family.unions.get(at.unionId)?.endReason === 'divorce' &&
                      'tree-edit__knob--quiet',
                  )}
                  style={{ width: px(12), height: px(12), borderWidth: px(2.5) }}
                />
              </GripButton>
            ))}
          {childGrips.map(({ key, childId, unionId, x, y }) => {
            const grip: Grip = { kind: 'link', childId, unionId };
            return (
              <GripButton
                key={key}
                // 押せる所は丸の上に広げる。人の丸を押したときに、線を選んでしまわないように。
                at={{ x, y: y - px(target / 2) }}
                size={px(target)}
                label={m.tree_edit_line_child({ child: words.name(childId) })}
                pressed={
                  step?.kind === 'link' && step.childId === childId && step.unionId === unionId
                }
                dataGrip={childId}
                className="cursor-grab items-end"
                style={{ paddingBottom: px(3) }}
                onPointerDown={(event) => begin(event, grip, { x, y })}
                onClick={() => edit.setStep(grip)}
              >
                <span
                  className="tree-edit__knob"
                  style={{ width: px(14), height: px(14), borderWidth: px(3) }}
                />
              </GripButton>
            );
          })}
          {layout.nodes
            .filter((node) => personIds.has(node.id))
            .map((node) => {
              const at = personGrip(node, px(target));
              const grip: Grip = { kind: 'person', personId: node.personId };
              return (
                <GripButton
                  key={node.id}
                  at={at}
                  size={px(target)}
                  label={`${m.tree_edit_person_connect()} · ${words.name(node.personId)}`}
                  className="cursor-grab"
                  personGrip
                  onPointerDown={(event) => begin(event, grip, at)}
                  onClick={() => edit.setStep({ kind: 'pick', grip })}
                >
                  <span
                    className="tree-edit__plug"
                    style={{ width: px(26), height: px(26), fontSize: px(15) }}
                  >
                    <Link2 style={{ width: '1em', height: '1em' }} aria-hidden />
                  </span>
                </GripButton>
              );
            })}
        </>
      )}

      {dragging && <DragPreview edit={edit} layout={layout} middles={middles} />}
    </div>
  );
}

function GripButton({
  at,
  size,
  label,
  pressed,
  className,
  style,
  children,
  onClick,
  onPointerDown,
  dataGrip,
  personGrip: isPerson,
}: {
  at: Point;
  size: number;
  label: string;
  pressed?: boolean;
  className?: string;
  style?: React.CSSProperties;
  children: ReactNode;
  onClick: () => void;
  onPointerDown?: (event: React.PointerEvent) => void;
  dataGrip?: string;
  personGrip?: boolean;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={pressed}
      title={label}
      data-grip={dataGrip ?? ''}
      data-person-grip={isPerson || undefined}
      className={cn(
        'tree-edit__grip pointer-events-auto absolute flex items-center justify-center rounded-full',
        className,
      )}
      style={{ left: at.x - size / 2, top: at.y - size / 2, width: size, height: size, ...style }}
      onPointerDown={onPointerDown}
      onClick={onClick}
    >
      {children}
    </button>
  );
}

interface Drag {
  /** つかんだ所（図の座標）。線はここから伸びる。 */
  origin: Point;
  /** いまの指す所（画面の px）。 */
  pointer: Point;
}
/** 引いているあいだの場所。1コマごとに変わるので、図の部品には渡さず、引いている線だけが読む。 */
const live: { drag: Drag | null; changed: (() => void) | null } = { drag: null, changed: null };

/** つまみをつかんで、引いて、離すまで。指では引かない（図を動かす操作とぶつかるため。押して選ぶ）。 */
function useGrab(edit: TreeEdit, layout: LayoutResult, root: React.RefObject<HTMLElement | null>) {
  const flow = useReactFlow();
  // 引いている途中で、ほかの人の変更が届いて図が変わることがある。離すときは、いつも新しい図で決める。
  const now = useRef({ edit, layout });
  now.current = { edit, layout };
  const stop = useRef<(() => void) | null>(null);
  useEffect(() => () => stop.current?.(), []);

  // React Flow は、押し始めの mousedown で図を動かし始める。つまみの上では、そこまで届かせない。
  useEffect(() => {
    const layer = root.current;
    if (!layer) return;
    const hold = (event: MouseEvent) => {
      if (event.target instanceof Element && event.target.closest('[data-grip]'))
        event.stopPropagation();
    };
    layer.addEventListener('mousedown', hold);
    return () => layer.removeEventListener('mousedown', hold);
  }, [root]);

  return useCallback(
    (event: React.PointerEvent, grip: Grip, origin: Point) => {
      if (event.button !== 0 || event.pointerType === 'touch') return;
      // 文字や画像を選ぶ動きにしない（Firefox では、画像を引く動きが先に始まる）。
      event.preventDefault();
      const from = { x: event.clientX, y: event.clientY };
      let started = false;
      let frame = 0;

      const pan = () => {
        const drag = live.drag;
        if (!drag) return;
        const { innerWidth, innerHeight } = window;
        const dx = edgePan(drag.pointer.x, innerWidth);
        const dy = edgePan(drag.pointer.y, innerHeight);
        if (dx || dy) {
          const { x, y, zoom } = flow.getViewport();
          void flow.setViewport({ x: x + dx, y: y + dy, zoom });
        }
        frame = window.requestAnimationFrame(pan);
      };
      const move = (moved: PointerEvent) => {
        const pointer = { x: moved.clientX, y: moved.clientY };
        if (!started) {
          if (Math.hypot(pointer.x - from.x, pointer.y - from.y) < DRAG_START) return;
          started = true;
          live.drag = { origin, pointer };
          document.documentElement.toggleAttribute('data-tree-drag', true);
          now.current.edit.drag(grip);
          frame = window.requestAnimationFrame(pan);
          return;
        }
        live.drag = { origin, pointer };
        live.changed?.();
      };
      const finish = (at: Point | null) => {
        stop.current?.();
        if (!started) return;
        const { edit: current, layout: latest } = now.current;
        // 途中で線がなくなっていたら、もう引いていない（知らせは useTreeEdit が出す）。
        const alive = current.dragging && current.targets;
        const target =
          at && alive && targetAt(latest, current.targets!, flow.screenToFlowPosition(at), reach());
        current.drag(null);
        if (target) current.connect(grip, target);
      };
      const reach = () => SNAP / flow.getZoom();
      const up = (ended: PointerEvent) => finish({ x: ended.clientX, y: ended.clientY });
      const cancel = () => finish(null);
      const key = (pressed: KeyboardEvent) => {
        if (pressed.key !== 'Escape') return;
        pressed.preventDefault();
        pressed.stopImmediatePropagation();
        cancel();
      };
      // 離したあとの click は、つまみを押したことにしない。
      const click = (clicked: MouseEvent) => {
        clicked.stopPropagation();
        clicked.preventDefault();
      };
      stop.current = () => {
        stop.current = null;
        window.cancelAnimationFrame(frame);
        window.removeEventListener('pointermove', move);
        window.removeEventListener('pointerup', up);
        window.removeEventListener('pointercancel', cancel);
        window.removeEventListener('blur', cancel);
        window.removeEventListener('keydown', key, true);
        document.documentElement.toggleAttribute('data-tree-drag', false);
        live.drag = null;
        if (!started) return;
        window.addEventListener('click', click, { capture: true, once: true });
        window.setTimeout(() => window.removeEventListener('click', click, true), 0);
      };
      window.addEventListener('pointermove', move);
      window.addEventListener('pointerup', up);
      window.addEventListener('pointercancel', cancel);
      window.addEventListener('blur', cancel);
      window.addEventListener('keydown', key, true);
    },
    [flow],
  );
}

/** 引いている線と、離したら起きること。動くたびに描き直すのは、ここだけ。 */
function DragPreview({
  edit,
  layout,
  middles,
}: {
  edit: TreeEdit;
  layout: LayoutResult;
  middles: Map<string, Point & { unionId: string }>;
}) {
  const [, redraw] = useState(0);
  const [x, y, zoom] = useStore((state) => state.transform);
  useEffect(() => {
    let frame = 0;
    live.changed = () => {
      frame ||= window.requestAnimationFrame(() => {
        frame = 0;
        redraw((n) => n + 1);
      });
    };
    return () => {
      live.changed = null;
      window.cancelAnimationFrame(frame);
    };
  }, []);

  const { dragging: grip, targets, family, words } = edit;
  const drag = live.drag;
  if (!drag || !grip || !targets) return null;
  const point = { x: (drag.pointer.x - x) / zoom, y: (drag.pointer.y - y) / zoom };
  const target = targetAt(layout, targets, point, SNAP / zoom);
  const to = target ? anchorOf(target, point, layout, middles) : point;
  const text = target ? words.preview(outcomeOf(family, grip, target)) : null;
  const lit =
    target?.kind === 'union'
      ? layout.marriages.filter((edge) => edge.unionId === target.unionId)
      : [];
  // 図の中に描くと、1コマごとに図まで描き直されて重い（とくに Firefox）。画面に固定した別の層に描く。
  return createPortal(
    <>
      <svg className="tree-edit-drag pointer-events-none fixed inset-0 z-10 size-full" aria-hidden>
        <g
          transform={`translate(${x} ${y}) scale(${zoom})`}
          fill="none"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          {lit.map((edge) => (
            <path
              key={edge.id}
              d={marriagePath(edge, RADIUS)}
              className="tree-edit__aim"
              strokeWidth={Math.max(16, 13 / zoom)}
            />
          ))}
          {target?.kind === 'person' && (
            <circle
              cx={to.x}
              cy={to.y - RADIUS}
              r={RADIUS + 9}
              className="tree-edit__aim"
              strokeWidth={9}
            />
          )}
          <path
            d={dragPath(drag.origin, to)}
            className="tree-edit__line"
            strokeWidth={Math.max(2.5, 3 / zoom)}
          />
          <circle cx={to.x} cy={to.y} r={Math.max(5, 6 / zoom)} className="tree-edit__tip" />
        </g>
      </svg>
      <Saying pointer={drag.pointer} text={text} />
    </>,
    document.body,
  );
}

/** 線の先を吸い付ける所。夫婦なら線の真ん中、人なら丸の下。 */
function anchorOf(
  target: Target,
  point: Point,
  layout: LayoutResult,
  middles: Map<string, Point & { unionId: string }>,
): Point {
  const far = (at: Point) => Math.hypot(at.x - point.x, at.y - point.y);
  const nearest = <T extends Point>(list: T[]) =>
    list.reduce<T | null>((best, at) => (!best || far(at) < far(best) ? at : best), null);
  if (target.kind === 'union')
    return nearest([...middles.values()].filter((at) => at.unionId === target.unionId)) ?? point;
  const node = nearest(layout.nodes.filter((item) => item.personId === target.personId));
  return node ? { x: node.x, y: node.y + RADIUS } : point;
}

/** 指す所のそばに出す言葉。画面の外へは出さない。 */
function Saying({ pointer, text }: { pointer: Point; text: string | null }) {
  const width = Math.min(320, window.innerWidth - 24);
  const left = Math.max(12, Math.min(window.innerWidth - width - 12, pointer.x - width / 2));
  const below = pointer.y < 180;
  return (
    <div
      role="status"
      data-testid="edit-saying"
      className="pointer-events-none fixed z-40 flex justify-center"
      style={
        below
          ? { left, width, top: pointer.y + 44 }
          : { left, width, bottom: window.innerHeight - pointer.y + 44 }
      }
    >
      {text && (
        <p className="w-fit text-balance rounded-[14px] border border-line bg-surface px-3.5 py-2 text-center text-sm font-medium leading-relaxed text-ink shadow-float">
          {text}
        </p>
      )}
    </div>
  );
}

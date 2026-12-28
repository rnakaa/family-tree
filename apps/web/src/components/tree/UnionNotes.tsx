import type { TreePayload, TreeUnion } from '@family-tree/shared/pure';
import type { LayoutResult } from '@family-tree/tree-layout';
import * as Popover from '@radix-ui/react-popover';
import { useStore, ViewportPortal } from '@xyflow/react';
import { memo, useMemo } from 'react';
import { endReasonLabel } from '@/components/person/labels';
import { type DisplayContext, formatDate, nameOf, withNote } from '@/lib/display';
import * as m from '@/paraglide/messages.js';
import { NAME_ZOOM } from './labels';
import { divorceMark } from './lines';

/** 「離婚（1990年）」。終わった年が分からなければ、理由だけ。 */
export function endText(
  union: Pick<TreeUnion, 'endReason' | 'endYear'>,
  context: DisplayContext,
): string {
  if (!union.endReason) return '';
  const label = endReasonLabel[union.endReason]();
  return union.endYear
    ? withNote(
        label,
        formatDate(
          { year: union.endYear, qualifier: 'exact', calendar: context.calendar },
          context,
        ),
        context.locale,
      )
    : label;
}

/** 押せる大きさ（画面の px）。隣の人の丸には、かぶせない。 */
const TARGET = 44;
const WIDEST = 70;

/** 離婚の印を押す・読み上げると、だれとだれが、いつ離婚したかを言葉で出す。 */
export const UnionNotes = memo(function UnionNotes({
  payload,
  layout,
  context,
}: {
  payload: TreePayload;
  layout: LayoutResult;
  context: DisplayContext;
}) {
  // 段が変わったときだけ描き直す。名前が見えないほど遠くでは、押すところを置かない。
  const level = useStore(({ transform }) =>
    transform[2] < NAME_ZOOM ? 0 : 2 ** (Math.floor(Math.log2(transform[2]) * 2) / 2),
  );
  const notes = useMemo(() => {
    const names = new Map(
      payload.persons.map((person) => [person.id, nameOf(person, context) || m.unnamed()]),
    );
    const unions = new Map(payload.unions.map((union) => [union.id, union]));
    const stems = new Map(
      layout.families.map((edge) => [edge.id.slice(2), { x: edge.originX, y: edge.originY }]),
    );
    const personOf = new Map(layout.nodes.map((node) => [node.id, node.personId]));
    return layout.marriages
      .filter((edge) => edge.endReason === 'divorce')
      .flatMap((edge) => {
        const union = unions.get(edge.unionId);
        if (!union) return [];
        const [a, b] = [edge.aNodeId, edge.bNodeId].map((id) => names.get(personOf.get(id)!) ?? '');
        const { x, y } = divorceMark(edge, stems.get(edge.id) ?? null, 1);
        return [
          {
            id: edge.id,
            x,
            y,
            couple: m.tree_couple({ a: a!, b: b! }),
            end: endText(union, context),
          },
        ];
      });
  }, [payload, layout, context]);

  if (level === 0 || notes.length === 0) return null;
  const size = Math.min(WIDEST, TARGET / level);
  return (
    <ViewportPortal>
      {notes.map(({ id, x, y, couple, end }) => (
        <Popover.Root key={id}>
          <Popover.Trigger asChild>
            <button
              type="button"
              aria-label={`${couple} · ${end}`}
              title={end}
              className="pointer-events-auto absolute cursor-pointer rounded-full"
              style={{ left: x - size / 2, top: y - size / 2, width: size, height: size }}
            />
          </Popover.Trigger>
          <Popover.Portal>
            <Popover.Content
              side="top"
              sideOffset={6}
              collisionPadding={12}
              className="z-30 max-w-[min(20rem,calc(100vw-1.5rem))] animate-pop-in rounded-[14px] border border-line bg-surface px-4 py-2.5 text-center text-sm text-ink shadow-float outline-none"
            >
              <span className="serif block">{couple}</span>
              <span className="block text-muted">{end}</span>
            </Popover.Content>
          </Popover.Portal>
        </Popover.Root>
      ))}
    </ViewportPortal>
  );
});

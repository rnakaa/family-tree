import type { TreePerson } from '@family-tree/shared/pure';
import { defaultLayoutOptions } from '@family-tree/tree-layout';
import { Handle, Position, useStore } from '@xyflow/react';
import { Plus } from 'lucide-react';
import { memo } from 'react';
import { avatarTone, type DisplayContext, initialOf, lifeSpan, nameOf } from '@/lib/display';
import { cn } from '@/lib/utils';
import * as m from '@/paraglide/messages.js';

export interface PersonNodeData extends Record<string, unknown> {
  person: TreePerson;
  context: DisplayContext;
  isGhost: boolean;
  hasHiddenParents: boolean;
  selected: boolean;
  dimmed: boolean;
  onExpandParents: (personId: string) => void;
}

const ICON = defaultLayoutOptions.iconDiameter;
/** 箱の幅は配置計算と同じ。アイコンはこの箱の真ん中に来る。 */
const NODE_WIDTH = defaultLayoutOptions.nodeWidth;

/**
 * 家系図のアイコン（要件 9章）。
 * 直径64pxの丸写真に白い2pxの縁、下に明朝体の名前と小さな生没年。
 * 拡大率に応じて表示の細かさを変える。
 */
export const PersonNode = memo(function PersonNode({ data }: { data: PersonNodeData }) {
  const zoom = useStore((state) => state.transform[2]);
  const { person, context, isGhost, hasHiddenParents, selected, dimmed } = data;

  const detail = zoom >= 0.4 ? 'full' : zoom >= 0.15 ? 'compact' : 'dot';
  const name = nameOf(person, context) || m.unnamed();
  const years = lifeSpan(person.birthYear, person.deathYear, person.isLiving);
  const tone = avatarTone(person.id);

  if (detail === 'dot') {
    return (
      <div
        className="flex items-center justify-center"
        style={{ width: NODE_WIDTH, height: ICON, opacity: dimmed ? 0.25 : 1 }}
        role="img"
        aria-label={name}
      >
        <Handle
          type="target"
          position={Position.Top}
          className="!opacity-0"
          isConnectable={false}
        />
        <span
          className={cn('block rounded-full transition-colors', selected && 'ring-2 ring-accent')}
          style={{
            width: 22,
            height: 22,
            background: person.isLiving ? tone.color : 'var(--color-line)',
          }}
        />
        <Handle
          type="source"
          position={Position.Bottom}
          className="!opacity-0"
          isConnectable={false}
        />
      </div>
    );
  }

  return (
    <div
      className={cn(
        'group relative flex w-24 flex-col items-center transition-opacity duration-200',
      )}
      style={{ opacity: dimmed ? 0.28 : 1 }}
    >
      <Handle type="target" position={Position.Top} className="!opacity-0" isConnectable={false} />

      {hasHiddenParents && detail === 'full' && (
        <button
          type="button"
          aria-label={m.tree_show_parents()}
          title={m.tree_show_parents()}
          onClick={(event) => {
            event.stopPropagation();
            data.onExpandParents(person.id);
          }}
          className="absolute -top-3.5 z-10 flex size-6 items-center justify-center rounded-full border border-line bg-surface text-muted opacity-0 shadow-sm transition-opacity hover:text-accent focus-visible:opacity-100 group-hover:opacity-100 md:opacity-0"
        >
          <Plus className="size-3.5" aria-hidden />
        </button>
      )}

      <div
        className={cn(
          'relative grid place-items-center overflow-hidden rounded-full bg-surface',
          'shadow-[0_1px_3px_rgb(22_24_28/0.08)] ring-1 ring-line',
          isGhost && 'ring-0 outline-2 outline-dashed outline-offset-2 outline-line',
        )}
        style={{
          width: ICON,
          height: ICON,
          // 選んだアイコンだけに名前を付け、詳細パネルの写真へつなげる（要件 9章）。
          viewTransitionName: selected ? `person-photo-${person.id}` : undefined,
        }}
      >
        {person.avatarUrl ? (
          <img
            src={person.avatarUrl}
            alt=""
            width={ICON}
            height={ICON}
            loading="lazy"
            decoding="async"
            className={cn('size-full object-cover', !person.isLiving && 'saturate-[0.65]')}
          />
        ) : (
          <span
            className="serif select-none text-[1.6rem] leading-none"
            style={{
              background: tone.background,
              color: tone.color,
              width: '100%',
              height: '100%',
              display: 'grid',
              placeItems: 'center',
            }}
            aria-hidden
          >
            {initialOf(person, context.locale)}
          </span>
        )}
        {selected && (
          <span
            className="pointer-events-none absolute inset-[-5px] rounded-full ring-2 ring-accent"
            aria-hidden
          />
        )}
      </div>

      <p
        className="serif mt-2 w-full text-center text-[0.8125rem] leading-tight text-ink"
        style={{ overflowWrap: 'anywhere' }}
      >
        {name}
      </p>
      {detail === 'full' && years && (
        <p className="year mt-0.5 text-[0.6875rem] leading-none text-muted">{years}</p>
      )}

      <Handle
        type="source"
        position={Position.Bottom}
        className="!opacity-0"
        isConnectable={false}
      />
    </div>
  );
});

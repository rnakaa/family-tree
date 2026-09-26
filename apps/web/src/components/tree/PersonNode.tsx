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
  /** ログインしている本人。小さな印を付けて、自分の位置が一目で分かるようにする。 */
  isSelf: boolean;
  onExpandParents: (personId: string) => void;
}

const ICON = defaultLayoutOptions.iconDiameter;
/** 箱の幅は配置計算と同じ。アイコンはこの箱の真ん中に来る。 */
const NODE_WIDTH = defaultLayoutOptions.nodeWidth;

const hidden = '!pointer-events-none !opacity-0';

/**
 * 家系図のアイコン（要件 9章）。
 * 直径64pxの丸写真に白い縁と、ごく薄い影。下に明朝体の名前と小さな生没年。
 * 触れると少し浮き、選ぶとアクセント色の輪がふわっと現れる。
 * 拡大率に応じて表示の細かさを変える（100%前後は全部、40%以下は写真と名前、15%以下は点）。
 */
export const PersonNode = memo(function PersonNode({ data }: { data: PersonNodeData }) {
  const zoom = useStore((state) => state.transform[2]);
  const { person, context, isGhost, hasHiddenParents, selected, dimmed, isSelf } = data;

  const detail = zoom >= 0.4 ? 'full' : zoom >= 0.15 ? 'compact' : 'dot';
  const name = nameOf(person, context) || m.unnamed();
  const years = lifeSpan(person.birthYear, person.deathYear, person.isLiving);
  const tone = avatarTone(person.id);

  if (detail === 'dot') {
    return (
      <div
        className="flex items-center justify-center transition-opacity duration-200"
        style={{ width: NODE_WIDTH, height: ICON, opacity: dimmed ? 0.2 : 1 }}
        data-person-id={person.id}
        data-ghost={isGhost ? 'true' : undefined}
        role="img"
        aria-label={name}
      >
        <Handle type="target" position={Position.Top} className={hidden} isConnectable={false} />
        <span
          className={cn(
            'block rounded-full transition-transform',
            selected && 'scale-125 ring-4 ring-accent',
          )}
          style={{
            width: 26,
            height: 26,
            background: person.isLiving ? tone.color : 'var(--color-branch)',
          }}
        />
        <Handle type="source" position={Position.Bottom} className={hidden} isConnectable={false} />
      </div>
    );
  }

  return (
    <div
      className="group relative flex flex-col items-center transition-opacity duration-300"
      style={{ width: NODE_WIDTH, opacity: dimmed ? 0.22 : 1 }}
      data-person-id={person.id}
      data-ghost={isGhost ? 'true' : undefined}
      title={years ? `${name}  ${years}` : name}
    >
      <Handle type="target" position={Position.Top} className={hidden} isConnectable={false} />

      {hasHiddenParents && detail === 'full' && (
        <button
          type="button"
          aria-label={m.tree_show_parents()}
          title={m.tree_show_parents()}
          onClick={(event) => {
            event.stopPropagation();
            data.onExpandParents(person.id);
          }}
          // 指で触る端末にはホバーがないので、いつも見せておく。
          className="absolute -top-4 z-10 flex h-6 items-center gap-0.5 rounded-full border border-line bg-surface px-1.5 text-muted opacity-0 shadow-soft transition-[opacity,transform,color] duration-200 hover:-translate-y-0.5 hover:text-accent focus-visible:opacity-100 group-hover:opacity-100 [@media(hover:none)]:opacity-100"
        >
          <Plus className="size-3.5" aria-hidden />
          <span className="text-[0.625rem] leading-none">{m.tree_parents_short()}</span>
        </button>
      )}

      <div
        className={cn(
          'relative rounded-full transition-transform duration-300 ease-[var(--ease-spring)] group-hover:-translate-y-1',
          selected && '-translate-y-0.5',
        )}
        style={{ width: ICON, height: ICON }}
      >
        {selected && (
          <span
            className="pointer-events-none absolute -inset-[6px] animate-pop-in rounded-full ring-[2.5px] ring-accent"
            style={{
              boxShadow: '0 0 0 6px color-mix(in oklab, var(--color-accent) 14%, transparent)',
            }}
            aria-hidden
          />
        )}
        <div
          className={cn(
            'relative grid size-full place-items-center overflow-hidden rounded-full bg-surface',
            'shadow-[0_0_0_3px_var(--color-surface),0_0_0_4px_var(--color-hairline),0_6px_16px_-6px_rgb(16_18_22/0.28)] transition-shadow duration-300',
            'group-hover:shadow-[0_0_0_3px_var(--color-surface),0_0_0_4px_var(--color-hairline),0_14px_28px_-10px_rgb(16_18_22/0.38)]',
            isGhost &&
              'opacity-80 shadow-none outline-2 outline-offset-2 outline-branch outline-dashed',
          )}
          style={{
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
              className={cn('size-full object-cover', !person.isLiving && 'saturate-[0.6]')}
            />
          ) : (
            <span
              className="serif grid size-full select-none place-items-center text-[1.55rem] leading-none"
              style={{ background: tone.background, color: tone.color }}
              aria-hidden
            >
              {initialOf(person, context.locale)}
            </span>
          )}
        </div>
        {isSelf && (
          <span
            className="absolute -bottom-0.5 -right-0.5 size-4 rounded-full border-[3px] border-surface bg-accent"
            aria-hidden
          />
        )}
      </div>

      <p
        className={cn(
          'serif mt-2.5 w-full px-1 text-center text-[0.8125rem] leading-tight text-ink transition-colors',
          selected && 'font-semibold',
        )}
        style={{ overflowWrap: 'anywhere' }}
      >
        {name}
      </p>
      {detail === 'full' && years && (
        <p className="year mt-1 text-[0.6875rem] leading-none tracking-wide text-subtle">{years}</p>
      )}

      <Handle type="source" position={Position.Bottom} className={hidden} isConnectable={false} />
    </div>
  );
});

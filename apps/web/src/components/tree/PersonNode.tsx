import type { TreePerson } from '@family-tree/shared/pure';
import { defaultLayoutOptions } from '@family-tree/tree-layout';
import { Handle, Position, type ReactFlowState, useStore } from '@xyflow/react';
import { Minus, Plus } from 'lucide-react';
import { memo } from 'react';
import { avatarTone, type DisplayContext, initialOf, lifeSpan, nameOf } from '@/lib/display';
import { cn } from '@/lib/utils';
import * as m from '@/paraglide/messages.js';
import { FULL_ZOOM, NAME_ZOOM } from './labels';

export interface PersonNodeData extends Record<string, unknown> {
  person: TreePerson;
  context: DisplayContext;
  isGhost: boolean;
  hasHiddenParents: boolean;
  canHideParents: boolean;
  selected: boolean;
  dimmed: boolean;
  /** ログインしている本人。小さな印を付けて、自分の位置が一目で分かるようにする。 */
  isSelf: boolean;
  /** つなぎ替えたばかり。どこへ動いたか見失わないよう、少しのあいだ輪で包む。 */
  marked?: boolean;
  /** 親側を畳む・また開く。 */
  onToggleParents: (personId: string) => void;
}

const ICON = defaultLayoutOptions.iconDiameter;
/** 箱の幅は配置計算と同じ。アイコンはこの箱の真ん中に来る。 */
const NODE_WIDTH = defaultLayoutOptions.nodeWidth;

const hidden = '!pointer-events-none !opacity-0';

/**
 * 拡大率に応じた細かさ。近いときは全部、少し離れると写真と名前、遠くでは点。
 * 点は、縮めても見えなくならないよう、画面での大きさを保つ（隣とくっつかないところまで）。
 * 段が変わったときだけ描き直すので、拡大縮小のあいだも軽い。
 */
function detailOf({ transform }: ReactFlowState): string {
  const zoom = transform[2];
  if (zoom >= FULL_ZOOM) return 'full';
  if (zoom >= NAME_ZOOM) return 'compact';
  const level = 2 ** (Math.floor(Math.log2(zoom) * 3) / 3);
  return `dot ${Math.min(96, Math.max(30, 6 / level)).toFixed(0)}`;
}

/**
 * 家系図のアイコン（要件 9章）。
 * 丸い写真と、その下に明朝体の名前と生没年。存命の人と故人は、縁と影（暗い画面では灯り）で
 * 見分けられる。触れると少し浮き、選ぶとアクセント色の輪がふわっと現れる。
 */
export const PersonNode = memo(function PersonNode({ data }: { data: PersonNodeData }) {
  const detail = useStore(detailOf);
  const { person, context, isGhost, hasHiddenParents, canHideParents, selected, dimmed, isSelf } =
    data;

  const name = nameOf(person, context) || m.unnamed();
  const years = lifeSpan(person.birthYear, person.deathYear, person.isLiving);
  const tone = avatarTone(person.id);

  if (detail.startsWith('dot')) {
    const size = Number(detail.slice(4)) * (isSelf || selected ? 1.35 : 1);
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
            'tree-far block shrink-0 rounded-full',
            selected && 'ring-[12px] ring-accent/40',
          )}
          data-living={person.isLiving || undefined}
          style={{
            width: size,
            height: size,
            fontSize: size,
            background:
              isSelf || selected
                ? 'var(--color-accent)'
                : person.isLiving
                  ? tone.dot
                  : 'var(--tree-line)',
          }}
        />
        <Handle type="source" position={Position.Bottom} className={hidden} isConnectable={false} />
      </div>
    );
  }

  return (
    <div
      className="tree-node group relative flex flex-col items-center transition-opacity duration-300"
      style={{ width: NODE_WIDTH, opacity: dimmed ? 0.22 : 1 }}
      data-person-id={person.id}
      data-ghost={isGhost ? 'true' : undefined}
      title={isGhost ? m.tree_ghost() : years ? `${name}  ${years}` : name}
    >
      <Handle type="target" position={Position.Top} className={hidden} isConnectable={false} />

      {(hasHiddenParents || canHideParents) && detail === 'full' && (
        <button
          type="button"
          aria-label={hasHiddenParents ? m.tree_show_parents() : m.tree_hide_parents()}
          title={hasHiddenParents ? m.tree_show_parents() : m.tree_hide_parents()}
          tabIndex={hasHiddenParents || selected ? 0 : -1}
          onClick={(event) => {
            event.stopPropagation();
            data.onToggleParents(person.id);
          }}
          className={cn(
            'absolute -top-7 z-10 flex h-7 items-center gap-0.5 rounded-full border border-line bg-surface px-2 text-muted shadow-soft transition-[transform,color,opacity] duration-200 before:absolute before:-inset-2 hover:-translate-y-0.5 hover:text-accent',
            // 畳むボタンは、選んだ人か、指した人にだけ出す。全員に出すと図がうるさい。
            !hasHiddenParents &&
              !selected &&
              'pointer-events-none opacity-0 group-hover:pointer-events-auto group-hover:opacity-100',
          )}
        >
          {hasHiddenParents ? (
            <Plus className="size-3.5" aria-hidden />
          ) : (
            <Minus className="size-3.5" aria-hidden />
          )}
          <span className="text-[0.6875rem] leading-none">{m.tree_parents_short()}</span>
        </button>
      )}

      <div className="tree-node__lift relative rounded-full" style={{ width: ICON, height: ICON }}>
        {data.marked && (
          <span
            className="tree-node__marked pointer-events-none absolute -inset-[5px] animate-pop-in rounded-full"
            aria-hidden
          />
        )}
        {selected && (
          <span
            className="pointer-events-none absolute -inset-[7px] animate-pop-in rounded-full ring-[3px] ring-accent"
            style={{
              boxShadow: '0 0 0 9px color-mix(in oklab, var(--color-accent) 16%, transparent)',
            }}
            aria-hidden
          />
        )}
        <div
          className={cn(
            'tree-disc relative grid size-full place-items-center overflow-hidden rounded-full bg-surface',
            !person.isLiving && 'tree-disc--past',
            isGhost && 'tree-disc--ghost',
          )}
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
              className="serif grid size-full select-none place-items-center text-[1.75rem] leading-none"
              style={{ background: tone.background, color: tone.color }}
              aria-hidden
              translate="no"
            >
              {initialOf(person, context.locale)}
            </span>
          )}
        </div>
        {isGhost && (
          <span className="absolute -bottom-1.5 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-surface px-2 py-[3px] text-[0.625rem] font-semibold leading-none text-accent ring-1 ring-[var(--tree-same)]">
            {m.tree_same_person()}
          </span>
        )}
        {isSelf && !isGhost && (
          <span className="absolute -bottom-1.5 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-accent px-2 py-[3px] text-[0.625rem] font-semibold leading-none text-on-accent ring-2 ring-[var(--disc-edge)]">
            {m.tree_you()}
          </span>
        )}
      </div>

      <p
        className={cn(
          // 行の高さと余白を変えたら、線の始まりを決める labels.ts も合わせる。
          'tree-name serif mt-3 w-full text-center text-ink',
          detail === 'full' ? 'text-[0.9375rem]' : 'text-[1.25rem]',
          selected && 'font-semibold',
        )}
        style={{ overflowWrap: 'anywhere' }}
      >
        {name}
      </p>
      {detail === 'full' && years && (
        <p className="tree-name year mt-1 text-[0.75rem] leading-none tracking-wide text-muted">
          {years}
        </p>
      )}

      <Handle type="source" position={Position.Bottom} className={hidden} isConnectable={false} />
    </div>
  );
});

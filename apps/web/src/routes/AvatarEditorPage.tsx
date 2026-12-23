import {
  ADJUST_RANGE,
  type AdjustKey,
  type AvatarConfig,
  clothesColors,
  type Emote,
  eyeColors,
  glassesColors,
  hairColors,
  type PartKey,
  partCounts,
  randomAvatar,
  type Slot,
  skinColors,
  slots,
  starterItems,
  wearItem,
} from '@family-tree/plaza';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useSearch } from '@tanstack/react-router';
import {
  ArrowLeft,
  BookOpen,
  Dices,
  PersonStanding,
  RotateCcw,
  Scissors,
  Shirt,
  Smile,
} from 'lucide-react';
import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { LedText } from '@/components/lights/LedText';
import type { EmoteSignal } from '@/components/plaza/avatar/Avatar';
import type { FacePart } from '@/components/plaza/avatar/face';
import { AvatarPreview, type PreviewFocus } from '@/components/plaza/editor/AvatarPreview';
import { drawThumbnail, renderHeadThumbnails } from '@/components/plaza/editor/thumbnails';
import { usePlaza } from '@/components/plaza/PlazaProvider';
import { CatalogSlot, ClosetSlot, GiftInbox, itemName } from '@/components/plaza/ui/Closet';
import { emoteLabel } from '@/components/plaza/ui/EmoteBar';
import { GiftReveal } from '@/components/plaza/ui/GiftReveal';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/misc';
import { api } from '@/lib/api';
import { cn } from '@/lib/utils';
import * as m from '@/paraglide/messages.js';

type Section =
  | { kind: 'grid'; key: PartKey; part: FacePart; label: () => string }
  | { kind: 'head'; key: 'hair' | 'face'; label: () => string }
  | { kind: 'swatch'; key: PartKey; colors: readonly string[]; label: () => string }
  | { kind: 'adjust'; keys: AdjustKey[] }
  | { kind: 'body' }
  | { kind: 'inbox' }
  | { kind: 'closet'; slot: Slot }
  | { kind: 'catalog'; slot: Slot };

interface Category {
  id: string;
  label: () => string;
  focus: PreviewFocus;
  /** タブに出す見本（顔のパーツ）か、アイコン。 */
  thumb: FacePart | ReactNode;
  sections: Section[];
}

const categories: Category[] = [
  {
    id: 'face',
    label: m.avatar_tab_face,
    focus: 'face',
    thumb: <Smile />,
    sections: [
      { kind: 'head', key: 'face', label: m.avatar_face_shape },
      { kind: 'swatch', key: 'skin', colors: skinColors, label: m.avatar_skin },
      { kind: 'grid', key: 'mark', part: 'mark', label: m.avatar_mark },
    ],
  },
  {
    id: 'hair',
    label: m.avatar_tab_hair,
    focus: 'face',
    thumb: <Scissors />,
    sections: [
      { kind: 'head', key: 'hair', label: m.avatar_hair },
      { kind: 'swatch', key: 'hairColor', colors: hairColors, label: m.avatar_hair_color },
    ],
  },
  {
    id: 'brows',
    label: m.avatar_tab_brows,
    focus: 'face',
    thumb: 'brows',
    sections: [
      { kind: 'grid', key: 'brows', part: 'brows', label: m.avatar_tab_brows },
      { kind: 'adjust', keys: ['browY', 'browGap'] },
    ],
  },
  {
    id: 'eyes',
    label: m.avatar_tab_eyes,
    focus: 'face',
    thumb: 'eyes',
    sections: [
      { kind: 'grid', key: 'eyes', part: 'eyes', label: m.avatar_tab_eyes },
      { kind: 'swatch', key: 'eyeColor', colors: eyeColors, label: m.avatar_eye_color },
      { kind: 'adjust', keys: ['eyeY', 'eyeGap', 'eyeSize', 'eyeTilt'] },
    ],
  },
  {
    id: 'nose',
    label: m.avatar_tab_nose,
    focus: 'face',
    thumb: 'nose',
    sections: [
      { kind: 'grid', key: 'nose', part: 'nose', label: m.avatar_tab_nose },
      { kind: 'adjust', keys: ['noseY', 'noseSize'] },
    ],
  },
  {
    id: 'mouth',
    label: m.avatar_tab_mouth,
    focus: 'face',
    thumb: 'mouth',
    sections: [
      { kind: 'grid', key: 'mouth', part: 'mouth', label: m.avatar_tab_mouth },
      { kind: 'adjust', keys: ['mouthY', 'mouthSize'] },
    ],
  },
  {
    id: 'cheeks',
    label: m.avatar_tab_cheeks,
    focus: 'face',
    thumb: 'cheeks',
    sections: [{ kind: 'grid', key: 'cheeks', part: 'cheeks', label: m.avatar_tab_cheeks }],
  },
  {
    id: 'beard',
    label: m.avatar_tab_beard,
    focus: 'face',
    thumb: 'beard',
    sections: [{ kind: 'grid', key: 'beard', part: 'beard', label: m.avatar_tab_beard }],
  },
  {
    id: 'glasses',
    label: m.avatar_tab_glasses,
    focus: 'face',
    thumb: 'glasses',
    sections: [
      { kind: 'grid', key: 'glasses', part: 'glasses', label: m.avatar_tab_glasses },
      { kind: 'swatch', key: 'glassesColor', colors: glassesColors, label: m.avatar_glasses_color },
    ],
  },
  {
    id: 'body',
    label: m.avatar_tab_body,
    focus: 'body',
    thumb: <PersonStanding />,
    sections: [
      { kind: 'body' },
      { kind: 'swatch', key: 'color', colors: clothesColors, label: m.avatar_color },
    ],
  },
  {
    id: 'closet',
    label: m.avatar_tab_closet,
    focus: 'body',
    thumb: <Shirt />,
    sections: [{ kind: 'inbox' }, ...slots.map((slot) => ({ kind: 'closet' as const, slot }))],
  },
  {
    // 図鑑（#27）：すべての服。持っていない服も試着できる（保存はされない）。
    id: 'catalog',
    label: m.avatar_tab_catalog,
    focus: 'body',
    thumb: <BookOpen />,
    sections: slots.map((slot) => ({ kind: 'catalog' as const, slot })),
  },
];

const adjustLabels: Record<AdjustKey, () => string> = {
  eyeY: m.avatar_adjust_up_down,
  eyeGap: m.avatar_adjust_gap,
  eyeSize: m.avatar_adjust_size,
  eyeTilt: m.avatar_adjust_tilt,
  browY: m.avatar_adjust_up_down,
  browGap: m.avatar_adjust_gap,
  noseY: m.avatar_adjust_up_down,
  noseSize: m.avatar_adjust_size,
  mouthY: m.avatar_adjust_up_down,
  mouthSize: m.avatar_adjust_size,
};

/** 「なし」を選べるパーツ（0番がなし）。 */
const optional = new Set<PartKey>(['beard', 'glasses', 'mark', 'cheeks']);

/** 0 から count-1 までの番号。 */
function numbers(count: number): number[] {
  return Array.from({ length: count }, (_, value) => value);
}

function withPart(config: AvatarConfig, key: PartKey, value: number): AvatarConfig {
  return { ...config, parts: { ...config.parts, [key]: value } };
}

/** 顔のパーツ1つの見本（小さなキャンバス）。 */
function PartThumb({
  config,
  part,
  size = 76,
}: {
  config: AvatarConfig;
  part: FacePart;
  size?: number;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (canvas.current) drawThumbnail(canvas.current, config, part);
  }, [config, part]);
  return (
    <canvas
      ref={canvas}
      width={size * 2}
      height={size * 2}
      className="size-full rounded-[inherit]"
      aria-hidden
    />
  );
}

function Choice({
  selected,
  onClick,
  label,
  children,
  none,
}: {
  selected: boolean;
  onClick: () => void;
  label: string;
  children: ReactNode;
  none?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={selected}
      aria-label={label}
      className={cn(
        'relative aspect-square overflow-hidden rounded-[14px] bg-sunken transition-[transform,box-shadow] duration-150 hover:scale-[1.04] active:scale-95',
        selected
          ? 'shadow-[0_0_0_3px_var(--color-accent),0_6px_16px_-6px_rgb(0_0_0/0.35)]'
          : 'shadow-[0_0_0_1px_var(--color-hairline)]',
      )}
    >
      {children}
      {none && (
        <span className="absolute inset-0 grid place-items-center">
          <span className="rounded-full bg-surface/90 px-2 py-0.5 text-[0.6875rem] font-medium text-muted shadow-xs">
            {m.avatar_none()}
          </span>
        </span>
      )}
    </button>
  );
}

function PartGrid({
  config,
  section,
  onPick,
}: {
  config: AvatarConfig;
  section: Extract<Section, { kind: 'grid' }>;
  onPick: (value: number) => void;
}) {
  const count = partCounts[section.key];
  return (
    <div className="grid grid-cols-[repeat(auto-fill,minmax(4.25rem,1fr))] gap-2">
      {numbers(count).map((value) => (
        <Choice
          key={value}
          selected={config.parts[section.key] === value}
          onClick={() => onPick(value)}
          label={`${section.label()} ${value + 1}`}
          none={optional.has(section.key) && value === 0}
        >
          <PartThumb config={withPart(config, section.key, value)} part={section.part} />
        </Choice>
      ))}
    </div>
  );
}

function HeadGrid({
  config,
  kind,
  label,
  onPick,
}: {
  config: AvatarConfig;
  kind: 'hair' | 'face';
  label: string;
  onPick: (value: number) => void;
}) {
  // 見本は、髪の色・肌の色・輪郭（髪型のとき）が変わったときだけ撮り直す。
  const { skin, hairColor, face } = config.parts;
  const signature =
    kind === 'hair'
      ? `${skin}-${hairColor}-${face}`
      : JSON.stringify([{ ...config.parts, face: 0, hair: 0 }, config.adjust]);
  const [images, setImages] = useState<string[]>([]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: 見本に関わる値（signature）が変わったときだけ撮る
  useEffect(() => {
    let cancelled = false;
    const timer = setTimeout(() => {
      const urls = renderHeadThumbnails(kind, config, partCounts[kind]);
      if (!cancelled) setImages(urls);
    }, 30);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [kind, signature]);
  const count = partCounts[kind];
  return (
    <div className="grid grid-cols-[repeat(auto-fill,minmax(4.25rem,1fr))] gap-2">
      {numbers(count).map((value) => (
        <Choice
          key={value}
          selected={config.parts[kind] === value}
          onClick={() => onPick(value)}
          label={`${label} ${value + 1}`}
        >
          {images[value] ? (
            <img
              src={images[value]}
              alt=""
              className="size-full object-contain"
              draggable={false}
            />
          ) : (
            <span className="grid size-full place-items-center">
              <Spinner className="size-4" />
            </span>
          )}
        </Choice>
      ))}
    </div>
  );
}

function Swatches({
  colors,
  value,
  label,
  onPick,
}: {
  colors: readonly string[];
  value: number;
  label: string;
  onPick: (value: number) => void;
}) {
  return (
    <div className="flex flex-wrap gap-2">
      {colors.map((color, index) => (
        <button
          key={color}
          type="button"
          onClick={() => onPick(index)}
          aria-pressed={value === index}
          aria-label={`${label} ${index + 1}`}
          className={cn(
            'size-9 rounded-full transition-transform duration-150 hover:scale-110 active:scale-95',
            value === index
              ? 'shadow-[0_0_0_2.5px_var(--color-surface),0_0_0_5px_var(--color-accent)]'
              : 'shadow-[inset_0_0_0_1px_rgb(0_0_0/0.12)]',
          )}
          style={{ background: color }}
        />
      ))}
    </div>
  );
}

function Slider({
  label,
  value,
  min,
  max,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  onChange: (value: number) => void;
}) {
  return (
    <label className="grid grid-cols-[5.5rem_1fr_2rem] items-center gap-3 text-sm text-muted">
      <span>{label}</span>
      <input
        type="range"
        min={min}
        max={max}
        step={1}
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
        className="w-full accent-[var(--color-accent)]"
      />
      <span className="year text-right text-xs text-subtle">{value}</span>
    </label>
  );
}

/** アバター作り（rnakaa/family-tree#3）。 */
export function AvatarEditorPage() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const saved = useQuery({ queryKey: ['plaza-avatar'], queryFn: api.plazaAvatar });
  const wardrobe = useQuery({ queryKey: ['plaza-wardrobe'], queryFn: api.plazaWardrobe });
  const search = useSearch({ strict: false }) as { tab?: string };
  const [draft, setDraft] = useState<AvatarConfig | null>(null);
  const [categoryId, setCategoryId] = useState(() =>
    categories.some((entry) => entry.id === search.tab) ? search.tab! : 'face',
  );
  const [revealed, setRevealed] = useState<{
    item: string;
    from: string;
    message: string;
  } | null>(null);
  const openGift = useMutation({
    mutationFn: (gift: { id: string; from: string; message: string }) =>
      api.openGift(gift.id).then((result) => ({ ...gift, item: result.item })),
    onSuccess: (result) => {
      setRevealed(result);
      react('jump');
      void queryClient.invalidateQueries({ queryKey: ['plaza-wardrobe'] });
    },
  });
  const [emote, setEmote] = useState<EmoteSignal | undefined>(undefined);
  /** 図鑑で試着している、持っていない服（見本に着せるだけ。保存する形には入れない）。 */
  const [trying, setTrying] = useState<string | null>(null);
  const category = categories.find((entry) => entry.id === categoryId) ?? categories[0]!;
  const { connection, setLocation } = usePlaza();

  // 着替えているあいだは、ひろばから少し離れる（招待は届く）。
  // biome-ignore lint/correctness/useExhaustiveDependencies: 開いたときに一度だけ
  useEffect(() => setLocation({ kind: 'away' }), []);

  useEffect(() => {
    if (saved.data && !draft) setDraft(saved.data.avatar);
  }, [saved.data, draft]);

  const react = (e: Emote) => setEmote({ e, at: performance.now() });

  const update = (next: AvatarConfig, reaction: Emote | null = 'nod') => {
    setDraft(next);
    if (reaction && Math.random() < 0.55) react(reaction);
  };

  /** もらった服を、その場で着てみる（保存はいつもの「保存」で）。 */
  const wearNow = (itemId: string) => {
    const item = wearItem(itemId);
    if (!item || !draft) return;
    setDraft({ ...draft, outfit: { ...draft.outfit, [item.slot]: item.id } });
    setCategoryId('closet');
    react('spin');
  };

  const save = useMutation({
    mutationFn: (avatar: AvatarConfig) => api.savePlazaAvatar(avatar),
    onSuccess: (result) => {
      queryClient.setQueryData(['plaza-avatar'], result);
      // みんなの画面の自分も、新しい見た目に着替える。
      connection.send({ t: 'avatar' });
      react('wave');
      setTimeout(() => void navigate({ to: '/plaza' }), 900);
    },
  });

  const changed = useMemo(
    () => !!draft && !!saved.data && JSON.stringify(draft) !== JSON.stringify(saved.data.avatar),
    [draft, saved.data],
  );

  if (!draft) {
    return (
      <div className="grid h-dvh place-items-center">
        <Spinner />
      </div>
    );
  }
  const tried = trying ? wearItem(trying) : undefined;
  const preview = tried ? { ...draft, outfit: { ...draft.outfit, [tried.slot]: tried.id } } : draft;

  return (
    <div className="plaza-editor fixed inset-0 grid grid-cols-[minmax(0,1fr)] grid-rows-[minmax(14rem,40dvh)_minmax(0,1fr)] md:grid-cols-[minmax(0,1fr)_minmax(24rem,30rem)] md:grid-rows-1">
      <div className="relative min-h-0">
        <AvatarPreview config={preview} focus={category.focus} emote={emote} />
        {tried && (
          <div className="pointer-events-none absolute inset-x-3 top-[calc(max(0.75rem,env(safe-area-inset-top))+2.75rem)] flex justify-center md:top-[8.5rem]">
            <div
              className="glass pointer-events-auto flex items-center gap-2 rounded-full py-1.5 pl-4 pr-1.5 text-xs text-ink"
              data-testid="catalog-trying"
            >
              <span>{m.catalog_trying({ name: itemName(tried) })}</span>
              <Button size="sm" variant="quiet" onClick={() => setTrying(null)}>
                {m.store_try_stop()}
              </Button>
            </div>
          </div>
        )}
        <Link
          to="/plaza"
          className="glass absolute left-3 top-[max(0.75rem,env(safe-area-inset-top))] flex items-center gap-1.5 rounded-full py-2 pl-3 pr-4 text-sm text-ink md:top-[5.25rem]"
        >
          <ArrowLeft className="size-4" aria-hidden />
          {m.avatar_back()}
        </Link>
        <div className="no-scrollbar absolute inset-x-3 bottom-3 flex justify-center gap-1.5 overflow-x-auto">
          {(['wave', 'jump', 'spin', 'dance'] as const).map((e) => (
            <button
              key={e}
              type="button"
              onClick={() => react(e)}
              className="glass shrink-0 whitespace-nowrap rounded-full px-3 py-1.5 text-xs text-ink transition-transform active:scale-95"
            >
              {emoteLabel[e]()}
            </button>
          ))}
        </div>
      </div>

      <section className="flex min-h-0 min-w-0 flex-col border-line bg-surface/90 backdrop-blur md:border-l md:pt-[4.5rem]">
        <header className="flex items-center justify-between gap-3 px-4 pb-2 pt-4">
          <h1 className="serif text-2xl text-ink">
            <LedText>{m.avatar_title()}</LedText>
          </h1>
          <Button
            variant="outline"
            size="sm"
            onClick={() => update(randomAvatar(), 'jump')}
            data-testid="avatar-random"
          >
            <Dices className="size-4" aria-hidden />
            {m.avatar_random()}
          </Button>
        </header>

        <nav
          aria-label={m.avatar_title()}
          className="no-scrollbar flex shrink-0 gap-1.5 overflow-x-auto px-4 pb-3"
        >
          {categories.map((entry) => (
            <button
              key={entry.id}
              type="button"
              onClick={() => {
                setCategoryId(entry.id);
                // 図鑑を離れたら、試着もやめる。
                if (entry.id !== 'catalog') setTrying(null);
              }}
              aria-pressed={entry.id === category.id}
              className={cn(
                'flex shrink-0 flex-col items-center gap-1 rounded-[14px] px-2.5 pb-1.5 pt-2 text-[0.6875rem] transition-colors',
                entry.id === category.id ? 'bg-accent-soft text-ink' : 'text-muted hover:bg-sunken',
              )}
            >
              <span className="grid size-9 place-items-center overflow-hidden rounded-[10px] bg-sunken [&_svg]:size-5">
                {typeof entry.thumb === 'string' ? (
                  <PartThumb config={draft} part={entry.thumb as FacePart} size={36} />
                ) : (
                  entry.thumb
                )}
              </span>
              {entry.label()}
            </button>
          ))}
        </nav>

        <div className="scroll-quiet min-h-0 flex-1 overflow-y-auto px-4 pb-40 md:pb-28">
          {category.sections.map((section) => (
            <div
              key={`${category.id}-${section.kind}-${'key' in section ? section.key : 'slot' in section ? section.slot : ''}`}
              className="mb-6"
            >
              {'label' in section && (
                <h2 className="mb-2.5 text-xs font-medium text-muted">{section.label()}</h2>
              )}
              {section.kind === 'grid' && (
                <PartGrid
                  config={draft}
                  section={section}
                  onPick={(value) => update(withPart(draft, section.key, value))}
                />
              )}
              {section.kind === 'head' && (
                <HeadGrid
                  config={draft}
                  kind={section.key}
                  label={section.label()}
                  onPick={(value) => update(withPart(draft, section.key, value))}
                />
              )}
              {section.kind === 'swatch' && (
                <Swatches
                  colors={section.colors}
                  value={draft.parts[section.key]}
                  label={section.label()}
                  onPick={(value) => update(withPart(draft, section.key, value), null)}
                />
              )}
              {section.kind === 'adjust' && (
                <div className="flex flex-col gap-3 rounded-[16px] bg-sunken/60 p-3.5">
                  <p className="text-xs font-medium text-muted">{m.avatar_adjust()}</p>
                  {section.keys.map((key) => (
                    <Slider
                      key={key}
                      label={adjustLabels[key]()}
                      value={draft.adjust[key]}
                      min={-ADJUST_RANGE}
                      max={ADJUST_RANGE}
                      onChange={(value) =>
                        setDraft({ ...draft, adjust: { ...draft.adjust, [key]: value } })
                      }
                    />
                  ))}
                </div>
              )}
              {section.kind === 'inbox' && (
                <GiftInbox
                  gifts={wardrobe.data?.inbox ?? []}
                  opening={openGift.isPending ? 'opening' : null}
                  onOpen={(id) => {
                    const gift = wardrobe.data?.inbox.find((entry) => entry.id === id);
                    if (gift) {
                      openGift.mutate({ id, from: gift.from.name, message: gift.message });
                    }
                  }}
                />
              )}
              {section.kind === 'catalog' && (
                <CatalogSlot
                  slot={section.slot}
                  owned={wardrobe.data?.owned ?? starterItems}
                  worn={draft.outfit[section.slot]}
                  trying={trying}
                  onTry={(id) => {
                    setTrying((current) => (current === id ? null : id));
                    react('spin');
                  }}
                  onWear={(id) => {
                    setTrying(null);
                    update({ ...draft, outfit: { ...draft.outfit, [section.slot]: id } }, 'spin');
                  }}
                />
              )}
              {section.kind === 'closet' && (
                <ClosetSlot
                  slot={section.slot}
                  owned={wardrobe.data?.owned ?? starterItems}
                  worn={draft.outfit[section.slot]}
                  onWear={(id) =>
                    update({ ...draft, outfit: { ...draft.outfit, [section.slot]: id } }, 'spin')
                  }
                />
              )}
              {section.kind === 'body' && (
                <div className="flex flex-col gap-3 rounded-[16px] bg-sunken/60 p-3.5">
                  <Slider
                    label={m.avatar_height()}
                    value={draft.body.height}
                    min={0}
                    max={100}
                    onChange={(value) =>
                      setDraft({ ...draft, body: { ...draft.body, height: value } })
                    }
                  />
                  <Slider
                    label={m.avatar_build()}
                    value={draft.body.build}
                    min={0}
                    max={100}
                    onChange={(value) =>
                      setDraft({ ...draft, body: { ...draft.body, build: value } })
                    }
                  />
                </div>
              )}
            </div>
          ))}
        </div>

        <footer className="glass fixed inset-x-3 bottom-[calc(5.25rem+env(safe-area-inset-bottom))] z-20 flex items-center gap-2 rounded-[20px] p-2 md:absolute md:inset-x-4 md:bottom-4">
          <Button
            variant="quiet"
            size="sm"
            disabled={!changed}
            onClick={() => saved.data && setDraft(saved.data.avatar)}
          >
            <RotateCcw className="size-4" aria-hidden />
            {m.avatar_reset()}
          </Button>
          <Button
            variant="primary"
            className="ml-auto"
            onClick={() => save.mutate(draft)}
            disabled={save.isPending || save.isSuccess}
            data-testid="avatar-save"
          >
            {save.isPending ? <Spinner className="size-4" /> : null}
            {save.isSuccess ? m.avatar_saved() : m.avatar_save()}
          </Button>
        </footer>
      </section>
      {revealed && (
        <GiftReveal
          itemId={revealed.item}
          from={revealed.from}
          message={revealed.message}
          onWear={() => {
            wearNow(revealed.item);
            setRevealed(null);
          }}
          onClose={() => setRevealed(null)}
        />
      )}
    </div>
  );
}

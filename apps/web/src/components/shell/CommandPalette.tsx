import type { SessionUser } from '@family-tree/shared';
import * as Dialog from '@radix-ui/react-dialog';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import {
  CalendarRange,
  CornerDownLeft,
  Flower2,
  Globe2,
  Locate,
  Moon,
  Network,
  Search,
  Settings,
  Sun,
  Type,
} from 'lucide-react';
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { PersonAvatar } from '@/components/PersonAvatar';
import { Kbd, Spinner } from '@/components/ui/misc';
import { api } from '@/lib/api';
import { lifeSpan, nameOf } from '@/lib/display';
import { useDisplaySettings } from '@/lib/display-settings';
import { recentPeople } from '@/lib/recent';
import { cn } from '@/lib/utils';
import * as m from '@/paraglide/messages.js';
import { getLocale } from '@/paraglide/runtime.js';

type PersonHandler = (personId: string) => void;

interface PaletteApi {
  open: () => void;
  /** 家系図の画面にいる間だけ、選んだ人へその場で寄れるようにする。 */
  setPersonHandler: (handler: PersonHandler | null) => void;
}

const PaletteContext = createContext<PaletteApi>({ open: () => {}, setPersonHandler: () => {} });

export function useCommandPalette(): PaletteApi {
  return useContext(PaletteContext);
}

interface Item {
  key: string;
  group: 'people' | 'recent' | 'pages' | 'actions';
  label: string;
  secondary?: string | null;
  icon?: ReactNode;
  run: () => void;
}

const isTyping = (target: EventTarget | null) =>
  target instanceof HTMLElement &&
  (['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName) || target.isContentEditable);

/**
 * どこからでも開ける検索（⌘K / Ctrl+K / 「/」）。
 * 人の名前で探すのが一番多いので先頭に置き、ページの移動や表示の切り替えも同じ窓からできる。
 */
export function CommandPaletteProvider({ me, children }: { me: SessionUser; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const handler = useRef<PersonHandler | null>(null);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setOpen((value) => !value);
      } else if (event.key === '/' && !isTyping(event.target) && !event.metaKey) {
        event.preventDefault();
        setOpen(true);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const value = useMemo<PaletteApi>(
    () => ({
      open: () => setOpen(true),
      setPersonHandler: (next) => {
        handler.current = next;
      },
    }),
    [],
  );

  return (
    <PaletteContext.Provider value={value}>
      {children}
      <CommandPalette open={open} onOpenChange={setOpen} me={me} handler={handler} />
    </PaletteContext.Provider>
  );
}

function CommandPalette({
  open,
  onOpenChange,
  me,
  handler,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  me: SessionUser;
  handler: React.RefObject<PersonHandler | null>;
}) {
  const navigate = useNavigate();
  const [settings, updateSettings] = useDisplaySettings();
  const [query, setQuery] = useState('');
  const [debounced, setDebounced] = useState('');
  const [active, setActive] = useState(0);
  const list = useRef<HTMLUListElement>(null);
  const locale = getLocale() as 'ja' | 'en' | 'ru';

  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(query.trim()), 160);
    return () => window.clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    if (!open) {
      setQuery('');
      setDebounced('');
    }
    setActive(0);
  }, [open]);

  const results = useQuery({
    queryKey: ['search', debounced],
    queryFn: () => api.search(debounced),
    enabled: open && debounced.length > 0,
    staleTime: 30_000,
  });
  const tree = useQuery({
    queryKey: ['tree'],
    queryFn: api.tree,
    staleTime: 60_000,
    enabled: open,
  });

  const pickPerson = useCallback(
    (personId: string) => {
      onOpenChange(false);
      if (handler.current) handler.current(personId);
      else void navigate({ to: '/', search: { person: personId } });
    },
    [handler, navigate, onOpenChange],
  );

  const items = useMemo<Item[]>(() => {
    const out: Item[] = [];
    const context = { locale, calendar: settings.calendar };
    const q = debounced.toLowerCase();
    const personById = new Map((tree.data?.persons ?? []).map((person) => [person.id, person]));

    if (q) {
      for (const result of results.data ?? []) {
        const person = personById.get(result.personId);
        out.push({
          key: `person-${result.personId}`,
          group: 'people',
          label: result.display,
          secondary: result.secondary,
          icon: person ? (
            <PersonAvatar person={person} locale={locale} size={32} />
          ) : result.avatarUrl ? (
            <img src={result.avatarUrl} alt="" className="size-8 rounded-full object-cover" />
          ) : (
            <span className="size-8 rounded-full bg-sunken" />
          ),
          run: () => pickPerson(result.personId),
        });
      }
    } else {
      for (const id of recentPeople()) {
        const person = personById.get(id);
        if (!person) continue;
        out.push({
          key: `recent-${id}`,
          group: 'recent',
          label: nameOf(person, context) || m.unnamed(),
          secondary: lifeSpan(person.birthYear, person.deathYear, person.isLiving),
          icon: <PersonAvatar person={person} locale={locale} size={32} />,
          run: () => pickPerson(id),
        });
      }
    }

    const pages: Item[] = [
      {
        key: 'page-tree',
        group: 'pages',
        label: m.nav_tree(),
        icon: <Network />,
        run: () => void navigate({ to: '/', search: { person: undefined } }),
      },
      {
        key: 'page-timeline',
        group: 'pages',
        label: m.nav_timeline(),
        icon: <CalendarRange />,
        run: () => void navigate({ to: '/timeline' }),
      },
      {
        key: 'page-map',
        group: 'pages',
        label: m.nav_map(),
        icon: <Globe2 />,
        run: () => void navigate({ to: '/map' }),
      },
      {
        key: 'page-plaza',
        group: 'pages',
        label: m.nav_plaza(),
        icon: <Flower2 />,
        run: () => void navigate({ to: '/plaza' }),
      },
      {
        key: 'page-settings',
        group: 'pages',
        label: m.settings(),
        icon: <Settings />,
        run: () => void navigate({ to: '/settings' }),
      },
    ];
    const dark = document.documentElement.dataset.theme === 'dark';
    const actions: Item[] = [
      ...(me.personId
        ? [
            {
              key: 'action-me',
              group: 'actions' as const,
              label: m.palette_go_me(),
              icon: <Locate />,
              run: () => pickPerson(me.personId!),
            },
          ]
        : []),
      {
        key: 'action-theme',
        group: 'actions',
        label: dark ? m.palette_theme_light() : m.palette_theme_dark(),
        icon: dark ? <Sun /> : <Moon />,
        run: () => updateSettings({ theme: dark ? 'light' : 'dark' }),
      },
      {
        key: 'action-text',
        group: 'actions',
        label: settings.textSize === 'large' ? m.palette_text_normal() : m.palette_text_large(),
        icon: <Type />,
        run: () => updateSettings({ textSize: settings.textSize === 'large' ? 'normal' : 'large' }),
      },
    ];
    const matches = (item: Item) => !q || item.label.toLowerCase().includes(q);
    out.push(...pages.filter(matches), ...actions.filter(matches));
    return out;
  }, [
    debounced,
    results.data,
    tree.data,
    locale,
    me.personId,
    navigate,
    pickPerson,
    settings.textSize,
    updateSettings,
    settings.calendar,
  ]);

  useEffect(() => {
    setActive((current) => Math.min(current, Math.max(0, items.length - 1)));
  }, [items.length]);

  useEffect(() => {
    list.current
      ?.querySelector<HTMLElement>(`[data-index="${active}"]`)
      ?.scrollIntoView({ block: 'nearest' });
  }, [active]);

  const run = (item: Item | undefined) => {
    if (!item) return;
    onOpenChange(false);
    item.run();
  };

  const groupLabel: Record<Item['group'], string> = {
    people: m.palette_people(),
    recent: m.palette_recent(),
    pages: m.palette_pages(),
    actions: m.palette_actions(),
  };

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 animate-fade-in bg-black/25 backdrop-blur-[3px]" />
        <Dialog.Content
          className="fixed left-1/2 top-[max(1rem,11vh)] z-50 flex max-h-[min(70dvh,560px)] w-[min(620px,calc(100vw-1.5rem))] -translate-x-1/2 animate-pop-in flex-col overflow-hidden rounded-[22px] border border-hairline bg-surface shadow-panel outline-none dark:border-line"
          onKeyDown={(event) => {
            if (event.key === 'ArrowDown') {
              event.preventDefault();
              setActive((index) => (index + 1) % Math.max(1, items.length));
            } else if (event.key === 'ArrowUp') {
              event.preventDefault();
              setActive((index) => (index - 1 + items.length) % Math.max(1, items.length));
            } else if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
              event.preventDefault();
              run(items[active]);
            }
          }}
        >
          <Dialog.Title className="sr-only">{m.search()}</Dialog.Title>
          <div className="flex items-center gap-3 border-b border-line px-5">
            <Search className="size-5 shrink-0 text-muted" aria-hidden />
            <input
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setActive(0);
              }}
              placeholder={m.search_placeholder()}
              aria-label={m.search_placeholder()}
              className="min-w-0 flex-1 bg-transparent py-4.5 text-[1.0625rem] text-ink outline-none placeholder:text-subtle"
            />
            {results.isFetching && <Spinner className="size-4" />}
            <Kbd className="hidden sm:inline-flex">Esc</Kbd>
          </div>

          <ul ref={list} className="scroll-quiet min-h-0 flex-1 overflow-y-auto p-2">
            {debounced && !results.isFetching && (results.data?.length ?? 0) === 0 && (
              <li className="px-3 py-5 text-center text-sm text-muted">{m.search_no_result()}</li>
            )}
            {items.map((item, index) => {
              const showHeading = index === 0 || items[index - 1]!.group !== item.group;
              return (
                <li key={item.key}>
                  {showHeading && (
                    <p className="eyebrow px-3 pb-1.5 pt-3 first:pt-1.5">
                      {groupLabel[item.group]}
                    </p>
                  )}
                  <button
                    type="button"
                    data-index={index}
                    data-group={item.group}
                    onMouseMove={() => setActive(index)}
                    onClick={() => run(item)}
                    className={cn(
                      'tap flex w-full items-center gap-3 rounded-[12px] px-3 text-left transition-colors',
                      index === active ? 'bg-sunken' : 'hover:bg-sunken/60',
                    )}
                  >
                    <span className="grid size-8 shrink-0 place-items-center text-muted [&_svg]:size-[18px]">
                      {item.icon}
                    </span>
                    <span
                      className={cn(
                        'min-w-0 flex-1 truncate text-ink',
                        (item.group === 'people' || item.group === 'recent') && 'serif',
                      )}
                    >
                      {item.label}
                    </span>
                    {item.secondary && (
                      <span className="year shrink-0 text-xs text-subtle">{item.secondary}</span>
                    )}
                    {index === active && (
                      <CornerDownLeft className="size-4 shrink-0 text-subtle" aria-hidden />
                    )}
                  </button>
                </li>
              );
            })}
          </ul>

          <div className="hidden items-center gap-4 border-t border-line px-5 py-2.5 text-[0.6875rem] text-subtle sm:flex">
            <span className="flex items-center gap-1.5">
              <Kbd>↑</Kbd>
              <Kbd>↓</Kbd>
              {m.palette_hint_move()}
            </span>
            <span className="flex items-center gap-1.5">
              <Kbd>Enter</Kbd>
              {m.palette_hint_open()}
            </span>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

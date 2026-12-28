import type { SessionUser } from '@family-tree/shared';
import { roleAtLeast, type TreePerson } from '@family-tree/shared/pure';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { Network, Search } from 'lucide-react';
import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { AddPersonDialog, type AddPersonTarget } from '@/components/AddPersonDialog';
import { PersonAvatar } from '@/components/PersonAvatar';
import { PersonPanel } from '@/components/person/PersonPanel';
import { useCommandPalette } from '@/components/shell/CommandPalette';
import { PageShell } from '@/components/shell/PageShell';
import { Button } from '@/components/ui/button';
import { SegmentedControl, Skeleton } from '@/components/ui/misc';
import { api } from '@/lib/api';
import { type DisplayContext, lifeSpan, nameOf } from '@/lib/display';
import { useDisplaySettings } from '@/lib/display-settings';
import { useCompact } from '@/lib/media';
import { rememberPerson } from '@/lib/recent';
import * as m from '@/paraglide/messages.js';
import { getLocale } from '@/paraglide/runtime.js';

type Filter = 'all' | 'living' | 'past';

/** どの言語の、どの書き方の名前でも見つかるようにする。 */
const namesOf = (person: TreePerson, shown: string) =>
  [shown, person.family, person.given, person.familyKana, person.givenKana]
    .concat([person.familyRomaji, person.givenRomaji, person.calledBy])
    .filter(Boolean)
    .join(' ')
    .toLowerCase();

/** 人物の一覧。名前でさがして、その場でその人のページを開く。 */
export function PeoplePage({ me }: { me: SessionUser }) {
  const locale = getLocale() as DisplayContext['locale'];
  const navigate = useNavigate();
  const palette = useCommandPalette();
  const compact = useCompact();
  const [settings] = useDisplaySettings();
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [selected, setSelected] = useState<string | null>(null);
  const [addTarget, setAddTarget] = useState<AddPersonTarget | null>(null);
  /** いま足した家族。もとの人を開いたまま、家族タブで印を付ける。 */
  const [justAdded, setJustAdded] = useState<string | null>(null);
  /** 書きかけがあれば、ほかの人へ移ってよいかをたずねる（PersonPanel が差し替える）。 */
  const leaveGuard = useRef<() => Promise<boolean>>(async () => true);
  const tree = useQuery({ queryKey: ['tree'], queryFn: api.tree, staleTime: 60_000 });
  const context = useMemo<DisplayContext>(
    () => ({ locale, calendar: settings.calendar }),
    [locale, settings.calendar],
  );
  const words = useDeferredValue(query).trim().toLowerCase();

  const open = useCallback(
    async (personId: string) => {
      if (personId !== selected && !(await leaveGuard.current())) return;
      rememberPerson(personId);
      setSelected(personId);
    },
    [selected],
  );
  // 検索（⌘K）で選んだ人も、この画面のまま開く。
  useEffect(() => {
    palette.setPersonHandler(open);
    return () => palette.setPersonHandler(null);
  }, [palette, open]);

  const everyone = useMemo(
    () =>
      (tree.data?.persons ?? [])
        .map((person) => {
          const name = nameOf(person, context) || m.unnamed();
          return { person, name, words: namesOf(person, name) };
        })
        // 年上の人から。生まれた年がわからない人は最後に、名前の順で。
        .sort(
          (a, b) =>
            (a.person.birthYear ?? 9999) - (b.person.birthYear ?? 9999) ||
            a.name.localeCompare(b.name, locale),
        ),
    [tree.data, context, locale],
  );
  const shown = everyone.filter(
    ({ person, words: names }) =>
      (filter === 'all' || (filter === 'living') === person.isLiving) &&
      words.split(/\s+/).every((word) => names.includes(word)),
  );
  const current = everyone.find(({ person }) => person.id === selected);

  return (
    <PageShell title={m.people_title()} lead={m.people_lead()} width="wide">
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <label className="flex min-h-11 min-w-[14rem] flex-1 items-center gap-2.5 rounded-button border border-line bg-surface px-3.5 focus-within:border-accent sm:max-w-sm">
          <Search className="size-4 shrink-0 text-muted" aria-hidden />
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={m.people_search()}
            aria-label={m.people_search()}
            className="min-w-0 flex-1 bg-transparent text-ink outline-none placeholder:text-subtle"
          />
        </label>
        <SegmentedControl
          label={m.people_title()}
          value={filter}
          onChange={setFilter}
          options={[
            { value: 'all', label: m.people_all() },
            { value: 'living', label: m.people_living() },
            { value: 'past', label: m.people_past() },
          ]}
        />
        {tree.data && (
          <p className="tabular text-sm text-muted" role="status">
            {m.people_count({ count: shown.length })}
          </p>
        )}
      </div>

      {tree.isLoading ? (
        <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
          {['a', 'b', 'c', 'd', 'e', 'f'].map((key) => (
            <Skeleton key={key} className="h-[4.75rem]" />
          ))}
        </div>
      ) : tree.isError ? (
        <div className="py-16 text-center text-muted">
          <p>{m.error_offline()}</p>
          <Button className="mt-4" onClick={() => tree.refetch()}>
            {m.retry()}
          </Button>
        </div>
      ) : shown.length === 0 ? (
        <p className="py-16 text-center text-muted">{m.people_none()}</p>
      ) : (
        <ul className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3" data-testid="people-list">
          {shown.map(({ person, name }) => (
            <li
              key={person.id}
              className="group relative flex items-center gap-3.5 rounded-card border border-hairline bg-surface p-3 shadow-xs transition-[box-shadow,transform] duration-300 ease-[var(--ease-out-expo)] hover:-translate-y-0.5 hover:shadow-float dark:border-line"
            >
              <PersonAvatar person={person} locale={locale} size={52} />
              <div className="min-w-0 flex-1">
                <button
                  type="button"
                  onClick={() => open(person.id)}
                  className="serif block max-w-full truncate text-left text-[1.0625rem] text-ink after:absolute after:inset-0 after:rounded-card"
                  translate="no"
                >
                  {name}
                </button>
                <p className="year text-sm text-muted">
                  {lifeSpan(person.birthYear, person.deathYear, person.isLiving)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => void navigate({ to: '/', search: { person: person.id } })}
                aria-label={m.people_in_tree({ name })}
                title={m.people_in_tree({ name })}
                className="relative z-10 grid size-11 shrink-0 place-items-center rounded-button text-subtle transition-colors hover:bg-sunken hover:text-accent"
              >
                <Network className="size-[18px]" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      )}

      {tree.data && (
        <PersonPanel
          personId={selected}
          payload={tree.data}
          context={context}
          compact={compact}
          canEdit={roleAtLeast(me.role, 'editor')}
          selfPersonId={me.personId ?? null}
          onClose={() => setSelected(null)}
          onSelectPerson={open}
          onAddRelative={(personId, kind, unionId) =>
            setAddTarget({ kind, personId, personName: current?.name ?? '', unionId })
          }
          justAddedId={justAdded}
          leaveGuard={leaveGuard}
          onDeleted={() => setSelected(null)}
        />
      )}
      <AddPersonDialog
        target={addTarget}
        onClose={() => setAddTarget(null)}
        payload={tree.data}
        context={context}
        onCreated={setJustAdded}
      />
    </PageShell>
  );
}

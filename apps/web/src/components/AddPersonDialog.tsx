import type { ChildRelation, RelationAnchor } from '@family-tree/shared';
import { childRelations } from '@family-tree/shared/pure';
import * as Dialog from '@radix-ui/react-dialog';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Search, UserPlus, Users } from 'lucide-react';
import { useEffect, useState } from 'react';
import { childRelationLabel } from '@/components/person/labels';
import { Button } from '@/components/ui/button';
import { Field, Input, Select } from '@/components/ui/field';
import { SegmentedControl, Spinner } from '@/components/ui/misc';
import { ModalContent } from '@/components/ui/sheet';
import { ApiError, api } from '@/lib/api';
import { cn } from '@/lib/utils';
import * as m from '@/paraglide/messages.js';

export type AddPersonTarget =
  | { kind: 'standalone' }
  | { kind: 'parent' | 'spouse' | 'child' | 'sibling'; personId: string; personName: string };

const titles: Record<AddPersonTarget['kind'], () => string> = {
  standalone: () => m.tree_add_person(),
  parent: () => m.add_parent(),
  spouse: () => m.add_spouse(),
  child: () => m.add_child(),
  sibling: () => m.add_sibling(),
};

/**
 * 人を足す（要件 6章「家系図上の人物から親・配偶者・子・兄弟姉妹を追加」）。
 * 名前だけで登録できる。すでに登録されている人を選んでつなぐこともできる
 * （婚姻で別の家系から来た人などを、二重に登録しないため）。
 */
export function AddPersonDialog({
  target,
  onClose,
  onCreated,
}: {
  target: AddPersonTarget | null;
  onClose: () => void;
  onCreated: (personId: string) => void;
}) {
  const queryClient = useQueryClient();
  const [mode, setMode] = useState<'new' | 'existing'>('new');
  const [family, setFamily] = useState('');
  const [given, setGiven] = useState('');
  const [kana, setKana] = useState('');
  const [relation, setRelation] = useState<ChildRelation>('biological');
  const [query, setQuery] = useState('');
  const [debounced, setDebounced] = useState('');
  const [picked, setPicked] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!target) {
      setMode('new');
      setFamily('');
      setGiven('');
      setKana('');
      setRelation('biological');
      setQuery('');
      setPicked(null);
      setError(null);
    }
  }, [target]);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(query.trim()), 200);
    return () => window.clearTimeout(timer);
  }, [query]);

  const results = useQuery({
    queryKey: ['search', debounced],
    queryFn: () => api.search(debounced),
    enabled: mode === 'existing' && debounced.length > 0,
    staleTime: 30_000,
  });

  const anchorFor = (t: Exclude<AddPersonTarget, { kind: 'standalone' }>): RelationAnchor =>
    t.kind === 'spouse'
      ? { kind: 'spouse', personId: t.personId, unionType: 'marriage' }
      : { kind: t.kind, personId: t.personId, relation };

  const done = async (personId: string) => {
    setError(null);
    await queryClient.invalidateQueries({ queryKey: ['tree'] });
    if (target && target.kind !== 'standalone') {
      await queryClient.invalidateQueries({ queryKey: ['person', target.personId] });
    }
    onCreated(personId);
    onClose();
  };
  const fail = (cause: unknown) =>
    setError(cause instanceof ApiError ? cause.message : m.error_generic());

  const create = useMutation({
    mutationFn: async () => {
      if (!target) throw new Error('no target');
      return api.createPerson({
        family: family.trim() || undefined,
        given: given.trim() || undefined,
        givenKana: kana.trim() || undefined,
        anchor: target.kind === 'standalone' ? undefined : anchorFor(target),
      } as never);
    },
    onSuccess: (created) => done(created.id),
    onError: fail,
  });

  const link = useMutation({
    mutationFn: async (personId: string) => {
      if (!target || target.kind === 'standalone') throw new Error('no target');
      await api.linkRelation(personId, anchorFor(target));
      return personId;
    },
    onSuccess: (personId) => done(personId),
    onError: fail,
  });

  const open = target !== null;
  const title = target ? titles[target.kind]() : '';
  const canLink = target !== null && target.kind !== 'standalone';
  const needsRelation = target !== null && target.kind !== 'standalone' && target.kind !== 'spouse';

  return (
    <Dialog.Root open={open} onOpenChange={(next) => !next && onClose()}>
      <ModalContent>
        <div className="flex items-start gap-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-[12px] bg-accent-soft text-accent">
            <UserPlus className="size-5" aria-hidden />
          </span>
          <div className="min-w-0">
            <Dialog.Title className="serif text-xl text-ink">{title}</Dialog.Title>
            {target && target.kind !== 'standalone' && (
              <Dialog.Description className="mt-0.5 text-sm text-muted">
                {m.add_for({ name: target.personName })}
              </Dialog.Description>
            )}
          </div>
        </div>

        {canLink && (
          <SegmentedControl
            className="mt-5 w-full [&>label]:flex-1"
            label={m.add_mode()}
            value={mode}
            onChange={setMode}
            options={[
              { value: 'new', label: m.add_mode_new(), icon: <UserPlus /> },
              { value: 'existing', label: m.add_mode_existing(), icon: <Users /> },
            ]}
          />
        )}

        {needsRelation && (
          <Field className="mt-4" label={m.add_relation()}>
            {(id) => (
              <Select
                id={id}
                value={relation}
                onChange={(event) => setRelation(event.target.value as ChildRelation)}
              >
                {childRelations.map((value) => (
                  <option key={value} value={value}>
                    {childRelationLabel[value]()}
                  </option>
                ))}
              </Select>
            )}
          </Field>
        )}

        {mode === 'new' ? (
          <form
            className="mt-5 flex flex-col gap-4"
            onSubmit={(event) => {
              event.preventDefault();
              if (!family.trim() && !given.trim() && !kana.trim()) {
                setError(m.add_name_only());
                return;
              }
              create.mutate();
            }}
          >
            <p className="-mt-1 text-sm leading-relaxed text-muted">{m.add_name_only()}</p>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label={m.field_family_name()}>
                {(id) => (
                  <Input
                    id={id}
                    value={family}
                    onChange={(event) => setFamily(event.target.value)}
                    autoComplete="off"
                  />
                )}
              </Field>
              <Field label={m.field_given_name()}>
                {(id) => (
                  <Input
                    id={id}
                    value={given}
                    onChange={(event) => setGiven(event.target.value)}
                    autoComplete="off"
                    autoFocus
                  />
                )}
              </Field>
            </div>
            <Field label={m.field_kana()} error={error}>
              {(id) => (
                <Input
                  id={id}
                  value={kana}
                  onChange={(event) => setKana(event.target.value)}
                  autoComplete="off"
                />
              )}
            </Field>

            <div className="mt-2 flex justify-end gap-2">
              <Button type="button" variant="ghost" onClick={onClose}>
                {m.cancel()}
              </Button>
              <Button type="submit" variant="primary" disabled={create.isPending}>
                {create.isPending ? <Spinner className="size-4" /> : m.add()}
              </Button>
            </div>
          </form>
        ) : (
          <div className="mt-5 flex flex-col gap-3">
            <div className="relative">
              <Search
                className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted"
                aria-hidden
              />
              <Input
                autoFocus
                value={query}
                onChange={(event) => {
                  setQuery(event.target.value);
                  setPicked(null);
                }}
                placeholder={m.search_placeholder()}
                aria-label={m.search_placeholder()}
                className="pl-10"
              />
            </div>
            <ul className="scroll-quiet max-h-64 overflow-y-auto rounded-[14px] border border-line">
              {!debounced && (
                <li className="px-4 py-6 text-center text-sm text-muted">
                  {m.add_existing_hint()}
                </li>
              )}
              {results.isFetching && (
                <li className="grid place-items-center py-6">
                  <Spinner className="size-4" />
                </li>
              )}
              {debounced && !results.isFetching && results.data?.length === 0 && (
                <li className="px-4 py-6 text-center text-sm text-muted">{m.search_no_result()}</li>
              )}
              {results.data
                ?.filter(
                  (result) => target?.kind === 'standalone' || result.personId !== target?.personId,
                )
                .map((result) => (
                  <li key={result.personId} className="border-b border-hairline last:border-0">
                    <button
                      type="button"
                      onClick={() => setPicked(result.personId)}
                      aria-pressed={picked === result.personId}
                      className={cn(
                        'tap flex w-full items-center gap-3 px-3 text-left transition-colors',
                        picked === result.personId ? 'bg-accent-soft' : 'hover:bg-sunken/70',
                      )}
                    >
                      {result.avatarUrl ? (
                        <img
                          src={result.avatarUrl}
                          alt=""
                          className="size-8 shrink-0 rounded-full object-cover"
                        />
                      ) : (
                        <span className="size-8 shrink-0 rounded-full bg-sunken" aria-hidden />
                      )}
                      <span className="serif min-w-0 flex-1 truncate text-ink">
                        {result.display}
                      </span>
                      {result.secondary && (
                        <span className="year text-xs text-subtle">{result.secondary}</span>
                      )}
                      {picked === result.personId && (
                        <Check className="size-4 text-accent" aria-hidden />
                      )}
                    </button>
                  </li>
                ))}
            </ul>
            {error && (
              <p role="alert" className="text-xs text-danger">
                {error}
              </p>
            )}
            <div className="mt-1 flex justify-end gap-2">
              <Button type="button" variant="ghost" onClick={onClose}>
                {m.cancel()}
              </Button>
              <Button
                type="button"
                variant="primary"
                disabled={!picked || link.isPending}
                onClick={() => picked && link.mutate(picked)}
              >
                {link.isPending ? <Spinner className="size-4" /> : m.add_link()}
              </Button>
            </div>
          </div>
        )}
      </ModalContent>
    </Dialog.Root>
  );
}

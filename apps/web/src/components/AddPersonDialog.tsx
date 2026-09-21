import type { RelationAnchor } from '@family-tree/shared';
import * as Dialog from '@radix-ui/react-dialog';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/field';
import { Spinner } from '@/components/ui/misc';
import { ModalContent } from '@/components/ui/sheet';
import { ApiError, api } from '@/lib/api';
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

/** 名前だけで登録できる（要件 6章）。ほかの項目は後から足せる。 */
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
  const [family, setFamily] = useState('');
  const [given, setGiven] = useState('');
  const [kana, setKana] = useState('');
  const [error, setError] = useState<string | null>(null);

  const create = useMutation({
    mutationFn: async () => {
      if (!target) throw new Error('no target');
      const anchor: RelationAnchor | undefined =
        target.kind === 'standalone'
          ? undefined
          : target.kind === 'spouse'
            ? { kind: 'spouse', personId: target.personId, unionType: 'marriage' }
            : { kind: target.kind, personId: target.personId, relation: 'biological' };
      return api.createPerson({
        family: family.trim() || undefined,
        given: given.trim() || undefined,
        givenKana: kana.trim() || undefined,
        anchor,
      } as never);
    },
    onSuccess: async (created) => {
      setFamily('');
      setGiven('');
      setKana('');
      setError(null);
      await queryClient.invalidateQueries({ queryKey: ['tree'] });
      onCreated(created.id);
      onClose();
    },
    onError: (cause) => {
      setError(cause instanceof ApiError ? cause.message : m.error_generic());
    },
  });

  const open = target !== null;
  const title = target ? titles[target.kind]() : '';

  return (
    <Dialog.Root open={open} onOpenChange={(next) => !next && onClose()}>
      <ModalContent>
        <Dialog.Title className="serif text-xl text-ink">{title}</Dialog.Title>
        {target && target.kind !== 'standalone' && (
          <p className="mt-1 text-sm text-muted">{target.personName}</p>
        )}
        <p className="mt-2 text-sm leading-relaxed text-muted">{m.add_name_only()}</p>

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
      </ModalContent>
    </Dialog.Root>
  );
}

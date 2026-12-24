import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Field, Input, Textarea } from '@/components/ui/field';
import { Spinner } from '@/components/ui/misc';
import { api, type PersonDetail } from '@/lib/api';
import * as m from '@/paraglide/messages.js';
import { type PlaceOption, PlacePicker } from './PlacePicker';
import { SaveError } from './save-error';
import { useUnsaved } from './unsaved';

/**
 * 墓所（要件 7章「墓の場所（寺社名・区画番号・地図・行き方）」）。
 * 出身地と並んで、地図に出す2つの場所のうちの1つ。
 */
export function BurialEditor({ data, personId }: { data: PersonDetail; personId: string }) {
  const queryClient = useQueryClient();
  const burial = data.burial;
  const [templeName, setTempleName] = useState(burial?.templeName ?? '');
  const [section, setSection] = useState(burial?.section ?? '');
  const [directions, setDirections] = useState(burial?.directions ?? '');
  const [place, setPlace] = useState<PlaceOption | null>(
    burial?.placeId
      ? (data.places.find((candidate) => candidate.id === burial.placeId) ?? null)
      : null,
  );
  const [saved, setSaved] = useState(false);

  const values = JSON.stringify([templeName.trim(), section.trim(), directions.trim(), place?.id]);
  const [kept, setKept] = useState(values);
  useUnsaved('burial', values !== kept);

  const save = useMutation({
    mutationFn: () =>
      api.saveBurial(personId, {
        templeName: templeName.trim() || null,
        section: section.trim() || null,
        directions: directions.trim() || null,
        placeId: place?.id ?? null,
      }),
    onSuccess: async () => {
      setSaved(true);
      setKept(values);
      window.setTimeout(() => setSaved(false), 2000);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['person', personId] }),
        queryClient.invalidateQueries({ queryKey: ['place-map'] }),
      ]);
    },
  });

  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        save.mutate();
      }}
    >
      <PlacePicker
        label={m.grave_place()}
        hint={m.grave_place_hint()}
        value={place}
        known={data.places}
        onChange={setPlace}
      />

      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={m.grave_temple()}>
          {(id) => (
            <Input
              id={id}
              value={templeName}
              onChange={(event) => setTempleName(event.target.value)}
            />
          )}
        </Field>
        <Field label={m.grave_section()}>
          {(id) => (
            <Input id={id} value={section} onChange={(event) => setSection(event.target.value)} />
          )}
        </Field>
      </div>

      <Field label={m.grave_directions()}>
        {(id) => (
          <Textarea
            id={id}
            rows={2}
            value={directions}
            onChange={(event) => setDirections(event.target.value)}
          />
        )}
      </Field>

      <SaveError cause={save.error} />
      <div className="flex items-center justify-end gap-3">
        {saved && (
          <span role="status" className="text-sm text-accent-strong dark:text-accent">
            {m.edit_saved_quietly()}
          </span>
        )}
        <Button type="submit" variant="outline" disabled={save.isPending}>
          {save.isPending ? <Spinner className="size-4" /> : m.save()}
        </Button>
      </div>
    </form>
  );
}

import type { Locale, TreePayload } from '@family-tree/shared/pure';
import * as Tabs from '@radix-ui/react-tabs';
import { useQuery } from '@tanstack/react-query';
import { Camera, ChevronRight, Pencil, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Button } from '@/components/ui/button';
import { EmptyNote } from '@/components/ui/card';
import { Spinner } from '@/components/ui/misc';
import { Sheet } from '@/components/ui/sheet';
import { api, type PersonDetail } from '@/lib/api';
import {
  ageLabel,
  avatarTone,
  type DisplayContext,
  formatDate,
  initialOf,
  lifeSpan,
  nameOf,
} from '@/lib/display';
import { cn } from '@/lib/utils';
import * as m from '@/paraglide/messages.js';
import { AnswersTab } from './AnswersTab';
import { FacePositionDialog } from './FacePositionDialog';
import { HistoryList } from './HistoryList';
import { PersonEditForm } from './PersonEditForm';
import { PhotosTab } from './PhotosTab';
import { usePhotoManager } from './usePhotoManager';

export interface PersonPanelProps {
  personId: string | null;
  payload: TreePayload;
  context: DisplayContext;
  compact: boolean;
  /** 編集者以上かどうか。 */
  canEdit: boolean;
  /** ログイン中の人が家系図上の誰なのか。閲覧者は自分だけ編集できる（要件5章）。 */
  selfPersonId: string | null;
  onClose: () => void;
  onSelectPerson: (personId: string) => void;
  onAddRelative: (personId: string, kind: 'parent' | 'spouse' | 'child' | 'sibling') => void;
}

export function PersonPanel(props: PersonPanelProps) {
  const { personId, compact, onClose } = props;
  return (
    <Sheet
      open={!!personId}
      onOpenChange={(open) => !open && onClose()}
      title={m.profile_basic()}
      compact={compact}
    >
      {personId && <PanelBody key={personId} {...props} personId={personId} />}
    </Sheet>
  );
}

function PanelBody({
  personId,
  payload,
  context,
  canEdit,
  selfPersonId,
  onClose,
  onSelectPerson,
  onAddRelative,
}: PersonPanelProps & { personId: string }) {
  const [editing, setEditing] = useState(false);
  const photos = usePhotoManager(personId);
  const detail = useQuery({
    queryKey: ['person', personId],
    queryFn: () => api.person(personId),
  });
  const kinship = useQuery({
    queryKey: ['kinship', personId],
    queryFn: () => api.kinship(personId),
    // 自分が家系図のどこにいるか分からない人には続柄が出せないので、聞きにいかない。
    enabled: !!selfPersonId && selfPersonId !== personId,
    retry: false,
  });

  if (detail.isLoading) {
    return (
      <div className="grid min-h-40 place-items-center py-16">
        <Spinner />
      </div>
    );
  }
  if (detail.isError || !detail.data) {
    return (
      <div className="p-6">
        <EmptyNote>{m.error_generic()}</EmptyNote>
        <Button className="mt-4" onClick={() => detail.refetch()}>
          {m.retry()}
        </Button>
      </div>
    );
  }

  const data = detail.data;
  const person = data.person;
  const names = {
    family: person.familyName,
    given: person.givenName,
    familyKana: person.familyKana,
    givenKana: person.givenKana,
    familyRomaji: person.familyRomaji,
    givenRomaji: person.givenRomaji,
    calledBy: person.calledBy,
    posthumousName: person.posthumousName,
    formerFamilyNames: person.formerFamilyNames,
    aliases: person.aliases,
    variants: person.nameVariants,
  };
  const display = nameOf(names, context) || m.unnamed();
  const reading = [person.familyKana, person.givenKana].filter(Boolean).join(' ');
  const age = ageLabel(
    person.birthDate as never,
    person.deathDate as never,
    person.isLiving,
    context,
  );
  const relation = kinship.data?.kinship?.label;
  // 編集者以上は誰でも、閲覧者は自分のプロフィールだけ直せる。
  const canEditThisPerson = canEdit || selfPersonId === person.id;

  return (
    <div className="flex flex-col">
      <Header
        display={display}
        reading={reading}
        photo={data.avatar?.url ?? data.photos[0]?.url ?? null}
        personId={person.id}
        localeCode={context.locale}
        names={names}
        years={lifeSpan(
          person.birthDate?.year ?? null,
          person.deathDate?.year ?? null,
          person.isLiving,
        )}
        age={age}
        relation={relation}
        isLiving={person.isLiving}
        onClose={onClose}
        onEdit={canEditThisPerson && !editing ? () => setEditing(true) : undefined}
        onChangePhoto={canEditThisPerson ? photos.pick : undefined}
        changingPhoto={photos.uploading}
      />

      {editing ? (
        <div className="flex flex-col gap-6 px-5 py-4">
          <PersonEditForm
            person={person}
            onDone={() => setEditing(false)}
            onCancel={() => setEditing(false)}
          />
          <section>
            <h2 className="mb-2 text-sm text-muted">{m.settings_history()}</h2>
            <HistoryList personId={personId} context={context} canRevert={canEdit} />
          </section>
        </div>
      ) : (
        <Tabs.Root defaultValue="basic" className="flex min-h-0 flex-1 flex-col">
          <Tabs.List
            className="sticky top-0 z-10 flex gap-1 overflow-x-auto border-b border-line bg-surface px-4"
            aria-label={display}
          >
            {[
              ['basic', m.profile_basic()],
              ['family', m.profile_family()],
              ['history', m.profile_history()],
              ['stories', m.profile_stories()],
              ['photos', m.profile_photos()],
            ].map(([value, label]) => (
              <Tabs.Trigger
                key={value}
                value={value!}
                className="tap shrink-0 border-b-2 border-transparent px-3 text-sm text-muted transition-colors data-[state=active]:border-accent data-[state=active]:text-ink"
              >
                {label}
              </Tabs.Trigger>
            ))}
          </Tabs.List>

          <Tabs.Content value="basic" className="flex flex-col gap-6 px-5 py-4">
            <BasicTab data={data} context={context} />
            <section>
              <h2 className="mb-2 text-sm text-muted">{m.settings_history()}</h2>
              <HistoryList personId={personId} context={context} canRevert={canEdit} />
            </section>
          </Tabs.Content>
          <Tabs.Content value="family" className="px-5 py-4">
            <FamilyTab
              data={data}
              payload={payload}
              context={context}
              canEdit={canEdit}
              onSelectPerson={onSelectPerson}
              onAddRelative={(kind) => onAddRelative(personId, kind)}
            />
          </Tabs.Content>
          <Tabs.Content value="history" className="px-5 py-4">
            <HistoryTab data={data} context={context} />
          </Tabs.Content>
          <Tabs.Content value="stories" className="px-5 py-4">
            <AnswersTab personId={personId} context={context} />
          </Tabs.Content>
          <Tabs.Content value="photos" className="px-5 py-4">
            <PhotosTab data={data} canEdit={canEditThisPerson} photos={photos} />
          </Tabs.Content>
        </Tabs.Root>
      )}

      <input
        ref={photos.fileInput}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/avif,image/heic"
        className="sr-only"
        onChange={photos.onFileChange}
      />
      <FacePositionDialog
        open={photos.adjusting !== null}
        imageUrl={photos.adjusting?.url ?? null}
        initial={photos.adjusting?.face ?? null}
        onCancel={photos.cancelAdjust}
        onSave={photos.saveFace}
      />
    </div>
  );
}

function Header({
  display,
  reading,
  photo,
  personId,
  names,
  localeCode,
  years,
  age,
  relation,
  isLiving,
  onClose,
  onEdit,
  onChangePhoto,
  changingPhoto,
}: {
  display: string;
  reading: string;
  photo: string | null;
  personId: string;
  names: Parameters<typeof initialOf>[0];
  localeCode: Locale;
  years: string;
  age: string | null;
  relation?: string;
  isLiving: boolean;
  onClose: () => void;
  onEdit?: () => void;
  onChangePhoto?: () => void;
  changingPhoto: boolean;
}) {
  const tone = avatarTone(personId, 'panel');
  return (
    <div className="relative">
      {/* タップしたアイコンが、そのままパネル上部の大きな写真になる（要件 9章）。 */}
      <div
        className="relative aspect-[5/3] w-full overflow-hidden bg-paper"
        style={{ viewTransitionName: `person-photo-${personId}` }}
      >
        {photo ? (
          <img
            src={photo}
            alt=""
            className={cn('size-full object-cover', !isLiving && 'saturate-[0.7]')}
          />
        ) : (
          <div
            className="serif grid size-full place-items-center text-[4rem]"
            style={{ background: tone.background, color: tone.color }}
            aria-hidden
          >
            {initialOf(names, localeCode)}
          </div>
        )}
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-surface to-transparent" />
        <div className="absolute right-3 top-3 flex gap-2">
          {onChangePhoto && (
            <Button
              variant="ghost"
              size="icon"
              aria-label={m.photo_change_top()}
              title={m.photo_change_top()}
              onClick={onChangePhoto}
              disabled={changingPhoto}
              className="frosted rounded-full"
            >
              {changingPhoto ? (
                <Spinner className="size-4" />
              ) : (
                <Camera className="size-5" aria-hidden />
              )}
            </Button>
          )}
          {onEdit && (
            <Button
              variant="ghost"
              size="icon"
              aria-label={m.edit_profile()}
              title={m.edit_profile()}
              onClick={onEdit}
              className="frosted rounded-full"
            >
              <Pencil className="size-5" aria-hidden />
            </Button>
          )}
          <Button
            variant="ghost"
            size="icon"
            aria-label={m.close()}
            onClick={onClose}
            className="frosted rounded-full"
          >
            <X className="size-5" aria-hidden />
          </Button>
        </div>
      </div>

      <div className="px-5 pb-4 pt-1">
        <h1 className="serif text-2xl leading-tight text-ink">{display}</h1>
        {reading && <p className="mt-1 text-sm text-muted">{reading}</p>}
        <p className="year mt-2 text-sm text-muted">{[years, age].filter(Boolean).join(' · ')}</p>
        {relation && (
          <p className="mt-2 inline-flex rounded-full bg-accent-soft px-3 py-1 text-xs text-ink">
            {m.profile_relation_to_you({ label: relation })}
          </p>
        )}
      </div>
    </div>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  if (children === null || children === undefined || children === '') return null;
  return (
    <div className="grid grid-cols-[6.5rem_1fr] gap-3 border-b border-line/60 py-2.5 last:border-0">
      <dt className="text-sm text-muted">{label}</dt>
      <dd className="text-[0.95rem] leading-relaxed text-ink">{children}</dd>
    </div>
  );
}

function BasicTab({ data, context }: { data: PersonDetail; context: DisplayContext }) {
  const { person, contacts, places, burial } = data;
  const placeName = (id: string | null | undefined) =>
    id ? (places.find((place) => place.id === id)?.name ?? null) : null;
  const birthPlace = placeName(person.birthPlaceId as string | null);
  const anything =
    person.birthDate || person.deathDate || contacts.length > 0 || person.note || birthPlace;

  if (!anything) return <EmptyNote>{m.profile_empty()}</EmptyNote>;

  return (
    <dl>
      <Row label={m.profile_born()}>{formatDate(person.birthDate as never, context)}</Row>
      <Row label={m.profile_birthplace()}>{birthPlace}</Row>
      {!person.isLiving && (
        <Row label={m.profile_died()}>{formatDate(person.deathDate as never, context)}</Row>
      )}
      {burial && (
        <Row label={m.profile_grave()}>
          {[burial.templeName, burial.section, placeName(burial.placeId)].filter(Boolean).join(' ')}
        </Row>
      )}
      <Row label={m.field_called_by()}>{person.calledBy}</Row>
      <Row label={m.field_gender()}>{person.gender}</Row>
      {contacts.length > 0 && (
        <Row label={m.profile_contacts()}>
          <ul className="flex flex-col gap-1">
            {contacts.map((contact) => (
              <li key={contact.id} className="break-all">
                {contact.value}
              </li>
            ))}
          </ul>
        </Row>
      )}
      <Row label={m.field_note()}>{person.note}</Row>
    </dl>
  );
}

function FamilyTab({
  data,
  payload,
  context,
  canEdit,
  onSelectPerson,
  onAddRelative,
}: {
  data: PersonDetail;
  payload: TreePayload;
  context: DisplayContext;
  canEdit: boolean;
  onSelectPerson: (personId: string) => void;
  onAddRelative: (kind: 'parent' | 'spouse' | 'child' | 'sibling') => void;
}) {
  const nameFor = (id: string) => {
    const person = payload.persons.find((candidate) => candidate.id === id);
    return person ? nameOf(person, context) || m.unnamed() : m.unnamed();
  };

  const siblings = useMemo(() => {
    const parentUnionIds = new Set(data.parents.map((parent) => parent.unionId));
    const out = new Set<string>();
    for (const union of payload.unions) {
      if (!parentUnionIds.has(union.id)) continue;
      for (const child of union.children)
        if (child.personId !== data.person.id) out.add(child.personId);
    }
    return [...out];
  }, [data, payload]);

  const group = (label: string, ids: string[]) =>
    ids.length === 0 ? null : (
      <section key={label} className="py-2">
        <h3 className="mb-1.5 text-sm text-muted">{label}</h3>
        <ul className="flex flex-col">
          {ids.map((id) => (
            <li key={id}>
              <button
                type="button"
                onClick={() => onSelectPerson(id)}
                className="tap flex w-full items-center justify-between rounded-[--radius-button] px-2 text-left text-[0.95rem] text-ink transition-colors hover:bg-accent-soft"
              >
                <span className="serif">{nameFor(id)}</span>
                <ChevronRight className="size-4 text-muted" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      </section>
    );

  return (
    <div>
      {group(
        m.profile_parents(),
        data.parents.map((parent) => parent.personId),
      )}
      {group(
        m.profile_spouse(),
        data.spouses.map((spouse) => spouse.personId).filter((id): id is string => !!id),
      )}
      {group(m.profile_siblings(), siblings)}
      {group(
        m.profile_children(),
        data.children.map((child) => child.personId),
      )}

      {canEdit && (
        <div className="mt-4 grid grid-cols-2 gap-2">
          <Button size="sm" onClick={() => onAddRelative('parent')}>
            {m.add_parent()}
          </Button>
          <Button size="sm" onClick={() => onAddRelative('spouse')}>
            {m.add_spouse()}
          </Button>
          <Button size="sm" onClick={() => onAddRelative('child')}>
            {m.add_child()}
          </Button>
          <Button size="sm" onClick={() => onAddRelative('sibling')}>
            {m.add_sibling()}
          </Button>
        </div>
      )}
    </div>
  );
}

function HistoryTab({ data, context }: { data: PersonDetail; context: DisplayContext }) {
  const byKind = (kind: string) => data.facts.filter((fact) => fact.kind === kind);
  const section = (label: string, kind: string) => {
    const facts = byKind(kind);
    if (facts.length === 0) return null;
    return (
      <section className="py-2">
        <h3 className="mb-1.5 text-sm text-muted">{label}</h3>
        <ul className="flex flex-col gap-2">
          {facts.map((fact) => (
            <li key={fact.id} className="border-l-2 border-line pl-3">
              <p className="text-[0.95rem] text-ink">{fact.title}</p>
              <p className="year text-xs text-muted">
                {[
                  fact.fromDate ? formatDate(fact.fromDate as never, context) : '',
                  fact.toDate ? formatDate(fact.toDate as never, context) : '',
                ]
                  .filter(Boolean)
                  .join(' – ')}
              </p>
              {fact.detail && <p className="mt-0.5 text-sm text-muted">{fact.detail}</p>}
            </li>
          ))}
        </ul>
      </section>
    );
  };

  const anything = data.facts.length > 0;
  if (!anything) return <EmptyNote>{m.profile_empty()}</EmptyNote>;

  return (
    <div>
      {section(m.profile_education(), 'education')}
      {section(m.profile_occupation(), 'occupation')}
      {section(m.profile_residence(), 'residence')}
    </div>
  );
}

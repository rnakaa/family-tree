import type { AmbiguousDate, Locale, TreePayload } from '@family-tree/shared/pure';
import * as Tabs from '@radix-ui/react-tabs';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useBlocker } from '@tanstack/react-router';
import {
  Camera,
  Check,
  MapPin,
  MessageSquareQuote,
  Pencil,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import { motion } from 'motion/react';
import { type ReactNode, type RefObject, useCallback, useEffect, useRef, useState } from 'react';
import { useTour } from '@/components/tour/TourProvider';
import { Button } from '@/components/ui/button';
import { EmptyNote } from '@/components/ui/card';
import { useConfirm } from '@/components/ui/confirm';
import { Badge, Skeleton } from '@/components/ui/misc';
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
  quoted,
} from '@/lib/display';
import { cn, prefersReducedMotion } from '@/lib/utils';
import * as m from '@/paraglide/messages.js';
import { AnswersTab } from './AnswersTab';
import { BurialEditor } from './BurialEditor';
import { ContactsEditor } from './ContactsEditor';
import { FacePositionDialog } from './FacePositionDialog';
import { FactsEditor } from './FactsEditor';
import { FamilyEditor } from './FamilyEditor';
import { type AddRelative, FamilyView, type RelativeKind } from './FamilyView';
import { HistoryList } from './HistoryList';
import { LifeRecord } from './LifeRecord';
import { FormSection, PersonEditForm } from './PersonEditForm';
import { PhotosTab } from './PhotosTab';
import { ProfileView } from './ProfileView';
import { QuestionsEditor } from './QuestionsEditor';
import { SaveError } from './save-error';
import { UnsavedProvider, useUnsaved, useUnsavedTracker } from './unsaved';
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
  onAddRelative: (personId: string, kind: RelativeKind, unionId?: string | null) => void;
  /** いま足した家族（家族タブで印を付ける）。 */
  justAddedId?: string | null;
  /** 家系図から開いたとき、この人の親側を畳む・また開く。 */
  parentsSide?: 'open' | 'folded' | null;
  onToggleParents?: (personId: string) => void;
  /** 書きかけがあるとき、閉じてよいかをたずねる。閉じてよければ true。 */
  leaveGuard?: RefObject<() => Promise<boolean>>;
  /** 人物を消したあと（元に戻す案内を出すため）。 */
  onDeleted?: (personId: string, name: string) => void;
}

export function PersonPanel(props: PersonPanelProps) {
  const { personId, compact, onClose, leaveGuard } = props;
  const [dirty, setDirty] = useState(false);
  const tracker = useUnsavedTracker(setDirty);
  const [confirm, confirmDialog] = useConfirm();
  const mayLeave = useCallback(
    async () =>
      !tracker.any() ||
      confirm({
        title: m.edit_unsaved_title(),
        body: m.edit_unsaved_body(),
        confirmLabel: m.edit_unsaved_discard(),
        cancelLabel: m.edit_unsaved_back(),
        danger: true,
      }),
    [tracker, confirm],
  );
  // 家系図で別の人を押したときなど、外からも同じようにたずねられるようにする。
  useEffect(() => {
    if (leaveGuard) leaveGuard.current = mayLeave;
  }, [leaveGuard, mayLeave]);
  // ほかのページへ移るときと、タブを閉じるとき。
  useBlocker({
    shouldBlockFn: async () => !(await mayLeave()),
    enableBeforeUnload: dirty,
    disabled: !dirty,
  });
  const requestClose = async () => {
    if (await mayLeave()) onClose();
  };
  // 案内の最中に開いたときは、スマホのシートで画面をふさがない（案内のカードを押せるように）。
  // ふさぐかどうかは開くときに決め、閉じるまで変えない（開いたまま変えると、シートが壊れる）。
  const tour = useTour();
  const modal = useRef(true);
  if (!personId) modal.current = !tour.active;
  // 案内がナビを指したら閉じる（スマホでは、このページが下のナビを隠すため）。
  useEffect(() => {
    if (tour.closePerson && personId) onClose();
  }, [tour.closePerson, personId, onClose]);
  return (
    <Sheet
      open={!!personId}
      onOpenChange={(open) => !open && void requestClose()}
      title={m.profile_basic()}
      compact={compact}
      modal={modal.current}
      dismissible={!dirty}
    >
      <UnsavedProvider tracker={tracker}>
        {personId && (
          <PanelBody
            key={personId}
            {...props}
            personId={personId}
            onRequestClose={requestClose}
            mayLeave={mayLeave}
          />
        )}
        {confirmDialog}
      </UnsavedProvider>
    </Sheet>
  );
}

const tabs = ['basic', 'family', 'history', 'stories', 'photos'] as const;
type Tab = (typeof tabs)[number];

function PanelBody({
  personId,
  payload,
  context,
  canEdit,
  selfPersonId,
  onClose,
  onSelectPerson,
  onAddRelative,
  onDeleted,
  justAddedId,
  parentsSide,
  onToggleParents,
  onRequestClose,
  mayLeave,
}: PersonPanelProps & {
  personId: string;
  onRequestClose: () => void;
  mayLeave: () => Promise<boolean>;
}) {
  const [editing, setEditing] = useState(false);
  const [tab, setTab] = useState<Tab>('basic');
  const [memory, setMemory] = useState('');
  useUnsaved('memory', memory.trim() !== '');
  const root = useRef<HTMLDivElement>(null);
  /** 編集の出入りでは、中身が入れ替わるので、いちばん上から見せる。 */
  const switchEditing = (next: boolean) => {
    setEditing(next);
    root.current?.parentElement?.scrollTo({ top: 0 });
  };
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

  if (detail.isLoading) return <PanelSkeleton />;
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
  // 閲覧者は自分のプロフィールだけ直せる（要件 5章）。編集者以上は誰でも。
  const canEditThisPerson = canEdit || selfPersonId === person.id;

  return (
    <div ref={root} className="flex min-h-full flex-col">
      {editing ? (
        <EditHeader
          data={data}
          display={display}
          names={names}
          context={context}
          onClose={onRequestClose}
          onChangePhoto={photos.pick}
          changingPhoto={photos.uploading}
        />
      ) : (
        <Hero
          data={data}
          display={display}
          names={names}
          context={context}
          relation={kinship.data?.kinship?.label}
          onClose={onRequestClose}
          onEdit={canEditThisPerson ? () => switchEditing(true) : undefined}
          onChangePhoto={canEditThisPerson ? photos.pick : undefined}
          changingPhoto={photos.uploading}
          onAnswers={() => setTab('stories')}
        />
      )}
      {photos.error && tab !== 'photos' && (
        <p
          role="alert"
          className="mx-5 mb-3 rounded-[12px] bg-danger/10 px-3 py-2 text-sm text-danger"
        >
          {photos.error}
        </p>
      )}

      {editing ? (
        <EditView
          data={data}
          payload={payload}
          context={context}
          canEdit={canEdit}
          display={display}
          onAddRelative={(kind, unionId) => onAddRelative(personId, kind, unionId)}
          onSaved={() => switchEditing(false)}
          onDone={async () => {
            if (await mayLeave()) switchEditing(false);
          }}
          onDeleted={() => {
            onDeleted?.(person.id, display);
            onClose();
          }}
        />
      ) : (
        <Tabs.Root
          value={tab}
          onValueChange={(value) => setTab(value as Tab)}
          className="flex min-h-0 flex-1 flex-col"
        >
          <Tabs.List
            data-tour="person-tabs"
            className="no-scrollbar sticky top-0 z-10 flex gap-1 overflow-x-auto border-b border-line bg-surface/90 px-3 backdrop-blur-md"
            aria-label={display}
          >
            {tabs.map((value) => {
              const label = {
                basic: m.profile_basic(),
                family: m.profile_family(),
                history: m.profile_history(),
                stories: m.profile_stories(),
                photos: m.profile_photos(),
              }[value];
              const count =
                value === 'stories'
                  ? data.answerCount
                  : value === 'photos'
                    ? data.photos.length
                    : 0;
              return (
                <Tabs.Trigger
                  key={value}
                  value={value}
                  className="tap relative shrink-0 px-3 text-sm text-muted transition-colors hover:text-ink data-[state=active]:font-medium data-[state=active]:text-ink"
                >
                  {label}
                  {count > 0 && (
                    <span className="year ml-1 text-xs text-subtle" aria-hidden>
                      {count}
                    </span>
                  )}
                  {tab === value && (
                    <motion.span
                      layoutId={`panel-tab-${personId}`}
                      className="absolute inset-x-2 -bottom-px h-0.5 rounded-full bg-accent"
                      transition={{ type: 'spring', stiffness: 420, damping: 36 }}
                      aria-hidden
                    />
                  )}
                </Tabs.Trigger>
              );
            })}
          </Tabs.List>

          <Tabs.Content value="basic" className="flex flex-col gap-8 px-5 py-5 outline-none">
            {canEdit &&
              data.parents.length === 0 &&
              data.spouses.length === 0 &&
              data.children.length === 0 && (
                <div className="flex flex-col items-start gap-3 rounded-[16px] border border-accent/30 bg-accent-soft p-4">
                  <p className="text-sm leading-relaxed text-ink">{m.family_not_connected()}</p>
                  <Button variant="primary" onClick={() => setTab('family')}>
                    <UserPlus className="size-4" aria-hidden />
                    {m.family_add_title()}
                  </Button>
                </div>
              )}
            <ProfileView data={data} context={context} onAnswer={() => setTab('stories')} />
            {canEdit && (
              <section>
                <h2 className="mb-2 text-xs font-medium text-muted">{m.settings_history()}</h2>
                <HistoryList personId={personId} context={context} canRevert={canEdit} />
              </section>
            )}
          </Tabs.Content>
          <Tabs.Content value="family" className="px-3 py-4 outline-none">
            <FamilyView
              data={data}
              payload={payload}
              context={context}
              canEdit={canEdit}
              onSelectPerson={onSelectPerson}
              onAddRelative={(kind, unionId) => onAddRelative(personId, kind, unionId)}
              justAddedId={justAddedId}
              parentsSide={parentsSide}
              onToggleParents={() => onToggleParents?.(personId)}
            />
          </Tabs.Content>
          <Tabs.Content value="history" className="px-5 py-5 outline-none">
            <LifeRecord data={data} payload={payload} context={context} />
          </Tabs.Content>
          <Tabs.Content value="stories" className="px-5 py-5 outline-none">
            <AnswersTab
              personId={personId}
              context={context}
              draft={memory}
              onDraftChange={setMemory}
            />
          </Tabs.Content>
          <Tabs.Content value="photos" className="px-5 py-5 outline-none">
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

function PanelSkeleton() {
  return (
    <div className="flex flex-col">
      <Skeleton className="h-56 rounded-none" />
      <div className="flex flex-col gap-3 px-5 py-5">
        <Skeleton className="h-7 w-40" />
        <Skeleton className="h-4 w-28" />
        <div className="mt-4 grid grid-cols-3 gap-2">
          <Skeleton className="h-14" />
          <Skeleton className="h-14" />
          <Skeleton className="h-14" />
        </div>
        <Skeleton className="mt-4 h-32" />
      </div>
    </div>
  );
}

function RoundButton({
  label,
  onClick,
  children,
  disabled,
}: {
  label: string;
  onClick: () => void;
  children: ReactNode;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      disabled={disabled}
      className="glass grid size-10 place-items-center rounded-full text-ink transition-transform duration-150 hover:scale-105 active:scale-95 disabled:opacity-50 [&_svg]:size-[18px]"
    >
      {children}
    </button>
  );
}

/**
 * パネルの上部。タップしたアイコンが拡大してこの写真になる（要件 9章）。
 * 写真が横長でも顔が切れないよう、顔の位置を中心にして見せる。
 */
function Hero({
  data,
  display,
  names,
  context,
  relation,
  onClose,
  onEdit,
  onChangePhoto,
  changingPhoto,
  onAnswers,
}: {
  data: PersonDetail;
  display: string;
  names: Parameters<typeof initialOf>[0];
  context: DisplayContext;
  relation?: string;
  onClose: () => void;
  onEdit?: () => void;
  onChangePhoto?: () => void;
  changingPhoto: boolean;
  onAnswers: () => void;
}) {
  const person = data.person;
  const tone = avatarTone(person.id, 'panel');
  const iconTone = avatarTone(person.id);
  const photo = data.avatar?.url ?? data.photos[0]?.url ?? null;
  const face = data.avatar?.face;
  const focus = face
    ? `${(face.x + face.size / 2) * 100}% ${(face.y + face.size / 2) * 100}%`
    : '50% 35%';
  // 日本語ではふりがなを、ほかの言語では、もとの字の名前を添える。
  const original =
    context.locale === 'ja'
      ? [person.familyKana, person.givenKana]
      : [person.familyName, person.givenName];
  const joined = original.filter(Boolean).join(' ');
  const reading = joined === display ? '' : joined;
  const years = lifeSpan(
    person.birthDate?.year ?? null,
    person.deathDate?.year ?? null,
    person.isLiving,
  );
  const age = ageLabel(
    person.birthDate as AmbiguousDate | null,
    person.deathDate as AmbiguousDate | null,
    person.isLiving,
    context,
  );
  const hometown = person.birthPlaceId
    ? (data.places.find((place) => place.id === person.birthPlaceId)?.name ?? null)
    : null;

  const stats: {
    key: string;
    label: string;
    value: string;
    icon: ReactNode;
    onClick?: () => void;
  }[] = [];
  if (person.birthDate)
    stats.push({
      key: 'born',
      label: m.profile_born(),
      value: formatDate(person.birthDate as AmbiguousDate, context),
      icon: null,
    });
  if (hometown)
    stats.push({ key: 'home', label: m.profile_hometown(), value: hometown, icon: <MapPin /> });
  stats.push({
    key: 'stories',
    label: m.profile_stories(),
    value: m.profile_answers_count({ count: data.answerCount }),
    icon: <MessageSquareQuote />,
    onClick: onAnswers,
  });

  return (
    <div className="relative">
      <div className="relative h-56 w-full overflow-hidden md:h-60" data-person-hero>
        {photo ? (
          <>
            <img
              src={photo}
              alt=""
              aria-hidden
              className="absolute inset-0 size-full scale-125 object-cover opacity-60 blur-2xl"
            />
            <img
              src={photo}
              alt=""
              className={cn(
                'relative size-full object-cover',
                !person.isLiving && 'saturate-[0.7]',
              )}
              style={{ objectPosition: focus }}
            />
          </>
        ) : (
          <div
            className="dot-grid grid size-full place-items-center"
            style={{ backgroundColor: tone.background }}
          >
            <span
              className="serif grid size-28 place-items-center rounded-full text-[3.25rem] shadow-float"
              style={{ background: iconTone.background, color: iconTone.color }}
              aria-hidden
            >
              {initialOf(names, context.locale as Locale)}
            </span>
          </div>
        )}
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-surface via-surface/70 to-transparent" />
      </div>

      <div className="absolute right-3 top-3 flex gap-2 max-md:top-5">
        {onChangePhoto && (
          <RoundButton
            label={m.photo_change_top()}
            onClick={onChangePhoto}
            disabled={changingPhoto}
          >
            <Camera />
          </RoundButton>
        )}
        {onEdit && (
          <RoundButton label={m.edit_profile()} onClick={onEdit}>
            <Pencil />
          </RoundButton>
        )}
        <RoundButton label={m.close()} onClick={onClose}>
          <X />
        </RoundButton>
      </div>

      <div className="relative -mt-12 px-5 pb-4">
        {person.calledBy && (
          <p className="mb-1 text-sm text-accent-strong dark:text-accent">
            {quoted(person.calledBy, context.locale)}
          </p>
        )}
        <h1 className="serif text-[1.75rem] leading-tight text-ink">{display}</h1>
        {reading && <p className="mt-1 text-sm text-muted">{reading}</p>}
        <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1.5">
          {(years || age) && (
            <span className="year text-sm text-muted">
              {[years, age].filter(Boolean).join(' · ')}
            </span>
          )}
          {relation && (
            <Badge tone="accent">{m.profile_relation_to_you({ label: relation })}</Badge>
          )}
        </div>

        <div className="mt-4 grid grid-cols-3 gap-2">
          {stats.slice(0, 3).map((stat) => {
            const content = (
              <>
                <span className="flex items-center gap-1 text-[0.6875rem] text-muted [&_svg]:size-3">
                  {stat.icon}
                  {stat.label}
                </span>
                <span className="mt-0.5 line-clamp-2 text-[0.8125rem] font-medium leading-snug text-ink [word-break:auto-phrase]">
                  {stat.value}
                </span>
              </>
            );
            return stat.onClick ? (
              <button
                key={stat.key}
                type="button"
                onClick={stat.onClick}
                className="flex min-w-0 flex-col justify-start rounded-[14px] border border-hairline bg-raised px-3 py-2 text-left transition-colors hover:border-accent/40 dark:border-line"
              >
                {content}
              </button>
            ) : (
              <div
                key={stat.key}
                className="min-w-0 rounded-[14px] border border-hairline bg-raised px-3 py-2 dark:border-line"
              >
                {content}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

/** 編集中の上部。書く欄をすぐ出せるよう、だれを直しているかだけを小さく見せる。 */
function EditHeader({
  data,
  display,
  names,
  context,
  onClose,
  onChangePhoto,
  changingPhoto,
}: {
  data: PersonDetail;
  display: string;
  names: Parameters<typeof initialOf>[0];
  context: DisplayContext;
  onClose: () => void;
  onChangePhoto: () => void;
  changingPhoto: boolean;
}) {
  const tone = avatarTone(data.person.id);
  return (
    <div className="flex items-center gap-3 px-5 pb-3 pt-6 md:pt-5">
      {data.avatar ? (
        <img
          src={data.avatar.roundUrl}
          alt=""
          className="size-12 shrink-0 rounded-full object-cover shadow-soft"
        />
      ) : (
        <span
          className="serif grid size-12 shrink-0 place-items-center rounded-full text-xl shadow-soft"
          style={{ background: tone.background, color: tone.color }}
          aria-hidden
        >
          {initialOf(names, context.locale as Locale)}
        </span>
      )}
      <h1 className="serif min-w-0 flex-1 truncate text-xl text-ink">{display}</h1>
      <RoundButton label={m.photo_change_top()} onClick={onChangePhoto} disabled={changingPhoto}>
        <Camera />
      </RoundButton>
      <RoundButton label={m.close()} onClick={onClose}>
        <X />
      </RoundButton>
    </div>
  );
}

/**
 * 編集画面。上の目次から、書きたいところへすぐ飛べる。
 * それぞれのまとまりは独立して保存される。
 */
function EditView({
  data,
  payload,
  context,
  canEdit,
  display,
  onAddRelative,
  onSaved,
  onDone,
  onDeleted,
}: {
  data: PersonDetail;
  payload: TreePayload;
  context: DisplayContext;
  canEdit: boolean;
  display: string;
  onAddRelative: AddRelative;
  /** プロフィールを保存し終えた（書きかけは残っていない）。 */
  onSaved: () => void;
  onDone: () => void;
  onDeleted: () => void;
}) {
  const queryClient = useQueryClient();
  const [confirm, confirmDialog] = useConfirm();
  const person = data.person;
  const personId = person.id;

  const remove = useMutation({
    mutationFn: () => api.deletePerson(personId),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['tree'] }),
        queryClient.invalidateQueries({ queryKey: ['timeline'] }),
        queryClient.invalidateQueries({ queryKey: ['place-map'] }),
      ]);
      onDeleted();
    },
  });

  const sections = [
    { id: 'edit-names', label: m.edit_section_names() },
    { id: 'edit-basic', label: m.edit_section_basic() },
    { id: 'edit-life', label: m.edit_section_life() },
    ...(canEdit ? [{ id: 'edit-family', label: m.profile_family() }] : []),
    { id: 'edit-history', label: m.edit_section_history() },
    { id: 'edit-contacts', label: m.edit_section_contacts() },
    ...(!person.isLiving ? [{ id: 'edit-grave', label: m.edit_section_grave() }] : []),
    { id: 'edit-questions', label: m.edit_section_questions() },
    ...(canEdit ? [{ id: 'edit-log', label: m.settings_history() }] : []),
  ];

  return (
    <div className="flex flex-col">
      <nav
        aria-label={m.edit_profile()}
        className="sticky top-0 z-20 flex items-center gap-2 border-y border-line bg-surface/95 py-1.5 pr-3 backdrop-blur-md"
      >
        <div className="no-scrollbar flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto pl-4 [mask-image:linear-gradient(to_right,#000_calc(100%-1.5rem),transparent)]">
          {sections.map((section) => (
            <button
              key={section.id}
              type="button"
              onClick={() =>
                document.getElementById(section.id)?.scrollIntoView({
                  behavior: prefersReducedMotion() ? 'auto' : 'smooth',
                  block: 'start',
                })
              }
              className="min-h-10 shrink-0 rounded-full border border-line px-3.5 text-[0.8125rem] text-muted transition-colors last:mr-6 hover:border-accent/50 hover:text-ink"
            >
              {section.label}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={onDone}
          className="flex min-h-10 shrink-0 items-center gap-1 rounded-full bg-ink px-3.5 text-[0.8125rem] text-paper"
        >
          <Check className="size-3.5" aria-hidden />
          {m.edit_finish()}
        </button>
      </nav>

      <div className="flex flex-col gap-12 px-5 py-6">
        <PersonEditForm data={data} onDone={onSaved} onCancel={onDone} />

        {canEdit && (
          <FormSection
            id="edit-family"
            title={m.profile_family()}
            description={m.family_edit_lead()}
          >
            <FamilyEditor
              data={data}
              payload={payload}
              context={context}
              onAddRelative={onAddRelative}
            />
          </FormSection>
        )}

        <FormSection id="edit-history" title={m.edit_section_history()} description={m.fact_lead()}>
          <FactsEditor data={data} personId={personId} context={context} />
        </FormSection>

        <FormSection id="edit-contacts" title={m.edit_section_contacts()}>
          <ContactsEditor data={data} personId={personId} />
        </FormSection>

        {!person.isLiving && (
          <FormSection id="edit-grave" title={m.edit_section_grave()}>
            <BurialEditor data={data} personId={personId} />
          </FormSection>
        )}

        <FormSection id="edit-questions" title={m.edit_section_questions()}>
          <QuestionsEditor personId={personId} context={context} />
        </FormSection>

        {canEdit && (
          <FormSection id="edit-log" title={m.settings_history()}>
            <HistoryList personId={personId} context={context} canRevert={canEdit} />
          </FormSection>
        )}

        {canEdit && (
          <section className="rounded-card border border-danger/25 bg-danger/5 p-4">
            <h3 className="text-sm font-medium text-danger">{m.person_delete_title()}</h3>
            <p className="mt-1 text-xs leading-relaxed text-muted">{m.person_delete_lead()}</p>
            <Button
              type="button"
              variant="danger"
              className="mt-3"
              disabled={remove.isPending}
              onClick={async () => {
                const ok = await confirm({
                  title: m.person_delete_confirm({ name: display }),
                  body: m.person_delete_lead(),
                  confirmLabel: m.person_delete(),
                  danger: true,
                });
                if (ok) remove.mutate();
              }}
            >
              <Trash2 className="size-4" aria-hidden />
              {m.person_delete()}
            </Button>
            <div className="mt-3 empty:hidden">
              <SaveError cause={remove.error} />
            </div>
          </section>
        )}
      </div>
      {confirmDialog}
    </div>
  );
}

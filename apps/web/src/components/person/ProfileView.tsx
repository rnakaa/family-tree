import type { AmbiguousDate, ContactKind, Visibility } from '@family-tree/shared/pure';
import {
  AtSign,
  Cake,
  Flower2,
  Globe,
  HeartHandshake,
  Link2,
  Mail,
  MapPin,
  MessageCircle,
  NotebookPen,
  Phone,
  Sparkles,
  UserRound,
} from 'lucide-react';
import { Fragment, type ReactNode } from 'react';
import { EmptyState } from '@/components/ui/card';
import { Badge } from '@/components/ui/misc';
import type { PersonDetail } from '@/lib/api';
import { ageLabel, type DisplayContext, formatDate, listOf } from '@/lib/display';
import * as m from '@/paraglide/messages.js';
import {
  contactHref,
  contactKindLabel,
  handednessLabel,
  scriptLabel,
  visibilityLabel,
} from './labels';

type RowValue = ReactNode | null | undefined | false;

const isEmpty = (value: RowValue) =>
  value === null || value === undefined || value === '' || value === false;

/**
 * 項目のまとまり。中身が1つもなければ見出しごと出さない（要件 7章「入力済みの項目だけを表示」）。
 */
export function ProfileSection({
  title,
  icon,
  rows,
  children,
}: {
  title: string;
  icon: ReactNode;
  rows?: [label: string, value: RowValue][];
  children?: ReactNode;
}) {
  const filled = (rows ?? []).filter(([, value]) => !isEmpty(value));
  if (filled.length === 0 && !children) return null;
  return (
    <section className="animate-rise-in">
      <h3 className="mb-2 flex items-center gap-2 text-xs font-medium text-muted [&_svg]:size-3.5">
        {icon}
        {title}
      </h3>
      <dl className="overflow-hidden rounded-[16px] border border-hairline bg-raised dark:border-line">
        {filled.map(([label, value], index) => (
          // 同じ見出しが並ぶことがある（他言語の表記など）ので、位置も合わせて見分ける。
          // biome-ignore lint/suspicious/noArrayIndexKey: 並びは描くたびに同じ
          <ProfileRow key={`${label}-${index}`} label={label}>
            {value}
          </ProfileRow>
        ))}
        {children}
      </dl>
    </section>
  );
}

export function ProfileRow({ label, children }: { label: string; children: RowValue }) {
  if (isEmpty(children)) return null;
  return (
    <div className="grid grid-cols-[6.5rem_1fr] gap-3 border-b border-hairline px-4 py-3 last:border-0 dark:border-line">
      <dt className="text-sm text-muted">{label}</dt>
      <dd className="min-w-0 text-[0.95rem] leading-relaxed text-ink">{children}</dd>
    </div>
  );
}

function Chips({ values }: { values: string[] }) {
  if (values.length === 0) return null;
  return (
    <span className="flex flex-wrap gap-1.5">
      {values.map((value) => (
        <span
          key={value}
          className="rounded-full border border-line bg-surface px-2.5 py-0.5 text-[0.8125rem] text-ink"
        >
          {value}
        </span>
      ))}
    </span>
  );
}

const contactIcon: Partial<Record<ContactKind, ReactNode>> = {
  phone: <Phone />,
  email: <Mail />,
  address: <MapPin />,
  line: <MessageCircle />,
  website: <Globe />,
  instagram: <AtSign />,
  x: <AtSign />,
};

/**
 * 基本タブ。登録されている項目をすべて、まとまりごとに見せる。
 * 編集できるのに見えない項目を作らない（書いた人が「消えた」と思わないように）。
 */
export function ProfileView({
  data,
  context,
  onAnswer,
}: {
  data: PersonDetail;
  context: DisplayContext;
  /** 空のときの誘導（質問に答える）。 */
  onAnswer?: () => void;
}) {
  const { person, contacts, places, burial } = data;
  const placeName = (id: string | null | undefined) =>
    id ? (places.find((place) => place.id === id)?.name ?? null) : null;
  const hometown = placeName(person.birthPlaceId);
  const graveSite = burial ? placeName(burial.placeId) : null;
  const age = ageLabel(
    person.birthDate as AmbiguousDate | null,
    person.deathDate as AmbiguousDate | null,
    person.isLiving,
    context,
  );

  const reading = [person.familyKana, person.givenKana].filter(Boolean).join(' ');
  const romaji = [person.givenRomaji, person.familyRomaji].filter(Boolean).join(' ');
  const hasAnything =
    reading ||
    romaji ||
    person.nameVariants.length > 0 ||
    person.formerFamilyNames.length > 0 ||
    person.aliases.length > 0 ||
    person.calledBy ||
    person.posthumousName ||
    person.birthDate ||
    person.deathDate ||
    hometown ||
    burial ||
    person.gender ||
    person.bloodType ||
    person.heightCm ||
    person.handedness ||
    person.hobbies.length > 0 ||
    person.skills.length > 0 ||
    person.dialect ||
    person.languages.length > 0 ||
    contacts.length > 0 ||
    person.note;

  if (!hasAnything) {
    return (
      <EmptyState
        icon={<Sparkles />}
        title={m.profile_empty_title()}
        action={
          onAnswer ? (
            <button
              type="button"
              onClick={onAnswer}
              className="text-sm font-medium text-accent underline-offset-4 hover:underline"
            >
              {m.profile_empty_action()}
            </button>
          ) : undefined
        }
      >
        {m.profile_empty()}
      </EmptyState>
    );
  }

  return (
    <div className="flex flex-col gap-5">
      <ProfileSection
        title={m.edit_section_names()}
        icon={<UserRound />}
        rows={[
          [m.field_kana(), reading],
          [m.field_romaji(), romaji],
          ...person.nameVariants.map(
            (variant) =>
              [
                scriptLabel(variant.script),
                [variant.given, variant.family].filter(Boolean).join(' '),
              ] as [string, string],
          ),
          [m.field_called_by(), person.calledBy],
          [m.field_former_family(), listOf(person.formerFamilyNames, context.locale)],
          [m.field_aliases(), listOf(person.aliases, context.locale)],
          [m.field_posthumous(), person.posthumousName],
        ]}
      />

      <ProfileSection
        title={m.edit_section_life()}
        icon={<Cake />}
        rows={[
          [
            m.profile_born(),
            person.birthDate && (
              <Fragment key="born">
                {formatDate(person.birthDate as AmbiguousDate, context)}
                {person.birthTime && (
                  <span className="year ml-2 text-sm text-muted">{person.birthTime}</span>
                )}
              </Fragment>
            ),
          ],
          [m.profile_hometown(), hometown],
          [m.profile_age_now(), person.isLiving ? age : null],
          [
            m.profile_died(),
            !person.isLiving && person.deathDate
              ? formatDate(person.deathDate as AmbiguousDate, context)
              : null,
          ],
          [m.profile_age_at_death_label(), person.isLiving ? null : age],
        ]}
      />

      {!person.isLiving && burial && (
        <ProfileSection
          title={m.profile_grave()}
          icon={<Flower2 />}
          rows={[
            [m.grave_temple(), burial.templeName],
            [m.grave_section(), burial.section],
            [m.place_label(), graveSite],
            [
              m.grave_directions(),
              burial.directions && (
                <span key="directions" className="whitespace-pre-wrap">
                  {burial.directions}
                </span>
              ),
            ],
          ]}
        />
      )}

      <ProfileSection
        title={m.edit_section_basic()}
        icon={<HeartHandshake />}
        rows={[
          [m.field_gender(), person.gender],
          [
            m.field_blood_type(),
            person.bloodType ? m.blood_type_value({ type: person.bloodType }) : null,
          ],
          [
            m.field_height(),
            person.heightCm ? (
              <span key="height" className="year">
                {person.heightCm} cm
              </span>
            ) : null,
          ],
          [
            m.field_handedness(),
            person.handedness
              ? (handednessLabel[person.handedness]?.() ?? person.handedness)
              : null,
          ],
          [
            m.field_hobbies(),
            person.hobbies.length > 0 && <Chips key="hobbies" values={person.hobbies} />,
          ],
          [
            m.field_skills(),
            person.skills.length > 0 && <Chips key="skills" values={person.skills} />,
          ],
          [m.field_dialect(), person.dialect],
          [
            m.field_languages(),
            person.languages.length > 0 && <Chips key="languages" values={person.languages} />,
          ],
        ]}
      />

      {contacts.length > 0 && (
        <ProfileSection title={m.profile_contacts()} icon={<Link2 />}>
          {contacts.map((contact) => {
            const href = contactHref(contact.kind, contact.value);
            const kind = contact.kind as ContactKind;
            return (
              <div
                key={contact.id}
                className="flex items-center gap-3 border-b border-hairline px-4 py-3 last:border-0 dark:border-line"
              >
                <span className="grid size-8 shrink-0 place-items-center rounded-full bg-sunken text-muted [&_svg]:size-4">
                  {contactIcon[kind] ?? <Link2 />}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-xs text-muted">
                    {contact.label || contactKindLabel[kind]?.() || contact.kind}
                  </p>
                  {href ? (
                    <a
                      href={href}
                      target={href.startsWith('http') ? '_blank' : undefined}
                      rel="noreferrer"
                      className="block break-all text-[0.95rem] text-ink underline-offset-4 hover:text-accent hover:underline"
                    >
                      {contact.value}
                    </a>
                  ) : (
                    <p className="break-all text-[0.95rem] text-ink">{contact.value}</p>
                  )}
                </div>
                {contact.visibility !== 'family' && (
                  <Badge tone="outline">
                    {visibilityLabel[contact.visibility as Visibility]?.() ?? contact.visibility}
                  </Badge>
                )}
              </div>
            );
          })}
        </ProfileSection>
      )}

      {person.note && (
        <ProfileSection title={m.field_note()} icon={<NotebookPen />}>
          <p className="whitespace-pre-wrap px-4 py-3 text-[0.95rem] leading-relaxed text-ink">
            {person.note}
          </p>
        </ProfileSection>
      )}
    </div>
  );
}

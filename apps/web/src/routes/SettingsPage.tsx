import type { SessionUser } from '@family-tree/shared';
import { roleAtLeast } from '@family-tree/shared/pure';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import {
  Check,
  Compass,
  Copy,
  Database,
  Download,
  KeyRound,
  Laptop,
  LogOut,
  Monitor,
  Moon,
  Palette,
  Play,
  Share2,
  Smartphone,
  Sun,
  Upload,
  UserRound,
  Users,
} from 'lucide-react';
import { lazy, Suspense, useEffect, useState } from 'react';
import { LanguagePicker } from '@/components/LanguagePicker';
import { PersonAvatar } from '@/components/PersonAvatar';
import { PersonPicker } from '@/components/PersonPicker';
import { SaveError } from '@/components/person/save-error';
import { useClaimSelf } from '@/components/self/ClaimSelfProvider';
import { EconomySection } from '@/components/settings/EconomySection';
import { JoinPassphrase } from '@/components/settings/JoinPassphrase';
import { Row, Section } from '@/components/settings/SettingsParts';
import { PageShell } from '@/components/shell/PageShell';
import { useTour } from '@/components/tour/TourProvider';
import { Button } from '@/components/ui/button';
import { useConfirm } from '@/components/ui/confirm';
import { Field, Input, Select } from '@/components/ui/field';
import { Badge, SegmentedControl, Skeleton, Spinner, Toggle } from '@/components/ui/misc';
import { type AdminUser, ApiError, api } from '@/lib/api';
import { signOut } from '@/lib/auth-client';
import { nameOf, relativeTime } from '@/lib/display';
import { applyAccentColor, useDisplaySettings } from '@/lib/display-settings';
import { cn } from '@/lib/utils';
import * as m from '@/paraglide/messages.js';
import { getLocale } from '@/paraglide/runtime.js';

const OpeningReplay = lazy(() =>
  import('@/components/lights/OpeningReplay').then((module) => ({
    default: module.OpeningReplay,
  })),
);

type Role = AdminUser['role'];

function roleLabel(role: string): string {
  switch (role) {
    case 'owner':
      return m.role_owner();
    case 'admin':
      return m.role_admin();
    case 'editor':
      return m.role_editor();
    default:
      return m.role_viewer();
  }
}

/** 設定のまとまり。PCでは左の目次から飛べる。 */
/** 端末の名前を、人が読んで分かる言葉にする（ブラウザの識別文字列のままだと分からない）。 */
function deviceName(userAgent: string | null): { label: string; mobile: boolean } {
  if (!userAgent) return { label: '—', mobile: false };
  const os = /iPhone/.test(userAgent)
    ? 'iPhone'
    : /iPad/.test(userAgent)
      ? 'iPad'
      : /Android/.test(userAgent)
        ? 'Android'
        : /Mac OS X/.test(userAgent)
          ? 'Mac'
          : /Windows/.test(userAgent)
            ? 'Windows'
            : /Linux/.test(userAgent)
              ? 'Linux'
              : '';
  const browser = /Edg\//.test(userAgent)
    ? 'Edge'
    : /Firefox\//.test(userAgent)
      ? 'Firefox'
      : /Chrome\//.test(userAgent)
        ? 'Chrome'
        : /Safari\//.test(userAgent)
          ? 'Safari'
          : '';
  return {
    label: [browser, os].filter(Boolean).join(' · ') || userAgent.slice(0, 40),
    mobile: /iPhone|Android|Mobile/.test(userAgent),
  };
}

const accentPresets = ['#0e7a5a', '#3f5b4a', '#1f5f8b', '#6a4c93', '#a2462e', '#8c6d1f', '#34495e'];

export function SettingsPage({ me }: { me: SessionUser }) {
  const queryClient = useQueryClient();
  const [settings, update] = useDisplaySettings();
  const locale = getLocale();
  const [replay, setReplay] = useState(false);
  const tour = useTour();
  const isAdmin = roleAtLeast(me.role, 'admin');
  const isOwner = me.role === 'owner';

  const savePreferences = useMutation({
    mutationFn: (patch: Parameters<typeof api.updateMe>[0]) => api.updateMe(patch),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['me'] }),
  });

  const sections = [
    { id: 'display', label: m.settings_display() },
    { id: 'account', label: m.settings_account() },
    ...(isOwner ? [{ id: 'family', label: m.settings_family() }] : []),
    ...(isAdmin ? [{ id: 'members', label: m.settings_members() }] : []),
    ...(isAdmin ? [{ id: 'economy', label: m.settings_economy() }] : []),
    { id: 'data', label: m.settings_data() },
    { id: 'devices', label: m.settings_devices() },
  ];

  return (
    <PageShell title={m.settings()} eyebrow={me.email} width="default">
      <div className="grid gap-8 lg:grid-cols-[12rem_1fr]">
        <nav aria-label={m.settings()} className="hidden lg:block">
          <ul className="sticky top-24 flex flex-col gap-0.5">
            {sections.map((section) => (
              <li key={section.id}>
                <a
                  href={`#${section.id}`}
                  className="block rounded-[10px] px-3 py-2 text-sm text-muted transition-colors hover:bg-sunken/70 hover:text-ink"
                >
                  {section.label}
                </a>
              </li>
            ))}
          </ul>
        </nav>

        <div className="flex min-w-0 flex-col gap-6">
          <Section id="display" title={m.settings_display()} icon={<Monitor />}>
            <Row label={m.settings_theme()}>
              <SegmentedControl
                label={m.settings_theme()}
                value={settings.theme}
                onChange={(theme) => {
                  update({ theme });
                  savePreferences.mutate({ theme });
                }}
                options={[
                  { value: 'system', label: m.settings_theme_system(), icon: <Monitor /> },
                  { value: 'light', label: m.settings_theme_light(), icon: <Sun /> },
                  { value: 'dark', label: m.settings_theme_dark(), icon: <Moon /> },
                ]}
              />
            </Row>
            <Row label={m.settings_text_size()} description={m.settings_text_size_hint()}>
              <SegmentedControl
                label={m.settings_text_size()}
                value={settings.textSize}
                onChange={(textSize) => {
                  update({ textSize });
                  savePreferences.mutate({ textSize });
                }}
                options={[
                  { value: 'normal', label: m.settings_text_normal() },
                  { value: 'large', label: m.settings_text_large() },
                ]}
              />
            </Row>
            <Row label={m.settings_motion()} description={m.settings_motion_hint()}>
              <SegmentedControl
                label={m.settings_motion()}
                value={settings.motion}
                onChange={(motion) => update({ motion })}
                options={[
                  { value: 'system', label: m.settings_theme_system() },
                  { value: 'full', label: m.settings_motion_full() },
                  { value: 'reduce', label: m.settings_motion_reduce() },
                ]}
              />
            </Row>
            <Row label={m.settings_calendar()}>
              <SegmentedControl
                label={m.settings_calendar()}
                value={settings.calendar}
                onChange={(calendar) => {
                  update({ calendar });
                  savePreferences.mutate({ calendarPreference: calendar });
                }}
                options={[
                  { value: 'gregorian', label: m.settings_calendar_gregorian() },
                  // 和暦は日本語のときだけ意味があるので、英語では選べないようにする。
                  ...(locale === 'ja'
                    ? [{ value: 'wareki' as const, label: m.settings_calendar_wareki() }]
                    : []),
                ]}
              />
            </Row>
            <Row label={m.settings_language()}>
              <LanguagePicker />
            </Row>
            <Row label={m.settings_tour()} description={m.settings_tour_hint()}>
              <div className="flex flex-wrap gap-2">
                <Button size="sm" onClick={() => tour.restart('welcome')}>
                  <Compass className="size-4" aria-hidden />
                  {m.settings_tour_again()}
                </Button>
                <Button size="sm" variant="quiet" onClick={() => tour.restart('plaza')}>
                  {m.settings_tour_plaza_again()}
                </Button>
              </div>
            </Row>
            <Row label={m.opening_settings()} description={m.opening_settings_hint()}>
              <Button size="sm" onClick={() => setReplay(true)}>
                <Play className="size-4" aria-hidden />
                {m.motion_replay()}
              </Button>
              {replay && (
                <Suspense>
                  <OpeningReplay onDone={() => setReplay(false)} />
                </Suspense>
              )}
            </Row>
            <div className="px-5 py-3">
              <Toggle
                label={m.settings_notifications()}
                description={m.settings_notifications_hint()}
                checked={me.notifyAnniversaries ?? false}
                onCheckedChange={(checked) =>
                  savePreferences.mutate({ notifyAnniversaries: checked } as never)
                }
              />
            </div>
            {/* ひろばのお知らせメール（トーナメントの開催決定など、#42）。 */}
            <div className="px-5 py-3" data-testid="settings-notify-plaza">
              <Toggle
                label={m.settings_notify_plaza()}
                description={m.settings_notify_plaza_hint()}
                checked={me.notifyPlaza ?? true}
                onCheckedChange={(checked) =>
                  savePreferences.mutate({ notifyPlaza: checked } as never)
                }
              />
            </div>
          </Section>

          <AccountSection me={me} />
          {isOwner && <FamilySection />}
          {isAdmin && <MembersSection me={me} />}
          {isAdmin && <EconomySection me={me} />}

          <Section
            id="data"
            title={m.settings_data()}
            icon={<Database />}
            lead={m.settings_data_lead()}
          >
            <div className="flex flex-wrap gap-2 px-5 py-4">
              <Button size="sm" asChild>
                <a href={api.exportGedcomUrl(false)} download>
                  <Download className="size-4" aria-hidden />
                  {m.settings_export()}
                </a>
              </Button>
              <Button size="sm" asChild>
                <a href={api.exportGedcomUrl(true)} download>
                  <Download className="size-4" aria-hidden />
                  {m.settings_export_private()}
                </a>
              </Button>
              {isAdmin && (
                <Button size="sm" asChild>
                  <a href="/api/v1/docs" target="_blank" rel="noreferrer">
                    <Upload className="size-4" aria-hidden />
                    {m.settings_import()}
                  </a>
                </Button>
              )}
            </div>
            {isAdmin && <BackupStatus />}
          </Section>

          <DevicesSection />
        </div>
      </div>
    </PageShell>
  );
}

function BackupStatus() {
  const locale = getLocale();
  const status = useQuery({ queryKey: ['status'], queryFn: api.status, retry: false });
  return (
    <p className="px-5 py-3 text-xs text-muted">
      {status.data?.lastBackupAt
        ? m.settings_backup_last({ when: relativeTime(status.data.lastBackupAt, locale) })
        : m.settings_backup_never()}
    </p>
  );
}

function AccountSection({ me }: { me: SessionUser }) {
  const queryClient = useQueryClient();
  const [name, setName] = useState(me.name ?? '');
  const [saved, setSaved] = useState(false);
  const save = useMutation({
    mutationFn: () => api.updateMe({ name: name.trim() }),
    onSuccess: async () => {
      setSaved(true);
      window.setTimeout(() => setSaved(false), 1800);
      await queryClient.invalidateQueries({ queryKey: ['me'] });
    },
  });
  return (
    <Section id="account" title={m.settings_account()} icon={<UserRound />}>
      <form
        className="flex flex-wrap items-end gap-3 px-5 py-4"
        onSubmit={(event) => {
          event.preventDefault();
          if (name.trim()) save.mutate();
        }}
      >
        <Field
          className="min-w-[14rem] flex-1"
          label={m.settings_display_name()}
          hint={m.settings_display_name_hint()}
        >
          {(id) => (
            <Input
              id={id}
              value={name}
              maxLength={80}
              onChange={(event) => setName(event.target.value)}
            />
          )}
        </Field>
        <Button
          type="submit"
          variant="outline"
          disabled={!name.trim() || save.isPending}
          className="mb-6"
        >
          {save.isPending ? (
            <Spinner className="size-4" />
          ) : saved ? (
            <Check className="size-4" />
          ) : (
            m.save()
          )}
        </Button>
      </form>
      <Row label={m.email()}>
        <span className="text-sm text-muted">{me.email}</span>
      </Row>
      <Row label={m.invite_role()}>
        <Badge tone="accent">{roleLabel(me.role)}</Badge>
      </Row>
      <SelfRow me={me} />
      <div className="px-5 py-4">
        <Button
          variant="danger"
          size="sm"
          onClick={async () => {
            await signOut();
            window.location.href = '/login';
          }}
        >
          <LogOut className="size-4" aria-hidden />
          {m.sign_out()}
        </Button>
      </div>
    </Section>
  );
}

/** 家系図の中の自分。いつでも、自分で選ぶ・選び直す・外すができる。 */
function SelfRow({ me }: { me: SessionUser }) {
  const locale = getLocale();
  const claim = useClaimSelf();
  const [confirm, dialog] = useConfirm();
  const tree = useQuery({ queryKey: ['tree'], queryFn: api.tree, staleTime: 60_000 });
  // 選んだ人物が、あとで削除されていれば、選んでいないのと同じに見せる。
  const self = me.personId ? tree.data?.persons.find((person) => person.id === me.personId) : null;
  const clear = useMutation({
    mutationFn: async () => {
      const updated = await api.clearSelf();
      // 自分で外した人に、もう一度たずねない。
      claim.settle();
      await claim.apply(updated);
    },
  });
  return (
    <div className="flex flex-col gap-3 px-5 py-4" data-testid="settings-self">
      <div>
        <p className="text-[0.95rem] text-ink">{m.settings_self_person()}</p>
        {!self && !tree.isLoading && (
          <p className="text-xs leading-relaxed text-muted">{m.settings_self_person_none()}</p>
        )}
      </div>
      {self && (
        <div className="flex items-center gap-3">
          <PersonAvatar person={self} locale={locale} size={40} />
          <span className="serif min-w-0 flex-1 text-[1.0625rem] text-ink [overflow-wrap:anywhere]">
            {nameOf(self, { locale, calendar: 'gregorian' }) || m.unnamed()}
          </span>
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant={self ? 'outline' : 'primary'} onClick={claim.open}>
          {self ? m.self_change() : m.self_choose()}
        </Button>
        {self && (
          <>
            <Button size="sm" variant="outline" asChild>
              <Link to="/" search={{ person: self.id }}>
                {m.self_show()}
              </Link>
            </Button>
            <Button
              size="sm"
              variant="quiet"
              disabled={clear.isPending}
              onClick={async () => {
                const sure = await confirm({
                  title: m.self_remove_title(),
                  body: m.self_remove_body(),
                  confirmLabel: m.picker_clear(),
                });
                if (sure) clear.mutate();
              }}
            >
              {clear.isPending ? <Spinner className="size-4" /> : m.picker_clear()}
            </Button>
          </>
        )}
      </div>
      <SaveError cause={clear.error} />
      {dialog}
    </div>
  );
}

/** 一族の設定（オーナー）：家系図の名前、アクセント色、家系図の起点（要件 9章・8章）。 */
function FamilySection() {
  const queryClient = useQueryClient();
  const settings = useQuery({ queryKey: ['settings'], queryFn: api.settings, staleTime: 300_000 });
  const [familyName, setFamilyName] = useState('');
  const [accent, setAccent] = useState('#0e7a5a');
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (!settings.data) return;
    setFamilyName(settings.data.familyName);
    setAccent(settings.data.accentColor);
  }, [settings.data]);

  const save = useMutation({
    mutationFn: (input: Parameters<typeof api.updateSettings>[0]) => api.updateSettings(input),
    onSuccess: async () => {
      setSaved(true);
      window.setTimeout(() => setSaved(false), 1800);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['settings'] }),
        queryClient.invalidateQueries({ queryKey: ['tree'] }),
      ]);
    },
  });

  if (!settings.data) {
    return <Skeleton className="h-48 rounded-card" />;
  }

  return (
    <Section
      id="family"
      title={m.settings_family()}
      icon={<Palette />}
      lead={m.settings_family_lead()}
    >
      <form
        className="flex flex-col gap-5 px-5 py-4"
        onSubmit={(event) => {
          event.preventDefault();
          save.mutate({ familyName: familyName.trim(), accentColor: accent });
        }}
      >
        <Field label={m.settings_family_name()}>
          {(id) => (
            <Input
              id={id}
              value={familyName}
              maxLength={80}
              onChange={(event) => setFamilyName(event.target.value)}
            />
          )}
        </Field>
        <fieldset>
          <legend className="mb-2 text-sm font-medium text-muted">{m.settings_accent()}</legend>
          <div className="flex flex-wrap items-center gap-2">
            {accentPresets.map((color) => (
              <button
                key={color}
                type="button"
                aria-label={color}
                aria-pressed={accent.toLowerCase() === color}
                onClick={() => {
                  setAccent(color);
                  applyAccentColor(color);
                }}
                className={cn(
                  'grid size-9 place-items-center rounded-full ring-offset-2 ring-offset-surface transition-transform hover:scale-110',
                  accent.toLowerCase() === color && 'ring-2 ring-ink',
                )}
                style={{ background: color }}
              >
                {accent.toLowerCase() === color && (
                  <Check className="size-4 text-white" aria-hidden />
                )}
              </button>
            ))}
            <label className="flex min-h-9 cursor-pointer items-center gap-2 rounded-full border border-line px-3 text-xs text-muted">
              <input
                type="color"
                value={accent}
                onChange={(event) => {
                  setAccent(event.target.value);
                  applyAccentColor(event.target.value);
                }}
                className="size-5 cursor-pointer rounded-full border-0 bg-transparent p-0"
              />
              {m.settings_accent_custom()}
            </label>
          </div>
        </fieldset>
        <div className="flex items-center justify-end gap-3">
          {saved && <span className="text-xs text-muted">{m.edit_saved_quietly()}</span>}
          <Button
            type="submit"
            variant="primary"
            size="sm"
            disabled={!familyName.trim() || save.isPending}
          >
            {save.isPending ? <Spinner className="size-4" /> : m.save()}
          </Button>
        </div>
      </form>
      <Row label={m.settings_root()} description={m.settings_root_hint()} stack>
        <PersonPicker
          label={m.settings_root()}
          value={settings.data.rootPersonId}
          allowClear={false}
          onChange={(personId) => save.mutate({ rootPersonId: personId })}
        />
      </Row>
    </Section>
  );
}

/** 招待と、メンバーの権限・家系図上の紐づけ・再設定リンク（要件 5章「権限」「パスワードを忘れたとき」）。 */
function MembersSection({ me }: { me: SessionUser }) {
  const queryClient = useQueryClient();
  const locale = getLocale();
  const users = useQuery({ queryKey: ['admin-users'], queryFn: api.users });
  const [inviteRole, setInviteRole] = useState<Role>('editor');
  const [invitePerson, setInvitePerson] = useState<string | null>(null);
  const [link, setLink] = useState<{ url: string; label: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const claim = useClaimSelf();
  const [error, setError] = useState<string | null>(null);
  /** 直せなかった人と、その理由。一覧が長くても見えるよう、その人のところに出す。 */
  const [refused, setRefused] = useState<{ id: string; message: string } | null>(null);

  const createInvite = useMutation({
    mutationFn: () =>
      api.createInvitation({
        role: inviteRole,
        personId: invitePerson ?? undefined,
        locale,
        sendEmail: false,
      }),
    onSuccess: (result) => {
      setLink({ url: result.url, label: m.invite_link_ready() });
      setInvitePerson(null);
    },
    onError: (cause) => setError(cause instanceof ApiError ? cause.message : m.error_generic()),
  });

  const updateUser = useMutation({
    mutationFn: (input: { id: string; patch: Parameters<typeof api.updateUser>[1] }) =>
      api.updateUser(input.id, input.patch),
    onSuccess: async (_, { id, patch }) => {
      setRefused(null);
      await queryClient.invalidateQueries({ queryKey: ['admin-users'] });
      if (id === me.id && patch.personId !== undefined)
        await claim.apply({ ...me, personId: patch.personId });
    },
    onError: (cause, { id }) =>
      setRefused({ id, message: cause instanceof ApiError ? cause.message : m.error_generic() }),
  });

  const resetLink = useMutation({
    mutationFn: (user: AdminUser) => api.resetLink(user.id),
    onSuccess: (result, user) =>
      setLink({ url: result.url, label: m.members_reset_ready({ name: user.name ?? user.email }) }),
    onError: (cause) => setError(cause instanceof ApiError ? cause.message : m.error_generic()),
  });

  const share = async () => {
    if (!link) return;
    if (navigator.share) {
      await navigator.share({ url: link.url }).catch(() => undefined);
      return;
    }
    await navigator.clipboard.writeText(link.url);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  const roles: Role[] =
    me.role === 'owner' ? ['viewer', 'editor', 'admin', 'owner'] : ['viewer', 'editor', 'admin'];

  return (
    <Section id="members" title={m.settings_members()} icon={<Users />} lead={m.invite_link_note()}>
      {me.role === 'owner' && <JoinPassphrase />}
      <div className="flex flex-col gap-4 px-5 py-4">
        <p className="text-sm font-medium text-ink">{m.invite_create()}</p>
        <div className="grid gap-4 sm:grid-cols-[12rem_1fr]">
          <Field label={m.invite_role()}>
            {(id) => (
              <Select
                id={id}
                value={inviteRole}
                onChange={(event) => setInviteRole(event.target.value as Role)}
              >
                {roles
                  .filter((role) => role !== 'owner')
                  .map((role) => (
                    <option key={role} value={role}>
                      {roleLabel(role)}
                    </option>
                  ))}
              </Select>
            )}
          </Field>
          <div className="flex flex-col gap-1.5">
            <span className="text-sm font-medium text-muted">{m.invite_person()}</span>
            <PersonPicker
              label={m.invite_person()}
              value={invitePerson}
              onChange={setInvitePerson}
            />
          </div>
        </div>
        <Button
          variant="primary"
          size="sm"
          className="self-start"
          disabled={createInvite.isPending}
          onClick={() => createInvite.mutate()}
        >
          {createInvite.isPending ? <Spinner className="size-4" /> : m.invite_create()}
        </Button>

        {link && (
          <div className="animate-pop-in rounded-[14px] border border-accent/30 bg-accent-soft p-3">
            <p className="mb-2 text-xs text-muted">{link.label}</p>
            <div className="flex items-center gap-2">
              <code className="min-w-0 flex-1 truncate rounded-[8px] bg-surface px-2.5 py-2 text-xs text-ink">
                {link.url}
              </code>
              <Button size="sm" variant="outline" onClick={share}>
                {'share' in navigator ? (
                  <Share2 className="size-4" aria-hidden />
                ) : (
                  <Copy className="size-4" aria-hidden />
                )}
                {copied
                  ? m.invite_copied()
                  : 'share' in navigator
                    ? m.invite_share()
                    : m.invite_copy()}
              </Button>
            </div>
          </div>
        )}
        {error && (
          <p role="alert" className="text-xs text-danger">
            {error}
          </p>
        )}
      </div>

      <div className="px-5 py-4">
        <p className="mb-3 text-sm font-medium text-ink">
          {m.members_list()}
          <span className="year ml-2 text-xs text-subtle">{users.data?.length ?? ''}</span>
        </p>
        {users.isLoading && <Skeleton className="h-20" />}
        <ul className="flex flex-col gap-3">
          {users.data?.map((user) => {
            const isSelf = user.id === me.id;
            const locked = isSelf || (user.role === 'owner' && me.role !== 'owner');
            return (
              <li
                key={user.id}
                className={cn(
                  'rounded-[16px] border border-line p-3',
                  user.disabledAt && 'opacity-60',
                )}
              >
                <div className="flex flex-wrap items-center gap-3">
                  <span
                    className="grid size-9 shrink-0 place-items-center rounded-full bg-sunken text-sm text-muted"
                    translate="no"
                  >
                    {[...(user.name || user.email)][0]?.toUpperCase()}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[0.95rem] text-ink">
                      {user.name || user.email}
                      {isSelf && (
                        <span className="ml-2 text-xs text-subtle">{m.members_you()}</span>
                      )}
                    </p>
                    <p className="truncate text-xs text-muted">
                      {user.email} · {relativeTime(user.createdAt, locale)}
                    </p>
                  </div>
                  <select
                    aria-label={m.members_role_of({ name: user.name || user.email })}
                    value={user.role}
                    disabled={locked || updateUser.isPending}
                    onChange={(event) =>
                      updateUser.mutate({
                        id: user.id,
                        patch: { role: event.target.value as Role },
                      })
                    }
                    className="min-h-9 rounded-[10px] border border-line bg-surface px-2 text-sm text-ink disabled:opacity-60"
                  >
                    {(user.role === 'owner' && !roles.includes('owner')
                      ? [...roles, 'owner' as Role]
                      : roles
                    ).map((role) => (
                      <option key={role} value={role}>
                        {roleLabel(role)}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="mt-3 border-t border-hairline pt-3 dark:border-line">
                  <p className="mb-1.5 text-xs text-muted">{m.members_person()}</p>
                  <PersonPicker
                    label={m.members_person_of({ name: user.name || user.email })}
                    value={user.personId}
                    onChange={(personId) => updateUser.mutate({ id: user.id, patch: { personId } })}
                  />
                  {refused?.id === user.id && (
                    <p role="alert" className="mt-2 text-sm text-danger">
                      {refused.message}
                    </p>
                  )}
                </div>
                {/* オーナーのアカウントに触れるのはオーナーだけ。 */}
                {!isSelf && !(user.role === 'owner' && me.role !== 'owner') && (
                  <div className="mt-3 flex flex-wrap gap-2">
                    <Button
                      size="xs"
                      variant="outline"
                      disabled={resetLink.isPending}
                      onClick={() => resetLink.mutate(user)}
                    >
                      <KeyRound className="size-3.5" aria-hidden />
                      {m.members_reset_link()}
                    </Button>
                    <Button
                      size="xs"
                      variant={user.disabledAt ? 'outline' : 'danger'}
                      disabled={updateUser.isPending}
                      onClick={() =>
                        updateUser.mutate({ id: user.id, patch: { disabled: !user.disabledAt } })
                      }
                    >
                      {user.disabledAt ? m.members_enable() : m.members_disable()}
                    </Button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      </div>
    </Section>
  );
}

function DevicesSection() {
  const locale = getLocale();
  const sessions = useQuery({ queryKey: ['sessions'], queryFn: api.sessions });
  return (
    <Section id="devices" title={m.settings_devices()} icon={<Laptop />}>
      {sessions.isLoading && (
        <div className="px-5 py-4">
          <Skeleton className="h-10" />
        </div>
      )}
      {sessions.data?.map((session) => {
        const device = deviceName(session.userAgent);
        return (
          <div key={session.id} className="flex items-center gap-3 px-5 py-3.5">
            <span className="grid size-9 shrink-0 place-items-center rounded-[11px] bg-sunken text-muted">
              {device.mobile ? (
                <Smartphone className="size-4" aria-hidden />
              ) : (
                <Laptop className="size-4" aria-hidden />
              )}
            </span>
            <div className="min-w-0 flex-1">
              <p className="flex items-center gap-2 truncate text-sm text-ink">
                {device.label}
                {session.current && <Badge tone="accent">{m.settings_device_current()}</Badge>}
              </p>
              <p className="text-xs text-muted">{relativeTime(session.updatedAt, locale)}</p>
            </div>
            {!session.current && (
              <Button
                variant="quiet"
                size="sm"
                onClick={async () => {
                  await api.revokeSession(session.id);
                  await sessions.refetch();
                }}
              >
                {m.settings_device_sign_out()}
              </Button>
            )}
          </div>
        );
      })}
    </Section>
  );
}

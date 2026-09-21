import type { SessionUser } from '@family-tree/shared';
import { roleAtLeast } from '@family-tree/shared/pure';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { ArrowLeft, Copy, Download, Upload } from 'lucide-react';
import { useState } from 'react';
import { LanguagePicker } from '@/components/LanguagePicker';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader, CardTitle, EmptyNote } from '@/components/ui/card';
import { SegmentedControl, Toggle } from '@/components/ui/misc';
import { api } from '@/lib/api';
import { signOut } from '@/lib/auth-client';
import { relativeTime } from '@/lib/display';
import { useDisplaySettings } from '@/lib/display-settings';
import * as m from '@/paraglide/messages.js';
import { getLocale } from '@/paraglide/runtime.js';

export function SettingsPage({ me }: { me: SessionUser }) {
  const queryClient = useQueryClient();
  const [settings, update] = useDisplaySettings();
  const locale = getLocale();
  const isAdmin = roleAtLeast(me.role, 'admin');

  const sessions = useQuery({ queryKey: ['sessions'], queryFn: api.sessions });
  const status = useQuery({
    queryKey: ['status'],
    queryFn: api.status,
    enabled: isAdmin,
    retry: false,
  });

  const savePreferences = useMutation({
    mutationFn: (patch: Parameters<typeof api.updateMe>[0]) => api.updateMe(patch),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['me'] }),
  });

  const [inviteUrl, setInviteUrl] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const createInvite = useMutation({
    mutationFn: (role: string) => api.createInvitation({ role, sendEmail: false }),
    onSuccess: (result) => setInviteUrl(result.url),
  });

  return (
    <main className="mx-auto w-full max-w-2xl px-5 py-6 pb-24">
      <header className="mb-6 flex items-center gap-3">
        <Button variant="ghost" size="icon" asChild aria-label={m.back()}>
          <Link to="/" search={{ person: undefined }}>
            <ArrowLeft className="size-5" aria-hidden />
          </Link>
        </Button>
        <h1 className="serif text-2xl text-ink">{m.settings()}</h1>
      </header>

      <div className="flex flex-col gap-4">
        <Card>
          <CardHeader>
            <CardTitle>{m.settings_display()}</CardTitle>
          </CardHeader>
          <CardBody className="flex flex-col gap-5">
            <Row label={m.settings_theme()}>
              <SegmentedControl
                label={m.settings_theme()}
                value={settings.theme}
                onChange={(theme) => {
                  update({ theme });
                  savePreferences.mutate({ theme });
                }}
                options={[
                  { value: 'system', label: m.settings_theme_system() },
                  { value: 'light', label: m.settings_theme_light() },
                  { value: 'dark', label: m.settings_theme_dark() },
                ]}
              />
            </Row>
            <Row label={m.settings_text_size()}>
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
            <Toggle
              label={m.settings_notifications()}
              checked={me.notifyAnniversaries ?? false}
              onCheckedChange={(checked) =>
                savePreferences.mutate({ notifyAnniversaries: checked } as never)
              }
            />
          </CardBody>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>{m.settings_devices()}</CardTitle>
          </CardHeader>
          <CardBody>
            <ul className="flex flex-col gap-3">
              {sessions.data?.map((session) => (
                <li key={session.id} className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm text-ink">
                      {session.userAgent ?? '—'}
                      {session.current && (
                        <span className="ml-2 rounded-full bg-accent-soft px-2 py-0.5 text-xs">
                          {m.settings_device_current()}
                        </span>
                      )}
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
                </li>
              ))}
            </ul>
          </CardBody>
        </Card>

        {isAdmin && (
          <Card>
            <CardHeader>
              <CardTitle>{m.settings_members()}</CardTitle>
            </CardHeader>
            <CardBody className="flex flex-col gap-3">
              <EmptyNote>{m.invite_link_note()}</EmptyNote>
              <div className="flex flex-wrap gap-2">
                <Button size="sm" onClick={() => createInvite.mutate('viewer')}>
                  {m.role_viewer()}
                </Button>
                <Button size="sm" onClick={() => createInvite.mutate('editor')}>
                  {m.role_editor()}
                </Button>
                <Button size="sm" onClick={() => createInvite.mutate('admin')}>
                  {m.role_admin()}
                </Button>
              </div>
              {inviteUrl && (
                <div className="flex items-center gap-2 rounded-[--radius-button] border border-line bg-paper p-2">
                  <code className="min-w-0 flex-1 truncate text-xs text-muted">{inviteUrl}</code>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={async () => {
                      await navigator.clipboard.writeText(inviteUrl);
                      setCopied(true);
                      window.setTimeout(() => setCopied(false), 1800);
                    }}
                  >
                    <Copy className="size-4" aria-hidden />
                    {copied ? m.invite_copied() : m.invite_copy()}
                  </Button>
                </div>
              )}
            </CardBody>
          </Card>
        )}

        <Card>
          <CardHeader>
            <CardTitle>{m.settings_data()}</CardTitle>
          </CardHeader>
          <CardBody className="flex flex-col gap-3">
            <div className="flex flex-wrap gap-2">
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
            {isAdmin && (
              <EmptyNote>
                {status.data?.lastBackupAt
                  ? m.settings_backup_last({ when: relativeTime(status.data.lastBackupAt, locale) })
                  : m.settings_backup_never()}
              </EmptyNote>
            )}
          </CardBody>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>{m.settings_account()}</CardTitle>
          </CardHeader>
          <CardBody className="flex items-center justify-between gap-3">
            <div>
              <p className="text-sm text-ink">{me.email}</p>
              <p className="text-xs text-muted">{roleLabel(me.role)}</p>
            </div>
            <Button
              variant="danger"
              size="sm"
              onClick={async () => {
                await signOut();
                window.location.href = '/login';
              }}
            >
              {m.sign_out()}
            </Button>
          </CardBody>
        </Card>
      </div>
    </main>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <span className="text-[0.95rem] text-ink">{label}</span>
      {children}
    </div>
  );
}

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

import { useQuery } from '@tanstack/react-query';
import { useNavigate, useParams } from '@tanstack/react-router';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/field';
import { Spinner } from '@/components/ui/misc';
import { api } from '@/lib/api';
import { signIn } from '@/lib/auth-client';
import { getDisplaySettings, setDisplaySettings } from '@/lib/display-settings';
import { useDraft } from '@/lib/drafts';
import { askSide } from '@/lib/side';
import * as m from '@/paraglide/messages.js';
import { AuthShell } from './AuthShell';

/** 前にこの端末を使った人の「もう見た」の印を消す（新しい人にも、最初の演出と案内を見せる）。 */
function forgetSeen() {
  try {
    localStorage.removeItem('family-tree.map-lights-seen');
    localStorage.removeItem('family-tree.plaza-avatar-prompt');
    sessionStorage.removeItem('family-tree.tour-later');
  } catch {
    // 消せなくても、登録はできる。
  }
}

/** 招待リンクからの登録（要件 5章）。自由登録はできない。 */
export function InvitePage() {
  const { token } = useParams({ from: '/invite/$token' });
  const navigate = useNavigate();
  const [name, setName] = useDraft('name');
  const [email, setEmail] = useDraft('email');
  const [password, setPassword] = useState('');
  const [warning, setWarning] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const invitation = useQuery({
    queryKey: ['invitation', token],
    queryFn: () => api.lookupInvitation(token),
    retry: false,
  });

  useEffect(() => {
    if (invitation.data?.email) setEmail(invitation.data.email);
  }, [invitation.data?.email, setEmail]);

  // 初めての人の流れは灯りの夜で始める（前にこの端末で「明るい」を選んだ人がいても）。
  const invited = !!invitation.data;
  useEffect(() => {
    if (invited && getDisplaySettings().theme === 'light') setDisplaySettings({ theme: 'system' });
  }, [invited]);

  if (invitation.isLoading) {
    return (
      <AuthShell title={m.loading()}>
        <div className="grid place-items-center py-6">
          <Spinner />
        </div>
      </AuthShell>
    );
  }

  if (invitation.isError || !invitation.data) {
    return (
      <AuthShell title={m.invite_expired()}>
        <Button variant="primary" size="lg" block asChild>
          <a href="/login">{m.sign_in()}</a>
        </Button>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      title={m.invite_title({ family: invitation.data.familyName })}
      lead={m.invite_lead()}
    >
      <form
        className="flex flex-col gap-4"
        onSubmit={async (event) => {
          event.preventDefault();
          setBusy(true);
          setError(null);
          try {
            await api.acceptInvitation({ token, email, password, name });
            forgetSeen();
            await signIn.email({ email, password, rememberMe: true });
            askSide();
            await navigate({ to: '/start' });
          } catch (cause) {
            setError(cause instanceof Error ? cause.message : m.error_generic());
          } finally {
            setBusy(false);
          }
        }}
      >
        <Field label={m.invite_name()}>
          {(id) => (
            <Input
              id={id}
              required
              autoFocus
              autoComplete="name"
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
          )}
        </Field>
        <Field label={m.email()}>
          {(id) => (
            <Input
              id={id}
              type="email"
              required
              autoComplete="email"
              readOnly={!!invitation.data.email}
              value={email}
              onChange={(event) => setEmail(event.target.value)}
            />
          )}
        </Field>
        <Field label={m.password()} hint={warning ?? m.password_hint()} error={error}>
          {(id) => (
            <Input
              id={id}
              type="password"
              required
              minLength={8}
              autoComplete="new-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              onBlur={async () => {
                if (password.length < 8) return;
                const result = await api.passwordCheck(password).catch(() => null);
                setWarning(result?.breached ? m.password_breached() : null);
              }}
            />
          )}
        </Field>
        <Button type="submit" variant="primary" size="lg" block disabled={busy}>
          {busy ? <Spinner className="size-5" /> : m.invite_submit()}
        </Button>
      </form>
    </AuthShell>
  );
}

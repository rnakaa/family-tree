import { useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useRouter, useSearch } from '@tanstack/react-router';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/field';
import { Spinner } from '@/components/ui/misc';
import { api } from '@/lib/api';
import { signIn } from '@/lib/auth-client';
import { useDraft } from '@/lib/drafts';
import { askSide } from '@/lib/side';
import * as m from '@/paraglide/messages.js';
import { AuthShell } from './AuthShell';

export function LoginPage() {
  const navigate = useNavigate();
  const router = useRouter();
  const { to } = useSearch({ from: '/login' });
  const queryClient = useQueryClient();
  const [email, setEmail] = useDraft('email');
  const [password, setPassword] = useState('');
  const [remember, setRemember] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    const result = await signIn.email({ email, password, rememberMe: remember });
    setBusy(false);
    if (result.error) {
      setError(result.error.status === 429 ? m.sign_in_wait() : m.sign_in_failed());
      return;
    }
    await queryClient.invalidateQueries();
    // 初めての人かどうかを先に確かめておき、開いた画面の明るさが途中で変わらないようにする。
    await queryClient
      .fetchQuery({ queryKey: ['onboarding'], queryFn: api.onboarding, staleTime: 0 })
      .catch(() => undefined);
    // メールの案内などから来た人は開こうとしていた画面へ、ほかの人は、どちらへ行くかを選ぶ画面へ。
    if (to) router.history.push(to);
    else {
      askSide();
      await navigate({ to: '/start' });
    }
  }

  return (
    <AuthShell title={m.sign_in_title()} lead={m.sign_in_lead()}>
      <form className="flex flex-col gap-4" onSubmit={onSubmit}>
        <Field label={m.email()}>
          {(id) => (
            <Input
              id={id}
              type="email"
              autoComplete="email"
              inputMode="email"
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
            />
          )}
        </Field>

        <Field label={m.password()} error={error}>
          {(id) => (
            <Input
              id={id}
              type="password"
              autoComplete="current-password"
              required
              minLength={8}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
            />
          )}
        </Field>

        <label className="flex items-center gap-2.5 text-sm text-muted">
          <input
            type="checkbox"
            checked={remember}
            onChange={(event) => setRemember(event.target.checked)}
            className="size-4 accent-[var(--color-accent)]"
          />
          {m.keep_signed_in()}
        </label>

        <Button type="submit" variant="primary" size="lg" block disabled={busy}>
          {busy ? <Spinner className="size-5" /> : m.sign_in()}
        </Button>

        <Link
          to="/reset-password"
          search={{ token: undefined }}
          className="mt-1 text-center text-sm text-muted hover:text-accent"
        >
          {m.forgot_password()}
        </Link>
      </form>
    </AuthShell>
  );
}

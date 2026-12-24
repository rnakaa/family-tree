import { useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useRouter, useSearch } from '@tanstack/react-router';
import { ArrowRight, KeyRound } from 'lucide-react';
import { type MouseEvent, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/field';
import { Spinner } from '@/components/ui/misc';
import { api } from '@/lib/api';
import { signIn } from '@/lib/auth-client';
import { useDraft } from '@/lib/drafts';
import { rememberSide, usedBefore } from '@/lib/side';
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
  // だれもログインしたことのない端末では、「はじめての方」の入口を先に、大きく出す。
  const [newcomer] = useState(() => !usedBefore() && !to);
  const join = {
    href: '/join',
    onClick: (event: MouseEvent) => {
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return;
      event.preventDefault();
      router.history.push('/join');
    },
  };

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
    // メールの案内などから来た人は開こうとしていた画面へ、ほかの人は家系図へ。
    // 前にこの端末でゲームの側を使っていても、ログインのあとは家系図から始める。
    rememberSide('family');
    if (to) router.history.push(to);
    else await navigate({ to: '/', search: { person: undefined } });
  }

  return (
    <AuthShell
      title={newcomer ? m.join_welcome() : m.sign_in_title()}
      lead={newcomer ? m.join_welcome_lead() : m.sign_in_lead()}
    >
      {newcomer && (
        <>
          <a
            {...join}
            data-testid="join-entrance"
            className="group -m-2 flex items-center gap-3.5 rounded-[18px] bg-accent p-4 text-on-accent shadow-float transition-[filter,transform] duration-200 hover:brightness-[1.06] active:scale-[0.98]"
          >
            <KeyRound className="size-6 shrink-0" aria-hidden />
            <span className="min-w-0 flex-1">
              <span className="block text-[1.0625rem] font-semibold">{m.join_first_time()}</span>
              <span className="mt-0.5 block text-sm opacity-85">{m.join_with_word()}</span>
            </span>
            <ArrowRight
              className="size-5 shrink-0 transition-transform duration-300 group-hover:translate-x-1"
              aria-hidden
            />
          </a>
          <p className="mb-5 mt-7 flex items-center gap-3 text-sm text-muted before:h-px before:flex-1 before:bg-line after:h-px after:flex-1 after:bg-line">
            {m.join_already()}
          </p>
        </>
      )}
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

        <Button
          type="submit"
          variant={newcomer ? 'outline' : 'primary'}
          size="lg"
          block
          disabled={busy}
        >
          {busy ? <Spinner className="size-5" /> : m.sign_in()}
        </Button>

        <Link
          to="/reset-password"
          search={{ token: undefined }}
          className="mt-1 text-center text-sm text-muted hover:text-accent"
        >
          {m.forgot_password()}
        </Link>
        {!newcomer && (
          <a
            {...join}
            data-testid="join-entrance"
            className="text-center text-sm text-muted hover:text-accent"
          >
            {m.join_here()}
          </a>
        )}
      </form>
    </AuthShell>
  );
}

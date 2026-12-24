import { useNavigate } from '@tanstack/react-router';
import { Check } from 'lucide-react';
import { type FormEvent, useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/field';
import { Spinner } from '@/components/ui/misc';
import { api } from '@/lib/api';
import { signIn } from '@/lib/auth-client';
import { getDisplaySettings, setDisplaySettings } from '@/lib/display-settings';
import { useDraft } from '@/lib/drafts';
import { welcomeNewcomer } from '@/lib/side';
import * as m from '@/paraglide/messages.js';
import { AuthShell } from './AuthShell';

/**
 * 家族の合言葉での登録（/join）。合言葉が合ってから、お名前などを聞く。
 * 合っているかの返事は次の画面へ進むためだけのもので、登録するときにサーバーがもう一度確かめる。
 */
export function JoinPage() {
  const navigate = useNavigate();
  const [step, setStep] = useState<'words' | 'details'>('words');
  // 合言葉とパスワードは、この端末に残さない。
  const [words, setWords] = useState('');
  const [name, setName] = useDraft('name');
  const [email, setEmail] = useDraft('email');
  const [password, setPassword] = useState('');
  const [warning, setWarning] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const first = useRef<HTMLFormElement>(null);

  // 初めての人の流れは灯りの夜で始める（招待リンクと同じ）。
  useEffect(() => {
    if (getDisplaySettings().theme === 'light') setDisplaySettings({ theme: 'system' });
  }, []);

  // 画面が切り替わったら、最初の欄から打てるようにする（読み上げもそこから始まる）。
  const shown = useRef(step);
  useEffect(() => {
    if (shown.current === step) return;
    shown.current = step;
    first.current?.querySelector('input')?.focus();
  }, [step]);

  async function attempt(event: FormEvent, action: () => Promise<void>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : m.error_generic());
    } finally {
      setBusy(false);
    }
  }

  if (step === 'words') {
    return (
      <AuthShell title={m.join_welcome()} lead={m.join_welcome_lead()}>
        <form
          ref={first}
          className="flex flex-col gap-4"
          onSubmit={(event) =>
            attempt(event, async () => {
              await api.checkJoin(words);
              setStep('details');
            })
          }
        >
          <Field label={m.join_words()} hint={m.join_words_hint()} error={error}>
            {(id) => (
              <Input
                id={id}
                name="passphrase"
                required
                autoFocus
                // 打った言葉が見えるほうが、まちがいに気づける。
                autoComplete="off"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                maxLength={200}
                aria-invalid={!!error}
                value={words}
                onChange={(event) => setWords(event.target.value)}
              />
            )}
          </Field>
          <Button type="submit" variant="primary" size="lg" block disabled={busy}>
            {busy ? <Spinner className="size-5" /> : m.join_next()}
          </Button>
          <a href="/login" className="mt-1 text-center text-sm text-muted hover:text-accent">
            {m.join_have_account()}
          </a>
        </form>
      </AuthShell>
    );
  }

  return (
    <AuthShell title={m.join_details_title()} lead={m.invite_lead()}>
      <form
        ref={first}
        className="flex flex-col gap-4"
        onSubmit={(event) =>
          attempt(event, async () => {
            await api.join({ passphrase: words, name, email, password });
            await signIn.email({ email, password, rememberMe: true });
            welcomeNewcomer();
            await navigate({ to: '/', search: { person: undefined } });
          })
        }
      >
        <div className="flex items-center justify-between gap-3 text-sm">
          <p role="status" className="flex items-center gap-1.5 text-muted">
            <Check className="size-4 text-accent" aria-hidden />
            {m.join_words_ok()}
          </p>
          <button
            type="button"
            className="shrink-0 text-muted underline-offset-4 hover:text-accent hover:underline"
            onClick={() => {
              setError(null);
              setStep('words');
            }}
          >
            {m.join_words_again()}
          </button>
        </div>
        <Field label={m.invite_name()}>
          {(id) => (
            <Input
              id={id}
              required
              maxLength={80}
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
              inputMode="email"
              required
              autoComplete="email"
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

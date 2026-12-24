import { useSearch } from '@tanstack/react-router';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/field';
import { Spinner } from '@/components/ui/misc';
import { api } from '@/lib/api';
import { requestPasswordReset, resetPassword } from '@/lib/auth-client';
import { useDraft } from '@/lib/drafts';
import * as m from '@/paraglide/messages.js';
import { AuthShell } from './AuthShell';

/**
 * 再設定はリンクとコードの両方から進める（要件 5章）。
 * メールが開けない端末でも、6桁のコードを入れれば続けられる。
 */
export function ResetPasswordPage() {
  const search = useSearch({ strict: false }) as { token?: string };
  const [token, setToken] = useState(search.token ?? '');
  return token ? <ChooseNewPassword token={token} /> : <AskForLink onToken={setToken} />;
}

function AskForLink({ onToken }: { onToken: (token: string) => void }) {
  const [email, setEmail] = useDraft('email');
  const [code, setCode] = useState('');
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  return (
    <AuthShell title={m.reset_title()} lead={m.reset_lead()} opening={false}>
      <form
        className="flex flex-col gap-4"
        onSubmit={async (event) => {
          event.preventDefault();
          setBusy(true);
          // 登録の有無にかかわらず同じ表示にする。
          await requestPasswordReset({ email, redirectTo: '/reset-password' }).catch(
            () => undefined,
          );
          setBusy(false);
          setSent(true);
        }}
      >
        <Field label={m.email()}>
          {(id) => (
            <Input
              id={id}
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
            />
          )}
        </Field>
        <Button type="submit" variant="primary" size="lg" block disabled={busy}>
          {busy ? <Spinner className="size-5" /> : m.reset_send()}
        </Button>
      </form>

      {sent && (
        <>
          <p className="mt-4 rounded-button bg-accent-soft p-3 text-sm leading-relaxed text-ink">
            {m.reset_sent()}
          </p>
          <form
            className="mt-4 flex flex-col gap-3"
            onSubmit={async (event) => {
              event.preventDefault();
              setError(null);
              const result = await api.redeemResetCode(email, code).catch(() => null);
              if (result?.ok && result.token) onToken(result.token);
              else setError(m.error_generic());
            }}
          >
            <Field label={m.reset_code_label()} error={error}>
              {(id) => (
                <Input
                  id={id}
                  inputMode="numeric"
                  pattern="\d{6}"
                  maxLength={6}
                  value={code}
                  onChange={(event) => setCode(event.target.value.replace(/\D/g, ''))}
                  className="tabular text-center text-xl tracking-[0.4em]"
                />
              )}
            </Field>
            <Button type="submit" disabled={code.length !== 6}>
              {m.reset_code_submit()}
            </Button>
          </form>
        </>
      )}
    </AuthShell>
  );
}

function ChooseNewPassword({ token }: { token: string }) {
  const [password, setPassword] = useState('');
  const [warning, setWarning] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  return (
    <AuthShell title={m.reset_title()} opening={false}>
      {done ? (
        <div className="flex flex-col gap-4">
          <p className="text-sm leading-relaxed text-ink">{m.reset_done()}</p>
          <Button variant="primary" size="lg" block asChild>
            <a href="/login">{m.sign_in()}</a>
          </Button>
        </div>
      ) : (
        <form
          className="flex flex-col gap-4"
          onSubmit={async (event) => {
            event.preventDefault();
            setBusy(true);
            setError(null);
            const result = await resetPassword({ newPassword: password, token });
            setBusy(false);
            if (result.error) setError(m.error_generic());
            else setDone(true);
          }}
        >
          <Field label={m.reset_new_password()} hint={warning ?? m.password_hint()} error={error}>
            {(id) => (
              <Input
                id={id}
                type="password"
                autoComplete="new-password"
                required
                minLength={8}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                onBlur={async () => {
                  // 漏洩済みのパスワードは警告だけ。拒否はしない（要件 5章）。
                  if (password.length < 8) return;
                  const result = await api.passwordCheck(password).catch(() => null);
                  setWarning(result?.breached ? m.password_breached() : null);
                }}
              />
            )}
          </Field>
          <Button
            type="submit"
            variant="primary"
            size="lg"
            block
            disabled={busy || password.length < 8}
          >
            {busy ? <Spinner className="size-5" /> : m.save()}
          </Button>
        </form>
      )}
    </AuthShell>
  );
}

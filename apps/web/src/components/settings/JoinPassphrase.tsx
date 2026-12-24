import { passphraseProblem } from '@family-tree/shared/pure';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Copy, Dices, Share2 } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/field';
import { Skeleton, Spinner } from '@/components/ui/misc';
import { ApiError, api } from '@/lib/api';
import { examplePassphrase } from '@/lib/example-passphrase';
import * as m from '@/paraglide/messages.js';
import { getLocale } from '@/paraglide/runtime.js';

const KEY = ['join-passphrase'];
const canShare = typeof navigator !== 'undefined' && 'share' in navigator;

function dateTime(at: string): string {
  return new Intl.DateTimeFormat(getLocale(), {
    month: 'long',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(at));
}

/** 家族の合言葉（/join）を決める・変える・止める。オーナーにだけ出す。 */
export function JoinPassphrase() {
  const queryClient = useQueryClient();
  const status = useQuery({ queryKey: KEY, queryFn: api.joinPassphrase });
  const [words, setWords] = useState('');
  /** 決めたばかりの合言葉。サーバーにも残らないので、見せられるのはこのときだけ。 */
  const [ready, setReady] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const failed = (cause: unknown) =>
    setError(cause instanceof ApiError ? cause.message : m.error_generic());

  const save = useMutation({
    mutationFn: api.setJoinPassphrase,
    onSuccess: (result, saved) => {
      queryClient.setQueryData(KEY, result);
      setReady(saved.trim());
      setWords('');
      setError(null);
    },
    onError: failed,
  });
  const stop = useMutation({
    mutationFn: api.stopJoinPassphrase,
    onSuccess: (result) => {
      queryClient.setQueryData(KEY, result);
      setReady(null);
      setError(null);
    },
    onError: failed,
  });

  const active = status.data?.active;
  const problem = words.trim() ? passphraseProblem(words) : null;
  const hint =
    problem === 'short'
      ? m.join_set_short()
      : problem === 'simple'
        ? m.join_set_simple()
        : m.join_set_hint();
  const message = ready
    ? m.join_share_text({ url: `${window.location.origin}/join`, words: ready })
    : '';

  const share = async () => {
    if (canShare) {
      await navigator.share({ text: message }).catch(() => undefined);
      return;
    }
    await navigator.clipboard.writeText(message);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="flex flex-col gap-4 px-5 py-4" data-testid="join-passphrase">
      <div>
        <p className="text-sm font-medium text-ink">{m.join_set_title()}</p>
        <p className="mt-0.5 text-xs leading-relaxed text-muted">{m.join_set_lead()}</p>
      </div>

      {status.isLoading ? (
        <Skeleton className="h-9" />
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p role="status" className="flex items-center gap-2 text-sm text-ink">
            <span
              className={`size-2 shrink-0 rounded-full ${active ? 'bg-accent' : 'bg-line'}`}
              aria-hidden
            />
            {active ? m.join_set_on({ when: dateTime(status.data!.updatedAt!) }) : m.join_set_off()}
          </p>
          {active && (
            <Button
              size="xs"
              variant="danger"
              disabled={stop.isPending}
              onClick={() => stop.mutate()}
            >
              {m.join_set_stop()}
            </Button>
          )}
        </div>
      )}

      <form
        className="flex flex-col gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          setReady(null);
          save.mutate(words);
        }}
      >
        <Field label={active ? m.join_set_new() : m.join_words()} hint={hint} error={error}>
          {(id) => (
            <Input
              id={id}
              required
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              maxLength={200}
              value={words}
              onChange={(event) => {
                setWords(event.target.value);
                setError(null);
              }}
            />
          )}
        </Field>
        <div className="flex flex-wrap gap-2">
          <Button
            type="submit"
            variant="primary"
            size="sm"
            disabled={save.isPending || !words.trim() || !!problem}
          >
            {save.isPending ? (
              <Spinner className="size-4" />
            ) : active ? (
              m.join_set_change()
            ) : (
              m.join_set_save()
            )}
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              setWords(examplePassphrase(getLocale()));
              setError(null);
            }}
          >
            <Dices className="size-4" aria-hidden />
            {m.join_set_example()}
          </Button>
        </div>
      </form>

      {ready && (
        <div
          role="status"
          className="animate-pop-in rounded-[14px] border border-accent/30 bg-accent-soft p-3"
        >
          <p className="mb-2 text-xs leading-relaxed text-muted">{m.join_set_ready()}</p>
          <p className="whitespace-pre-line break-words rounded-[8px] bg-surface px-2.5 py-2 text-sm leading-relaxed text-ink">
            {message}
          </p>
          <Button size="sm" variant="outline" className="mt-2" onClick={share}>
            {canShare ? (
              <Share2 className="size-4" aria-hidden />
            ) : (
              <Copy className="size-4" aria-hidden />
            )}
            {copied ? m.invite_copied() : canShare ? m.invite_share() : m.join_copy()}
          </Button>
        </div>
      )}
    </div>
  );
}

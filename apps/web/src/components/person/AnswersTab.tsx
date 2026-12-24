import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { MessageSquareHeart, Pencil, Quote, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/card';
import { useConfirm } from '@/components/ui/confirm';
import { Textarea } from '@/components/ui/field';
import { Skeleton, Spinner } from '@/components/ui/misc';
import { type AnswerWithQuestion, api } from '@/lib/api';
import type { DisplayContext } from '@/lib/display';
import { relativeTime } from '@/lib/display';
import * as m from '@/paraglide/messages.js';
import { SaveError } from './save-error';
import { useUnsaved } from './unsaved';

/**
 * 質問への回答と、家族が書いた思い出（要件 7章）。
 * 自分が書いたものは、ここで直したり消したりできる（管理者はすべて）。
 */
export function AnswersTab({
  personId,
  context,
  draft,
  onDraftChange,
}: {
  personId: string;
  context: DisplayContext;
  /** 書きかけの思い出。タブを移っても消えないよう、外で持つ。 */
  draft: string;
  onDraftChange: (value: string) => void;
}) {
  const queryClient = useQueryClient();
  const me = useQuery({ queryKey: ['me'], queryFn: api.me, staleTime: 60_000 });
  const answers = useQuery({
    queryKey: ['answers', personId],
    queryFn: () => api.answers(personId),
  });

  const create = useMutation({
    mutationFn: () => api.createAnswer(personId, { body: draft.trim() }),
    onSuccess: async () => {
      onDraftChange('');
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['answers', personId] }),
        queryClient.invalidateQueries({ queryKey: ['person', personId] }),
      ]);
    },
  });

  const canChange = (answer: AnswerWithQuestion) =>
    !!me.data &&
    (answer.authorUserId === me.data.id || me.data.role === 'admin' || me.data.role === 'owner');

  return (
    <div className="flex flex-col gap-5">
      <form
        className="flex flex-col gap-2 rounded-card border border-line bg-raised p-3"
        onSubmit={(event) => {
          event.preventDefault();
          if (draft.trim()) create.mutate();
        }}
      >
        <Textarea
          value={draft}
          onChange={(event) => onDraftChange(event.target.value)}
          placeholder={m.memory_placeholder()}
          aria-label={m.memory_add()}
          rows={3}
          className="min-h-20 border-transparent bg-transparent shadow-none focus:ring-0"
        />
        <SaveError cause={create.error} />
        <Button
          type="submit"
          variant="primary"
          className="self-end"
          disabled={!draft.trim() || create.isPending}
        >
          {create.isPending ? <Spinner className="size-4" /> : m.memory_add()}
        </Button>
      </form>

      {answers.isLoading && (
        <div className="flex flex-col gap-3">
          <Skeleton className="h-20" />
          <Skeleton className="h-20" />
        </div>
      )}
      {answers.isError && <SaveError cause={answers.error} />}
      {answers.data?.length === 0 && (
        <EmptyState icon={<MessageSquareHeart />} title={m.stories_empty_title()}>
          {m.profile_empty()}
        </EmptyState>
      )}

      <ul className="flex flex-col gap-3">
        {answers.data?.map((answer) => (
          <AnswerItem
            key={answer.id}
            answer={answer}
            personId={personId}
            context={context}
            canChange={canChange(answer)}
          />
        ))}
      </ul>
    </div>
  );
}

function AnswerItem({
  answer,
  personId,
  context,
  canChange,
}: {
  answer: AnswerWithQuestion;
  personId: string;
  context: DisplayContext;
  canChange: boolean;
}) {
  const queryClient = useQueryClient();
  const [confirm, confirmDialog] = useConfirm();
  const [text, setText] = useState<string | null>(null);
  useUnsaved(`answer-${answer.id}`, text !== null && text.trim() !== answer.body);

  const refresh = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['answers', personId] }),
      queryClient.invalidateQueries({ queryKey: ['person', personId] }),
    ]);
  };
  const save = useMutation({
    mutationFn: (body: string) => api.updateAnswer(answer.id, { body }),
    onSuccess: async () => {
      await refresh();
      setText(null);
    },
  });
  const remove = useMutation({
    mutationFn: () => api.deleteAnswer(answer.id),
    onSuccess: refresh,
  });

  return (
    <li className="reveal rounded-card border border-hairline bg-surface p-4 shadow-xs dark:border-line">
      {answer.question && (
        <p className="serif mb-2 flex gap-2 text-[0.95rem] leading-snug text-muted">
          <Quote className="mt-0.5 size-3.5 shrink-0 text-accent" aria-hidden />
          {answer.question.text}
        </p>
      )}
      {text === null ? (
        <p className="whitespace-pre-wrap text-[0.975rem] leading-relaxed text-ink">
          {answer.body}
        </p>
      ) : (
        <form
          className="flex flex-col gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            if (text.trim()) save.mutate(text.trim());
          }}
        >
          <Textarea
            autoFocus
            rows={3}
            value={text}
            onChange={(event) => setText(event.target.value)}
            aria-label={answer.question?.text ?? m.memory_edit()}
          />
          <SaveError cause={save.error} />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setText(null)}>
              {m.cancel()}
            </Button>
            <Button type="submit" variant="primary" disabled={!text.trim() || save.isPending}>
              {save.isPending ? <Spinner className="size-4" /> : m.save()}
            </Button>
          </div>
        </form>
      )}
      {answer.photos.length > 0 && (
        <ul className="mt-3 flex gap-2">
          {answer.photos.map((photo) => (
            <li key={photo.id}>
              <img
                src={photo.thumbUrl}
                alt=""
                loading="lazy"
                className="size-20 rounded-button object-cover"
              />
            </li>
          ))}
        </ul>
      )}
      <SaveError cause={remove.error} />
      <div className="mt-2 flex min-h-11 items-center gap-2 text-xs text-subtle">
        {answer.authorName && (
          <span className="grid size-5 place-items-center rounded-full bg-sunken text-[0.625rem] text-muted">
            {[...answer.authorName][0]}
          </span>
        )}
        <span className="min-w-0 flex-1">
          {answer.authorName ? `${m.question_answered_by({ name: answer.authorName })} · ` : ''}
          <time dateTime={answer.createdAt}>{relativeTime(answer.createdAt, context.locale)}</time>
        </span>
        {canChange && text === null && (
          <span className="-mr-2 flex">
            <Button
              type="button"
              variant="quiet"
              size="icon"
              aria-label={m.memory_edit()}
              title={m.memory_edit()}
              onClick={() => setText(answer.body)}
            >
              <Pencil className="size-4" aria-hidden />
            </Button>
            <Button
              type="button"
              variant="quiet"
              size="icon"
              aria-label={m.memory_delete()}
              title={m.memory_delete()}
              disabled={remove.isPending}
              className="hover:text-danger"
              onClick={async () => {
                const ok = await confirm({
                  title: m.memory_delete_confirm(),
                  body: m.memory_delete_body(),
                  confirmLabel: m.delete(),
                  danger: true,
                });
                if (ok) remove.mutate();
              }}
            >
              <Trash2 className="size-4" aria-hidden />
            </Button>
          </span>
        )}
      </div>
      {confirmDialog}
    </li>
  );
}

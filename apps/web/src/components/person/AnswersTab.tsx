import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { MessageSquareHeart, Quote } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/card';
import { Textarea } from '@/components/ui/field';
import { Skeleton, Spinner } from '@/components/ui/misc';
import { api } from '@/lib/api';
import type { DisplayContext } from '@/lib/display';
import { relativeTime } from '@/lib/display';
import * as m from '@/paraglide/messages.js';

/** 質問への回答と、家族が書いた思い出（要件 7章）。 */
export function AnswersTab({ personId, context }: { personId: string; context: DisplayContext }) {
  const queryClient = useQueryClient();
  const [body, setBody] = useState('');
  const answers = useQuery({
    queryKey: ['answers', personId],
    queryFn: () => api.answers(personId),
  });

  const create = useMutation({
    mutationFn: () => api.createAnswer(personId, { body: body.trim() }),
    onSuccess: async () => {
      setBody('');
      await queryClient.invalidateQueries({ queryKey: ['answers', personId] });
      await queryClient.invalidateQueries({ queryKey: ['person', personId] });
    },
  });

  return (
    <div className="flex flex-col gap-5">
      <form
        className="flex flex-col gap-2 rounded-card border border-line bg-raised p-3"
        onSubmit={(event) => {
          event.preventDefault();
          if (body.trim()) create.mutate();
        }}
      >
        <Textarea
          value={body}
          onChange={(event) => setBody(event.target.value)}
          placeholder={m.memory_placeholder()}
          aria-label={m.memory_add()}
          rows={3}
          className="min-h-20 border-transparent bg-transparent shadow-none focus:ring-0"
        />
        <div className="flex items-center justify-end gap-2">
          {create.isError && <span className="text-xs text-danger">{m.error_generic()}</span>}
          <Button
            type="submit"
            variant="primary"
            size="sm"
            disabled={!body.trim() || create.isPending}
          >
            {create.isPending ? <Spinner className="size-4" /> : m.memory_add()}
          </Button>
        </div>
      </form>

      {answers.isLoading && (
        <div className="flex flex-col gap-3">
          <Skeleton className="h-20" />
          <Skeleton className="h-20" />
        </div>
      )}
      {answers.data?.length === 0 && (
        <EmptyState icon={<MessageSquareHeart />} title={m.stories_empty_title()}>
          {m.profile_empty()}
        </EmptyState>
      )}

      <ul className="flex flex-col gap-3">
        {answers.data?.map((answer) => (
          <li
            key={answer.id}
            className="reveal rounded-card border border-hairline bg-surface p-4 shadow-xs dark:border-line"
          >
            {answer.question && (
              <p className="serif mb-2 flex gap-2 text-[0.95rem] leading-snug text-muted">
                <Quote className="mt-0.5 size-3.5 shrink-0 text-accent" aria-hidden />
                {answer.question.text}
              </p>
            )}
            <p className="whitespace-pre-wrap text-[0.975rem] leading-relaxed text-ink">
              {answer.body}
            </p>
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
            <p className="mt-3 flex items-center gap-2 text-xs text-subtle">
              {answer.authorName && (
                <span className="grid size-5 place-items-center rounded-full bg-sunken text-[0.625rem] text-muted">
                  {[...answer.authorName][0]}
                </span>
              )}
              {answer.authorName ? m.question_answered_by({ name: answer.authorName }) : ''}
              <span aria-hidden>·</span>
              <time dateTime={answer.createdAt}>
                {relativeTime(answer.createdAt, context.locale)}
              </time>
            </p>
          </li>
        ))}
      </ul>
    </div>
  );
}

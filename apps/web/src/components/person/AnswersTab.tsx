import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { EmptyNote } from '@/components/ui/card';
import { Textarea } from '@/components/ui/field';
import { Spinner } from '@/components/ui/misc';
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
    <div className="flex flex-col gap-4">
      <form
        className="flex flex-col gap-2"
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
        />
        <div className="flex items-center justify-end gap-2">
          {create.isError && <span className="text-xs text-red-700">{m.error_generic()}</span>}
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

      {answers.isLoading && <Spinner />}
      {answers.data?.length === 0 && <EmptyNote>{m.profile_empty()}</EmptyNote>}

      <ul className="flex flex-col gap-4">
        {answers.data?.map((answer) => (
          <li key={answer.id} className="border-t border-line/60 pt-4 first:border-0 first:pt-0">
            {answer.question && (
              <p className="serif mb-1 text-sm text-muted">{answer.question.text}</p>
            )}
            <p className="whitespace-pre-wrap text-[0.95rem] leading-relaxed text-ink">
              {answer.body}
            </p>
            {answer.photos.length > 0 && (
              <ul className="mt-2 flex gap-2">
                {answer.photos.map((photo) => (
                  <li key={photo.id}>
                    <img
                      src={photo.thumbUrl}
                      alt=""
                      loading="lazy"
                      className="size-20 rounded-[--radius-button] object-cover"
                    />
                  </li>
                ))}
              </ul>
            )}
            <p className="mt-1.5 text-xs text-muted">
              {answer.authorName ? m.question_answered_by({ name: answer.authorName }) : ''}
              {' · '}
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

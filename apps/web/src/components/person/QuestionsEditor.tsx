import type { Question } from '@family-tree/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/field';
import { Spinner } from '@/components/ui/misc';
import { api } from '@/lib/api';
import type { DisplayContext } from '@/lib/display';
import { cn } from '@/lib/utils';
import * as m from '@/paraglide/messages.js';

/**
 * 質問に答える（要件 7章）。
 * 今日の質問を待たずに、答えたいものを選んで書ける。
 * 書いた答えはエピソードの欄に並ぶ。
 */
export function QuestionsEditor({
  personId,
  context,
}: {
  personId: string;
  context: DisplayContext;
}) {
  const queryClient = useQueryClient();
  const [onlyUnanswered, setOnlyUnanswered] = useState(true);
  const [open, setOpen] = useState<string | null>(null);
  const [draft, setDraft] = useState('');

  const questions = useQuery({
    queryKey: ['questions'],
    queryFn: api.allQuestions,
    staleTime: 5 * 60_000,
  });
  const answers = useQuery({
    queryKey: ['answers', personId],
    queryFn: () => api.answers(personId),
  });

  const answerByQuestion = useMemo(() => {
    const map = new Map<string, { id: string; body: string }>();
    for (const answer of answers.data ?? []) {
      if (answer.questionId) map.set(answer.questionId, { id: answer.id, body: answer.body });
    }
    return map;
  }, [answers.data]);

  const save = useMutation({
    mutationFn: async (question: Question) => {
      const existing = answerByQuestion.get(question.id);
      if (existing) await api.updateAnswer(existing.id, { body: draft.trim() });
      else await api.createAnswer(personId, { questionId: question.id, body: draft.trim() });
    },
    onSuccess: async () => {
      setOpen(null);
      setDraft('');
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['answers', personId] }),
        queryClient.invalidateQueries({ queryKey: ['person', personId] }),
      ]);
    },
  });

  const visible = useMemo(() => {
    const all = (questions.data ?? []).filter((question) => question.enabled);
    return onlyUnanswered ? all.filter((question) => !answerByQuestion.has(question.id)) : all;
  }, [questions.data, onlyUnanswered, answerByQuestion]);

  const byCategory = useMemo(() => {
    const groups = new Map<string, Question[]>();
    for (const question of visible) {
      const list = groups.get(question.category);
      if (list) list.push(question);
      else groups.set(question.category, [question]);
    }
    return [...groups.entries()];
  }, [visible]);

  if (questions.isLoading || answers.isLoading) return <Spinner className="size-4" />;

  const total = (questions.data ?? []).filter((question) => question.enabled).length;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm leading-relaxed text-muted">{m.questions_lead()}</p>
        <span className="year shrink-0 text-xs text-muted">
          {m.questions_count({ answered: answerByQuestion.size, total })}
        </span>
      </div>

      <Button
        type="button"
        variant="quiet"
        size="sm"
        className="self-start"
        onClick={() => setOnlyUnanswered((value) => !value)}
      >
        {onlyUnanswered ? m.questions_show_all() : m.questions_show_unanswered()}
      </Button>

      {byCategory.map(([category, items]) => (
        <section key={category}>
          <h4 className="mb-1.5 text-sm text-muted">{category}</h4>
          <ul className="flex flex-col gap-1">
            {items.map((question) => {
              const existing = answerByQuestion.get(question.id);
              const text = question.text[context.locale] ?? question.text.ja ?? '';
              const isOpen = open === question.id;
              return (
                <li key={question.id} className="rounded-[--radius-button] border border-line">
                  <button
                    type="button"
                    onClick={() => {
                      setOpen(isOpen ? null : question.id);
                      setDraft(existing?.body ?? '');
                    }}
                    className="flex w-full items-start gap-2 px-3 py-2.5 text-left"
                  >
                    <span className="serif min-w-0 flex-1 text-[0.95rem] text-ink">{text}</span>
                    {existing && (
                      <span
                        className="inline-flex shrink-0 items-center gap-1 rounded-full bg-accent-soft px-2 py-0.5 text-[0.625rem] text-ink"
                        title={m.questions_answered()}
                      >
                        <Check className="size-3" aria-hidden />
                        {m.questions_answered()}
                      </span>
                    )}
                  </button>

                  {isOpen && (
                    <form
                      className={cn('flex flex-col gap-2 border-t border-line px-3 py-2.5')}
                      onSubmit={(event) => {
                        event.preventDefault();
                        if (draft.trim()) save.mutate(question);
                      }}
                    >
                      <Textarea
                        autoFocus
                        rows={question.answerType === 'long' ? 4 : 2}
                        value={draft}
                        onChange={(event) => setDraft(event.target.value)}
                        aria-label={text}
                        placeholder={m.memory_placeholder()}
                      />
                      <div className="flex justify-end gap-2">
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => setOpen(null)}
                        >
                          {m.cancel()}
                        </Button>
                        <Button
                          type="submit"
                          variant="primary"
                          size="sm"
                          disabled={!draft.trim() || save.isPending}
                        >
                          {save.isPending ? <Spinner className="size-4" /> : m.save()}
                        </Button>
                      </div>
                    </form>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}

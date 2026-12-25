import type { Question } from '@family-tree/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, ChevronRight } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/field';
import { Spinner } from '@/components/ui/misc';
import { api } from '@/lib/api';
import type { DisplayContext } from '@/lib/display';
import { cn } from '@/lib/utils';
import * as m from '@/paraglide/messages.js';
import { SaveError } from './save-error';
import { useUnsaved } from './unsaved';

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
  const me = useQuery({ queryKey: ['me'], queryFn: api.me, staleTime: 60_000 });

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
      // 直せるのは自分が書いた答えだけ。ほかの家族の答えには上書きせず、並べて残す。
      if (answer.questionId && answer.authorUserId === me.data?.id)
        map.set(answer.questionId, { id: answer.id, body: answer.body });
    }
    return map;
  }, [answers.data, me.data?.id]);

  useUnsaved(
    'questions',
    open !== null && draft.trim() !== (answerByQuestion.get(open)?.body ?? ''),
  );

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

      {byCategory.map(([category, items], index) => (
        // 質問は多いので、まとまりごとにたたんでおく。最初の1つだけ開けて、中身を見せる。
        <details key={category} open={index === 0} className="group/questions">
          <summary className="tap flex cursor-pointer list-none items-center gap-2 rounded-button text-sm text-ink hover:text-accent [&::-webkit-details-marker]:hidden">
            <ChevronRight
              className="size-4 text-muted transition-transform group-open/questions:rotate-90"
              aria-hidden
            />
            {category}
            <span className="year text-xs text-muted">{items.length}</span>
          </summary>
          <ul className="flex flex-col gap-1.5 pb-2">
            {items.map((question) => {
              const existing = answerByQuestion.get(question.id);
              const text = question.text[context.locale] ?? question.text.ja ?? '';
              const isOpen = open === question.id;
              return (
                <li key={question.id} className="rounded-button border border-line">
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    onClick={() => {
                      save.reset();
                      setOpen(isOpen ? null : question.id);
                      setDraft(existing?.body ?? '');
                    }}
                    className="tap flex w-full items-center gap-2 px-3 py-2.5 text-left"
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
                      <SaveError cause={save.error} />
                      <div className="flex justify-end gap-2">
                        <Button type="button" variant="ghost" onClick={() => setOpen(null)}>
                          {m.cancel()}
                        </Button>
                        <Button
                          type="submit"
                          variant="primary"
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
        </details>
      ))}
    </div>
  );
}

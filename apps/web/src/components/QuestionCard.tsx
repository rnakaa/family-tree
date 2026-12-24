import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronDown, MessageCircleQuestion, Shuffle, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useState } from 'react';
import { SaveError } from '@/components/person/save-error';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/field';
import { Spinner } from '@/components/ui/misc';
import { api } from '@/lib/api';
import { questionDelay, questionIsDue, scheduleQuestion } from '@/lib/question-schedule';
import { cn } from '@/lib/utils';
import * as m from '@/paraglide/messages.js';

/**
 * ときどき1問だけ出すカード（要件 7章、rnakaa/family-tree#63）。
 * 空欄の自由記入欄は誰も書かないので、質問に答える形にする。
 * 数日おきに、開いてしばらくしてから、小さな札でそっと出す。触ると開く。
 */
export function QuestionCard({
  onOpenPerson,
  busy,
}: {
  onOpenPerson: (personId: string) => void;
  /** 人物を見ている・足しているなど、じゃまをしたくないとき。 */
  busy: boolean;
}) {
  const queryClient = useQueryClient();
  const [skip, setSkip] = useState(false);
  const [body, setBody] = useState('');
  const [dismissed, setDismissed] = useState(false);
  const [collapsed, setCollapsed] = useState(true);
  const [due, setDue] = useState(false);
  const [thanks, setThanks] = useState(false);

  useEffect(() => {
    if (due || busy || !questionIsDue()) return;
    const timer = window.setTimeout(() => setDue(true), questionDelay());
    return () => window.clearTimeout(timer);
  }, [due, busy]);

  const card = useQuery({
    queryKey: ['question-today', skip],
    queryFn: () => api.todaysQuestion(skip),
    staleTime: 5 * 60 * 1000,
    enabled: due,
  });

  const answer = useMutation({
    mutationFn: async () => {
      const subject = card.data?.subject;
      const question = card.data?.question;
      if (!subject || !question) return;
      await api.createAnswer(subject.personId, { questionId: question.id, body: body.trim() });
    },
    onSuccess: async () => {
      setBody('');
      setThanks(true);
      window.setTimeout(() => setDismissed(true), 1600);
      await queryClient.invalidateQueries({ queryKey: ['question-today'] });
    },
  });

  const question = card.data?.question;
  const subject = card.data?.subject;
  const shown = due && !!question;
  // 出したら、次は数日あと。読み込み直しても、続けては出さない。
  useEffect(() => {
    if (shown) scheduleQuestion('shown');
  }, [shown]);
  const visible = !dismissed && !card.isLoading && !!question && !!subject;

  return (
    <AnimatePresence mode="wait">
      {visible &&
        (collapsed ? (
          <motion.button
            key="collapsed"
            data-question-card
            type="button"
            initial={{ opacity: 0, y: -8, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -8, scale: 0.96 }}
            transition={{ type: 'spring', stiffness: 380, damping: 32 }}
            onClick={() => setCollapsed(false)}
            className="glass pointer-events-auto flex max-w-[min(22rem,calc(100vw-1.5rem))] items-center gap-2.5 rounded-full py-2 pl-2 pr-3.5 text-left"
            aria-expanded={false}
          >
            <span className="grid size-7 shrink-0 place-items-center rounded-full bg-accent text-on-accent">
              <MessageCircleQuestion className="size-4" aria-hidden />
            </span>
            <span className="min-w-0">
              <span className="block text-[0.6875rem] leading-tight text-muted">
                {m.question_today()}
              </span>
              <span className="serif block truncate text-sm leading-tight text-ink">
                {question.text}
              </span>
            </span>
            <ChevronDown className="size-4 shrink-0 text-muted" aria-hidden />
          </motion.button>
        ) : (
          <motion.aside
            key="open"
            data-question-card
            initial={{ opacity: 0, y: -12, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -8, scale: 0.97 }}
            transition={{ type: 'spring', stiffness: 320, damping: 30 }}
            className="glass pointer-events-auto w-[min(24rem,calc(100vw-1.5rem))] overflow-hidden rounded-[22px]"
          >
            <div className="flex items-center justify-between gap-2 px-4 pt-3.5">
              <p className="flex items-center gap-2 text-xs font-medium text-muted">
                <span className="grid size-6 place-items-center rounded-full bg-accent text-on-accent">
                  <MessageCircleQuestion className="size-3.5" aria-hidden />
                </span>
                {m.question_today()}
              </p>
              <div className="flex items-center">
                <button
                  type="button"
                  aria-label={m.question_collapse()}
                  onClick={() => setCollapsed(true)}
                  className="grid size-11 place-items-center rounded-full text-muted transition-colors hover:bg-sunken hover:text-ink"
                >
                  <ChevronDown className="size-4 rotate-180" aria-hidden />
                </button>
                <button
                  type="button"
                  aria-label={m.close()}
                  onClick={() => {
                    scheduleQuestion('dismissed');
                    setDismissed(true);
                  }}
                  className="grid size-11 place-items-center rounded-full text-muted transition-colors hover:bg-sunken hover:text-ink"
                >
                  <X className="size-4" aria-hidden />
                </button>
              </div>
            </div>

            {thanks ? (
              <p className="serif px-4 pb-5 pt-3 text-lg text-ink">{m.question_thanks()}</p>
            ) : (
              <div className="px-4 pb-4">
                <p className="serif mt-2 text-[1.2rem] leading-snug text-ink">{question.text}</p>
                <button
                  type="button"
                  onClick={() => onOpenPerson(subject.personId)}
                  className="mt-1 text-sm text-muted underline-offset-4 transition-colors hover:text-accent hover:underline"
                >
                  {m.question_about({ name: subject.display })}
                </button>

                <form
                  className="mt-3 flex flex-col gap-2"
                  onSubmit={(event) => {
                    event.preventDefault();
                    if (body.trim()) answer.mutate();
                  }}
                >
                  <Textarea
                    value={body}
                    onChange={(event) => setBody(event.target.value)}
                    rows={question.answerType === 'long' ? 4 : 2}
                    placeholder={m.memory_placeholder()}
                    aria-label={question.text}
                    className={cn('min-h-20 bg-surface/80')}
                  />
                  <SaveError cause={answer.error} />
                  <div className="flex items-center justify-between">
                    <Button
                      type="button"
                      variant="quiet"
                      size="sm"
                      onClick={() => setSkip((value) => !value)}
                    >
                      <Shuffle className="size-3.5" aria-hidden />
                      {m.question_skip()}
                    </Button>
                    <Button
                      type="submit"
                      variant="primary"
                      size="sm"
                      disabled={!body.trim() || answer.isPending}
                    >
                      {answer.isPending ? <Spinner className="size-4" /> : m.question_answer()}
                    </Button>
                  </div>
                </form>
              </div>
            )}
          </motion.aside>
        ))}
    </AnimatePresence>
  );
}

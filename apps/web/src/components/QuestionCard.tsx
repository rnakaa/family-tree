import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/field';
import { Spinner } from '@/components/ui/misc';
import { api } from '@/lib/api';
import * as m from '@/paraglide/messages.js';

/**
 * ログイン直後に1問だけ出すカード（要件 7章）。
 * 空欄の自由記入欄は誰も書かないので、質問に答える形にする。
 */
export function QuestionCard({ onOpenPerson }: { onOpenPerson: (personId: string) => void }) {
  const queryClient = useQueryClient();
  const [skip, setSkip] = useState(false);
  const [body, setBody] = useState('');
  const [dismissed, setDismissed] = useState(false);

  const card = useQuery({
    queryKey: ['question-today', skip],
    queryFn: () => api.todaysQuestion(skip),
    staleTime: 5 * 60 * 1000,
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
      setDismissed(true);
      await queryClient.invalidateQueries({ queryKey: ['question-today'] });
    },
  });

  const question = card.data?.question;
  const subject = card.data?.subject;
  const visible = !dismissed && !card.isLoading && !!question && !!subject;

  return (
    <AnimatePresence>
      {visible && (
        <motion.aside
          initial={{ opacity: 0, y: -12, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: -8, scale: 0.98 }}
          transition={{ type: 'spring', stiffness: 300, damping: 30 }}
          className="pointer-events-auto w-[min(26rem,calc(100vw-1.5rem))] rounded-[--radius-card] border border-line bg-surface p-4 shadow-[--shadow-float]"
        >
          <div className="flex items-start justify-between gap-2">
            <p className="text-xs uppercase tracking-wide text-muted">{m.question_today()}</p>
            <button
              type="button"
              aria-label={m.close()}
              onClick={() => setDismissed(true)}
              className="-m-1 p-1 text-muted transition-colors hover:text-ink"
            >
              <X className="size-4" aria-hidden />
            </button>
          </div>

          <p className="serif mt-2 text-lg leading-snug text-ink">{question.text}</p>
          <button
            type="button"
            onClick={() => onOpenPerson(subject.personId)}
            className="mt-1 text-sm text-muted underline-offset-2 hover:text-accent hover:underline"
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
            />
            <div className="flex items-center justify-between">
              <Button
                type="button"
                variant="quiet"
                size="sm"
                onClick={() => setSkip((value) => !value)}
              >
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
        </motion.aside>
      )}
    </AnimatePresence>
  );
}

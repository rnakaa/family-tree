import type { ChildRelation, TreePayload } from '@family-tree/shared/pure';
import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { childRelationLabel } from '@/components/person/labels';
import { errorMessage } from '@/components/person/save-error';
import { ApiError, api } from '@/lib/api';
import type { DisplayContext } from '@/lib/display';
import * as m from '@/paraglide/messages.js';
import type { Line } from './geometry';
import {
  type Ask,
  type Family,
  familyOf,
  type Grip,
  outcomeOf,
  type Plan,
  partnersOf,
  stillThere,
  type Target,
  type Targets,
  targetsFor,
} from './links';
import { parentsText, refusalText, type Words, wordsFor } from './words';

/** 編集モードで、いま何を選んでいるか。 */
export type Step =
  | Line
  | { kind: 'person'; personId: string }
  /** つなぐ先を選んでいる。 */
  | { kind: 'pick'; grip: Grip }
  /** 決めるのに、もう1つ聞いている。 */
  | { kind: 'ask'; ask: Ask }
  /** 夫婦の記録（離婚・死別・日付）を直している。 */
  | { kind: 'record'; unionId: string };

export interface Notice {
  text: string;
  tone: 'done' | 'error';
  /** 同じ言葉が続いても、読み上げ直すための番号。 */
  id: number;
}

interface Saved {
  auditIds: string[];
  personId: string;
}

/** 戻せる手数。 */
const MOST_UNDO = 30;

export interface TreeEdit {
  active: boolean;
  start: () => void;
  finish: () => void;
  payload: TreePayload;
  family: Family;
  words: Words;
  step: Step | null;
  setStep: (step: Step | null) => void;
  /** マウスで引いているもの。 */
  dragging: Grip | null;
  drag: (grip: Grip | null) => void;
  /** 引いている・選んでいるあいだの、つなげる先。 */
  targets: Targets | null;
  /** つかんでいるものを、そこにつなぐ（決まれば保存、足りなければ聞く）。 */
  connect: (grip: Grip, target: Target) => void;
  carryOut: (plan: Plan) => void;
  answer: (ask: Ask | null, plan: Plan | null) => void;
  setRelation: (unionId: string, childId: string, relation: ChildRelation) => void;
  removeLink: (unionId: string, childId: string) => void;
  removeCouple: (unionId: string) => void;
  /** ほかの部品（夫婦の記録の欄）で保存したことを、戻せるように覚える。 */
  recorded: (unionId: string, auditIds: string[]) => Promise<void>;
  fail: (cause: unknown) => void;
  undo: () => void;
  canUndo: boolean;
  busy: boolean;
  notice: Notice | null;
  dismissNotice: () => void;
}

/**
 * 図の上の編集モード。ふだんは「見る」だけで、開き直したらいつも「見る」から始まる（保存しない）。
 * 1つ1つの操作はその場で保存し、続けて何手でも戻せる。
 */
export function useTreeEdit({
  payload,
  context,
  onChanging,
}: {
  payload: TreePayload | undefined;
  context: DisplayContext;
  /** これからこの人のまわりが動く。画面の同じ所に留めて、印を付けるために知らせる。 */
  onChanging: (personId: string) => void;
}): TreeEdit | null {
  const queryClient = useQueryClient();
  const [active, setActive] = useState(false);
  const [step, setStepRaw] = useState<Step | null>(null);
  const [dragging, setDragging] = useState<Grip | null>(null);
  const [history, setHistory] = useState<Saved[]>([]);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [busy, setBusy] = useState(false);
  const counter = useRef(0);
  const running = useRef(false);

  const family = useMemo(() => (payload ? familyOf(payload) : null), [payload]);
  const words = useMemo(() => (payload ? wordsFor(payload, context) : null), [payload, context]);

  const say = useCallback((text: string, tone: Notice['tone'] = 'done') => {
    counter.current += 1;
    setNotice({ text, tone, id: counter.current });
  }, []);
  const setStep = useCallback((next: Step | null) => {
    setStepRaw(next);
    // 新しいものを選んだら、前の知らせは片付ける（戻すボタンは上の棒に残る）。
    if (next) setNotice(null);
  }, []);

  // ほかの人の変更で、選んでいた線がなくなったら、選ぶのをやめる。
  const grip = dragging ?? (step?.kind === 'pick' ? step.grip : null);
  useEffect(() => {
    if (!family || busy) return;
    const lost =
      (grip && !stillThere(family, grip)) ||
      (step?.kind === 'link' && !stillThere(family, step)) ||
      ((step?.kind === 'couple' || step?.kind === 'family' || step?.kind === 'record') &&
        !family.unions.has(step.unionId)) ||
      (step?.kind === 'person' && !family.persons.has(step.personId));
    if (!lost) return;
    setDragging(null);
    setStepRaw(null);
    say(m.tree_edit_gone(), 'error');
  }, [family, grip, step, busy, say]);

  const targets = useMemo(() => (family && grip ? targetsFor(family, grip) : null), [family, grip]);

  const refresh = useCallback(
    () =>
      Promise.all(
        ['tree', 'person', 'timeline', 'place-map', 'audit'].map((key) =>
          queryClient.invalidateQueries({ queryKey: [key] }),
        ),
      ),
    [queryClient],
  );

  const fail = useCallback(
    (cause: unknown) => {
      say(errorMessage(cause), 'error');
      // ほかの人が先に直していたら、新しい図にしておく。
      if (cause instanceof ApiError && cause.status < 500) void refresh();
    },
    [refresh, say],
  );

  /** 保存して、図を読み直し、戻せるように覚える。 */
  const save = useCallback(
    async (personId: string, text: string, work: () => Promise<string[]>, after?: Step) => {
      if (running.current) return;
      running.current = true;
      setBusy(true);
      setNotice(null);
      try {
        const auditIds = await work();
        setHistory((list) => [...list, { auditIds, personId }].slice(-MOST_UNDO));
        setStepRaw(null);
        onChanging(personId);
        await refresh();
        say(text);
        if (after) setStepRaw(after);
      } catch (cause) {
        setStepRaw(null);
        fail(cause);
      } finally {
        running.current = false;
        setBusy(false);
      }
    },
    [fail, onChanging, refresh, say],
  );

  const carryOut = useCallback(
    (plan: Plan) => {
      if (!words) return;
      const text = words.done(plan);
      if (plan.kind === 'couple') {
        void save(plan.aId, text, async () => {
          const saved = await api.linkRelation(plan.bId, { kind: 'spouse', personId: plan.aId });
          return saved.auditIds;
        });
        return;
      }
      const { childId, from, to } = plan;
      void save(childId, text, async () => {
        const saved = await api.setParents(childId, {
          from,
          to:
            to.unionId && to.version
              ? { unionId: to.unionId, version: to.version }
              : { parents: to.parentIds },
        });
        return saved.auditIds;
      });
    },
    [save, words],
  );

  const connect = useCallback(
    (from: Grip, target: Target) => {
      if (!family) return;
      const outcome = outcomeOf(family, from, target);
      if (outcome.kind === 'plan') carryOut(outcome.plan);
      else if (outcome.kind === 'ask') setStep({ kind: 'ask', ask: outcome.ask });
      else say(refusalText(outcome.reason), 'error');
    },
    [carryOut, family, say, setStep],
  );

  const undo = useCallback(async () => {
    const last = history.at(-1);
    if (!last || running.current) return;
    running.current = true;
    setBusy(true);
    setNotice(null);
    setStepRaw(null);
    try {
      await api.undoEdit(last.auditIds);
      onChanging(last.personId);
      await refresh();
      say(m.tree_edit_undone());
      setHistory((list) => list.filter((item) => item !== last));
    } catch (cause) {
      // つながらなかっただけなら、もう一度押せるように残す。断られたら、もう戻せない。
      if (cause instanceof ApiError && cause.status < 500) {
        setHistory((list) => list.filter((item) => item !== last));
        say(m.tree_edit_undo_failed(), 'error');
        void refresh();
      } else fail(cause);
    } finally {
      running.current = false;
      setBusy(false);
    }
  }, [fail, history, onChanging, refresh, say]);

  return useMemo<TreeEdit | null>(() => {
    if (!payload || !family || !words) return null;
    return {
      active,
      start: () => {
        setActive(true);
        setNotice(null);
      },
      finish: () => {
        setActive(false);
        setStepRaw(null);
        setDragging(null);
        setNotice(null);
      },
      payload,
      family,
      words,
      step,
      setStep,
      dragging,
      drag: (next) => {
        setDragging(next);
        if (next) {
          setStepRaw(null);
          setNotice(null);
        }
      },
      targets,
      connect,
      carryOut,
      answer: (ask, plan) => {
        if (plan) carryOut(plan);
        else if (ask) setStep({ kind: 'ask', ask });
      },
      setRelation: (unionId, childId, relation) =>
        void save(
          childId,
          m.tree_edit_done_relation({
            child: words.name(childId),
            relation: childRelationLabel[relation](),
          }),
          async () => (await api.updateChildRelation(unionId, childId, relation)).auditIds,
          { kind: 'link', childId, unionId },
        ),
      removeLink: (unionId, childId) =>
        void save(
          childId,
          m.tree_edit_done_unlink_child({
            child: words.name(childId),
            parents: parentsText(family, unionId, words),
          }),
          async () => [(await api.removeChild(unionId, childId)).auditId],
        ),
      removeCouple: (unionId) => {
        const union = family.unions.get(unionId);
        const [first] = union ? partnersOf(family, union) : [];
        if (!first) return;
        void save(
          first,
          m.tree_edit_done_unlink_couple({ couple: parentsText(family, unionId, words) }),
          async () => [(await api.deleteUnion(unionId)).auditId],
        );
      },
      recorded: async (unionId, auditIds) => {
        const union = family.unions.get(unionId);
        const [first] = union ? partnersOf(family, union) : [];
        if (!first) return;
        await save(
          first,
          m.tree_edit_done_record({ couple: parentsText(family, unionId, words) }),
          async () => auditIds,
        );
      },
      fail,
      undo: () => void undo(),
      canUndo: history.length > 0,
      busy,
      notice,
      dismissNotice: () => setNotice(null),
    };
  }, [
    payload,
    family,
    words,
    active,
    step,
    setStep,
    dragging,
    targets,
    connect,
    carryOut,
    save,
    fail,
    undo,
    history,
    busy,
    notice,
  ]);
}

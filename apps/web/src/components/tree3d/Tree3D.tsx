import type { Locale, TreePayload, TreePerson } from '@family-tree/shared/pure';
import type { LayoutResult } from '@family-tree/tree-layout';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { type CalendarPreference, lifeSpan, nameOf } from '@/lib/display';
import { PersonAvatar } from '../PersonAvatar';
import { arrange } from './arrange';
import { paintFaces } from './faces';
import { linksOf, relativesOf } from './links';
import { createStage, type Reading, type Stage } from './stage';
import './tree3d.css';
import { type Words, wordsFor } from './words';

const FONT = '"Shippori Mincho", "Noto Serif JP", "Noto Serif", serif';
const prefersStill = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * 立体の家系図（試作）。世代ごとの輪が、上から下へ重なる光の図。
 * 人の並びは arrange.ts、つながりは links.ts、描画は scene.ts、時計と操作は stage.ts。
 */
export function Tree3D({
  payload,
  layout,
  locale,
  calendar = 'gregorian',
  effort,
  onFlat,
  onStage,
}: {
  payload: TreePayload;
  layout: LayoutResult;
  locale: Locale;
  calendar?: CalendarPreference;
  effort?: number;
  /** 平面の家系図を開く。渡さなければ、案内の文だけを出す。 */
  onFlat?: () => void;
  onStage?: (stage: Stage | null) => void;
}) {
  const words = wordsFor(locale);
  const root = useRef<HTMLElement>(null);
  const holder = useRef<HTMLDivElement>(null);
  const names = useRef<HTMLDivElement>(null);
  const stage = useRef<Stage | null>(null);
  /** 新しい舞台ができたら、名前と顔を付け直す。 */
  const [ready, setReady] = useState<Stage | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [playing, setPlaying] = useState(false);
  const [unable, setUnable] = useState(false);
  const [hint, setHint] = useState(true);
  const [meter, setMeter] = useState(false);
  const [still] = useState(prefersStill);
  const context = useMemo(() => ({ locale, calendar }), [locale, calendar]);

  const made = useMemo(() => arrange(payload, layout), [payload, layout]);
  const links = useMemo(() => linksOf(payload, made), [payload, made]);
  const byId = useMemo(() => new Map(payload.persons.map((p) => [p.id, p])), [payload]);

  useEffect(() => {
    const box = holder.current;
    if (!box || !names.current || made.seats.length === 0) return;
    // 1つの canvas で WebGL を作り直すと失敗する端末があるので、毎回新しい canvas を置く。
    const canvas = document.createElement('canvas');
    box.append(canvas);
    let created: Stage | null = null;
    try {
      created = createStage({
        canvas,
        names: names.current,
        payload,
        made,
        links,
        still,
        effort,
        onSelect: setSelected,
        onIntro: setPlaying,
        onTouch: () => setHint(false),
      });
    } catch {
      created = null;
    }
    if (!created) {
      canvas.remove();
      setUnable(true);
      return;
    }
    const current = created;
    stage.current = current;
    setReady(current);
    setSelected(null);
    const observer = new ResizeObserver(() => current.resize(box.clientWidth, box.clientHeight));
    current.resize(box.clientWidth, box.clientHeight);
    observer.observe(box);
    current.playIntro();
    onStage?.(current);
    return () => {
      observer.disconnect();
      current.dispose();
      canvas.remove();
      stage.current = null;
      onStage?.(null);
    };
  }, [payload, made, links, still, effort, onStage]);

  // 名前と頭文字。言葉を替えたとき・書体が届いたときに作り直す。
  useEffect(() => {
    let alive = true;
    const apply = () => {
      if (!alive || !ready || stage.current !== ready) return;
      ready.setNames(
        new Map(
          payload.persons.map((person) => [
            person.id,
            {
              short: nameOf(person, context, true) || words.noName,
              full: nameOf(person, context) || words.noName,
              years: lifeSpan(person.birthYear, person.deathYear, person.isLiving),
            },
          ]),
        ),
      );
      ready.setFaces(paintFaces(payload.persons, locale, FONT, () => ready.refreshFaces()));
    };
    apply();
    const letters = payload.persons.map((p) => nameOf(p, context)).join('');
    void document.fonts?.load(`500 40px ${FONT}`, letters).then(apply, () => undefined);
    return () => {
      alive = false;
    };
  }, [payload, ready, context, locale, words]);

  useEffect(() => {
    stage.current?.select(selected);
    const box = root.current;
    if (!box) return;
    // 欄は、広い画面では右、せまい画面では下に出る。
    const beside = box.clientWidth >= 720;
    stage.current?.aside(
      selected && beside ? -Math.min(0.32, 370 / box.clientWidth) : 0,
      selected && !beside ? 0.41 : 0,
    );
  }, [selected]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if ((event.target as HTMLElement | null)?.closest?.('input, textarea, select')) return;
      const current = stage.current;
      const actions: Record<string, () => void> = {
        f: () => setMeter((value) => !value),
        F: () => setMeter((value) => !value),
        Escape: () => (playing ? current?.skipIntro() : setSelected(null)),
        ArrowLeft: () => current?.turn(-0.22, 0),
        ArrowRight: () => current?.turn(0.22, 0),
        ArrowUp: () => current?.turn(0, 0.14),
        ArrowDown: () => current?.turn(0, -0.14),
        '+': () => current?.zoom(0.8),
        ';': () => current?.zoom(0.8),
        '-': () => current?.zoom(1.25),
      };
      const action = actions[event.key];
      if (!action) return;
      action();
      if (event.key.startsWith('Arrow')) event.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [playing]);

  const seeWhole = useCallback(() => {
    setSelected(null);
    stage.current?.select(null);
    stage.current?.seeWhole();
  }, []);

  if (unable)
    return (
      <section className="t3 t3-unable" aria-label={words.region}>
        <p>{words.noGl}</p>
        {onFlat && (
          <button type="button" className="t3-button" onClick={onFlat}>
            {words.toFlat}
          </button>
        )}
      </section>
    );

  const person = selected ? byId.get(selected) : undefined;
  const self = payload.selfPersonId;
  return (
    <section
      ref={root}
      className="t3"
      aria-label={words.region}
      data-card={person ? '' : undefined}
    >
      <div ref={holder} className="t3-canvas" />
      <div ref={names} className="t3-names" aria-hidden />
      {playing ? (
        <button
          type="button"
          className="t3-button t3-skip"
          onClick={() => stage.current?.skipIntro()}
        >
          {words.skip}
        </button>
      ) : (
        <div className="t3-controls">
          <button type="button" className="t3-button" onClick={seeWhole}>
            {words.whole}
          </button>
          {self && byId.has(self) && (
            <button
              type="button"
              className="t3-button"
              onClick={() => (selected === self ? stage.current?.select(self) : setSelected(self))}
            >
              {words.me}
            </button>
          )}
          {!still && (
            <button
              type="button"
              className="t3-button t3-replay"
              onClick={() => {
                setSelected(null);
                stage.current?.playIntro();
              }}
            >
              {words.replay}
            </button>
          )}
        </div>
      )}
      {!playing && hint && !person && (
        <p className="t3-hint">
          {matchMedia('(pointer: coarse)').matches ? words.hintTouch : words.hintMouse}
        </p>
      )}
      {person && (
        <PersonCard
          key={person.id}
          person={person}
          payload={payload}
          byId={byId}
          words={words}
          context={context}
          onPick={setSelected}
          onClose={() => setSelected(null)}
        />
      )}
      <Meter stage={stage} open={meter} onToggle={() => setMeter((value) => !value)} />
    </section>
  );
}

function PersonCard({
  person,
  payload,
  byId,
  words,
  context,
  onPick,
  onClose,
}: {
  person: TreePerson;
  payload: TreePayload;
  byId: Map<string, TreePerson>;
  words: Words;
  context: { locale: Locale; calendar: CalendarPreference };
  onPick: (id: string) => void;
  onClose: () => void;
}) {
  const relatives = useMemo(() => relativesOf(payload, person.id), [payload, person.id]);
  const nameFor = (who: TreePerson) => nameOf(who, context) || words.noName;
  const years = lifeSpan(person.birthYear, person.deathYear, person.isLiving);
  const groups = [
    {
      title: words.parents,
      people: relatives.parents.map(({ id, relation }) => ({ id, note: words.parent[relation] })),
      empty: words.unknownParents,
    },
    {
      title: words.spouses,
      people: relatives.spouses.map(({ id, type, endReason }) => ({
        id,
        note: [words.union[type], endReason && words.end[endReason]].filter(Boolean).join(' · '),
      })),
    },
    {
      title: words.children,
      people: relatives.children.map(({ id, relation }) => ({
        id,
        note: words.relation[relation],
      })),
    },
  ];
  return (
    <aside className="t3-card" aria-label={nameFor(person)}>
      <header>
        <PersonAvatar person={person} locale={context.locale} size={52} />
        <div>
          <h2 translate="no">{nameFor(person)}</h2>
          <p>
            {years}
            {person.id === payload.selfPersonId && <b>{words.you}</b>}
          </p>
        </div>
        <button type="button" className="t3-close" aria-label={words.close} onClick={onClose}>
          <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
            <path
              d="M6 6l12 12M18 6L6 18"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
            />
          </svg>
        </button>
      </header>
      {groups.map(({ title, people, empty }) =>
        people.length === 0 && !empty ? null : (
          <div key={title} className="t3-group">
            <h3>{title}</h3>
            {people.length === 0 ? (
              <p>{empty}</p>
            ) : (
              <ul>
                {people.map(({ id, note }) => {
                  const relative = byId.get(id)!;
                  return (
                    <li key={`${id}-${note}`}>
                      <button type="button" onClick={() => onPick(id)}>
                        <PersonAvatar person={relative} locale={context.locale} size={30} />
                        <span translate="no">{nameFor(relative)}</span>
                        {note && <small>{note}</small>}
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        ),
      )}
    </aside>
  );
}

/** 隅の計器。F キーか、左下の隅を押すと出る。 */
function Meter({
  stage,
  open,
  onToggle,
}: {
  stage: React.RefObject<Stage | null>;
  open: boolean;
  onToggle: () => void;
}) {
  const [reading, setReading] = useState<Reading | null>(null);
  useEffect(() => {
    if (!open) return;
    const read = () => setReading(stage.current?.read() ?? null);
    read();
    const timer = setInterval(read, 500);
    return () => clearInterval(timer);
  }, [open, stage]);
  return (
    <button
      type="button"
      className="t3-meter"
      onClick={onToggle}
      aria-label="FPS"
      data-open={open || undefined}
    >
      {open && reading && (
        <>
          <strong>
            {reading.pace === 'rest' ? '休み' : `${reading.fps.toFixed(0)} コマ/秒`}
            {reading.pace === 'calm' && '（静かなので30に抑え中）'}
          </strong>
          <span>粒 {reading.grains.toLocaleString()}</span>
          <span>
            描く回数 {reading.calls}・三角形 {reading.triangles.toLocaleString()}
          </span>
          <span>
            最長の間 {reading.worst.toFixed(0)}ms・計算 {reading.cpu.toFixed(1)}ms
          </span>
          <span>
            細かさ {reading.ratio.toFixed(2)}・軽さ {reading.effort}・名前 {reading.names}
          </span>
          <span>{reading.gpu.slice(0, 60)}</span>
        </>
      )}
    </button>
  );
}

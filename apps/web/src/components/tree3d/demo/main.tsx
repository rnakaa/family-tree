/** 1つの HTML にまとめる見本。架空の家族だけを使い、外へは通信しない。 */
import type { Locale } from '@family-tree/shared/pure';
import { layoutTree } from '@family-tree/tree-layout';
import { useCallback, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import type { Stage } from '../stage';
import { Tree3D } from '../Tree3D';
import './demo.css';
import { demoFamily } from './family';

const COUNTS = [70, 200, 500];
const LOCALES: [Locale, string][] = [
  ['ja', '日本語'],
  ['en', 'English'],
  ['ru', 'Русский'],
];
const people: Record<string, string> = { ja: '人数', en: 'People', ru: 'Людей' };
const language: Record<string, string> = { ja: '言葉', en: 'Language', ru: 'Язык' };

/** #200-ru-0 のように、人数・言葉・描く量の段をアドレスで選べる（撮影のため）。 */
function fromHash(): { count: number; locale: Locale; effort?: number } {
  const [count, locale, effort] = location.hash.slice(1).split('-');
  const spoken = navigator.language.slice(0, 2);
  return {
    effort: effort ? Number(effort) : undefined,
    count: COUNTS.includes(Number(count)) ? Number(count) : 70,
    locale: (LOCALES.find(([code]) => code === (locale || spoken))?.[0] ??
      (spoken === 'ja' ? 'ja' : 'en')) as Locale,
  };
}

function Demo() {
  const [first] = useState(fromHash);
  const [count, setCount] = useState(first.count);
  const [locale, setLocale] = useState<Locale>(first.locale);
  const payload = useMemo(() => demoFamily(count), [count]);
  const layout = useMemo(
    () => layoutTree(payload, { startPersonId: payload.rootPersonId }),
    [payload],
  );
  const onStage = useCallback((stage: Stage | null) => {
    Object.assign(window, { tree3d: stage });
  }, []);
  return (
    <main lang={locale}>
      <Tree3D
        payload={payload}
        layout={layout}
        locale={locale}
        effort={first.effort}
        onStage={onStage}
      />
      <div className="demo-bar">
        <fieldset aria-label={people[locale]}>
          {COUNTS.map((n) => (
            <button key={n} type="button" aria-pressed={n === count} onClick={() => setCount(n)}>
              {n}
            </button>
          ))}
        </fieldset>
        <fieldset aria-label={language[locale]}>
          {LOCALES.map(([code, label]) => (
            <button
              key={code}
              type="button"
              lang={code}
              aria-pressed={code === locale}
              onClick={() => setLocale(code)}
            >
              {label}
            </button>
          ))}
        </fieldset>
      </div>
    </main>
  );
}

createRoot(document.getElementById('root')!).render(<Demo />);

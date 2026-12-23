import { useCallback, useEffect, useState } from 'react';
import type { CalendarPreference } from './display.js';

export type Theme = 'system' | 'light' | 'dark';
export type TextSize = 'normal' | 'large';

export interface DisplaySettings {
  theme: Theme;
  textSize: TextSize;
  calendar: CalendarPreference;
}

const KEY = 'family-tree.display';
const defaults: DisplaySettings = { theme: 'system', textSize: 'normal', calendar: 'gregorian' };

function read(): DisplaySettings {
  try {
    return {
      ...defaults,
      ...(JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<DisplaySettings>),
    };
  } catch {
    return defaults;
  }
}

/** 実際にHTMLへ反映する。index.html の先読みスクリプトと同じ属性を使う。 */
export function applyDisplaySettings(settings: DisplaySettings): void {
  const root = document.documentElement;
  const dark =
    settings.theme === 'dark' ||
    (settings.theme !== 'light' &&
      (root.hasAttribute('data-first-night') ||
        matchMedia('(prefers-color-scheme: dark)').matches));
  root.dataset.theme = dark ? 'dark' : 'light';
  if (settings.textSize === 'large') root.dataset.textSize = 'large';
  else delete root.dataset.textSize;
}

const FIRST_NIGHT_KEY = 'family-tree.first-night';

/**
 * ログイン前の扉と、初めての案内が終わるまでは、端末の明るい・暗いにかかわらず灯りの夜で見せる。
 * 「明るい」を自分で選んだ人には、かけない。印は、開き直しても白く光らないように覚えておく。
 */
export function holdNight(on: boolean): void {
  document.documentElement.toggleAttribute('data-first-night', on);
  try {
    if (on) localStorage.setItem(FIRST_NIGHT_KEY, '1');
    else localStorage.removeItem(FIRST_NIGHT_KEY);
  } catch {
    // 覚えられなくても、この画面の色は変わる。
  }
  applyDisplaySettings(getDisplaySettings());
}

export function applyAccentColor(color: string | null | undefined): void {
  if (!color) return;
  document.documentElement.style.setProperty('--accent', color);
}

const listeners = new Set<(settings: DisplaySettings) => void>();
let current: DisplaySettings | null = null;

export function getDisplaySettings(): DisplaySettings {
  if (!current) current = read();
  return current;
}

export function setDisplaySettings(patch: Partial<DisplaySettings>): void {
  current = { ...getDisplaySettings(), ...patch };
  try {
    localStorage.setItem(KEY, JSON.stringify(current));
  } catch {
    // プライベートモードなどで保存できなくても、その場の表示は変える。
  }
  applyDisplaySettings(current);
  for (const listener of listeners) listener(current);
}

export function useDisplaySettings(): [DisplaySettings, (patch: Partial<DisplaySettings>) => void] {
  const [settings, setSettings] = useState(getDisplaySettings);
  useEffect(() => {
    listeners.add(setSettings);
    applyDisplaySettings(getDisplaySettings());
    const media = matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => applyDisplaySettings(getDisplaySettings());
    media.addEventListener('change', onChange);
    return () => {
      listeners.delete(setSettings);
      media.removeEventListener('change', onChange);
    };
  }, []);
  const update = useCallback((patch: Partial<DisplaySettings>) => setDisplaySettings(patch), []);
  return [settings, update];
}

import { useCallback, useEffect, useState } from 'react';
import type { CalendarPreference } from './display.js';

export type Theme = 'system' | 'light' | 'dark';
export type TextSize = 'normal' | 'large';
/** 文字の大きさの設定ぶんの倍率（styles.css の html の font-size と同じ）。 */
export const textScale = (size: TextSize): number => (size === 'large' ? 18 / 16 : 1);
/** 動きの演出。system は端末の「動きを減らす」設定に合わせる。 */
export type Motion = 'system' | 'full' | 'reduce';

export interface DisplaySettings {
  theme: Theme;
  textSize: TextSize;
  calendar: CalendarPreference;
  /** この端末だけに覚える（酔いやすさや重さは、端末ごとに違うため）。 */
  motion: Motion;
}

const KEY = 'family-tree.display';
const defaults: DisplaySettings = {
  theme: 'system',
  textSize: 'normal',
  calendar: 'gregorian',
  motion: 'system',
};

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

/** 設定と端末から決まる明暗。地図のように、画面のほうで夜にしているぶんは含めない。 */
export function prefersNight(settings: DisplaySettings): boolean {
  return (
    settings.theme === 'dark' ||
    (settings.theme !== 'light' &&
      (document.documentElement.hasAttribute('data-first-night') ||
        matchMedia('(prefers-color-scheme: dark)').matches))
  );
}

/** 実際にHTMLへ反映する。先読みのスクリプト（public/boot.js）と同じ属性を使う。 */
export function applyDisplaySettings(settings: DisplaySettings): void {
  const root = document.documentElement;
  const dark =
    root.hasAttribute('data-playing') ||
    root.hasAttribute('data-map-night') ||
    prefersNight(settings);
  root.dataset.theme = dark ? 'dark' : 'light';
  const reduce =
    settings.motion === 'reduce' ||
    (settings.motion !== 'full' && matchMedia('(prefers-reduced-motion: reduce)').matches);
  root.dataset.motion = reduce ? 'reduce' : 'full';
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

/** 演出を流しているあいだだけは、「明るい」を選んだ人にも夜で見せる（設定は変えない）。 */
export function playNight(on: boolean): void {
  document.documentElement.toggleAttribute('data-playing', on);
  applyDisplaySettings(getDisplaySettings());
}

/**
 * 地図を開いているあいだは、どのテーマの人にも夜で見せる（設定は変えない）。
 * 地図を直接開いたときは、画面が出る前に boot.js が同じ印を付けている。
 */
export function mapNight(on: boolean): void {
  // スマホのブラウザの上の帯も、地図のあいだだけ夜の色にする。
  const bar = document.querySelector<HTMLMetaElement>('meta[name="theme-color"][media*="light"]');
  if (bar) bar.content = on ? '#080607' : '#FFFFFF';
  const root = document.documentElement;
  if (root.hasAttribute('data-map-night') === on) return;
  root.toggleAttribute('data-map-night', on);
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
    const calm = matchMedia('(prefers-reduced-motion: reduce)');
    media.addEventListener('change', onChange);
    calm.addEventListener('change', onChange);
    return () => {
      listeners.delete(setSettings);
      media.removeEventListener('change', onChange);
      calm.removeEventListener('change', onChange);
    };
  }, []);
  const update = useCallback((patch: Partial<DisplaySettings>) => setDisplaySettings(patch), []);
  return [settings, update];
}

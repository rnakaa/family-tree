import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getDisplaySettings, mapNight, prefersNight, setDisplaySettings } from './display-settings';

const theme = () => document.documentElement.dataset.theme;

describe('地図を開いているあいだの夜', () => {
  beforeEach(() => {
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    const kept = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => kept.get(key) ?? null,
      setItem: (key: string, value: string) => kept.set(key, value),
      removeItem: (key: string) => kept.delete(key),
    });
    mapNight(false);
  });

  it.each(['light', 'system', 'dark'] as const)('%s でも暗くなり、出ると元に戻る', (choice) => {
    setDisplaySettings({ theme: choice });
    const usual = theme();
    const saved = localStorage.getItem('family-tree.display');
    mapNight(true);
    expect(theme()).toBe('dark');
    // 設定と、設定から決まる明暗は、地図のあいだも変わらない。
    expect(localStorage.getItem('family-tree.display')).toBe(saved);
    expect(prefersNight(getDisplaySettings())).toBe(choice === 'dark');
    mapNight(false);
    expect(theme()).toBe(usual);
  });

  it('地図のあいだに設定を変えても、出てから効く', () => {
    setDisplaySettings({ theme: 'dark' });
    mapNight(true);
    setDisplaySettings({ theme: 'light' });
    expect(theme()).toBe('dark');
    mapNight(false);
    expect(theme()).toBe('light');
  });
});

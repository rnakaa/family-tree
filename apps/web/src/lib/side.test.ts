import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  gamesFound,
  rememberSide,
  resumeAt,
  returnTarget,
  sideOf,
  usedBefore,
  welcomeNewcomer,
} from './side';

describe('2つの側', () => {
  beforeEach(() => {
    const kept = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => kept.get(key) ?? null,
      setItem: (key: string, value: string) => void kept.set(key, value),
      removeItem: (key: string) => void kept.delete(key),
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('画面がどちらの側かを見分ける', () => {
    for (const path of ['/', '/timeline', '/map', '/people']) expect(sideOf(path)).toBe('family');
    for (const path of ['/plaza', '/plaza/games', '/plaza/chess/abc'])
      expect(sideOf(path)).toBe('games');
    for (const path of ['/settings', '/start', '/plazas']) expect(sideOf(path)).toBeNull();
  });

  it('初めては家系図、開き直したときは前の側へ', () => {
    expect(usedBefore()).toBe(false);
    expect(resumeAt()).toBeNull();
    rememberSide('games');
    expect(resumeAt()).toBe('/plaza');
    rememberSide('family');
    expect(resumeAt()).toBeNull();
    expect(usedBefore()).toBe(true);
  });

  it('新しく登録した人は、前の人がゲームの側にいた端末でも、家系図から始まる', () => {
    rememberSide('games');
    expect(gamesFound()).toBe(true);
    welcomeNewcomer();
    expect(resumeAt()).toBeNull();
    expect(gamesFound()).toBe(false);
  });

  it('ログインのあとは、開こうとしていた画面へ戻す。よそのサイトへは飛ばさない', () => {
    expect(returnTarget('/plaza/chess/abc')).toBe('/plaza/chess/abc');
    expect(returnTarget('/?person=1')).toBe('/?person=1');
    for (const bad of [
      '/',
      '/login',
      '/start',
      '//evil.example',
      '/\\evil.example',
      'https://evil.example',
      '/\t/evil.example',
      3,
      undefined,
    ])
      expect(returnTarget(bad)).toBeUndefined();
  });
});

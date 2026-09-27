import { describe, expect, it } from 'vitest';
import { parseDecorDate } from '../src/decor';
import {
  FIREWORKS_SET_MS,
  fireworksShow,
  newYearCountdown,
  scheduledShells,
  setShells,
  shellKinds,
} from '../src/fireworks';

/** 日本時間のその時刻。 */
const at = (text: string) => parseDecorDate(text)!.getTime();
const MINUTE = 60_000;

describe('花火の時間（#40）', () => {
  it('大みそかは20時から元日の0時30分まで。昼や、ほかの日には上がらない', () => {
    expect(fireworksShow(at('2026-12-31T19:59:59'), false).occasion).toBeNull();
    expect(fireworksShow(at('2026-12-31T20'), false)).toEqual({ occasion: 'new-year', live: true });
    expect(fireworksShow(at('2027-01-01T00:29:59'), false).occasion).toBe('new-year');
    expect(fireworksShow(at('2027-01-01T00:30'), false).occasion).toBeNull();
    expect(fireworksShow(at('2026-12-31T12'), true).occasion).toBeNull();
    expect(fireworksShow(at('2026-12-30T21'), false).occasion).toBeNull();
    // カウントダウンのあいだは、上げずに待つ。
    expect(fireworksShow(at('2026-12-31T23:59:55'), false)).toEqual({
      occasion: 'new-year',
      live: false,
    });
  });

  it('誕生日の夜は19〜22時に、数分おきに上がる。誕生日でなければ上がらない', () => {
    expect(fireworksShow(at('2026-06-09T18:59'), true).occasion).toBeNull();
    expect(fireworksShow(at('2026-06-09T19'), true)).toEqual({ occasion: 'birthday', live: true });
    expect(fireworksShow(at('2026-06-09T19:02'), true)).toEqual({
      occasion: 'birthday',
      live: false,
    });
    expect(fireworksShow(at('2026-06-09T21:56:10'), true).live).toBe(true);
    expect(fireworksShow(at('2026-06-09T22'), true).occasion).toBeNull();
    expect(fireworksShow(at('2026-06-09T20'), false).occasion).toBeNull();
    // 1時間のうち、上がっている時間は2割ほど（合間は静か）。
    const hour = scheduledShells(at('2026-06-09T20'), at('2026-06-09T21'), true);
    const gaps = hour.filter((shell) => !fireworksShow(shell.at, true).live);
    expect(hour.length).toBeGreaterThan(40);
    expect(gaps).toEqual([]);
  });

  it('同じ時刻なら、誰の画面でも同じ玉が上がる（日付と時刻から決まる）', () => {
    const from = at('2026-12-31T21');
    const a = scheduledShells(from, from + 5 * MINUTE, false);
    const b = scheduledShells(from, from + 5 * MINUTE, false);
    expect(a).toEqual(b);
    expect(a.length).toBeGreaterThan(20);
    // 細かく区切って聞いても、まとめて聞いても同じ（毎フレーム聞く画面と、そろう）。
    const pieces = [];
    for (let time = from; time < from + 5 * MINUTE; time += 16) {
      pieces.push(...scheduledShells(time, time + 16, false));
    }
    expect(pieces).toEqual(a);
    // 去年の大みそかの同じ時刻とは、違う玉が上がる。
    const lastYear = at('2025-12-31T21');
    const other = scheduledShells(lastYear, lastYear + 5 * MINUTE, false);
    expect(other.length).toBeGreaterThan(20);
    expect(other.map((shell) => [shell.at - lastYear, shell.kind])).not.toEqual(
      a.map((shell) => [shell.at - from, shell.kind]),
    );
  });

  it('玉の種類は7つ。どれも空に開く大きさと高さ', () => {
    const shells = scheduledShells(at('2026-12-31T20'), at('2026-12-31T22'), false);
    expect(new Set(shells.map((shell) => shell.kind))).toEqual(new Set(shellKinds));
    for (const shell of shells) {
      expect(Math.abs(shell.side)).toBeLessThanOrEqual(0.85);
      expect(shell.distance).toBeGreaterThan(40);
      expect(shell.height).toBeGreaterThan(8);
      expect(shell.size).toBeGreaterThan(3);
    }
  });

  it('0時ちょうどに、大きな玉がいっせいに上がる。カウントダウンのあいだは上がらない', () => {
    const midnight = at('2027-01-01T00:00');
    expect(scheduledShells(midnight - 10_000, midnight - 1, false)).toEqual([]);
    const burst = scheduledShells(midnight - 1, midnight + 2000, false);
    expect(burst.filter((shell) => shell.grand).length).toBeGreaterThanOrEqual(12);
    // 0時すぎは、ふだんの夜より多く上がる。
    const after = scheduledShells(midnight + 10_000, midnight + 2 * MINUTE, false).length;
    const before = scheduledShells(midnight - 12 * MINUTE, midnight - 10 * MINUTE, false).length;
    expect(after).toBeGreaterThan(before * 2);
  });

  it('カウントダウンは23時59分50秒から10、9、…1。0時からは「あけましておめでとう」', () => {
    expect(newYearCountdown(at('2026-12-31T23:59:49'))).toBeNull();
    expect(newYearCountdown(at('2026-12-31T23:59:50'))).toBe(10);
    expect(newYearCountdown(at('2026-12-31T23:59:59'))).toBe(1);
    expect(newYearCountdown(at('2027-01-01T00:00'))).toBe(0);
    expect(newYearCountdown(at('2027-01-01T00:00:14'))).toBe(0);
    expect(newYearCountdown(at('2027-01-01T00:00:15'))).toBeNull();
    expect(newYearCountdown(at('2026-06-09T23:59:55'))).toBeNull();
  });

  it('花火セットは20秒のあいだ上がり、始めた時刻で決まる', () => {
    const start = 1_800_000_000_000;
    const all = setShells(start, start - 1, start + FIREWORKS_SET_MS + 1000);
    expect(all.length).toBeGreaterThan(15);
    expect(all.every((shell) => shell.at >= start && shell.at < start + FIREWORKS_SET_MS)).toBe(
      true,
    );
    expect(setShells(start, start - 1, start + 5000)).toEqual(
      all.filter((shell) => shell.at <= start + 5000),
    );
  });
});

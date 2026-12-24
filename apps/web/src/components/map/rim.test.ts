import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Rim } from './rim';

/** 描いた回数だけを数える、にせの画用紙。 */
function paper() {
  const gradient = { addColorStop: vi.fn() };
  return {
    save: vi.fn(),
    restore: vi.fn(),
    setTransform: vi.fn(),
    beginPath: vi.fn(),
    arc: vi.fn(),
    stroke: vi.fn(),
    drawImage: vi.fn(),
    createConicGradient: vi.fn(() => gradient),
  };
}

describe('地球のふちの光', () => {
  const inside = paper();
  const screen = paper();
  const ctx = screen as unknown as CanvasRenderingContext2D;
  const painted = () => inside.createConicGradient.mock.calls.length / 2;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(inside as never);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('大きさが同じあいだは、一度描いた絵を貼るだけ', () => {
    const rim = new Rim(() => {});
    for (let i = 0; i < 60; i++) rim.draw(ctx, 1536, 846, 1.25, 300);
    vi.advanceTimersByTime(500);
    rim.draw(ctx, 1536, 846, 1.25, 300);
    expect(painted()).toBe(1);
    expect(screen.drawImage).toHaveBeenCalledTimes(61);
    expect(screen.createConicGradient).not.toHaveBeenCalled();
  });

  it('寄る途中は拡大して貼り、止まってから一度だけぴったりに描き直す', () => {
    const settle = vi.fn();
    const rim = new Rim(settle);
    rim.draw(ctx, 1536, 846, 1.25, 300);
    for (let r = 301; r <= 350; r++) {
      vi.advanceTimersByTime(16);
      rim.draw(ctx, 1536, 846, 1.25, r);
    }
    expect(painted()).toBe(1);
    vi.advanceTimersByTime(200);
    expect(settle).toHaveBeenCalled();
    for (let i = 0; i < 10; i++) rim.draw(ctx, 1536, 846, 1.25, 350);
    expect(painted()).toBe(2);
  });

  it('ごくゆっくり動き続けても、毎コマは描き直さない', () => {
    const rim = new Rim(() => {});
    for (let i = 0; i < 120; i++) {
      vi.advanceTimersByTime(16);
      rim.draw(ctx, 1536, 846, 1.25, 300 + i * 0.04);
    }
    expect(painted()).toBeLessThan(16);
  });

  it('画面の大きさか画素比が変わったら、すぐ描き直す', () => {
    const rim = new Rim(() => {});
    rim.draw(ctx, 1536, 846, 1.25, 300);
    rim.draw(ctx, 1200, 846, 1.25, 300);
    rim.draw(ctx, 1200, 846, 2, 300);
    expect(painted()).toBe(3);
  });

  it('ふちが画面の外にあるときは、描きも貼りもしない', () => {
    const rim = new Rim(() => {});
    rim.draw(ctx, 800, 600, 1, 600);
    expect(painted()).toBe(0);
    expect(screen.drawImage).not.toHaveBeenCalled();
  });
});

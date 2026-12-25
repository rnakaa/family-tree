import { describe, expect, it } from 'vitest';
import { restAfter } from './Rest';

describe('描く合間の休み', () => {
  it('軽く描けるなら休まない', () => {
    expect(restAfter(16)).toBe(0);
  });
  it('重いほど、描いたのと同じだけ休む。止まって見えるほどは休まない', () => {
    expect(restAfter(100)).toBe(100);
    expect(restAfter(2000)).toBe(250);
  });
});

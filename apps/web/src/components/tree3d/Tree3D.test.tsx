import { layoutTree } from '@family-tree/tree-layout';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { demoFamily } from './demo/family';
import { Tree3D } from './Tree3D';
import { wordsFor } from './words';

const payload = demoFamily(70);
const layout = layoutTree(payload, { startPersonId: payload.rootPersonId });

beforeEach(() => {
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('WebGL2 が使えない端末', () => {
  it.each(['ja', 'en', 'ru'] as const)('平面の家系図へ案内する（%s）', (locale) => {
    const onFlat = vi.fn();
    render(<Tree3D payload={payload} layout={layout} locale={locale} onFlat={onFlat} />);
    const words = wordsFor(locale);
    expect(screen.getByText(words.noGl)).toBeTruthy();
    fireEvent.click(screen.getByText(words.toFlat));
    expect(onFlat).toHaveBeenCalledOnce();
  });
});

describe('文言', () => {
  it('3つの言葉に、同じ項目がそろっている', () => {
    const shape = (value: unknown): unknown =>
      value && typeof value === 'object'
        ? Object.fromEntries(Object.entries(value).map(([key, each]) => [key, shape(each)]))
        : typeof value;
    expect(shape(wordsFor('en'))).toEqual(shape(wordsFor('ja')));
    expect(shape(wordsFor('ru'))).toEqual(shape(wordsFor('ja')));
  });
});

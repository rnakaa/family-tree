// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { covers, fontCss } from './fonts';

const faces = [...fontCss().matchAll(/@font-face\{([^}]*)\}/g)].map(([, body = '']) => ({
  family: body.match(/font-family:"([^"]+)"/)![1]!,
  weight: body.match(/font-weight:([^;]+)/)![1]!,
  range: body.match(/unicode-range:(.+)$/)![1]!,
}));

/** その字を、その太さで出せるか。 */
const has = (family: string, weight: number, letter: string) =>
  faces.some((face) => {
    const [from = 0, to = from] = face.weight.split(' ').map(Number);
    return face.family === family && from <= weight && weight <= to && covers(face.range, letter);
  });

describe('自分のサーバーから配る書体', () => {
  it.each([
    ['Inter', [400, 500, 600], 'AzéёЯж'],
    ['Noto Sans JP', [400, 500, 700], 'あ家鷗A'],
    ['Shippori Mincho', [400, 500, 600], 'あ家鷗A'],
    ['Noto Serif JP', [400, 500, 600], 'あ家鷗AЯ'],
    ['Noto Serif', [400, 500, 600], 'AéёЯж'],
    ['Yuji Syuku', [400], '江戸明治大正昭和平成令'],
  ])('%s は、使う太さと文字がそろっている', (family, weights, letters) => {
    for (const weight of weights)
      for (const letter of letters)
        expect([letter, has(family, weight, letter)]).toEqual([letter, true]);
  });

  it('外のサーバーを見に行かず、文字が出るのを待たせない', () => {
    const css = fontCss();
    expect(css).not.toMatch(/https?:/);
    expect(css.match(/font-display:swap/g)).toHaveLength(faces.length);
  });
});

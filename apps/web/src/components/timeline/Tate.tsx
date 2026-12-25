import type { ReactNode } from 'react';

/**
 * 縦書きの文の中の数字。3けたまでは1文字ぶんに寝かせて並べ（縦中横）、
 * 西暦のような4けたは、つぶれないよう1文字ずつ立てて並べる。
 * 縦書きでないところ（英語・ロシア語）では、ただの文字になる。
 */
export function Tate({ children }: { children: string }): ReactNode {
  return children.split(/(\d+)/).map((part, index) => {
    if (!/^\d+$/.test(part)) return part;
    return (
      // biome-ignore lint/suspicious/noArrayIndexKey: 文を切り分けただけなので、並びは変わらない
      <span key={index} className={part.length <= 3 ? 'tcy' : 'tate-digits'}>
        {part}
      </span>
    );
  });
}

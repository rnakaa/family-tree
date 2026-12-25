import type { TreePayload } from '@family-tree/shared/pure';
import { describe, expect, it } from 'vitest';
import { bloodline } from './kin';

/** 年表の「自分の家系」と、家系図の「この人の家系」。 */
describe('家系をたどる', () => {
  it('片方の親が消されていても、残った親の先祖と、子までつながる', () => {
    // gone は persons にいない（消された人）。
    const payload = {
      persons: ['gf', 'dad', 'me', 'kid'].map((id) => ({ id })),
      unions: [
        { partnerAId: 'gf', partnerBId: null, children: [{ personId: 'dad' }] },
        { partnerAId: 'gone', partnerBId: 'dad', children: [{ personId: 'me' }] },
        { partnerAId: 'me', partnerBId: 'gone2', children: [{ personId: 'kid' }] },
      ],
    } as unknown as TreePayload;
    const line = bloodline(payload, 'me');
    for (const { id } of payload.persons) expect(line.has(id)).toBe(true);
    expect(bloodline(payload, 'gf').has('kid')).toBe(true);
  });
});

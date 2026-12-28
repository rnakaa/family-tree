/** 名前の札の選び方。重なるときは、点数の高い人（近い人・選んだ人）を先に置く。 */
export interface Tag {
  id: string;
  /** 札の上の真ん中（画素）と、大きさ。 */
  x: number;
  y: number;
  width: number;
  height: number;
  score: number;
  /** 重なっていても出す（選んだ人）。 */
  always?: boolean;
}

/** いま出ている札は、少し優先する。わずかな動きで、出たり消えたりしないように。 */
const STAY = 0.12;
const CELL = 64;

export function pickTags(tags: readonly Tag[], shown: ReadonlySet<string>, most: number): Tag[] {
  const rank = (tag: Tag) => tag.score + (shown.has(tag.id) ? STAY : 0) + (tag.always ? 1e6 : 0);
  const order = [...tags].sort((a, b) => rank(b) - rank(a) || (a.id < b.id ? -1 : 1));
  const cells = new Map<string, Tag[]>();
  const chosen: Tag[] = [];
  for (const tag of order) {
    if (chosen.length >= most) break;
    // 出ている札どうしは、少しくいこむまで許す。
    const pad = shown.has(tag.id) ? -1 : 3;
    const [left, right] = [tag.x - tag.width / 2 - pad, tag.x + tag.width / 2 + pad];
    const [top, bottom] = [tag.y - pad, tag.y + tag.height + pad];
    const keys: string[] = [];
    for (let i = Math.floor(left / CELL); i <= Math.floor(right / CELL); i++)
      for (let k = Math.floor(top / CELL); k <= Math.floor(bottom / CELL); k++)
        keys.push(`${i},${k}`);
    const hit = keys.some((key) =>
      cells
        .get(key)
        ?.some(
          (other) =>
            left < other.x + other.width / 2 &&
            right > other.x - other.width / 2 &&
            top < other.y + other.height &&
            bottom > other.y,
        ),
    );
    if (hit && !tag.always) continue;
    chosen.push(tag);
    for (const key of keys) cells.set(key, [...(cells.get(key) ?? []), tag]);
  }
  return chosen;
}

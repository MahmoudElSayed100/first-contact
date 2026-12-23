/** A name tag: centre x, top y, and the way it may move to make room. */
export interface Tag {
  x: number;
  y: number;
  width: number;
  height: number;
  up: boolean;
}

const GAP = 3;

/** Slide tags up or down, in the given order, until none covers one placed before it. */
export function spread(tags: Tag[], order: readonly number[]) {
  const placed: Tag[] = [];
  for (const i of order) {
    const tag = tags[i];
    if (!tag) continue;
    for (let moved = true; moved; ) {
      moved = false;
      for (const other of placed) {
        const beside = Math.abs(tag.x - other.x) >= (tag.width + other.width) / 2;
        if (beside || tag.y >= other.y + other.height || tag.y + tag.height <= other.y) continue;
        tag.y = tag.up ? other.y - tag.height - GAP : other.y + other.height + GAP;
        moved = true;
      }
    }
    placed.push(tag);
  }
}

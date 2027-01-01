// The mound of snow past the table's far end, and when a fan sticks in it.
// Ported from the game's Snowbank.swift and GameScene.swift. No DOM.

/** The middle of the snowbank: just past the table's far edge and its gap. */
export function snowbankX(box, rules) {
  return box.tableX + box.tableWidthPx / 2 + rules.gapPx + rules.widthPx / 2;
}

/** The mound's height `offset` pixels from its middle: a low dome. */
export function height(offset, rules) {
  const t = offset / (rules.widthPx / 2);
  return t * t >= 1 ? 0 : rules.heightPx * Math.sqrt(1 - t * t);
}

/** Feet first: his head is higher than the middle of his body. */
export function feetFirst(head, center) {
  return head.y > center.y + 2;
}

/**
 * Whether his head, at `head`, has gone into the snowbank whose middle is `x`:
 * over the mound, under its surface, and not feet first. All in game pixels.
 */
export function plants(head, center, x, rules) {
  const offset = head.x - x;
  return (
    Math.abs(offset) < rules.widthPx / 2 &&
    !feetFirst(head, center) &&
    head.y < height(offset, rules) - 3
  );
}

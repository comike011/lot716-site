// What a throw is worth, ported whole from the game's Score.swift so its
// tests run here too: a break pays full points plus the break bonus; a bounce
// pays the bounce and the distance; a flip pays a little; a miss pays the
// distance, plus the snowbank bonus if he's stuck in it. Wings and the combo
// add on, and the whole sum is multiplied by the conditions.
import { broke } from "./judge.js";

/**
 * The score card for one throw.
 *   results    every judged hit this throw, in order
 *   distanceM  how far across the lot the fan came down, in meters
 *   wingPoints points from mid-air wings
 *   combo      broke both tables of a double stack
 *   snowbank   ended up stuck in the snowbank, however he got there
 */
export function card({
  results,
  distanceM,
  wingPoints,
  combo,
  snowbank = false,
  multiplier,
  rules,
}) {
  const lines = [];
  const add = (key, points) => {
    if (points <= 0) return;
    const line = lines.find((candidate) => candidate.key === key);
    if (line) {
      line.count += 1;
      line.points += points;
    } else lines.push({ key, count: 1, points });
  };
  for (const verdict of results) {
    if (broke(verdict.result))
      add(
        "break",
        rules.breakBonus + Math.round(verdict.force * rules.forcePoints),
      );
    else if (verdict.result === "bounce") add("bounce", rules.bounce);
    else if (verdict.result === "flip") add("flip", rules.flip);
  }
  // Stuck in the snowbank, however he got there.
  if (snowbank) add("snowbank", rules.snowbank);
  // Distance counts unless the table came down: a break is scored on destruction.
  if (!results.some((verdict) => broke(verdict.result)))
    add("distance", Math.round(Math.max(0, distanceM) * rules.distancePerM));
  add("wings", wingPoints);
  if (combo) add("combo", rules.combo);
  const sum = lines.reduce((total, line) => total + line.points, 0);
  return { lines, multiplier, total: Math.round(sum * multiplier) };
}

/** 2450 as "2,450". */
export function grouped(n) {
  const digits = [...String(Math.abs(n))];
  const text = digits
    .map((digit, index) =>
      index > 0 && (digits.length - index) % 3 === 0 ? `,${digit}` : digit,
    )
    .join("");
  return (n < 0 ? "-" : "") + text;
}

export function judge({
  fallSpeed,
  bodyFactor,
  strength,
  fromCenter,
  bands,
  forcePerMps,
}) {
  const force = fallSpeed * forcePerMps * bodyFactor;
  const distance = Math.abs(fromCenter);
  const band = [...bands]
    .sort((a, b) => a.fromCenter - b.fromCenter)
    .filter((candidate) => candidate.fromCenter <= distance)
    .at(-1);
  if (distance > 1 || !band) return { result: "miss", force, needed: null };
  if (band.result === "flip") return { result: "flip", force, needed: null };
  const needed = strength * (band.factor ?? 1);
  return { result: force >= needed ? "break" : "bounce", force, needed };
}

export function wobble(verdict, gapPx, nearMissPx) {
  if (verdict.result !== "miss" || gapPx < 0 || gapPx > nearMissPx)
    return verdict;
  return { result: "collapse", force: verdict.force, needed: null };
}

export function broke(result) {
  return result === "break" || result === "collapse";
}

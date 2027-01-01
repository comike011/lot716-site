// The clock that paces a throw: display frames in, sixtieth-of-a-second ticks
// out. The page's loop that uses it arrives with the rest of the site.

/** How many ticks to run for a frame `delta` seconds long, and what is left. */
export function advanceFrame(delta, accumulator, rules) {
  const tick = 1 / 60;
  if (Math.abs(delta - tick) <= tick * rules.frameTolerance + Number.EPSILON)
    return { ticks: 1, accumulator: Math.max(0, accumulator) };
  const total = Math.max(0, accumulator) + Math.max(0, delta);
  const available = Math.floor(total / tick);
  const ticks = Math.min(rules.maxTicks, available);
  return {
    ticks,
    accumulator: available > rules.maxTicks ? 0 : total - ticks * tick,
  };
}

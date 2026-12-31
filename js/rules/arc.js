export function idealArc({
  startX,
  startY,
  targetX,
  targetY,
  apexRise,
  gravity,
  wind = 0,
}) {
  const apexY = startY + apexRise;
  if (apexRise < 0 || apexY < targetY || gravity <= 0) return null;
  const up = Math.sqrt(2 * gravity * apexRise) / gravity;
  const down = Math.sqrt((2 * (apexY - targetY)) / gravity);
  const flightTime = up + down;
  if (flightTime <= 0) return null;
  return {
    startX,
    startY,
    velocityX:
      (targetX - startX - 0.5 * wind * flightTime * flightTime) / flightTime,
    velocityY: gravity * up,
    gravity,
    wind,
    flightTime,
  };
}

export function pointAt(arc, t) {
  return {
    x: arc.startX + arc.velocityX * t + 0.5 * arc.wind * t * t,
    y: arc.startY + arc.velocityY * t - 0.5 * arc.gravity * t * t,
  };
}

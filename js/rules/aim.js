export function launchVelocity(start, end, tuning) {
  const dx = start.x - end.x;
  const dy = start.y - end.y;
  const length = Math.hypot(dx, dy);
  if (length === 0) return { x: 0, y: 0 };
  const power =
    Math.min(length, tuning.launch.maxDragPx) / tuning.launch.maxDragPx;
  const speed =
    power * tuning.launch.maxSpeedMps * tuning.physics.pixelsPerMeter;
  const angle = Math.atan2(dy, dx);
  return { x: Math.cos(angle) * speed, y: Math.sin(angle) * speed };
}

export function aimPreview(
  start,
  velocity,
  { gravity, groundY = 0, fraction, count = 12 },
) {
  const drop = start.y - groundY;
  const flightTime =
    (velocity.y + Math.sqrt(velocity.y * velocity.y + 2 * gravity * drop)) /
    gravity;
  const shown = flightTime * fraction;
  return Array.from({ length: count }, (_, index) => {
    const t = (shown * (index + 1)) / count;
    return {
      x: Math.round(start.x + velocity.x * t) + 0.5,
      y: Math.round(start.y + velocity.y * t - 0.5 * gravity * t * t) + 0.5,
    };
  });
}

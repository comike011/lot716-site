export function bodyFactorKey(part, torsoTiltDeg, rules) {
  if (part === "torso")
    return torsoTiltDeg >= 90 - rules.flatWithinDeg ? "back" : "side";
  return rules.partLanding[part] ?? "back";
}

export function tiltDeg(rotation) {
  return (Math.acos(Math.min(1, Math.abs(Math.cos(rotation)))) * 180) / Math.PI;
}

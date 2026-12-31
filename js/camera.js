export function stage(width, height, devicePixelRatio = 1, rules) {
  const deviceWidth = width * devicePixelRatio;
  const deviceHeight = height * devicePixelRatio;
  const upright = height > width;
  const scale = upright
    ? Math.max(1, Math.round(deviceWidth / rules.portraitWidth))
    : Math.max(
        1,
        Math.floor(
          Math.min(
            deviceWidth / rules.landscapeWidth,
            deviceHeight / rules.landscapeHeight,
          ),
        ),
      );
  const gameWidth = Math.ceil(deviceWidth / scale);
  const gameHeight = Math.ceil(deviceHeight / scale);
  const groundY = upright
    ? Math.round(gameHeight * rules.portraitGroundFraction)
    : Math.round(
        (gameHeight - rules.landscapeHeight) / 2 + rules.landscapeGroundMargin,
      );
  return {
    scale,
    width: gameWidth,
    height: gameHeight,
    cssWidth: (gameWidth * scale) / devicePixelRatio,
    cssHeight: (gameHeight * scale) / devicePixelRatio,
    groundY,
    worldWidth: rules.landscapeWidth,
    upright,
  };
}

export function cameraX({
  stage: view,
  mode,
  previous = 0,
  fanX = 0,
  tableX = 230,
  platformX = 40,
  ease,
}) {
  if (!view.upright) return Math.round((view.worldWidth - view.width) / 2);
  const aiming = Math.round(platformX - view.width / 3);
  if (mode === "aiming") return aiming;
  const target =
    mode === "contact" ? tableX - view.width / 2 : fanX - view.width / 2;
  const next = Math.round(previous + (target - previous) * ease);
  return mode === "flight" ? Math.max(previous, next) : next;
}

export function stage(width, height, devicePixelRatio = 1) {
  const deviceWidth = width * devicePixelRatio;
  const deviceHeight = height * devicePixelRatio;
  const upright = height > width;
  const scale = upright
    ? Math.max(1, Math.round(deviceWidth / 195))
    : Math.max(1, Math.floor(Math.min(deviceWidth / 320, deviceHeight / 180)));
  const gameWidth = Math.ceil(deviceWidth / scale);
  const gameHeight = Math.ceil(deviceHeight / scale);
  const groundY = upright
    ? Math.round(gameHeight * 0.29)
    : Math.round((gameHeight - 180) / 2 + 20);
  return {
    scale,
    width: gameWidth,
    height: gameHeight,
    cssWidth: (gameWidth * scale) / devicePixelRatio,
    cssHeight: (gameHeight * scale) / devicePixelRatio,
    groundY,
    upright,
  };
}

export function cameraX({ stage: view, mode, previous = 0, fanX = 0, tableX = 230, platformX = 40, ease }) {
  if (!view.upright) return Math.round((320 - view.width) / 2);
  const aiming = Math.round(platformX - view.width / 3);
  if (mode === 'aiming') return aiming;
  const target = mode === 'contact' ? tableX - view.width / 2 : fanX - view.width / 2;
  return Math.max(previous, Math.round(previous + (target - previous) * ease));
}

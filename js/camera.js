// How the lot fits on a screen, and which part of it is in view. A game pixel
// is always a whole number of device pixels.

/** The exported art is this wide, x -120 to 440; the lot is never shown wider. */
export const ART_WIDTH = 560;
/** Rows kept below the ground line on a short upright phone, for the card and
 * the buttons, so they never cover the table. */
const MIN_BELOW = 104;
/** After the landing the camera comes to rest with this x centered: the table
 * and the snowbank both in view. */
const AFTERMATH = 262;

/**
 * The stage for a `#game` box `width` by `height` CSS pixels on a screen with
 * `devicePixelRatio` device pixels to one.
 *
 * Upright phones show the lot across the whole width, with the ground line 29%
 * of the way up from the bottom and at least 104 rows under it. Anything wider
 * than tall gets the app's own 320x180 play area, centered, its ground
 * line `landscapeGroundMargin` rows above the area's bottom.
 *
 * Besides the canvas size, the view says where things go, in game pixels from
 * the canvas's top left:
 *   css            CSS pixels per game pixel
 *   ox, oy, w, h   the play area: where the screens' words and buttons go
 *   frame          the lot's window on the canvas: the art, centered, and
 *                  never shown wider than it is; outside it is flat ink
 */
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
  // Rounded up: the last row and column may run off the edge, never leave a gap.
  const gameWidth = Math.ceil(deviceWidth / scale);
  const gameHeight = Math.ceil(deviceHeight / scale);
  // The play area's top row: the lot's, upright; the 320x180 one, centered.
  const oy = upright ? 0 : Math.round((gameHeight - rules.landscapeHeight) / 2);
  const groundY = upright
    ? gameHeight -
      Math.max(Math.round(gameHeight * rules.portraitGroundFraction), MIN_BELOW)
    : oy + rules.landscapeHeight - rules.landscapeGroundMargin;
  const w = upright ? Math.min(gameWidth, ART_WIDTH) : rules.landscapeWidth;
  const ox = Math.round((gameWidth - w) / 2);
  return {
    scale,
    width: gameWidth,
    height: gameHeight,
    cssWidth: (gameWidth * scale) / devicePixelRatio,
    cssHeight: (gameHeight * scale) / devicePixelRatio,
    css: scale / devicePixelRatio,
    groundY,
    worldWidth: rules.landscapeWidth,
    upright,
    ox,
    oy,
    w,
    h: upright ? gameHeight : rules.landscapeHeight,
    frame: { x: Math.max(0, ox - 120), width: Math.min(gameWidth, ART_WIDTH) },
  };
}

/**
 * Where the lot's x = 0 sits: the game pixel at the left edge of the canvas's
 * lot window. Upright, the camera looks at the vehicle while aiming, follows
 * the fan in flight but stops with the table centered, and after contact eases
 * on until the table and the snowbank are both in view. Whole pixels only.
 */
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
  if (mode === "flight") {
    const next = Math.round(
      previous + (fanX - view.width / 2 - previous) * ease,
    );
    return Math.min(tableX - view.width / 2, Math.max(previous, next));
  }
  const target = AFTERMATH - view.width / 2;
  return Math.round(previous + (target - previous) * ease);
}

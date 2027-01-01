// One frame of the stage: the lot, with its effects and its snow, and then
// the screen's words and panels over it. The page paints every frame this
// way, and so does the screenshot tool, so its pictures are the page's.
import { drawLot } from "./draw.js";
import { snowfall } from "./fx.js";
import { drawScreen, layout, tableOffScreen } from "./screens.js";

/** The lot's picture is this wide, from x -120 to 440: snow falls over all of it. */
const LOT = { left: -120, right: 440 };

/**
 * Paints the stage as it is now into `pixels`, a buffer the size of `view`.
 *
 *   view      the stage, from camera.js's stage()
 *   art       the sprites, by name
 *   game      the game in progress
 *   effects   its particles and its shake, from fx.js
 *   data      game.json
 *   camera    the lot's x at the left edge of the lot's window on the canvas
 *   aim       the drag under way, as Drag's aim() gives it, or null
 *   still     true when less motion is asked for: the lot then does not shake
 *
 * Returns what was given to drawLot, for whoever wants to look at it.
 */
export function paintStage(
  pixels,
  { view, art, game, effects, data, camera, aim = null, still = false },
) {
  const { tuning, colors } = data;
  const { grayBox } = tuning;
  const state = {
    art,
    ...game.lot(),
    tuning,
    colors,
    camera,
    ground: view.groundY,
    time: game.clock,
    // Reduced motion stops the shake, and nothing else.
    shake: still ? null : effects.jolt(),
    particles: effects.particles,
    aim,
    // Over the whole lot, so it moves with the lot and not the camera.
    snow: snowfall(
      game.scene,
      {
        left: LOT.left,
        right: LOT.right,
        bottom: view.groundY - view.height,
        top: view.groundY,
      },
      game.clock,
    ),
  };
  pixels.clear();
  drawLot(pixels, state);
  const screen = {
    ...game.overlay(),
    data,
    arrow: tableOffScreen(
      view,
      camera,
      grayBox.tableX - grayBox.tableWidthPx / 2,
    ),
  };
  screen.layout = layout(view, screen);
  drawScreen(pixels, screen);
  return state;
}

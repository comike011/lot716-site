import { cameraX, stage } from "./camera.js";
import { createRenderer } from "./draw.js";
import { aimPreview, launchVelocity } from "./rules/aim.js";
import { seededRandom, ThrowSimulation } from "./throw.js";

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

async function json(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`could not load ${url}`);
  return response.json();
}

async function image(url) {
  const picture = new Image();
  picture.src = url;
  await picture.decode();
  return picture;
}

async function start() {
  const canvas = document.querySelector("#stage");
  const words = document.querySelector("#words");
  const again = document.querySelector("#again");
  const arrow = document.querySelector("#table-arrow");
  const error = document.querySelector("#error");
  const planck = window.planck;
  if (!planck) throw new Error("Planck did not load");
  const [config, game, sprites, atlas] = await Promise.all([
    json("./demo.json"),
    json("./assets/game.json"),
    json("./assets/sprites.json"),
    image("./assets/sprites.png"),
  ]);
  document.documentElement.style.setProperty("--ink", game.look.ink);
  document.documentElement.style.setProperty("--paper", game.look.white);
  document.documentElement.style.setProperty("--red", game.look.red);
  const renderer = createRenderer(canvas, atlas, sprites, game);
  const random = seededRandom(Date.now());
  let simulation;
  let view;
  let camera = 0;
  let drag = null;
  let firstThrow = false;
  let resultAt = null;
  let accumulator = 0;
  let lastFrame = null;
  let shake = null;
  let shakeOffset = { x: 0, y: 0 };
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

  function makeSimulation() {
    return new ThrowSimulation(planck, { tuning: game.tuning, config, random });
  }

  function updateCamera() {
    const mode = simulation.result
      ? "contact"
      : simulation.launched
        ? "flight"
        : "aiming";
    camera = cameraX({
      stage: view,
      mode,
      previous: camera,
      fanX: simulation.centerOfMass().x,
      tableX: game.tuning.grayBox.tableX,
      ease: config.cameraEase,
    });
  }

  function resize() {
    view = stage(
      window.innerWidth,
      window.innerHeight,
      window.devicePixelRatio || 1,
      config.stage,
    );
    canvas.width = view.width;
    canvas.height = view.height;
    canvas.style.width = `${view.cssWidth}px`;
    canvas.style.height = `${view.cssHeight}px`;
    drag = null;
    updateCamera();
  }

  function worldPoint(event) {
    const rectangle = canvas.getBoundingClientRect();
    return {
      x:
        ((event.clientX - rectangle.left) * view.width) / rectangle.width +
        camera,
      y:
        view.groundY -
        ((event.clientY - rectangle.top) * view.height) / rectangle.height,
    };
  }

  function cancelDrag(event) {
    if (drag && event.pointerId === drag.id) drag = null;
  }

  canvas.addEventListener("pointerdown", (event) => {
    if (simulation.launched || drag || !event.isPrimary) return;
    event.preventDefault();
    canvas.setPointerCapture(event.pointerId);
    const point = worldPoint(event);
    drag = { id: event.pointerId, start: point, current: point };
  });
  canvas.addEventListener("pointermove", (event) => {
    if (drag && event.pointerId === drag.id) drag.current = worldPoint(event);
  });
  canvas.addEventListener("pointerup", (event) => {
    if (!drag || event.pointerId !== drag.id) return;
    drag.current = worldPoint(event);
    const { start: from, current: to } = drag;
    drag = null;
    if (Math.hypot(from.x - to.x, from.y - to.y) < game.tuning.launch.minDragPx)
      return;
    simulation.launch(launchVelocity(from, to, game.tuning));
    firstThrow = true;
    words.textContent = "";
    resultAt = null;
  });
  canvas.addEventListener("pointercancel", cancelDrag);
  canvas.addEventListener("lostpointercapture", cancelDrag);

  function reset() {
    simulation = makeSimulation();
    drag = null;
    resultAt = null;
    shake = null;
    shakeOffset = { x: 0, y: 0 };
    again.hidden = true;
    words.textContent = firstThrow ? "" : "DRAG BACK AND LET GO";
    updateCamera();
  }
  again.addEventListener("click", reset);
  window.addEventListener("resize", resize);
  document.addEventListener("visibilitychange", () => {
    lastFrame = null;
    accumulator = 0;
  });

  function currentAim() {
    if (!drag) return [];
    const velocity = launchVelocity(drag.start, drag.current, game.tuning);
    return aimPreview(simulation.centerOfMass(), velocity, {
      gravity: simulation.ragdoll.gravityPx,
      groundY: 0,
      fraction: game.tuning.launch.previewFraction,
      count: 12,
    });
  }

  function beginShake(now) {
    if (
      reducedMotion.matches ||
      !simulation.justJudged ||
      !simulation.result?.onTable
    )
      return;
    shake = {
      start: now,
      strength: Math.min(
        1,
        Math.max(0, simulation.result.force / game.tuning.juice.fullForce),
      ),
      step: -1,
    };
  }

  function updateShake(now) {
    if (!shake) {
      shakeOffset = { x: 0, y: 0 };
      return;
    }
    const elapsed = (now - shake.start) / 1000;
    const rules = game.tuning.juice;
    if (elapsed >= rules.shakeSeconds) {
      shake = null;
      shakeOffset = { x: 0, y: 0 };
      return;
    }
    const frameTime = 1 / 30;
    const steps = Math.max(1, Math.floor(rules.shakeSeconds / frameTime));
    const step = Math.floor(elapsed / frameTime);
    if (step !== shake.step) {
      shake.step = step;
      const reach = Math.round(
        (rules.shakeMaxPx * shake.strength * (steps - step)) / steps,
      );
      shakeOffset = {
        x: Math.round((random() * 2 - 1) * reach),
        y: Math.round((random() * 2 - 1) * reach),
      };
    }
  }

  function frame(now) {
    requestAnimationFrame(frame);
    if (document.hidden) {
      lastFrame = null;
      return;
    }
    const delta = lastFrame === null ? 0 : (now - lastFrame) / 1000;
    lastFrame = now;
    const advanced = advanceFrame(delta, accumulator, config.clock);
    accumulator = advanced.accumulator;
    for (let tick = 0; tick < advanced.ticks; tick += 1) {
      if (!simulation.launched) continue;
      simulation.tick();
      updateCamera();
      beginShake(now);
      if (simulation.result && resultAt === null) {
        resultAt = now;
        words.textContent = simulation.result.result.toUpperCase();
      }
    }
    if (
      resultAt !== null &&
      now - resultAt >= game.tuning.grayBox.resetDelaySeconds * 1000
    )
      again.hidden = false;
    arrow.hidden =
      simulation.launched ||
      game.tuning.grayBox.tableX +
        game.tuning.grayBox.tableWidthPx / 2 -
        camera <=
        view.width;
    updateShake(now);
    renderer.draw({
      simulation,
      view,
      camera,
      aimDots: currentAim(),
      shake: shakeOffset,
    });
  }

  simulation = makeSimulation();
  resize();
  error.hidden = true;
  requestAnimationFrame(frame);
}

if (typeof document !== "undefined") {
  start().catch(() => {
    document.querySelector("#stage").hidden = true;
    document.querySelector("#words").hidden = true;
    document.querySelector("#table-arrow").hidden = true;
    document.querySelector("#again").hidden = true;
    document.querySelector("#error").hidden = false;
  });
}

// What the screen says over the lot: the HUD, the title, the announcer, the
// score card and the ending, and where their real controls go. Everything is
// in game pixels from the canvas's top left. Nothing here touches the page.
//
//   layout(view, state)      where everything sits on this screen
//   drawScreen(pixels, state)  paint it
//   controls(state)          the real buttons and links to lay over it
//
// `state` is the game's overlay() (screen, scene, line, card, ending...) plus
// the exported game as `data`. A box is { x, y, w, h } and includes its edge;
// a word box also includes its outline, and remembers its font and scale.
import { color, textWidth } from "./pixels.js";
import { grouped } from "./rules/score.js";

/** Words of the demo's own that the game does not export. */
const WORDS = {
  throw: (number, of) => `THROW ${number} OF ${of}`,
  play: "PLAY 3 THROWS",
  buy: "GET THE GAME $1.99",
  free: "FREE DEMO. NOTHING TO INSTALL.",
  more: "SEE THE FULL GAME",
  score: "SCORE",
  down: ["3 THROWS", "DOWN"],
  downWide: "3 THROWS DOWN",
  arrow: "TABLE",
  prompt: "DRAG BACK AND LET GO",
};

const rowsOf = (font) => Object.values(font)[0].split("/").length;

/** A panel: a one-pixel edge around a fill. */
const panel = (x, y, w, h) => ({ x, y, w, h });

/** The table tag's pointer, as the mockups draw it: a white triangle after
 * the word, with the margins and the gap as wide as each other. */
const POINTER = { w: 6, h: 9, gap: 3 };

/** Words, by the top of their letters. `x` is the left, middle or right end. */
function words(text, font, scale, x, y, align = "center") {
  const width = textWidth(text, font, scale);
  const left =
    align === "center"
      ? Math.round(x - width / 2)
      : align === "right"
        ? Math.round(x) - width
        : Math.round(x);
  return {
    text,
    font,
    scale,
    x: left - 1,
    y: y - 1,
    w: width + 2,
    h: rowsOf(font) * scale + 2,
  };
}

/**
 * A line too wide for `maxWidth`, split at the space that balances the two
 * halves; when two splits balance equally, the longer first line wins. A line
 * with no such space comes back whole.
 */
export function wrap(line, maxWidth, font, scale) {
  if (textWidth(line, font, scale) <= maxWidth) return [line];
  let best = null;
  for (let at = 0; at < line.length; at += 1) {
    if (line[at] !== " ") continue;
    const halves = [line.slice(0, at), line.slice(at + 1)];
    const second = textWidth(halves[1], font, scale);
    const widest = Math.max(textWidth(halves[0], font, scale), second);
    if (
      !best ||
      widest < best.widest ||
      (widest === best.widest && second < best.second)
    )
      best = { halves, widest, second };
  }
  return best ? best.halves : [line];
}

/** The announcer, and the prompt: big, outlined, two lines at most. */
function announcer(line, big, x, y, maxWidth) {
  if (!line) return { lines: [] };
  let scale = 2;
  let lines = [line];
  if (textWidth(line, big, scale) > maxWidth) {
    lines = wrap(line, maxWidth, big, scale);
    // Still too wide in two lines: the same lines, one size smaller.
    if (lines.some((each) => textWidth(each, big, scale) > maxWidth)) scale = 1;
  }
  return {
    lines: lines.map((each, index) =>
      words(each, big, scale, x, y + index * 10 * scale),
    ),
  };
}

/** The scene's strip, in a panel that starts at `left` unless it must move. */
function strip(scene, small, left, room) {
  const text = scene?.strip ?? "";
  const widthOf = (words_) => textWidth(words_, small) + 10;
  const place = (words_) =>
    Math.max(0, Math.min(left, room - widthOf(words_) - 2));
  let shown = text;
  let x = place(shown);
  if (x < 2) {
    // No room even tucked into the corner: drop the spaces around the slashes.
    shown = shown.replaceAll(" / ", "/");
    x = place(shown);
  }
  return { ...panel(x, 24, widthOf(shown), 11), text: shown };
}

/** The score card, upright or in the sideways stage: the same inside. */
function scoreCard(state, fonts, labels, x, y, w) {
  const { big, small } = fonts;
  const { card } = state;
  const count = card.lines.length;
  const tops = [[], [20], [20, 29], [20, 28, 36]][count];
  const conditions = count === 3 ? 44 : 20 + 9 * count;
  const score = count === 3 ? 55 : conditions + 11;
  const row = (label, value, top, valueFont = small, valueScale = 1) => ({
    label: words(label, small, 1, x + 8, y + top, "left"),
    value: words(value, valueFont, valueScale, x + w - 8, y + top, "right"),
  });
  return {
    ...panel(x, y, w, 96),
    headline: words(card.headline, big, 1, x + w / 2, y + 7),
    rows: card.lines.map((line, index) =>
      row(labels[line.key], `+${grouped(line.points)}`, tops[index]),
    ),
    conditions: row(
      labels.conditions,
      `X${card.multiplier.toFixed(1)}`,
      conditions,
    ),
    score: row(WORDS.score, grouped(card.total), score, big),
    next: panel(x + 6, y + 66, w - 12, 22),
  };
}

function upright(view, state, fonts, labels) {
  const { big, small } = fonts;
  const x0 = view.ox;
  const W = view.w;
  const H = view.h;
  const G = view.groundY;
  const middle = x0 + W / 2;
  const centered = (width) => x0 + Math.round((W - width) / 2);
  const laid = {
    upright: true,
    css: view.css,
    W,
    H,
    G,
    frame: view.frame,
    bottom: H,
  };

  if (state.screen === "title") {
    // The middle of the band above the buttons' own, and no higher than the
    // sound button lets it sit. A window about as tall as it is wide has a
    // band too short for that, and the title went off the top of the stage.
    const top = Math.max(24, Math.min(52, Math.floor((G - 104) / 2)));
    laid.title = {
      ...words(labels.title, big, 4, middle, top),
      shadow: true,
    };
    laid.tagline = words(labels.tagline, small, 1, middle, top + 38);
    const y0 = G + Math.min(22, H - G - 89);
    laid.play = panel(centered(147), y0, 147, 22);
    laid.get = panel(centered(147), y0 + 26, 147, 22);
    laid.free = words(WORDS.free, small, 1, middle, y0 + 55);
    laid.see = panel(centered(103), y0 + 70, 103, 15);
    return laid;
  }

  if (state.screen === "ending") {
    laid.heading = WORDS.down.map((line, index) => ({
      ...words(line, big, 3, middle, 42 + index * 26),
      shadow: true,
    }));
    const y = Math.min(G + 4, H - 104);
    const x = x0 + 14;
    const w = W - 28;
    const { ending } = state;
    laid.summary = {
      ...panel(x, y, w, 38),
      broken: {
        label: words(labels.tablesBroken, small, 1, x + 8, y + 7, "left"),
        value: words(
          `${ending.broken} OF ${ending.of}`,
          small,
          1,
          x + w - 8,
          y + 7,
          "right",
        ),
      },
      total: {
        label: words(labels.total, small, 1, x + 8, y + 21, "left"),
        value: words(ending.total, big, 1, x + w - 8, y + 20, "right"),
      },
    };
    laid.endGet = panel(centered(147), y + 43, 147, 22);
    laid.endAgain = panel(centered(147), y + 69, 147, 22);
    laid.endSee = words(WORDS.more, small, 1, middle, y + 97);
    return laid;
  }

  // A throw: ready, flying, or its card.
  laid.strip = strip(state.scene, small, x0 + 8, x0 + W);
  // The formula leaves room for the two lines above the lot; on a stage
  // shorter than any phone the strip still gets its two rows.
  laid.announce = announcer(
    state.prompt ? WORDS.prompt : state.line,
    big,
    middle,
    Math.max(38, Math.min(62, G - 130)),
    W - 16,
  );
  if (state.screen !== "card") {
    laid.arrow = panel(x0 + W - 42, G - 20, 34, 15);
    laid.arrow.pointer = panel(
      laid.arrow.x + laid.arrow.w - POINTER.gap - POINTER.w,
      laid.arrow.y + ((laid.arrow.h - POINTER.h) >> 1),
      POINTER.w,
      POINTER.h,
    );
    return laid;
  }
  Object.assign(
    laid,
    scoreCard(state, fonts, labels, x0 + 14, Math.min(G + 12, H - 100), W - 28),
  );
  return laid;
}

function sideways(view, state, fonts, labels) {
  const { big, small } = fonts;
  const { ox, oy, width } = view;
  const middle = ox + 160;
  const centered = (wide) => ox + Math.round((320 - wide) / 2);
  const laid = {
    upright: false,
    css: view.css,
    W: width,
    H: view.height,
    G: view.groundY,
    frame: view.frame,
    // The play area's bottom edge, in canvas rows.
    bottom: Math.min(view.height, oy + 180),
  };
  // On a stage only as wide as the play area, a big centered heading on the
  // top rows would run under the sound button: it then takes the room to the
  // button's left instead of the middle.
  const clear = (box) => {
    const room = width - 52 - 2;
    const right = box.x + box.w + (box.shadow ? 2 : 0);
    return right <= room || box.y > 21
      ? box
      : { ...box, x: box.x - (right - room) };
  };

  if (state.screen === "title") {
    laid.title = clear({
      ...words(labels.title, big, 4, middle, oy + 14),
      shadow: true,
    });
    laid.tagline = words(labels.tagline, small, 1, middle, oy + 52);
    laid.play = panel(centered(118), oy + 74, 118, 22);
    laid.get = panel(centered(118), oy + 100, 118, 22);
    laid.see = panel(centered(103), oy + 127, 103, 15);
    return laid;
  }

  if (state.screen === "ending") {
    laid.heading = [
      clear({
        ...words(WORDS.downWide, big, 3, middle, oy + 14),
        shadow: true,
      }),
    ];
    const { ending } = state;
    const x = ox + 8;
    laid.summary = {
      ...panel(x, oy + 42, 167, 38),
      broken: {
        label: words(labels.tablesBroken, small, 1, x + 8, oy + 49, "left"),
        value: words(
          `${ending.broken} OF ${ending.of}`,
          small,
          1,
          x + 159,
          oy + 49,
          "right",
        ),
      },
      total: {
        label: words(labels.total, small, 1, x + 8, oy + 63, "left"),
        value: words(ending.total, big, 1, x + 159, oy + 62, "right"),
      },
    };
    laid.endGet = panel(centered(118), oy + 86, 118, 22);
    laid.endAgain = panel(centered(118), oy + 112, 118, 22);
    laid.endSee = words(WORDS.more, small, 1, middle, oy + 139);
    return laid;
  }

  laid.strip = strip(state.scene, small, 8, width);
  laid.announce = announcer(
    state.prompt ? WORDS.prompt : state.line,
    big,
    middle,
    oy + 38,
    316,
  );
  if (state.screen === "card")
    Object.assign(laid, scoreCard(state, fonts, labels, ox + 8, oy + 58, 167));
  return laid;
}

/** Where everything sits on the screen `state.screen`. */
export function layout(view, state = {}) {
  const { fonts, labels } = state.data;
  const laid = view.upright
    ? upright(view, state, fonts, labels)
    : sideways(view, state, fonts, labels);
  // The HUD lives in the stage's own corners; the title and the ending show
  // only the sound button.
  const left = view.upright ? view.ox : 0;
  laid.sound = panel(left + view[view.upright ? "w" : "width"] - 52, 8, 44, 13);
  laid.hud =
    state.screen === "title" || state.screen === "ending"
      ? null
      : { ...panel(left + 8, 8, 62, 13), text: WORDS.throw(state.number, 3) };
  return laid;
}

/** True while the table, whose near edge is at `tableLeft` in the lot, is past
 * the right edge of what the stage shows. */
export function tableOffScreen(view, camera, tableLeft) {
  return tableLeft - camera > view.frame.x + view.frame.width;
}

const SPOKEN = {
  play: "Play 3 throws",
  buy: "Get the game, $1.99",
  more: "See the full game",
  again: "Play again",
};

/**
 * The real controls over the drawn ones: { x, y, w, h, drawn, label, action },
 * `drawn` being the box each is laid over. An
 * action is "play", "buy" (the store), "more" (the rest of the page), "next",
 * "again" or "sound". Upright, each is at least 44 CSS pixels tall (30 for
 * the link to the rest of the page), grown about its drawing and kept apart.
 * Sideways, each takes its drawing plus half the gap to its neighbours, and
 * the first and the last take the free room to the stage's edges, up to as
 * much again as they are tall.
 */
export function controls(state) {
  const laid = state.layout;
  const out = [];
  const put = (box, action, least = 44, label = SPOKEN[action]) => {
    if (!box) return;
    let { y, h } = box;
    if (laid.upright) {
      const need = Math.ceil(least / laid.css - 1e-9);
      if (need > h) {
        y -= Math.floor((need - h) / 2);
        h = need;
      }
    }
    out.push({ x: box.x, y, w: box.w, h, drawn: box, label, action });
  };
  if (state.screen === "title") {
    put(laid.play, "play");
    put(laid.get, "buy");
    put(laid.see, "more", 30);
  } else if (state.screen === "card") {
    if (laid.next)
      put(
        laid.next,
        "next",
        44,
        state.card?.button === "FINISH" ? "Finish" : "Next throw",
      );
  } else if (state.screen === "ending") {
    put(laid.endGet, "buy");
    put(laid.endAgain, "again");
    put(laid.endSee, "more", 30);
  }
  put(
    laid.sound,
    "sound",
    44,
    state.sound ? "Turn sound off" : "Turn sound on",
  );
  return keepApart(out, laid);
}

/** Settles grown controls so none overlaps and all stay on the stage. */
function keepApart(list, laid) {
  const sorted = [...list].sort((a, b) => a.y - b.y);
  if (!laid.upright) {
    for (let index = 1; index < sorted.length; index += 1) {
      const above = sorted[index - 1];
      const gap = sorted[index].y - (above.y + above.h);
      if (gap <= 0) continue;
      const up = Math.floor(gap / 2);
      above.h += up;
      sorted[index].y -= gap - up;
      sorted[index].h += gap - up;
    }
    const first = sorted[0];
    const up = Math.min(first.drawn.h, first.y);
    first.y -= up;
    first.h += up;
    const last = sorted.at(-1);
    last.h += Math.min(last.drawn.h, laid.bottom - (last.y + last.h));
    return sorted;
  }
  // Upright, from the bottom up. A control that was not grown stays on its
  // drawing. A grown one takes its height about its drawing where the room
  // allows; where it does not, it takes all the room between its neighbours.
  for (let index = sorted.length - 1; index >= 0; index -= 1) {
    const control = sorted[index];
    if (control.h === control.drawn.h) continue;
    const { drawn } = control;
    const above = sorted[index - 1];
    const ceiling = above
      ? above.h === above.drawn.h
        ? above.y + above.h
        : above.drawn.y
      : 0;
    const floor = index < sorted.length - 1 ? sorted[index + 1].y : laid.H;
    const room = floor - ceiling;
    if (room < control.h) {
      control.h = room;
      control.y = ceiling;
      continue;
    }
    // It may sit lower than centered to fit under what is below it, and no
    // lower than still covers the bottom of its drawing.
    const lowest = Math.min(drawn.y, floor - control.h);
    const highest = Math.max(ceiling, drawn.y + drawn.h - control.h);
    control.y = Math.max(highest, Math.min(control.y, lowest));
  }
  return sorted;
}

/**
 * Paints the screen over the lot already in `pixels`. Outside the lot's
 * window it lays flat ink, so a very wide stage shows the art centered.
 */
export function drawScreen(pixels, state) {
  const laid = state.layout;
  const { data } = state;
  const { big, small } = data.fonts;
  const { labels } = data;
  const paint = Object.fromEntries(
    Object.entries(data.colors).map(([name, hex]) => [name, color(hex)]),
  );
  // Flat ink outside the lot's window, on a stage wider than the art.
  const { frame } = laid;
  pixels.rect(0, 0, frame.x, pixels.height, paint.ink);
  pixels.rect(frame.x + frame.width, 0, pixels.width, pixels.height, paint.ink);

  const panelWith = (box, fill, edge) => {
    if (!box) return;
    pixels.rect(box.x, box.y, box.w, box.h, edge);
    pixels.rect(box.x + 1, box.y + 1, box.w - 2, box.h - 2, fill);
  };
  /** A word box's letters: the box includes the outline, the letters don't. */
  const say = (box, fill, { outline = 0, shadow = 0 } = {}) => {
    if (!box?.text) return;
    pixels.text(box.text, box.x + 1, box.y + 1, fill, {
      font: box.font,
      scale: box.scale,
      outline,
      shadow,
    });
  };
  /** Words centered in a panel, their top `top` rows down. */
  const labelIn = (box, text, font, top, fill) =>
    say(words(text, font, 1, box.x + box.w / 2, box.y + top), fill);
  const dark = [paint.panel, paint.panelEdge];
  const light = [paint.panelLight, paint.panelEdge];
  const primary = [paint.royal, paint.royalLight];
  const outlined = { outline: paint.ink };

  // The HUD.
  panelWith(laid.hud, ...dark);
  if (laid.hud)
    say(
      words(laid.hud.text, small, 1, laid.hud.x + 5, laid.hud.y + 4, "left"),
      paint.white,
    );
  panelWith(laid.sound, ...light);
  labelIn(
    laid.sound,
    state.sound ? labels.soundOn : labels.soundOff,
    small,
    4,
    paint.white,
  );
  panelWith(laid.strip, ...dark);
  if (laid.strip)
    say(
      words(
        laid.strip.text,
        small,
        1,
        laid.strip.x + 5,
        laid.strip.y + 3,
        "left",
      ),
      paint.gold,
    );

  for (const line of laid.announce?.lines ?? [])
    say(line, paint.white, { outline: paint.royalDark });

  say(laid.title, paint.white, { outline: paint.royalDark, shadow: paint.red });
  say(laid.tagline, paint.white, outlined);
  say(laid.free, paint.white, outlined);
  say(laid.endSee, paint.white, outlined);
  for (const line of laid.heading ?? [])
    say(line, paint.white, { outline: paint.royalDark, shadow: paint.red });

  for (const [name, style, text] of [
    ["play", primary, WORDS.play],
    ["get", light, WORDS.buy],
  ]) {
    const box = laid[name];
    panelWith(box, ...style);
    if (box) labelIn(box, text, big, 7, paint.white);
  }
  panelWith(laid.see, ...light);
  if (laid.see) labelIn(laid.see, WORDS.more, small, 5, paint.white);

  if (laid.arrow && state.arrow !== false) {
    const { pointer } = laid.arrow;
    panelWith(laid.arrow, paint.red, paint.white);
    say(
      words(
        WORDS.arrow,
        small,
        1,
        pointer.x - POINTER.gap,
        laid.arrow.y + 5,
        "right",
      ),
      paint.white,
    );
    // Each row of the pointer is a run from its flat side, longest in the middle.
    for (let row = 0; row < pointer.h; row += 1)
      pixels.rect(
        pointer.x,
        pointer.y + row,
        pointer.w - Math.abs(row - (pointer.h >> 1)),
        1,
        paint.white,
      );
  }

  const card = laid.headline ? laid : null;
  if (card) {
    panelWith(card, ...dark);
    say(card.headline, paint.gold);
    const rows = [...card.rows, card.conditions, card.score];
    for (const row of rows) {
      say(row.label, paint.white);
      say(row.value, paint.gold);
    }
    panelWith(card.next, ...primary);
    labelIn(card.next, state.card.button, big, 7, paint.white);
  }

  const summary = laid.summary;
  if (summary) {
    panelWith(summary, ...dark);
    for (const row of [summary.broken, summary.total]) {
      say(row.label, paint.white);
      say(row.value, paint.gold);
    }
    panelWith(laid.endGet, ...primary);
    labelIn(laid.endGet, WORDS.buy, big, 7, paint.white);
    panelWith(laid.endAgain, ...light);
    labelIn(laid.endAgain, "PLAY AGAIN", big, 7, paint.white);
  }
}

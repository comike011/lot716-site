// What a visitor is given, read the way their browser gets it: the page's
// words, the addresses it names, its weight before the first throw, and the
// files the Pages workflow puts online.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  cpSync,
  existsSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import { start } from "../js/main.js";

import { fakePage } from "./fake-page.js";

const root = fileURLToPath(new URL("../", import.meta.url));
const text = (name) => readFileSync(path.join(root, name)).toString("utf8");

/** Every file under `folder`, by its path from the root. */
function filesUnder(folder) {
  const entries = readdirSync(path.join(root, folder), {
    withFileTypes: true,
  });
  return entries.flatMap((entry) =>
    entry.isDirectory()
      ? filesUnder(`${folder}/${entry.name}`)
      : [`${folder}/${entry.name}`],
  );
}
const scripts = () => filesUnder("js").filter((name) => name.endsWith(".js"));

// The game's own list, from its StringCheckTests.swift, and the name of the
// older console: this is 8-bit, never that.
const banned = [
  // The league, the fan base, the city, the stadium.
  "nfl",
  "afc",
  "nfc",
  "super bowl",
  "bills",
  "bills mafia",
  "mafia",
  "buffalo",
  "highmark",
  "orchard park",
  // Every team.
  "dolphins",
  "patriots",
  "jets",
  "ravens",
  "bengals",
  "browns",
  "steelers",
  "texans",
  "colts",
  "jaguars",
  "titans",
  "broncos",
  "chiefs",
  "raiders",
  "chargers",
  "cowboys",
  "giants",
  "eagles",
  "commanders",
  "bears",
  "lions",
  "packers",
  "vikings",
  "falcons",
  "panthers",
  "saints",
  "buccaneers",
  "cardinals",
  "rams",
  "49ers",
  "seahawks",
  // Alcohol.
  "beer",
  "beers",
  "alcohol",
  "booze",
  "whiskey",
  "vodka",
  "liquor",
  "keg",
  "kegs",
  "wine",
  "tequila",
  "rum",
  "drunk",
  "brewski",
  "lager",
  "cocktail",
  "shots",
  // And the console.
  "nes",
];

test("nothing a visitor can read names a team, a league or a drink", () => {
  for (const name of [
    "index.html",
    "style.css",
    "assets/game.json",
    ...scripts(),
  ]) {
    const words = text(name).toLowerCase();
    for (const word of banned) {
      const found = new RegExp(`\\b${word}\\b`).exec(words);
      assert.equal(found, null, `"${word}" in ${name}`);
    }
  }
});

test("the store's address is written once, on the buy link", () => {
  const found = [];
  for (const name of [
    "index.html",
    "style.css",
    "demo.json",
    "assets/game.json",
    "assets/sprites.json",
    "README.md",
    ...scripts(),
  ])
    for (const [address] of text(name).matchAll(
      /https:\/\/apps\.apple\.com\/[^"'\s<>)]+/g,
    ))
      found.push([name, address]);
  assert.equal(
    found.length,
    1,
    `the store is named in ${found.map(([name]) => name).join(", ")}`,
  );
  const [name, address] = found[0];
  assert.equal(name, "index.html", "the page is where it is written");
  const buy = fakePage().document.querySelector(".buy");
  assert.equal(buy.tagName, "A");
  assert.equal(buy.getAttribute("href"), address);
});

test("the scripts and the stylesheet name no address", () => {
  for (const name of ["style.css", ...scripts()])
    assert.ok(!/http/.test(text(name)), `${name} names an address`);
});

/**
 * Every element of the page that names a file or a place, and what it names:
 * links, pictures, scripts, and the link preview's own picture and address.
 */
function named(document) {
  const found = [];
  const visit = (node) => {
    for (const element of node.children) {
      const { attributes } = element;
      const where =
        attributes.href ??
        attributes.src ??
        (/^og:(url|image)$/.test(attributes.property ?? "")
          ? attributes.content
          : null);
      if (where) found.push([element, where]);
      visit(element);
    }
  };
  visit(document);
  return found;
}

test("every path the page names is relative, so the site runs from any folder", () => {
  const { document } = fakePage();
  for (const [element, where] of named(document)) {
    if (where.startsWith("#")) continue;
    const share = /^og:(url|image)$/.test(element.attributes.property ?? "");
    const site = share || element.attributes.rel === "canonical";
    const own = where.startsWith("https://lot716.app/");
    if (site)
      assert.ok(own, `${element.tagName} names ${where}: only lot716.app`);
    if (own)
      assert.ok(
        site,
        `${element.tagName} names the domain: only a link preview or a search engine reads it`,
      );
    else if (!site && /^[a-z]+:/i.test(where)) continue;
    // The domain's root is this folder.
    const file = own ? `.${where.slice("https://lot716.app".length)}` : where;
    assert.ok(file.startsWith("./"), `${element.tagName} names ${where}`);
    assert.ok(existsSync(path.join(root, file)), `nothing is at ${where}`);
  }
});

test("search engines are let in", () => {
  for (const { attributes } of fakePage().document.querySelectorAll("meta"))
    assert.ok(
      !/noindex/i.test(attributes.content ?? ""),
      `the page tells search engines to stay away`,
    );
});

/** The scripts a script pulls in, itself included. */
function modules(name, seen = new Set()) {
  if (seen.has(name)) return seen;
  seen.add(name);
  const folder = path.posix.dirname(name);
  for (const [, next] of text(name).matchAll(
    /(?:import|export)\s+(?:[^;]*?\s+from\s+)?["'](\.{1,2}\/[^"']+)["']/g,
  ))
    modules(path.posix.normalize(path.posix.join(folder, next)), seen);
  return seen;
}

/** The blocks of shell in the workflow, each as it is written. */
function shellBlocks() {
  const lines = text(".github/workflows/pages.yml").split("\n");
  const blocks = [];
  for (let i = 0; i < lines.length; i += 1) {
    if (!/^\s*run: \|\s*$/.test(lines[i])) continue;
    // A block runs until a line is indented less than its first one.
    while (lines[i] !== undefined && !lines[i].trim()) i += 1;
    const indent = lines[i].match(/^\s*/)[0].length;
    const block = [];
    while (
      lines[i] !== undefined &&
      (!lines[i].trim() || lines[i].match(/^\s*/)[0].length >= indent)
    )
      block.push(lines[i++]);
    blocks.push(block.join("\n"));
  }
  return blocks;
}

/** The page, opened on the stand-in browser. */
async function opened() {
  const page = fakePage();
  await start({ document: page.document, window: page.window });
  return page;
}

/**
 * Everything loaded before a throw can be played: the page, its stylesheet
 * and its scripts with the modules they pull in, and what the page itself
 * asks for first.
 */
function beforePlay(page) {
  const loaded = new Set(["index.html"]);
  for (const [element, where] of named(page.document))
    if (
      /^(stylesheet|preload)$/.test(element.attributes.rel ?? "") ||
      element.tagName === "SCRIPT"
    ) {
      const name = where.slice(2);
      loaded.add(name);
      if (name.endsWith(".js"))
        for (const module of modules(name)) loaded.add(module);
    }
  for (const where of page.asked) loaded.add(where.slice(2));
  return [...loaded].sort();
}

test("everything loaded before play is at most 300 KB, zipped", async () => {
  const sizes = beforePlay(await opened()).map((name) => [
    name,
    gzipSync(readFileSync(path.join(root, name))).length,
  ]);
  const total = sizes.reduce((sum, [, size]) => sum + size, 0);
  assert.ok(
    total <= 300_000,
    `${(total / 1000).toFixed(1)} KB zipped: ${sizes.map(([name, size]) => `${name} ${(size / 1000).toFixed(1)}`).join(", ")}`,
  );
});

test("the Pages workflow puts online everything the page loads", async () => {
  const page = await opened();
  const needed = new Set(beforePlay(page));
  // The pictures and the icons the page names, and the sounds the first press asks for.
  for (const [, where] of named(page.document))
    if (where.startsWith("./")) needed.add(where.slice(2));
  const play = page.document
    .getElementById("controls")
    .children.find((element) => element.textContent === "Play 3 throws");
  play.click();
  await page.settle();
  for (const where of page.asked) needed.add(where.slice(2));

  // The repo as Actions checks it out: no scratch, no git folder.
  const room = mkdtempSync(path.join(tmpdir(), "lot716-site-"));
  try {
    const leftOut = [".git", ".claude", ".superpowers", "build", "_site"];
    for (const entry of readdirSync(root, { withFileTypes: true }))
      if (!leftOut.includes(entry.name))
        cpSync(path.join(root, entry.name), path.join(room, entry.name), {
          recursive: true,
        });
    // The step that stages the files, run as it is written.
    const staged = shellBlocks().find((block) => block.includes("_site"));
    assert.ok(staged, "the workflow stages nothing");
    execFileSync("sh", ["-c", staged], { cwd: room });
    for (const name of needed)
      assert.ok(
        existsSync(path.join(room, "_site", name)),
        `${name} is not published`,
      );
  } finally {
    rmSync(room, { recursive: true, force: true });
  }
});

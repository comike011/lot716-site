# lot716-site

The website for Lot 716, an 8-bit table-smashing game for iPhone: the lot in 8-bit
art, three playable throws, and the page below that says what the full game adds.
It is a static site with no build step, analytics, cookies, or outside requests. It
will live at lot716.app; until then GitHub Pages serves it.

## Preview

```sh
python3 -m http.server 8000
```

Open `http://localhost:8000`. On a phone, use the Mac's `.local` address on the same Wi-Fi and hold the phone upright.

## Verify

```sh
npm test
npx --yes prettier@3 --check . && npx --yes html-validate@9 "*.html"
node tools/lab.js
node tools/shot.js
```

`npm test` also checks what the site publishes: that nothing names a team or a drink,
that the store's address is written once, and that everything loaded before the first
throw is under 300 KB zipped.

The lab throws 3,900 seeded throws and exits non-zero if a published mark fails. It
prints each scene's break rate beside the app's.

`tools/shot.js` writes every screen at five sizes, upright and sideways, into
`build/shots/`; open them to compare with the approved mockups.

## Pages

`.github/workflows/pages.yml` runs the tests and the linters on every pull request,
and on a push to `main` publishes an allowlist of files. Anything the page loads has
to be on that list.

## Exported game data

Art, tuning numbers, fonts and sounds come from the `lot716` checkout and are never
edited by hand here. To regenerate them from a clean game checkout:

```sh
tools/export/export.sh ~/Sites/app-factory/lot716
```

The exporter refuses uncommitted changes under the game's `Lot716/` directory. It
writes `assets/sprites.png` and `sprites.json` (the atlas), `assets/game.json` (colors,
fonts, words, tuning and scenes) and ten `assets/sfx_*.wav`. Web-only physics,
viewport, camera and clock settings live in `demo.json`.

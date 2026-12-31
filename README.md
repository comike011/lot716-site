# lot716-site

The website for [Lot 716](https://apps.apple.com/us/app/lot-716-table-smash/id6819063714), an 8-bit table-smashing game for iPhone. It will live at lot716.app.

This branch contains the playable ragdoll prototype. It is a static site with no build step, analytics, cookies, or outside requests.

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
```

The lab runs 3,000 seeded throws and exits non-zero if a published ladder mark fails. Pickup and bus rows are informational.

## Exported game data

Art and tuning come from the `lot716` checkout and must not be edited by hand here. To regenerate them from a clean game checkout:

```sh
tools/export/export.sh ~/Sites/app-factory/lot716
```

The exporter refuses uncommitted changes under the game's `Lot716/` directory. Web-only physics, viewport, camera, and clock settings live in `demo.json`.

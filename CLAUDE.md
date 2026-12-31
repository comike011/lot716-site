# lot716-site

@.claude/fragments/workflow-transitions.md
@.claude/fragments/worktree-requirements.md
@.claude/fragments/app-repo-contract.md

## App

<!-- Every field is required. The /af-* commands stop if one is missing. -->

- **Stack:** Static website for lot716.app: the marketing page for the iPhone game Lot 716, with three playable throws. Hand-written HTML, CSS and JavaScript modules on one canvas, with Planck.js (vendored) for physics; no framework, no build step.
- **Build:** `none` (the repo root is served as-is)
- **Test:** `npm test`
- **Lint:** `npx --yes prettier@3 --check . && npx --yes html-validate@9 "*.html"`
- **Setup:** `none` (preview locally with `python3 -m http.server 8000`)
- **Bundle id:** n/a (website; domain `lot716.app`)
- **GitHub:** `comike011/lot716-site`

## Conventions

- The approved design is `docs/superpowers/specs/2026-12-31-web-demo-design.md` in the game's repo (`lot716`). Changing its direction needs Mike's sign-off.
- Art, tuning numbers and sounds are exported from the game's repo and never edited by hand here.
- The 8-bit rule: whole-number scaling, hard edges, the game's palette and pixel fonts, no gradients, blur or transparency.
- Copy rules: no team, league, player, city, stadium or brand names; no alcohol; cartoon only, no blood or injury. Say 8-bit, not NES.
- No trackers, cookies or outside requests.
- Test on a real phone, held upright, before shipping a change to the game.

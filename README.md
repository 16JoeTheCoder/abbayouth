# abbayouthpluit.com

## Layout since 29 December 2026

The site runs as a plug-in inside Sektor (see `SEKTOR.md`). AbbaYouth's own code is in `apps/sektor/src/host/` (the Worker in `abbayouth/src`, static files in `public`, migrations in `abbayouth/migrations`). Paths further down this file that start with `src/`, `public/` or `migrations/` now live there.

- Test: `corepack pnpm run test:site`
- Build: `corepack pnpm -r build`
- Deploy, from `apps/sektor`: `npx wrangler deploy`
- The code before the move is tagged `pre-sektor`.


AbbaYouth XYZ site: Dwell in the Light event registration, the shop, the XYZ Scanner App, and the studio.

- `docs/build-prompt.md`: the prompt for the build session (paste it into Claude Code from this folder)
- `docs/ditl-build-handoff.md`: event spec
- `docs/shopcontext.md`: shop spec
- `design/`: exported design boards (`.dc.html`) and `tokens.json`
- `fonts/`: licensed font files (this repo is private)
- `decision.md`, `log.md`: kept current during the build

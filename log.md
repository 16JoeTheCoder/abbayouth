# Log

- 2026-11-17: Repo set up with specs (docs/), build prompt, and empty design/ and fonts/ folders. Next: add the design boards and fonts, then run docs/build-prompt.md in Claude Code.
- 2026-11-17: Added `media-library/` (32 original JPEGs plus `manifest.json` with default_slot mappings) and self-hosted Archivo Expanded woff2 in `fonts/`. No setup.md exists, so for the build: seed `media-library/` into R2 via the studio resize pipeline, never serve it as static assets, render the text "DITL" in Bootzy until the logo is supplied, and resolve the missing close1.jpg (two-friends slot).

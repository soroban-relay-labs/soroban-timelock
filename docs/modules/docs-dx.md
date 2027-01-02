# Module 5: Docs & DX (`module:docs-dx`)

Files: `docs/`, `scripts/`, `.github/`, `.devcontainer/`.
Checks: `npm run lint`, `npm run docs:check`, `npm run docs:build`, `npm run contract:format`.

## Static Docs Site & GitHub Pages

`scripts/build-docs-site.mjs` renders every Markdown page under `docs/` into a self-contained static site under `site/` (zero external dependencies or CDN assets) with sidebar navigation to all module pages. `.github/workflows/docs.yml` verifies `npm run docs:build` on pull requests and deploys `site/` to GitHub Pages on pushes to `main`.

## Tagged Releases

`.github/workflows/release.yml` runs on `v*.*.*` tags, runs CI checks, builds `soroban_timelock.wasm`, packs and smoke-tests the npm tarball (`.tgz`), writes `SHA256SUMS.txt`, and creates a draft GitHub Release with all three artifacts attached.

`npm run docs:check` also runs `scripts/check-error-docs.mjs`, which compares the Error table in [timelock-contract.md](timelock-contract.md#errors) with `pub enum Error` in `contracts/timelock/src/lib.rs`. A PR that adds or renames an error variant must update the table.

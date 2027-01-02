# Changelog

All notable changes to `soroban-timelock` are documented in this file.
Format: [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) · Versioning: [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added
- Static docs site builder (`scripts/build-docs-site.mjs`, `npm run docs:build`) rendering `docs/` Markdown pages to `site/` with sidebar navigation to every module page, plus GitHub Pages deployment on `main` in `.github/workflows/docs.yml`.
- Composite GitHub Action (`action.yml`) that verifies a compiled WASM file against an expected SHA-256 using `soroban-timelock verify`, with `sha256` / `verified` outputs, documented in the README and validated in CI.
- Initial `TimelockContract` (`init`, `propose`, `approve`, `cancel`, `execute`, `get_proposal`, `get_config`) with Rust unit tests.
- Contract unit tests for `NotOwner` on `propose`, `approve`, and `cancel`: a rejected call uses no proposal id, adds no approval, leaves the proposal pending, and is refused before the proposal lookup.
- TypeScript SDK (`validateOwners`, `computeApprovalQuorum`, `checkDelayWindow`, `computeWasmHash`, `verifyWasmHash`, `buildTimelockProposalArgs`) and verification CLI.
- SDK tests for `buildTimelockProposalArgs` without `wasmHashHex` (the fifth argument is `scvVoid`, decoding to `null`), plus hash normalization, rejection of malformed hashes, and a computed hash round trip.
- Five-module structure, `docs/`, governance templates, CI, docs check, security/CodeQL, Dependabot, malware guard, and auto-labeler workflows.
- Tagged release workflow (`.github/workflows/release.yml`) building `soroban_timelock.wasm`, verified npm tarball, `SHA256SUMS.txt`, and a draft GitHub Release on `v*.*.*` tags.
- Error codes #1 to #10 documented in `docs/modules/timelock-contract.md`, with the methods that return each. `npm run docs:check` fails if the table drifts from `contracts/timelock/src/lib.rs`.

## [0.1.0] - 2026-12-26

### Added
- Initial public release scaffold.

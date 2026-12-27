# Module 4: Verification CLI (`module:cli`)

Files: `src/cli/index.ts`.
Commands: `hash`, `verify`, `check-quorum`, `check-delay`.

`hash <wasmFile>` prints the SHA-256 digest as hex. Add `--json` to get `{ file, sha256, bytes }` instead, where `bytes` is the file size.

# Threat Model

This covers the main multisig and timelock risks for `TimelockContract` (`contracts/timelock/src/lib.rs`) and its CLI, as of `v0.1.0`. The contract is unaudited. Report vulnerabilities privately, as described in [SECURITY.md](../SECURITY.md).

## What the contract does

The contract records proposals, approvals, and the time each proposal becomes executable. `execute` checks these and marks the proposal `Executed`. It does **not** call the target contract or upgrade any WASM ([#11](https://github.com/soroban-relay-labs/soroban-timelock/issues/11), [#14](https://github.com/soroban-relay-labs/soroban-timelock/issues/14)). Whatever performs the real action must check the proposal first.

## Assumptions

- Fewer than `threshold` owner keys are compromised at any time.
- Owners review the target, function, `eta`, and WASM hash before approving.
- Someone watches for new proposals during the delay.

## Status key

- **Mitigated**: enforced by the contract.
- **Partial**: reduced, but relies on configuration or people.
- **Open**: not handled yet.

## Key compromise

| Threat | Mitigation | Status |
|---|---|---|
| An attacker with fewer than `threshold` keys tries to pass a proposal | `execute` requires `threshold` approvals, and `approve` rejects a second approval from the same owner | Mitigated |
| An attacker holds `threshold` or more keys | The delay gives other owners time to notice, and any single owner can `cancel` a pending proposal | Partial: depends on monitoring and a long enough `min_delay` |
| One compromised owner cancels every proposal | None on-chain, since `cancel` needs only one owner | Open |
| A compromised or lost key cannot be replaced | None on-chain, since owners are fixed at `init`. Choose a `threshold` that still works if a key is lost | Open ([#12](https://github.com/soroban-relay-labs/soroban-timelock/issues/12)) |
| Duplicate owners make `threshold` unreachable | `validateOwners` in the TypeScript SDK rejects duplicates, but the contract does not | Partial ([#8](https://github.com/soroban-relay-labs/soroban-timelock/issues/8)) |

## Premature execution

| Threat | Mitigation | Status |
|---|---|---|
| A proposal is queued with too short a delay | `propose` rejects an `eta` earlier than the current ledger time plus `min_delay` | Mitigated |
| A proposal is executed before its `eta` or without quorum | `execute` returns `DelayNotElapsed` or `QuorumNotMet` | Mitigated |
| The timelock is deployed with little or no delay | `init` caps `min_delay` at 30 days but accepts `0`. Check `get_config` after deploying | Partial |
| An old approved proposal is executed long after it was reviewed | Owners can `cancel` proposals that are no longer wanted. Pending proposals do not expire | Partial ([#10](https://github.com/soroban-relay-labs/soroban-timelock/issues/10)) |
| The real action runs without waiting for the timelock | The target or operator must confirm the proposal is `Executed` before acting | Open ([#11](https://github.com/soroban-relay-labs/soroban-timelock/issues/11)) |

## WASM swap

| Threat | Mitigation | Status |
|---|---|---|
| The deployed WASM differs from the one owners approved | The proposal stores `wasm_hash`, and `soroban-timelock verify <wasmFile> <hash>` compares a file with it. The contract does not enforce the match | Partial ([#14](https://github.com/soroban-relay-labs/soroban-timelock/issues/14)) |
| An upgrade proposal leaves out the hash | `wasm_hash` is optional, so owners should not approve an upgrade without one | Partial |
| The hash is changed after owners approve | No contract method edits a proposal's `wasm_hash`, so a change needs a new proposal and new approvals | Mitigated |
| The approved WASM was built from tampered source | Each owner should build from the reviewed commit and compare hashes before approving. There is no reproducible build guide yet | Partial ([#71](https://github.com/soroban-relay-labs/soroban-timelock/issues/71)) |

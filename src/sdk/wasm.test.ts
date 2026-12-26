import assert from "node:assert/strict";
import test from "node:test";
import { Keypair } from "@stellar/stellar-sdk";
import { buildTimelockProposalArgs, computeWasmHash, isValidWasmBinary, verifyWasmHash } from "./wasm.js";

test("computeWasmHash and verifyWasmHash match SHA-256 digests", () => {
  const sample = new Uint8Array([0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00]);
  const hash = computeWasmHash(sample);
  assert.equal(hash.length, 64);
  assert.equal(verifyWasmHash(sample, hash).match, true);
  assert.equal(verifyWasmHash(sample, "0".repeat(64)).match, false);
});

test("buildTimelockProposalArgs encodes typed ScVal args", () => {
  const proposer = Keypair.random().publicKey();
  const target = "CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC";
  const args = buildTimelockProposalArgs({
    proposer,
    target,
    functionName: "upgrade",
    eta: 3600,
    wasmHashHex: "ab".repeat(32),
  });
  assert.equal(args.length, 5);
  assert.equal(args[3]?.switch().name, "scvU64");
  assert.equal(args[4]?.switch().name, "scvBytes");
});

test("isValidWasmBinary detects \0asm magic header", () => {
  assert.equal(isValidWasmBinary(new Uint8Array([0x00, 0x61, 0x73, 0x6d, 0x01])), true);
  assert.equal(isValidWasmBinary(new Uint8Array([0x74, 0x65, 0x78, 0x74])), false);
});

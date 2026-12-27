import assert from "node:assert/strict";
import test from "node:test";
import { Keypair } from "@stellar/stellar-sdk";
import { checkDelayWindow, computeApprovalQuorum, validateOwners } from "./quorum.js";

test("validateOwners accepts unique valid addresses and threshold", () => {
  const k1 = Keypair.random().publicKey();
  const k2 = Keypair.random().publicKey();
  assert.deepEqual(validateOwners([k1, k2], 2), { valid: true, errors: [] });
});

test("validateOwners rejects duplicates, invalid addresses, and bad threshold", () => {
  const k1 = Keypair.random().publicKey();
  assert.equal(validateOwners([k1, k1], 1).valid, false);
  assert.equal(validateOwners(["BAD_ADDR"], 1).valid, false);
  assert.equal(validateOwners([k1], 2).valid, false);
});

test("computeApprovalQuorum tracks remaining approvals", () => {
  assert.deepEqual(computeApprovalQuorum(1, 3), { met: false, approvals: 1, threshold: 3, remaining: 2 });
  assert.deepEqual(computeApprovalQuorum(3, 3), { met: true, approvals: 3, threshold: 3, remaining: 0 });
});

test("checkDelayWindow validates minDelay and elapsed execution time", () => {
  assert.equal(checkDelayWindow({ createdAt: 100, eta: 200, minDelay: 3600, now: 500 }).validEta, false);
  assert.equal(checkDelayWindow({ createdAt: 100, eta: 4000, minDelay: 3600, now: 1000 }).ready, false);
  assert.equal(checkDelayWindow({ createdAt: 100, eta: 4000, minDelay: 3600, now: 4000 }).ready, true);
});

test("checkDelayWindow rejects negative or non-integer minDelay", () => {
  for (const minDelay of [-1, 1.5, NaN, Infinity]) {
    const status = checkDelayWindow({ createdAt: 100, eta: 4000, minDelay, now: 5000 });
    assert.equal(status.validEta, false);
    assert.equal(status.ready, false);
    assert.match(status.message, /minDelay .* must be a non-negative integer/);
  }
  assert.equal(checkDelayWindow({ createdAt: 100, eta: 100, minDelay: 0, now: 100 }).ready, true);
});

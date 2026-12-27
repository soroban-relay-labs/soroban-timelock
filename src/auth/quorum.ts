import { StrKey } from "@stellar/stellar-sdk";

export interface QuorumStatus {
  met: boolean;
  approvals: number;
  threshold: number;
  remaining: number;
}

export interface DelayStatus {
  ready: boolean;
  validEta: boolean;
  remainingSeconds: number;
  message: string;
}

/**
 * Validates multisig owners and threshold before initializing TimelockContract.
 */
export function validateOwners(owners: string[], threshold: number): { valid: boolean; errors: string[] } {
  const errors: string[] = [];
  if (!Array.isArray(owners) || owners.length === 0) {
    errors.push("At least one owner address is required.");
    return { valid: false, errors };
  }
  const seen = new Set<string>();
  for (const addr of owners) {
    if (!StrKey.isValidEd25519PublicKey(addr) && !StrKey.isValidContract(addr)) {
      errors.push(`Invalid Stellar address: ${addr}`);
    }
    if (seen.has(addr)) {
      errors.push(`Duplicate owner address: ${addr}`);
    }
    seen.add(addr);
  }
  if (!Number.isInteger(threshold) || threshold < 1 || threshold > owners.length) {
    errors.push(`Threshold (${threshold}) must be an integer between 1 and ${owners.length}.`);
  }
  return { valid: errors.length === 0, errors };
}

/**
 * Computes whether a proposal has reached multisig approval quorum.
 */
export function computeApprovalQuorum(approvals: number, threshold: number): QuorumStatus {
  const safeApprovals = Math.max(0, Math.floor(approvals));
  const safeThreshold = Math.max(1, Math.floor(threshold));
  const remaining = Math.max(0, safeThreshold - safeApprovals);
  return {
    met: safeApprovals >= safeThreshold,
    approvals: safeApprovals,
    threshold: safeThreshold,
    remaining,
  };
}

/**
 * Checks whether a proposal's eta respects minDelay and whether the delay window has elapsed.
 */
export function checkDelayWindow(params: {
  createdAt: number;
  eta: number;
  minDelay: number;
  now: number;
}): DelayStatus {
  const { createdAt, eta, minDelay, now } = params;
  if (!Number.isInteger(minDelay) || minDelay < 0) {
    return {
      ready: false,
      validEta: false,
      remainingSeconds: 0,
      message: `minDelay (${minDelay}) must be a non-negative integer.`,
    };
  }
  const validEta = eta >= createdAt + minDelay;
  if (!validEta) {
    return {
      ready: false,
      validEta: false,
      remainingSeconds: Math.max(0, createdAt + minDelay - eta),
      message: `ETA (${eta}) is earlier than createdAt + minDelay (${createdAt + minDelay}).`,
    };
  }
  const remainingSeconds = Math.max(0, eta - now);
  return {
    ready: remainingSeconds === 0,
    validEta: true,
    remainingSeconds,
    message:
      remainingSeconds === 0
        ? "Timelock delay has elapsed; proposal is ready to execute."
        : `${remainingSeconds}s remaining before proposal can execute.`,
  };
}

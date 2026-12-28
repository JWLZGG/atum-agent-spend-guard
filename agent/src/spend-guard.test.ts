import { test } from "node:test";
import assert from "node:assert/strict";
import { checkSpend, recordSpend, type Ledger, type SpendPolicy, type SpendRequest } from "./spend-guard.js";

const policy: SpendPolicy = {
  allowedMerchants: ["http://localhost:4030"],
  sourceAsset: { network: "eip155:84532", asset: "0x036CbD53842c5426634e7929541eC2318f3dCF7e" },
  maxPerPurchase: "100000", // 0.10 USDC
  dailyBudget: "120000", // 0.12 USDC
};
const day = "2026-12-25";

function bill(overrides: Partial<SpendRequest> = {}): SpendRequest {
  return {
    purchaseId: "order_a",
    merchantUrl: "http://localhost:4030/paid/order_a",
    network: "eip155:84532",
    asset: "0x036cbd53842c5426634e7929541ec2318f3dcf7e", // lowercase on purpose: addresses are case-insensitive
    amount: "51500", // 0.0515 USDC: the stub merchant's 0.05 plus 3% markup
    ...overrides,
  };
}

test("1. under every limit: allowed", () => {
  const decision = checkSpend(policy, {}, bill(), day);
  assert.equal(decision.ok, true);
});

test("2. over the per-purchase cap: refused", () => {
  const decision = checkSpend(policy, {}, bill({ amount: "100001" }), day);
  assert.equal(decision.ok, false);
  assert.match(!decision.ok ? decision.reason : "", /per-purchase cap/);
});

test("3. daily budget used up after two purchases: the third is refused", () => {
  let ledger: Ledger = {};
  ledger = recordSpend(ledger, bill({ purchaseId: "order_a" }), day);
  ledger = recordSpend(ledger, bill({ purchaseId: "order_b" }), day); // 103000 spent
  const decision = checkSpend(policy, ledger, bill({ purchaseId: "order_c" }), day);
  assert.equal(decision.ok, false);
  assert.match(!decision.ok ? decision.reason : "", /daily budget/);
});

test("4. re-attempts of the SAME purchase are not counted twice", () => {
  let ledger: Ledger = {};
  // A slow settlement: the same purchase is attempted three times.
  for (let attempt = 0; attempt < 3; attempt++) {
    const decision = checkSpend(policy, ledger, bill({ purchaseId: "order_slow" }), day);
    assert.equal(decision.ok, true, `attempt ${attempt + 1} should pass`);
    ledger = recordSpend(ledger, bill({ purchaseId: "order_slow" }), day);
  }
  assert.deepEqual(ledger[day], { order_slow: "51500" }); // counted once, not three times
  // ...so a second, different purchase still fits in the budget.
  assert.equal(checkSpend(policy, ledger, bill({ purchaseId: "order_next" }), day).ok, true);
});

test("5. a merchant not on the allowlist: refused", () => {
  const decision = checkSpend(policy, {}, bill({ merchantUrl: "https://evil.example/paid/x" }), day);
  assert.equal(decision.ok, false);
  assert.match(!decision.ok ? decision.reason : "", /allowlist/);
});

test("6. a bill in a different token: refused (the budget would mean nothing)", () => {
  const decision = checkSpend(policy, {}, bill({ network: "eip155:42431" }), day);
  assert.equal(decision.ok, false);
});

test("7. yesterday's spending doesn't count against today", () => {
  const ledger = recordSpend({}, bill({ purchaseId: "old", amount: "100000" }), "2026-12-24");
  assert.equal(checkSpend(policy, ledger, bill(), day).ok, true);
});

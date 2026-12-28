/**
 * Test helper: a spend policy that lets Atum's original tests reach the code they test.
 *
 * Those tests start fake merchants on random local ports, which the real spend-policy.json
 * doesn't (and shouldn't) allow. Each test run gets its own throwaway policy and ledger,
 * allowing only that run's merchant, with caps far above anything the tests charge.
 */
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import type { SpendPolicy } from "./spend-guard.js";

export function testPolicyEnv(merchantUrl: string): { SPEND_POLICY: string; SPEND_LEDGER: string } {
  const dir = mkdtempSync(path.join(tmpdir(), "spend-guard-test-"));
  const policy: SpendPolicy = {
    allowedMerchants: [new URL(merchantUrl).origin],
    sourceAsset: { network: "eip155:84532", asset: "0x036CbD53842c5426634e7929541eC2318f3dCF7e" },
    maxPerPurchase: "1000000000000",
    dailyBudget: "1000000000000",
  };
  const SPEND_POLICY = path.join(dir, "spend-policy.json");
  writeFileSync(SPEND_POLICY, JSON.stringify(policy));
  return { SPEND_POLICY, SPEND_LEDGER: path.join(dir, "ledger.json") };
}

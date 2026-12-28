/**
 * Spend guard: the rules an AI agent must pass before it may pay.
 *
 * Checked after the merchant's 402 bill arrives and BEFORE the agent signs anything:
 *   1. Is this merchant on the allowlist?
 *   2. Is the bill in the token we budget in?
 *   3. Is this one purchase under the per-purchase cap?
 *   4. Would it keep today's total under the daily budget?
 *
 * The ledger records spend per purchase ID, not per attempt. A slow settlement makes the
 * agent re-attempt the SAME purchase several times (each with a fresh bill), but Atum
 * resolves every re-attempt onto the one payment. So a re-attempt must not count as new
 * spending, or a single slow purchase could use up the whole daily budget.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";

/** The rules, loaded from spend-policy.json. Amounts are atomic token units (USDC: 1000000 = 1 USDC). */
export interface SpendPolicy {
  allowedMerchants: string[]; // origins, e.g. "http://localhost:4030"
  sourceAsset: { network: string; asset: string }; // the one token the budget is counted in
  maxPerPurchase: string;
  dailyBudget: string;
}

/** What the merchant's bill asks for. */
export interface SpendRequest {
  purchaseId: string;
  merchantUrl: string;
  network: string;
  asset: string;
  amount: string; // the most this payment may take from the agent (the signed spend cap)
}

/** Spend so far: day (YYYY-MM-DD, UTC) -> purchase ID -> amount. */
export type Ledger = Record<string, Record<string, string>>;

export type Decision = { ok: true; spentToday: bigint } | { ok: false; reason: string };

export function today(now: Date = new Date()): string {
  return now.toISOString().slice(0, 10);
}

/** Today's total, leaving out one purchase (the one being re-checked). */
function spentToday(ledger: Ledger, day: string, exceptPurchaseId: string): bigint {
  let total = 0n;
  for (const [id, amount] of Object.entries(ledger[day] ?? {})) {
    if (id !== exceptPurchaseId) total += BigInt(amount);
  }
  return total;
}

/** Decide whether this payment may go ahead. Pure: reads nothing, writes nothing. */
export function checkSpend(policy: SpendPolicy, ledger: Ledger, req: SpendRequest, day: string): Decision {
  const origin = URL.canParse(req.merchantUrl) ? new URL(req.merchantUrl).origin : req.merchantUrl;
  if (!policy.allowedMerchants.includes(origin)) {
    return { ok: false, reason: `merchant ${origin} is not on the allowlist` };
  }

  const sameToken =
    req.network === policy.sourceAsset.network &&
    req.asset.toLowerCase() === policy.sourceAsset.asset.toLowerCase();
  if (!sameToken) {
    return {
      ok: false,
      reason: `bill is in ${req.network}/${req.asset}, but the budget is counted in ` +
        `${policy.sourceAsset.network}/${policy.sourceAsset.asset}`,
    };
  }

  const amount = BigInt(req.amount);
  const cap = BigInt(policy.maxPerPurchase);
  if (amount > cap) {
    return { ok: false, reason: `this purchase asks up to ${amount}, over the per-purchase cap of ${cap}` };
  }

  const spent = spentToday(ledger, day, req.purchaseId);
  const budget = BigInt(policy.dailyBudget);
  if (spent + amount > budget) {
    return {
      ok: false,
      reason: `daily budget reached: ${spent} spent today + ${amount} would exceed ${budget}`,
    };
  }

  return { ok: true, spentToday: spent };
}

/** Record a purchase. Re-recording the same purchase ID replaces it, never adds to it. */
export function recordSpend(ledger: Ledger, req: SpendRequest, day: string): Ledger {
  return { ...ledger, [day]: { ...(ledger[day] ?? {}), [req.purchaseId]: req.amount } };
}

// ---- File storage ---------------------------------------------------------

export function loadPolicy(path = process.env.SPEND_POLICY ?? "spend-policy.json"): SpendPolicy {
  if (!existsSync(path)) throw new Error(`No spend policy at ${path}. The agent will not pay without one.`);
  return JSON.parse(readFileSync(path, "utf8")) as SpendPolicy;
}

export function loadLedger(path = process.env.SPEND_LEDGER ?? ".spend-ledger.json"): Ledger {
  return existsSync(path) ? (JSON.parse(readFileSync(path, "utf8")) as Ledger) : {};
}

export function saveLedger(ledger: Ledger, path = process.env.SPEND_LEDGER ?? ".spend-ledger.json"): void {
  writeFileSync(path, JSON.stringify(ledger, null, 2) + "\n");
}

/** Thrown when the guard refuses. Nothing has been signed or sent when this is thrown. */
export class SpendRefused extends Error {
  constructor(reason: string) {
    super(`Spend guard refused the payment: ${reason}. Nothing was signed or sent.`);
    this.name = "SpendRefused";
  }
}

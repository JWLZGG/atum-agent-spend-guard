/**
 * Send one USDC payment through Atum: Arbitrum Sepolia -> Celo Sepolia.
 *
 * Run:    npm run pay
 * Retry:  REQUEST_ID=<id printed by a previous run> npm run pay
 *
 * Exit codes match Atum's send-payment CLI:
 *   0 completed · 2 still pending · 3 failed/refunded · 4 refund available · 5 finalizing · 1 unknown
 */
import { mkdirSync, writeFileSync } from "node:fs";
import {
  PaymentGatewayClient,
  createSenderSigner,
  signPaymentRequest,
  waitForStatus,
  assetChainId,
  getErrorResponse,
  isGatewayTimeoutError,
} from "@atumlabs/payment-gateway-client";

// ---- Config ---------------------------------------------------------------

const GATEWAY_URL = process.env.GATEWAY_URL ?? "https://payment-gw.production-testnet.atum.xyz";

// CAIP-19 asset IDs: "<chain>/<token standard>:<contract>"
const SOURCE_ASSET = "eip155:421614/erc20:0x75faf114eafb1BDbe2F0316DF893fd58CE46AA4d"; // USDC, Arbitrum Sepolia
const DEST_ASSET = "eip155:11142220/erc20:0x01C5C0122039549AD1493B8220cABEdD739BC44E"; // USDC, Celo Sepolia

// Amounts are atomic units: USDC has 6 decimals, so 10000 = 0.01 USDC.
const AMOUNT = "10000"; // what the receiver gets
const MAX_SOURCE_AMOUNT = "10101"; // the most we'll pay, settler fee included

// How long to keep watching for "completed". Payouts can sit in "finalizing"
// until the destination chain finalizes the block, which can take many minutes.
const WAIT_MS = Number(process.env.WAIT_MS ?? 15 * 60_000);

// ---- Helpers --------------------------------------------------------------

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) {
    console.error(`Missing ${name}. Is it set in .env?`);
    process.exit(1);
  }
  return value;
}

function save(requestId: string, label: string, data: unknown): void {
  mkdirSync("runs", { recursive: true });
  const file = `runs/${requestId}.${label}.json`;
  writeFileSync(file, JSON.stringify(data, null, 2) + "\n");
  console.log(`  saved ${file}`);
}

const EXIT: Record<string, number> = {
  completed: 0,
  pending: 2,
  refunding: 2,
  failed: 3,
  refunded: 3,
  refund_available: 4,
  finalizing: 5,
};

// ---- Main -----------------------------------------------------------------

async function main(): Promise<number> {
  const privateKey = requireEnv("PRIVATE_KEY");
  const sender = requireEnv("SENDER");
  const receiver = requireEnv("RECEIVER");

  // The request ID is the idempotency key: reuse it to retry the SAME payment.
  // The SDK never makes one for you. Print it BEFORE submitting, so a crash
  // mid-submit still leaves you the handle to find the payment again.
  const requestId = process.env.REQUEST_ID ?? `spend-guard-${Date.now()}`;
  console.log(`request_id: ${requestId}`);
  console.log(`  (to retry this same payment: REQUEST_ID=${requestId} npm run pay)\n`);

  const client = new PaymentGatewayClient({ BASE: GATEWAY_URL });

  // 1. Prepare: the gateway fills in escrow, verifier and deadline details.
  console.log("1/4 Preparing payment request...");
  const paymentRequest = await client.preparePaymentRequest({
    depositor: sender,
    requestId,
    fulfillmentAmount: AMOUNT,
    maxSourceAmount: MAX_SOURCE_AMOUNT,
    sourceAsset: SOURCE_ASSET,
    destinationAccount: receiver,
    destinationAsset: DEST_ASSET,
  });

  // 2. Sign locally. pinnedAddress makes the signer refuse a key that
  //    doesn't belong to SENDER. createSenderSigner wants the CAIP-2 chain
  //    ID ("eip155:421614"), not the asset ID, hence assetChainId().
  console.log("2/4 Signing...");
  const signer = createSenderSigner(assetChainId(SOURCE_ASSET), {
    privateKey,
    pinnedAddress: sender,
  });
  await signPaymentRequest(paymentRequest, signer);

  // 3. Submit. A 2xx means ACCEPTED, not settled.
  console.log("3/4 Submitting...");
  const response = await client.payments.submitPayment({ requestBody: paymentRequest });
  console.log(`  payment_id: ${response.payment_id}`);
  console.log(`  status:     ${response.status}`);
  if (response.idempotent_replay) {
    console.log("  (this request_id was used before: you got the existing payment back, nothing new was charged)");
  }
  save(requestId, "submit", response);

  // 4. Watch until completed (final), failed/refunded, refund_available, or the budget runs out.
  console.log(`4/4 Waiting up to ${Math.round(WAIT_MS / 60_000)} min for completed...`);
  const outcome = await waitForStatus({
    fetchStatus: () => client.payments.getPaymentStatus({ paymentId: response.payment_id }),
    waitFor: "completed",
    budgetMs: WAIT_MS,
    intervalMs: 10_000,
    onError: (err) => console.warn("  status check failed, still waiting:", (err as Error).message),
  });

  const snapshot = outcome.snapshot;
  const lastStatus = snapshot?.status ?? response.status;
  if (snapshot) save(requestId, "final", snapshot);

  const tx = snapshot?.transactions ?? response.transactions;
  console.log(`\nResult: ${lastStatus}${outcome.timedOut ? " (stopped watching; NOT a failure)" : ""}`);
  if (tx?.deposit?.transaction_hash) {
    console.log(`  deposit:     https://sepolia.arbiscan.io/tx/${tx.deposit.transaction_hash}`);
  }
  if (tx?.fulfillment?.transaction_hash) {
    console.log(`  fulfillment: ${tx.fulfillment.transaction_hash} (Celo Sepolia)`);
  }
  if (outcome.timedOut) {
    console.log(`  Check again later with: PAYMENT_ID=${response.payment_id} npm run status`);
    console.log("  Do NOT pay again under a new request_id; that would be a second payment.");
  }
  return EXIT[lastStatus ?? ""] ?? 1;
}

main()
  .then((code) => process.exit(code))
  .catch((error) => {
    // A thrown error does NOT mean no payment was made. Treat it as unknown.
    const gw = getErrorResponse(error);
    if (gw) {
      console.error(`Gateway error ${gw.code}: ${gw.message}`);
      if (gw.request_id) console.error(`  support reference: ${gw.request_id}`);
      if (gw.docs_url) console.error(`  docs: ${gw.docs_url}`);
    } else if (isGatewayTimeoutError(error)) {
      console.error("The gateway did not answer in time. The payment may still have been accepted.");
    } else {
      console.error(error);
    }
    console.error("Outcome unknown. Retry with the SAME REQUEST_ID printed above; never a new one.");
    process.exit(1);
  });

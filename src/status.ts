/**
 * Check a payment's status and timeline.
 *
 * Run: PAYMENT_ID=0x... npm run status
 */
import { PaymentGatewayClient } from "@atumlabs/payment-gateway-client";

const GATEWAY_URL = process.env.GATEWAY_URL ?? "https://payment-gw.production-testnet.atum.xyz";
const paymentId = process.env.PAYMENT_ID;
if (!paymentId) {
  console.error("Usage: PAYMENT_ID=0x... npm run status");
  process.exit(1);
}

const client = new PaymentGatewayClient({ BASE: GATEWAY_URL });
const status = await client.payments.getPaymentStatus({ paymentId });
const timeline = await client.payments.getPaymentTimeline({ paymentId });

console.log(`status:     ${status.status}`);
console.log(`updated_at: ${status.updated_at}\n`);
for (const step of timeline.steps ?? []) {
  const mark = step.status === "completed" ? "✔" : step.status === "in_progress" ? "…" : "·";
  console.log(`  ${mark} ${step.label} (${step.status})${step.timestamp ? `  ${step.timestamp}` : ""}`);
}

# Changelog

Dependency versions are pinned exactly. Every Atum package bump gets a line here.

## 2026-12-28
- Phase 4: CI on every push (typecheck + 29 agent tests) and a nightly live testnet payment.
- Agent tests now run with `--test-isolation=none` to avoid an intermittent test-runner crash in `purchase.test.ts`.
- Pinned: `@atumlabs/payment-gateway-client` 8.0.0 (root); `@atumlabs/mppx-atum-escrow` 0.8.0 and `mppx` 0.8.12 (agent).

## 2026-12-28 (Phase 3)
- Spend guard added to Atum's MPP payer example: per-purchase cap, daily budget, merchant allowlist, single budget currency. First live payment through it (Arbitrum Sepolia → Celo Sepolia).

## 2026-12-24 (Phases 1–2)
- First testnet payment via the Atum CLI; TypeScript payment script with safe retries.

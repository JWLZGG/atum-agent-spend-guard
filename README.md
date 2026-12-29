[![CI](https://github.com/JWLZGG/atum-agent-spend-guard/actions/workflows/ci.yml/badge.svg)](https://github.com/JWLZGG/atum-agent-spend-guard/actions/workflows/ci.yml)
[![Nightly testnet payment](https://github.com/JWLZGG/atum-agent-spend-guard/actions/workflows/nightly-testnet.yml/badge.svg)](https://github.com/JWLZGG/atum-agent-spend-guard/actions/workflows/nightly-testnet.yml)

# atum-agent-spend-guard

**Spend limits for AI agents that pay over [Atum](https://atum.xyz).** Before the agent signs a payment, it checks the merchant's bill against a per-purchase cap, a daily budget and a merchant allowlist. If any rule fails, nothing is signed or sent.

Built on Atum's testnet in TypeScript, on top of Atum's own [MPP payer example](https://github.com/Atum-Labs/examples/tree/main/jobs/mpp-make-payments). The nightly job above makes a real testnet payment every day, so the green badge means the integration works today, not just when it was written.

**Demo (2 min):** [VIDEO LINK]

---

## Why

An agent that can pay needs limits a human sets once and the agent can't talk its way around. When I built this, Atum's docs covered which settlers may take a payment (`settler_requirements`) but not how much an agent may spend. This repo is one way to add that on the payer's side, in about 115 lines.

## What's here

| Path | What it is |
|---|---|
| [`agent/`](agent) | Atum's MPP payer example with the spend guard added. [`src/spend-guard.ts`](agent/src/spend-guard.ts) holds the rules; [`spend-policy.json`](agent/spend-policy.json) holds the limits |
| [`src/pay.ts`](src/pay.ts) | A cross-chain USDC payment through Atum's SDK, with safe retries (idempotent `request_id`) and status tracking to `completed` |
| [`src/status.ts`](src/status.ts) | Prints a payment's status and timeline |
| [`runs/`](runs) | Records of real testnet payments (IDs and transaction hashes only) |
| [`FRICTION_LOG.md`](FRICTION_LOG.md) | Everything that slowed me down while building, sorted by severity, with suggested fixes and links to filed issues |
| [`.github/workflows/`](.github/workflows) | CI on every push; a live testnet payment every night |

## Try it in 2 minutes (no keys, no funds)

The guard runs against Atum's stub merchant, a local shop that settles without real money.

```bash
# Terminal 1: Atum's stub merchant
git clone https://github.com/Atum-Labs/examples atum-examples
cd atum-examples/jobs/mpp-accept-payments && npm install && cp .env.example .env && npm run dev
```

```bash
# Terminal 2: the guarded agent
git clone https://github.com/JWLZGG/atum-agent-spend-guard
cd atum-agent-spend-guard/agent && npm install
GATEWAY_URL=http://localhost:4030 npm run pay   # run 3 times
```

With the default policy (0.10 USDC per purchase, 0.12 a day), purchases 1 and 2 pass. Purchase 3 is refused:

```
Spend guard refused the payment: daily budget reached: 103000 spent today + 51500 would exceed 120000. Nothing was signed or sent.
```

To try the per-purchase cap: `SPEND_POLICY=spend-policy.strict.json GATEWAY_URL=http://localhost:4030 npm run pay`

**Live on testnet:** the default policy budgets in Base Sepolia USDC, the stub's currency. [`spend-policy.testnet.json`](agent/spend-policy.testnet.json) budgets in Arbitrum Sepolia USDC for a real payment on the Arbitrum Sepolia → Celo Sepolia corridor: set the merchant's corridor and `USE_STUB_SUBMITTER=false` in its `.env`, give the agent a funded testnet `PRIVATE_KEY` and `RPC_URL=https://sepolia-rollup.arbitrum.io/rpc`, then run `SPEND_POLICY=spend-policy.testnet.json npm run pay`.

## How the guard works

```
merchant ──402 + bill──▶ agent ──▶ SPEND GUARD ──pass──▶ sign ──▶ pay ──▶ 200 + resource
                                        │
                                        └──fail──▶ stop: nothing signed, nothing sent
```

The guard sits between the moment the bill arrives and the moment the agent signs ([`agent/src/client.ts`](agent/src/client.ts), the block marked `SPEND GUARD`). It checks four rules from `spend-policy.json`:

1. **Merchant allowlist.** Is this merchant's origin on the list?
2. **One budget currency.** Is the bill in the token the budget is counted in? Comparing amounts across tokens without a price means nothing.
3. **Per-purchase cap.** Is the most this payment can take under the cap?
4. **Daily budget.** Will today's total stay under the budget?

**The part that's easy to get wrong:** when settlement is slow, the agent re-attempts the *same* purchase several times, each with a fresh bill. Atum resolves all of them to one payment. So the guard's ledger records spend **per purchase ID**, not per attempt. A per-attempt counter would let one slow purchase use up the whole day's budget. Test 4 in [`spend-guard.test.ts`](agent/src/spend-guard.test.ts) covers this.

## Proof it works on testnet

| What | Result | Evidence |
|---|---|---|
| CLI payment, Arbitrum Sepolia → Celo Sepolia | Completed; 39 min to final | [deposit](https://sepolia.arbiscan.io/tx/0x878071147c0749cde7110125c426400ed13fe060a32edef9e0434f93f22107fa) · [`runs/first-payment.json`](runs/first-payment.json) |
| SDK payment, then the same `request_id` re-submitted | One payment, one charge (`idempotent_replay: true`) | [deposit](https://sepolia.arbiscan.io/tx/0xc441485523bd4209312a8a7c5f1b608727270d98e03dd567dfa334fd00a55931) · [`runs/`](runs) |
| Guarded agent, live MPP payment | Settled, resource delivered | [deposit](https://sepolia.arbiscan.io/tx/0x69dc91324d42e589aac7d72f84af29ce4b6f0675fa0b336df877f113a87a9120) · payout `0x18737c8b…08361` on Celo Sepolia · [`runs/live-agent-payment.txt`](runs/live-agent-payment.txt) |
| Every night | One real 0.01 USDC payment | [Nightly runs](https://github.com/JWLZGG/atum-agent-spend-guard/actions/workflows/nightly-testnet.yml) |

## Limits (on purpose, for now)

- **Cautious counting.** A purchase counts against the budget when it's attempted, so a payment that later fails still uses budget.
- **One machine, one agent.** The ledger is a local JSON file. Several agents sharing a budget would need a shared store.
- **UTC days.** The daily budget resets at midnight UTC.
- **Payer-side only.** The guard protects the agent's wallet. It isn't a replacement for limits enforced by the network.

## What I learned about Atum

See [`FRICTION_LOG.md`](FRICTION_LOG.md): nine items sorted by severity, what worked well, and links to the issues I filed on [Atum-Labs/examples](https://github.com/Atum-Labs/examples/issues?q=author%3AJWLZGG).

## Credits and licence

`agent/` started as Atum's [`mpp-make-payments`](https://github.com/Atum-Labs/examples/tree/main/jobs/mpp-make-payments) example, © Atum Labs, MIT ([`agent/LICENSE-ATUM`](agent/LICENSE-ATUM)). My changes are `agent/src/spend-guard.ts`, its tests, `agent/src/test-policy.ts`, the guard block in `agent/src/client.ts` and the policy files. Everything else in this repo is mine, MIT ([`LICENSE`](LICENSE)).

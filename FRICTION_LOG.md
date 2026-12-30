# Friction log: building on Atum testnet

Everything that slowed me down or confused me while building this repo, from wallet setup to a live agent payment through the spend guard. I logged each item as it happened, then sorted them by how much they'd hurt a new developer.

**Setup:** macOS, Node 24.10, `@atumlabs/payment-gateway-client` 8.0.0, [Atum-Labs/examples](https://github.com/Atum-Labs/examples) at `1b65f44` (23 Dec 2026), production-testnet gateway. Corridors used: Arbitrum Sepolia USDC → Celo Sepolia USDC (CLI, SDK and live MPP) and the examples' stub corridor.

**Severity:** **High** = can make a developer give up or ship a mistake. **Medium** = costs real time or trust. **Low** = polish.

| # | Severity | Step | Expected | What happened | Time lost | Suggested fix | Status |
|---|---|---|---|---|---|---|---|
| 9 | High | Running the MPP payer tests (`npm test`) | Same result every run | On Node 22, `purchase.test.ts` intermittently crashes with "Unable to deserialize cloned data" (Node test-runner error) on the unmodified example. Atum's CI runs a Node 22 job | ~9 min | Run with `--test-isolation=none` (10/10 clean in testing), or find what in `purchase.test.ts` corrupts the runner's channel | Not filed: reproducing on macOS first |
| 2 | High | Watching a payment settle | Status changes to `completed` once the payout shows Success on the block explorer | Status stayed `finalizing` for 39 min (10:22 submit, 10:43 payout confirmed, 11:01 final) while `updated_at` didn't change and nothing said why. The explanation (waiting for destination-chain finality) is only in the SDK README | ~5 min | Add a `waiting_for` field (e.g. `destination_finality`) and a typical duration to the status response; explain finality in the CLI quickstart | Not filed: gateway/docs, not the examples repo |
| 7 | High | Going live with the MPP example | `RPC_URL` already set in `.env.example`, as the README says | `.env.example` has `RPC_URL=` blank (the Base Sepolia URL is commented out). Copying it as-is gives a stub-style run with no Permit2 check | ~7 min | Either set it in `.env.example` or change the README to "uncomment `RPC_URL`" | [Filed: #77](https://github.com/Atum-Labs/examples/issues/77) |
| 4 | Medium | Waiting for a payment: CLI vs SDK | Same default in both tools | `send-payment --wait` stops at `finalizing` by default; the SDK's `waitForStatus` waits for `completed`. Same word, different behaviour | ~15 min | Use one default in both, or name it in both quickstarts | Not filed: CLI/SDK, not the examples repo |
| 8 | Medium | Live MPP payment on a non-default corridor (Arbitrum Sepolia → Celo Sepolia) | Chain and token named in the output, as for Base/Arbitrum/Tempo | Merchant and payer print `eip155:11142220 0x01C5…` instead of "Celo Sepolia USDC"; the display maps omit Celo Sepolia, though the gateway supports it | 0 min | Add Celo Sepolia (and the other /v1/defaults chains) to the display maps, or read names from /v1/defaults | [Filed: #78](https://github.com/Atum-Labs/examples/issues/78) |
| 5 | Medium | Running the MPP example (stub) | Output matches the README's "Expected output" | README shows `⚡ ATUM · MPP payer · stub  ·  no funds`; the actual banner is `⚡ ATUM · MPP payer` (the code says it's neutral on purpose) | 0 min | Update the README's expected output to match | [Filed: #77](https://github.com/Atum-Labs/examples/issues/77) |
| 1 | Low | Testnet wallet setup: add Arbitrum Sepolia | Clicking the RPC link would help me add the network | Opening the RPC URL in a browser returns "cannot parse JSON: cannot parse empty string" | ~4 min | Label the RPC URL as "paste into your wallet, don't open", or link to chainlist's one-click add | Not filed: docs site, not the examples repo |
| 3 | Low | Installing the CLI and the examples | Clean install | Deprecation warnings for `uuid@8.3.2` and `node-domexception@1.0.0`, in both the CLI and Atum-Labs/examples | 0 min | Bump the dependencies so new developers' first impression is a clean install | Not filed |
| 6 | Low | Installing the examples (`npm install`) | Clean install | `npm audit` reports 9 vulnerabilities (4 high) in mpp-make-payments and 12 (7 high) in mpp-accept-payments on a fresh clone | 0 min | Triage with `npm audit`, enable Dependabot, or add a README note if they're dev-only | Not filed |

## What worked well

Worth saying, because it's why the rest was fixable in an afternoon:

- **Idempotency is designed properly.** Re-submitting the same `request_id` returned the original payment (`idempotent_replay: true`) with no second charge, and the CLI's messages say so in plain words.
- **The CLI's `--help` is excellent.** It covers exit codes, the "exit 1 means unknown, not nothing happened" warning, and why a `--prepare-only` file is a signed cheque. It answered questions the docs site didn't.
- **The examples run offline.** Stub mode needs no keys or funds, and the 22 tests describe the payer's safety rules in their names.
- **The merchant refuses unsafe settings.** It won't run for real with the placeholder secret or a missing payout address.

# Friction log: building on Atum testnet

| # | Step | Expected | What happened | Time lost | Suggested fix |
|---|---|---|---|---|---|
| 1 | Testnet wallet setup: add Arbitrum Sepolia | Clicking the RPC link would help me add the network | Opening the RPC URL in a browser returns "cannot parse JSON: cannot parse empty string" | ~4 min | Label the RPC URL as "paste into your wallet, don't open", or link to chainlist's one-click add |
| 2 | Watching a payment settle | Status changes to `completed` once the payout shows Success on the block explorer | Status stayed `finalizing` for 39 min (10:22 submit, 10:43 payout confirmed, 11:01 final) while `updated_at` didn't change and nothing said why. The explanation (waiting for destination-chain finality) is only in the SDK README | ~X min | Add a `waiting_for` field (e.g. `destination_finality`) and a typical duration to the status response; explain finality in the CLI quickstart |
| 3 | Installing the CLI (`npm install -g @atumlabs/payment-gateway-client`) | Clean install | Deprecation warnings for `uuid@8.3.2` and `node-domexception@1.0.0` | 0 min | Bump the dependencies so new developers' first impression is a clean install |
| 4 | Waiting for a payment: CLI vs SDK | Same default in both tools | `send-payment --wait` stops at `finalizing` by default; the SDK's `waitForStatus` waits for `completed`. Same word, different behaviour | ~15 min | Use one default in both, or name it in both quickstarts |

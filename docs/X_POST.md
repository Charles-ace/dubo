# DUBO — X / Social Launch Drafts

## Draft 1 (Product + Live Proof)
Same tokenized stock on Solana, wildly different exit cost.

Built **DUBO** for the @coingecko_api & @superteam Long Tail Hackathon (Consumer Apps):
- Checks 14 Nvidia, Tesla & Gold wrappers via CoinGecko + Jupiter v2/order
- Skips dead pools, flags reserve-vs-payout disagreements (`TSLA(BP)` vs `TSLAx`), and caps overflow into a USDC buffer
- Settles walletless Devnet rehearsals in 1 atomic tx + browser-verifiable SHA-256 Memo

Live: `<LIVE_VERCEL_URL_PLACEHOLDER>`
Demo: `<DEMO_VIDEO_URL_PLACEHOLDER>`

## Draft 2 (Short Builder Thread Opener)
Biggest surprise building **DUBO** with @coingecko_api & @superteam:

The biggest DEX pool isn't always the best exit. At `$20k`, `TSLAx` has `$584k` paired USDC vs `TSLA(BP)` `$236k` — yet `TSLA(BP)` pays more on Jupiter. At `$50k`, `PAXG` drops `16.1%` while `DGLD` clears cleanly.

DUBO checks real exit cost before your monthly savings split runs: `<LIVE_VERCEL_URL_PLACEHOLDER>`

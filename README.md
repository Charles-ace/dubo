# DUBO — Liquidity-Safe Monthly Savings on Solana

**Track:** Consumer Apps (Long Tail: A CoinGecko API Hackathon on Solana)  
**Live App:** https://dubo-rwa.vercel.app  
**Demo Video (3 min):** https://youtu.be/eZ20MEfnm4U

Same asset, wildly different exit cost. DUBO protects monthly USDC savings across tokenized **Nvidia**, **Tesla**, and **gold** on Solana by checking real exit payouts and pool depth before splitting your deposit — skipping unpriced wrappers, capping oversized slices into a safe USDC buffer, and anchoring every deposit's evidence hash in a Solana Devnet SPL Memo.

![DUBO Landing Page](docs/screenshots/01-landing.png)
![DUBO Savings Console and Wrapper Breakdown](docs/screenshots/02-composer-refusals.png)
![DUBO Hash Verification and Decision Log](docs/screenshots/03-verify-and-log.png)

---

## Quickstart (< 5 Minutes)

```bash
git clone https://github.com/Charles-ace/dubo.git
cd dubo
npm install
cp .env.example .env
```

### Environment Variables
Set one of the two CoinGecko configurations in `.env` (never commit `.env`):

1. **Pro / Analyst Hackathon Key (Verified):**
   ```env
   COINGECKO_API_KEY=your_key_here
   COINGECKO_BASE_URL=https://pro-api.coingecko.com/api/v3
   COINGECKO_KEY_HEADER=x-cg-pro-api-key
   ```
2. **Demo Key (UNVERIFIED — not yet live-tested with an actual Demo key):**
   ```env
   COINGECKO_API_KEY=your_demo_key_here
   COINGECKO_BASE_URL=https://api.coingecko.com/api/v3
   COINGECKO_KEY_HEADER=x-cg-demo-api-key
   ```

Optional / Devnet settlement variables:
```env
JUPITER_API_KEY=
SOLANA_DEVNET_RPC_URL=https://api.devnet.solana.com
SPONSOR_WALLET_SECRET=
SNAPSHOT_ONLY=false
```

Run tests, build, and start locally:
```bash
npx tsc --noEmit
npm test
npm run build
npm run start
```
Open `http://localhost:3000` (landing page) and `http://localhost:3000/app` (Savings Console). If `COINGECKO_API_KEY` is omitted or `SNAPSHOT_ONLY=true`, the app automatically serves `data/snapshots/latest.json` with a visible snapshot banner.

---

## How Coingecko API is Used

[Data by Coingecko API · Powered by Coingecko API](https://www.coingecko.com/en/api)

1. **Live Wrapper Discovery:** `/rwas/nvidia?tokens=true`, `/rwas/tesla?tokens=true`, and `/rwas/gold?tokens=true` resolve all `14` Solana wrapper mints (`resolution.liveResolvedCount = 14`, `0` fallback in `data/snapshots/latest.json`, quoted `Sun, 13 Dec 2026 20:11:49 GMT`).
2. **Paired USDC Reserve & Pricing:** `/onchain/networks/solana/tokens/multi/{addresses}?include=top_pools&include_composition=true` provides `price_usd` and exact paired USDC liquidity (`base_token_liquidity_usd` / `quote_token_liquidity_usd`), immediately flagging `4` unpriced/zero-pool wrappers (`NVDA(Sec)`, `TSLAon`, `TSLA(Sec)`, `JPGC`) as `SKIP`.
3. **Stock-Only Weekend Thinning:** `/onchain/networks/solana/pools/{pool}/ohlcv/hour?limit=500&include_empty_intervals=true` preserves zero-volume hours to compute weekend-vs-weekday equity volume ratios (omitted for gold) and flag stale pools (`NVDAon`: `421/436` zero-volume hours).

---

## How Solana is Used

1. **Read-Only Exit Quotes (`Jupiter v2/order`):** `GET https://api.jup.ag/swap/v2/order` (without `taker`, never submitting a mainnet swap) evaluates real sell payouts across 8 slice buckets (`$500`–`$100,000`).
   - **Reserve vs. Payout Disagreement:** At `$20,000` slices, CoinGecko's top paired USDC reserve for Tesla is `TSLAx` (`$584,721.62`), while Jupiter `v2/order` pays more for `TSLA(BP)` (`$19,983.69` vs `$19,966.57`), then flips to `TSLAx` at `$50,000` (`$49,916.44`).
   - **Gold Refusals & Convergence:** At `$50,000`, `PAXG` returns `HTTP 200` with `$41,930.88` (`16.14%` shortfall) and is skipped (`< 90%` rule); at `$100,000`, `PAXG` and `VNXAU` return `HTTP 400 Insufficient liquidity` (`XAUM` returns `HTTP 400 Failed to get quotes` at `$50k` and `$100k`). Meanwhile `DGLD` routes via `Hadron` (`$19,949.42` at `$20k`, `$99,282.69` at `$100k` — its shift from `0.77%` at `19:48 GMT` to `0.26%` at `20:11 GMT` reflected ~`0.50%` spot/reference convergence toward Hadron's steady ~`$3,711/oz` bid).
2. **Walletless Atomic Devnet Settlement:** `POST /api/deposit` recomputes the split server-side and settles in **one atomic Solana Devnet transaction** (`createAssociatedTokenAccountIdempotentInstruction` + `transferChecked` across 4 test SPL mints + `SPL Memo` containing the SHA-256 hex digest of the canonical evidence JSON).
3. **Browser-to-Chain Verification:** `GET /api/verify?tx=...` reads `getParsedTransaction` on Devnet so any user can verify `SHA-256(canonicalJson) === onChainMemo` directly in the browser.

---

## Differentiation from Generic Basket Tools

Unlike passive basket vaults (such as Jupiter Baskets) that route blindly into a single preset token, DUBO:
1. Compares competing Solana issuers per asset (`NVDAx` / `NVDAon` / `NVDA(BP)` / `NVDA(Sec)`, `TSLAx` / `TSLAon` / `TSLA(BP)` / `TSLA(Sec)`, `PAXG` / `XAUt0` / `VNXAU` / `XAUM` / `DGLD` / `JPGC`) at your exact slice tier.
2. Caps any slice exceeding your `maxExitCostPct` (`0.25%`–`3.0%`) and routes overflow strictly into a USDC safety buffer.
3. Settles walletless Devnet rehearsals with a browser-verifiable SHA-256 Memo receipt.

---

## Off-Chain Enforcement Honesty

DUBO's exit-cost rules (`SKIP`, `CAP`, and `DISAGREEMENT`) are **deterministic off-chain policy checks** (`src/lib/ranking.ts`) enforced server-side in `POST /api/deposit` and anchored via a Devnet SPL Memo. **No Anchor program is shipped**, and exit-cost caps are not enforced on-chain by a Solana smart contract. See [REAL_VS_MOCKED.md](REAL_VS_MOCKED.md) for full details.

---

## Built During the Hackathon

All core backend logic, tests, snapshots, and Devnet proofs in this repository were built from scratch during the Long Tail hackathon starting at initial commit `9531e87` (`2026-12-13`).

---

## UI & Open-Source Attribution

- **Adapted visual & layout chrome**: Landing-page and console layout structures (`.s-hero`, `.sky`, `.paper`, `.s-rails`, `.s-dark`, `.detail`, `.buy-card`, `.queue-row`, `.net-chip`) were adapted from MIT-licensed [`@winsznx/routedock`](https://github.com/winsznx/routedock) and [`@winsznx/skyback`](https://github.com/winsznx/skyback) with author permission (see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)). Typography pairing and live allocation instrumentation drew visual inspiration from `Enoch208` (`Clarilot` / `Reins`); no code or CSS was copied from `Enoch208`.
- **Written from scratch (13–15 Dec 2026)**: Live CoinGecko `/rwas/{id}` + `tokens/multi` + 500h `ohlcv/hour` client (`src/lib/coingecko.ts`), Jupiter Swap v2 bucketed read-only client (`src/lib/jupiter.ts`), deterministic exit-cost ranking / `CAP` step-down / `DISAGREEMENT` engine (`src/lib/ranking.ts`), 12 Vitest unit & integration tests (`tests/ranking.test.ts`), Next.js API routes (`src/app/api/*`), atomic 4-mint Solana Devnet settlement (`src/lib/devnet.ts`), browser-to-chain SHA-256 verification, Three.js hero scene (`src/components/LiquidityField3D.tsx`), snapshot fallback, and GitHub Actions Standing Order workflow.

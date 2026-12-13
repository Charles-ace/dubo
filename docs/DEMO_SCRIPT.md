# DUBO — 3-Minute Demo Video Script

**Target length:** ~420 words (~3:00 at normal speaking pace)  
**Track:** Consumer Apps

---

### 0:00 – 0:25 | The Problem
> "If you save monthly into tokenized Nvidia, Tesla, or gold on Solana, two tokens with the same ticker can have completely different exit costs. Pick the wrong wrapper—or size a deposit too big for the pool—and you lose real money the day you try to sell.
>
> This is **DUBO**. Before splitting a single dollar of your monthly USDC deposit, DUBO checks live Solana pool depth on CoinGecko and real sell quotes on Jupiter."

### 0:25 – 1:05 | Disagreement, Winner Flips & Refusals (`/app`)
> "Open the Savings Console at `/app`. At a `$60,000` monthly deposit—`$20,000` per asset—look at Tesla. CoinGecko shows `TSLAx` has the largest paired USDC reserve at `$584,721`, while `TSLA(BP)` has `$236,282`. Yet Jupiter `v2/order` pays `$19,983.69` for `TSLA(BP)` versus `$19,966.57` for `TSLAx`—so DUBO flags a `DISAGREEMENT` and picks `TSLA(BP)`.
>
> Bump the deposit to `$150,000` (`$50,000` slices): `TSLA` flips to `TSLAx` (`$49,916.44`), while in Gold, `PAXG` drops to `$41,930.88`—a `16.14%` shortfall—so DUBO skips `PAXG` under the 90% rule and selects `DGLD` on Hadron at `$49,786.42`."

### 1:05 – 1:25 | Stock-Only Weekend Thinning
> "For tokenized stocks only, DUBO also checks 500 hourly CoinGecko candles with empty intervals included. `TSLA(BP)` weekend volume drops to `13.8%` of weekday volume, and `NVDAon` has `421` of `436` hours with zero volume, earning a stale-pool warning. Gold omits this check completely."

### 1:25 – 1:50 | Tightening the Exit Cap to 0.30%
> "Now tighten **Max exit cost cap** from `1.00%` to `0.30%` on a `$60,000` deposit. `NVDAx` at `0.50%` exceeds the cap, so DUBO steps Nvidia down to `$0` and routes all `$20,000` strictly into the **USDC Safety Buffer**."

### 1:50 – 2:25 | Walletless Devnet Rehearsal & Browser Verification
> "Click **Run this month's deposit**—no wallet connect or SOL needed. This Devnet rehearsal uses `MOCKED` test SPL tokens and settles in **one atomic Solana Devnet transaction** with an SPL Memo containing the SHA-256 hash of the pricing evidence.
>
> Click **Verify hash**: your browser recomputes `SHA-256(canonicalJson)` locally and matches it side-by-side against the live Devnet transaction memo."

### 2:25 – 2:45 | Automated Decision Log & Snapshot Fallback
> "Below, the **Automated Decision Log** tracks every snapshot check and our `MOCKED` accelerated Standing Order—running one simulated month every 6 hours via GitHub Actions. If live keys are ever unavailable, DUBO falls back cleanly to the latest timestamped snapshot."

### 2:45 – 3:00 | Close & Attribution
> "Same assets, real exit protection—built with **Data by Coingecko API** and read-only **Jupiter Swap v2** quotes. Thank you."

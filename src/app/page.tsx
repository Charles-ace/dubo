import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { LiquidityField3D } from "@/components/LiquidityField3D";
import { APP_NAME } from "@/lib/config";
import { loadEvidence } from "@/lib/evidence-store";
import { evaluateSavingsPlan } from "@/lib/ranking";
import { loadDecisionLog, loadLatestSnapshot } from "@/lib/snapshot-store";

export const dynamic = "force-dynamic";

export default function LandingPage() {
  const snap = loadLatestSnapshot();
  const log = loadDecisionLog();
  const rehearsal1 = log.find((e) => e.kind === "rehearsal-devnet" && e.txSignature);
  const rehearsal1Evidence = rehearsal1?.sha256 ? loadEvidence(rehearsal1.sha256) : null;
  const r1Allocs = (rehearsal1Evidence?.payload as { allocations?: Record<string, number> } | undefined)?.allocations ?? rehearsal1?.allocations;

  const plan60k = snap
    ? evaluateSavingsPlan({
        depositUsd: 60000,
        weights: { NVDA: 1 / 3, TSLA: 1 / 3, GOLD: 1 / 3 },
        maxExitCostPct: 1.0,
        cgTokensMulti: snap.cgTokensMulti,
        quotesByMintAndBucket: snap.quotesByMintAndBucket,
        ohlcvByPool: snap.ohlcvByPool,
      })
    : null;

  const plan150k = snap
    ? evaluateSavingsPlan({
        depositUsd: 150000,
        weights: { NVDA: 1 / 3, TSLA: 1 / 3, GOLD: 1 / 3 },
        maxExitCostPct: 1.0,
        cgTokensMulti: snap.cgTokensMulti,
        quotesByMintAndBucket: snap.quotesByMintAndBucket,
        ohlcvByPool: snap.ohlcvByPool,
      })
    : null;

  const skippedCount = plan60k
    ? (["NVDA", "TSLA", "GOLD"] as const).reduce(
        (acc, a) => acc + plan60k.assets[a].candidates.filter((c) => c.status === "SKIP").length,
        0
      )
    : 0;

  const tsla20k = plan60k?.assets.TSLA;
  const gold20k = plan60k?.assets.GOLD;
  const gold50k = plan150k?.assets.GOLD;
  const paxg50k = gold50k?.candidates.find((c) => c.symbol === "PAXG");
  const nvdaWeekend = plan60k?.assets.NVDA.weekendSignal;
  const tslaWeekend = plan60k?.assets.TSLA.weekendSignal;

  return (
    <div className="landing">
      {/* 1. Split Hero: the promise + live Skyback-style .sky & .paper receipt */}
      <section className="screen frame s-hero" aria-labelledby="s1">
        <div className="s-hero-copy">
          <span className="pill">
            <span className="pill-dot" />
            {APP_NAME} · Monthly savings protection on Solana
          </span>
          <h1 id="s1" className="claim">
            Same asset, wildly different exit cost. The agent picks the version you can{" "}
            <span className="serif-accent">actually sell.</span>
          </h1>
          <p className="t-lead secondary">
            Deposit USDC once a month across tokenized Nvidia, Tesla, and gold. Before any split runs,{" "}
            {APP_NAME} checks live Solana sell quotes and pool depth, skips unpriced wrappers, and caps
            oversized slices into a safe USDC buffer.
          </p>
          <div className="cta-row">
            <Link className="btn btn-primary btn-lg" href="/app">
              Open Savings Console
            </Link>
            <a className="btn btn-secondary btn-lg" href="#how-it-works">
              How it works
            </a>
          </div>
        </div>

        <div className="sky">
          <div className="sky-canvas">
            <LiquidityField3D />
          </div>
          <div className="sky-reading">
            <span className="t-label secondary">Live monthly split preview</span>
            <span className="giant tabular-nums">$60k</span>
            <span className="t-small secondary tabular-nums">
              {snap ? `Quoted at ${snap.serverDate ?? snap.finishedUtc}` : "Snapshot ready"}
            </span>
          </div>

          <div className="paper">
            <div className="paper-head">
              <span>{APP_NAME} · 1.00% max exit cap</span>
              <span className="mono">devnet</span>
            </div>
            {plan60k ? (
              <>
                <div className="paper-row">
                  <span>NVDA ({plan60k.assets.NVDA.pickedSymbol ?? "SKIP"})</span>
                  <span className="mono">${plan60k.assets.NVDA.allocatedUsd.toLocaleString("en-US")}</span>
                </div>
                <div className="paper-row">
                  <span>TSLA ({plan60k.assets.TSLA.pickedSymbol ?? "SKIP"})</span>
                  <span className="mono">${plan60k.assets.TSLA.allocatedUsd.toLocaleString("en-US")}</span>
                </div>
                <div className="paper-row">
                  <span>GOLD ({plan60k.assets.GOLD.pickedSymbol ?? "SKIP"})</span>
                  <span className="mono">${plan60k.assets.GOLD.allocatedUsd.toLocaleString("en-US")}</span>
                </div>
                <div className="paper-row muted">
                  <span>USDC safety buffer</span>
                  <span className="mono">${plan60k.usdcBufferUsd.toLocaleString("en-US")}</span>
                </div>
              </>
            ) : (
              <div className="paper-row muted">
                <span>Loading snapshot split...</span>
              </div>
            )}
            <Link className="btn btn-primary btn-block" href="/app">
              Run this month&apos;s deposit <ArrowRight size={16} aria-hidden="true" />
            </Link>
            <p className="netline">Devnet test tokens (MOCKED). No wallet needed.</p>
          </div>
        </div>
      </section>

      {/* 2. Centered: One Solana transaction. Four things, or none. */}
      <section id="problem" className="screen frame s-rails" aria-labelledby="s3">
        <span className="pill">
          <span className="pill-dot covered-bg" />
          One Solana transaction
        </span>
        <h2 id="s3" className="claim center">
          One deposit. Four steps in one tx.
        </h2>
        <p className="t-lead secondary center">
          ATA setup, checked SPL transfers across winners + USDC buffer, and a SHA-256 Memo of the pricing evidence.
        </p>
        <div className="rails-wide">
          <div className="proof-rails">
            {[
              { label: "NVDA test slice", amount: `$${(r1Allocs?.NVDA ?? 0).toLocaleString("en-US")} (MOCKED Devnet)` },
              { label: "TSLA test slice", amount: `$${(r1Allocs?.TSLA ?? 0).toLocaleString("en-US")} (MOCKED Devnet)` },
              { label: "GOLD test slice", amount: `$${(r1Allocs?.GOLD ?? 0).toLocaleString("en-US")} (MOCKED Devnet)` },
              {
                label: "SHA-256 Evidence Memo",
                amount: rehearsal1?.sha256 ? `${rehearsal1.sha256.slice(0, 16)}… anchored` : "Anchored on Devnet",
              },
            ].map((row) => (
              <div key={row.label} className="rail">
                <div className="rail-top">
                  <span className="t-label">{row.label}</span>
                  <span className="mono muted">{row.amount}</span>
                </div>
                <div className="rail-bar">
                  <div className="rail-draw" />
                </div>
              </div>
            ))}
          </div>
        </div>
        {rehearsal1?.txSignature && (
          <p className="t-small muted center">
            Real Devnet rehearsal tx:{" "}
            <a
              className="link mono"
              href={rehearsal1.explorerUrl}
              target="_blank"
              rel="noreferrer"
            >
              {rehearsal1.txSignature.slice(0, 16)}…
            </a>{" "}
            · 7 instructions · Verified in Console
          </p>
        )}
      </section>

      {/* 3. Inverted dark section: The Refusal & Cap */}
      <section className="screen s-dark" aria-labelledby="s4">
        <div className="frame s-dark-inner">
          <div>
            <span className="pill pill-dark">
              <span className="pill-dot" style={{ background: "var(--danger)" }} />
              Forced protection
            </span>
            <h2 id="s4" className="claim">
              Over your cap? Routed to USDC.
            </h2>
            <p className="t-lead">
              {tsla20k?.disagreement.summary ??
                "Headline pool reserves can disagree with real exit payouts."}{" "}
              {paxg50k
                ? `At a $50,000 Gold slice, PAXG drops to $${paxg50k.outUsd?.toLocaleString("en-US")} (${paxg50k.effectiveExitCostPct?.toFixed(2)}% exit cost) and is skipped automatically.`
                : ""}
            </p>
            <Link className="btn btn-on-dark btn-lg" href="/app">
              Test the 0.30% cap in Console
            </Link>
          </div>
          <div className="dark-card">
            <div className="proof-rails">
              {[
                {
                  label: "PAXG ($50k slice)",
                  amount: paxg50k?.outUsd ? `SKIP · $${paxg50k.outUsd.toLocaleString("en-US")} (<90%)` : "SKIP",
                },
                {
                  label: "Unpriced / 0-pool wrappers",
                  amount: `${skippedCount} skipped automatically`,
                },
                {
                  label: "Equity weekend volume",
                  amount:
                    nvdaWeekend && tslaWeekend
                      ? `${plan60k?.assets.NVDA.pickedSymbol} ${(nvdaWeekend.weekendToWeekdayRatio * 100).toFixed(1)}% · ${tsla20k?.pickedSymbol} ${(tslaWeekend.weekendToWeekdayRatio * 100).toFixed(1)}%`
                      : "Stocks only (omitted for Gold)",
                },
                { label: "Cap overflow destination", amount: "100% to USDC safety buffer" },
              ].map((row) => (
                <div key={row.label} className="rail">
                  <div className="rail-top">
                    <span className="t-label">{row.label}</span>
                    <span className="mono">{row.amount}</span>
                  </div>
                  <div className="rail-bar">
                    <div className="rail-draw" />
                  </div>
                </div>
              ))}
            </div>
            <p className="nothing">Nothing unsafe slips through.</p>
            <p className="t-small" style={{ color: "rgba(255,255,255,0.65)" }}>
              At $20k TSLA picks {tsla20k?.pickedSymbol} over {tsla20k?.disagreement.cgTopSymbol}; Gold picks{" "}
              {gold20k?.pickedSymbol} at $20k and{" "}
              {gold20k?.pickedSymbol === gold50k?.pickedSymbol ? "stays with" : "shifts to"}{" "}
              {gold50k?.pickedSymbol ?? gold20k?.pickedSymbol} at $50k.
            </p>
          </div>
        </div>
      </section>

      {/* 4. Stepper + Console Screenshot */}
      <section id="how-it-works" className="screen frame s-steps" aria-labelledby="s6">
        <div>
          <span className="pill">
            <span className="pill-dot" />
            How {APP_NAME} works
          </span>
          <h2 id="s6" className="claim">
            Four checks before every deposit.
          </h2>
          <p className="t-lead secondary">
            Every number is live-fetched or served from a timestamped snapshot with zero invented figures.
          </p>
          <ol className="steps">
            <li>
              <span className="mono">01</span>
              <div>
                <strong>Screen pools on CoinGecko.</strong> Resolves all 14 Solana mints, reads paired USDC
                reserves, and flags zero-volume stock hours.
              </div>
            </li>
            <li>
              <span className="mono">02</span>
              <div>
                <strong>Quote real exits on Jupiter v2.</strong> Simulates selling across 8 tiers ($500–$100k)
                and picks the highest USD payout.
              </div>
            </li>
            <li className="on">
              <span className="mono">03</span>
              <div>
                <strong>Cap oversized slices.</strong> Steps down to the largest passing tier within your max
                exit cost and sends overflow strictly to USDC.
              </div>
            </li>
            <li>
              <span className="mono">04</span>
              <div>
                <strong>Verify on Solana Devnet.</strong> Recompute SHA-256 in your browser and match it
                against the on-chain SPL Memo.
              </div>
            </li>
          </ol>
          <Link className="btn btn-primary btn-lg" href="/app">
            Open Savings Console
          </Link>
        </div>
        <div className="shot">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/landing/console-preview.png"
            alt="DUBO Savings Console showing live wrapper exit-cost breakdown, verdicts, and split sublines"
          />
        </div>
      </section>

      {/* 5. Closing Card + Built On */}
      <section id="faq" className="screen frame s-close" aria-labelledby="s7">
        <div className="close-card">
          <span className="pill">
            <span className="pill-dot covered-bg" />
            Live on Solana Devnet
          </span>
          <h2 id="s7" className="claim center">
            Try it now. No wallet needed.
          </h2>
          <p className="t-lead secondary center">
            Exit-cost rules are deterministic off-chain checks anchored via a Devnet SHA-256 Memo.
          </p>
          <div className="counts">
            <div>
              <span className="count mono">14</span>
              <span className="t-label secondary">Wrappers screened</span>
            </div>
            <div>
              <span className="count mono">8</span>
              <span className="t-label secondary">Jupiter quote tiers</span>
            </div>
            <div>
              <span className="count mono">{skippedCount}</span>
              <span className="t-label secondary">Unpriced skipped</span>
            </div>
            <div>
              <span className="count mono">1</span>
              <span className="t-label secondary">Atomic Devnet tx</span>
            </div>
          </div>
          <div className="cta-row center">
            <Link className="btn btn-primary btn-lg" href="/app">
              Open Savings Console
            </Link>
          </div>
        </div>

        <section className="builton" aria-label="Built on">
          <a className="builton-cell" href="https://solana.com" target="_blank" rel="noreferrer">
            <span className="builton-logo">Solana Devnet</span>
            <p>ATA creation, checked SPL transfers, and SHA-256 evidence Memo settle in one atomic transaction.</p>
          </a>
          <a className="builton-cell" href="https://www.coingecko.com/en/api" target="_blank" rel="noreferrer">
            <span className="builton-logo">CoinGecko API</span>
            <p>Live RWA wrapper resolution, paired USDC pool liquidity, and 500-hour OHLCV history.</p>
          </a>
          <a className="builton-cell" href="https://jup.ag" target="_blank" rel="noreferrer">
            <span className="builton-logo">Jupiter Swap v2</span>
            <p>Read-only exit quotes across 8 slice buckets so payouts—not headline reserves—drive selection.</p>
          </a>
        </section>
      </section>
    </div>
  );
}

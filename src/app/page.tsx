import Link from "next/link";
import { ArrowRight, CheckCircle2, Clock, Database, ShieldCheck, Split, Zap } from "lucide-react";
import { APP_NAME } from "@/lib/config";
import { evaluateSavingsPlan } from "@/lib/ranking";
import { loadLatestSnapshot } from "@/lib/snapshot-store";

export const dynamic = "force-dynamic";

export default function LandingPage() {
  const snap = loadLatestSnapshot();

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

  const plan300k = snap
    ? evaluateSavingsPlan({
        depositUsd: 300000,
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
  const tsla100k = plan300k?.assets.TSLA;
  const gold20k = plan60k?.assets.GOLD;
  const gold50k = plan300k
    ? evaluateSavingsPlan({
        depositUsd: 150000,
        weights: { NVDA: 1 / 3, TSLA: 1 / 3, GOLD: 1 / 3 },
        maxExitCostPct: 1.0,
        cgTokensMulti: snap!.cgTokensMulti,
        quotesByMintAndBucket: snap!.quotesByMintAndBucket,
        ohlcvByPool: snap!.ohlcvByPool,
      }).assets.GOLD
    : null;
  const nvdaWeekend = plan60k?.assets.NVDA.weekendSignal;
  const tslaWeekend = plan60k?.assets.TSLA.weekendSignal;

  return (
    <div className="bg-[var(--bg-base)] text-[var(--text-primary)]">
      {/* ── HERO (RouteDock-inspired centered hero + live artifact) ── */}
      <section className="relative overflow-hidden py-16 sm:py-24">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              "radial-gradient(ellipse 80% 60% at 50% -10%, rgba(5,150,105,0.08) 0%, transparent 60%)",
          }}
        />
        <div className="relative mx-auto max-w-4xl px-4 sm:px-6 text-center">
          <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-[var(--accent)]/30 bg-[var(--accent-subtle)] px-3.5 py-1 text-xs sm:text-sm font-medium text-[var(--accent)]">
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{APP_NAME} · Monthly Savings Protection on Solana</span>
          </div>

          <h1 className="text-3xl sm:text-5xl md:text-6xl font-bold leading-[1.08] tracking-tight mb-6 text-[var(--text-primary)]">
            Same asset, wildly different exit cost. The agent picks the version you can actually sell.
          </h1>

          <p className="mx-auto max-w-2xl text-sm sm:text-lg text-[var(--text-secondary)] mb-8 leading-relaxed">
            Deposit USDC once a month across tokenized Nvidia, Tesla, and gold. Before any split runs,{" "}
            {APP_NAME} checks real Solana sell quotes and pool depth, skips stale or unquoted wrappers,
            and caps oversized slices into a safe USDC buffer.
          </p>

          <div className="flex flex-col sm:flex-row items-center justify-center gap-3 mb-12">
            <Link
              href="/app"
              className="inline-flex items-center gap-2 rounded-full bg-[var(--accent)] hover:bg-[var(--accent-hover)] px-6 py-3 text-sm font-medium text-[var(--accent-foreground)] transition-colors"
            >
              <span>Open Savings Console</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
            <a
              href="#how-it-works"
              className="inline-flex items-center gap-2 rounded-full border border-[var(--border-default)] bg-[var(--bg-base)] hover:bg-[var(--bg-subtle)] px-5 py-3 text-sm font-medium text-[var(--text-primary)] transition-colors"
            >
              How it works
            </a>
          </div>

          {/* Hero Live Artifact (analogous to RouteDock HeroCodeBlock) */}
          {snap && plan60k && (
            <div className="mx-auto max-w-3xl rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-5 text-left">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 mb-4 border-b border-[var(--border-default)] text-xs">
                <span className="font-semibold text-[var(--text-primary)]">
                  Live $60,000 Monthly Split Preview (1.00% Max Exit Cost)
                </span>
                <span className="text-[var(--text-muted)] tabular-nums">
                  Quoted at {snap.serverDate ?? snap.finishedUtc}
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 tabular-nums">
                {(["NVDA", "TSLA", "GOLD"] as const).map((asset) => {
                  const dec = plan60k.assets[asset];
                  const best = dec.candidates.find((c) => c.symbol === dec.pickedSymbol);
                  return (
                    <div
                      key={asset}
                      className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-base)] p-3.5"
                    >
                      <div className="flex items-center justify-between text-xs mb-1">
                        <span className="font-semibold text-[var(--text-primary)]">{asset}</span>
                        <span className="rounded-full bg-[var(--accent-subtle)] text-[var(--accent)] px-2 py-0.5 text-[11px] font-medium">
                          {dec.verdict} · {dec.pickedSymbol ?? "SKIP"}
                        </span>
                      </div>
                      <div className="number-lg text-[var(--text-primary)]">
                        ${dec.allocatedUsd.toLocaleString("en-US")}
                      </div>
                      <div className="text-xs text-[var(--text-muted)] mt-1">
                        Exit cost: {best?.effectiveExitCostPct?.toFixed(3) ?? "—"}%
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </section>

      {/* ── PROBLEM (RouteDock 3-stat red problem band) ── */}
      <section id="problem" className="py-20 border-t border-[var(--border-default)]">
        <div className="mx-auto max-w-5xl px-4 sm:px-6">
          <p className="text-center text-xs font-medium uppercase tracking-widest text-[var(--text-muted)] mb-3">
            The problem
          </p>
          <h2 className="text-center text-2xl sm:text-4xl font-bold mb-12">
            Tokenized wrappers look identical until you try to sell
          </h2>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-6 tabular-nums">
            <div className="rounded-2xl border border-[var(--status-error)]/20 bg-[var(--status-error)]/5 p-6">
              <div className="text-3xl sm:text-4xl font-bold text-[var(--status-error)] mb-2">
                {skippedCount}
              </div>
              <div className="text-base font-semibold text-[var(--text-primary)] mb-1">
                unpriced or zero-pool wrappers
              </div>
              <p className="text-sm text-[var(--text-secondary)]">
                Automatically flagged and skipped before any split runs so your deposit never lands in a dead token.
              </p>
            </div>

            <div className="rounded-2xl border border-[var(--status-pending)]/25 bg-[var(--status-pending)]/5 p-6">
              <div className="text-3xl sm:text-4xl font-bold text-[var(--status-pending)] mb-2">
                {tsla20k?.disagreement.dollarDiff !== null && tsla20k?.disagreement.dollarDiff !== undefined
                  ? `+$${tsla20k.disagreement.dollarDiff.toFixed(2)}`
                  : "1st vs 2nd"}
              </div>
              <div className="text-base font-semibold text-[var(--text-primary)] mb-1">
                reserve vs. payout disagreement
              </div>
              <p className="text-sm text-[var(--text-secondary)]">
                {tsla20k?.disagreement.summary ??
                  "The biggest pool reserve does not always give the best Jupiter sell quote."}
              </p>
            </div>

            <div className="rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-6">
              <div className="text-3xl sm:text-4xl font-bold text-[var(--text-primary)] mb-2">
                {nvdaWeekend ? `${(nvdaWeekend.weekendToWeekdayRatio * 100).toFixed(1)}%` : "—"}
              </div>
              <div className="text-base font-semibold text-[var(--text-primary)] mb-1">
                weekend equity volume ratio
              </div>
              <p className="text-sm text-[var(--text-secondary)]">
                {nvdaWeekend && tslaWeekend
                  ? `Measured across ${nvdaWeekend.totalCandles} hourly candles (zero-vol included): ${plan60k?.assets.NVDA.pickedSymbol} is ${(nvdaWeekend.weekendToWeekdayRatio * 100).toFixed(1)}% and ${tsla20k?.pickedSymbol} is ${(tslaWeekend.weekendToWeekdayRatio * 100).toFixed(1)}% of weekday volume.`
                  : "Stock pools thin out on weekends (measured for tokenized equities only; omitted for gold)."}
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* ── HOW IT WORKS (RouteDock 4-card grid) ── */}
      <section id="how-it-works" className="py-20 border-t border-[var(--border-default)] bg-[var(--bg-surface)]">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <p className="text-center text-xs font-medium uppercase tracking-widest text-[var(--text-muted)] mb-3">
            The solution
          </p>
          <h2 className="text-center text-2xl sm:text-4xl font-bold mb-12">
            Four deterministic checks before every deposit
          </h2>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
            {[
              {
                icon: <Database className="h-5 w-5 text-[var(--accent)]" />,
                step: "01 · Screen Pools",
                title: "CoinGecko RWA & Depth",
                desc: "Resolves Solana wrapper mints, reads paired USDC reserves, and flags zero-volume pools.",
              },
              {
                icon: <Zap className="h-5 w-5 text-[var(--accent)]" />,
                step: "02 · Quote Exits",
                title: "Jupiter v2/order",
                desc: "Simulates real sell payouts across 8 slice tiers ($500–$100k) and picks the highest USD payout.",
              },
              {
                icon: <Split className="h-5 w-5 text-[var(--accent)]" />,
                step: "03 · Cap & Buffer",
                title: "Strict USDC Overflow",
                desc: "If exit cost exceeds your cap, the slice steps down and excess flows strictly to USDC.",
              },
              {
                icon: <CheckCircle2 className="h-5 w-5 text-[var(--accent)]" />,
                step: "04 · Anchor Receipt",
                title: "Devnet SHA-256 Memo",
                desc: "Settles in 1 atomic Solana Devnet tx with the canonical evidence SHA-256 hash in SPL Memo.",
              },
            ].map((card) => (
              <div
                key={card.step}
                className="rounded-2xl border border-[var(--border-default)] bg-[var(--bg-base)] p-6 space-y-3"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-mono font-medium text-[var(--accent)]">{card.step}</span>
                  {card.icon}
                </div>
                <h3 className="text-base font-semibold text-[var(--text-primary)]">{card.title}</h3>
                <p className="text-sm text-[var(--text-secondary)] leading-relaxed">{card.desc}</p>
              </div>
            ))}
          </div>

          {tsla100k && gold20k && (
            <div className="mt-8 rounded-2xl border border-[var(--border-default)] bg-[var(--bg-base)] p-5 text-xs sm:text-sm text-[var(--text-secondary)] flex flex-wrap items-center justify-between gap-3 tabular-nums">
              <span>
                <strong className="text-[var(--text-primary)]">Dynamic tier switching:</strong> At $20k TSLA picks{" "}
                <strong className="text-[var(--text-primary)]">{tsla20k?.pickedSymbol}</strong>, then{" "}
                {tsla20k?.pickedSymbol === tsla100k.pickedSymbol ? "stays with" : "flips to"}{" "}
                <strong className="text-[var(--text-primary)]">{tsla100k.pickedSymbol}</strong> at $100k; Gold picks{" "}
                <strong className="text-[var(--text-primary)]">{gold20k.pickedSymbol}</strong> at $20k and{" "}
                {gold20k.pickedSymbol === gold50k?.pickedSymbol ? "stays with" : "shifts to"}{" "}
                <strong className="text-[var(--text-primary)]">{gold50k?.pickedSymbol ?? gold20k.pickedSymbol}</strong> at $50k.
              </span>
              <Link href="/app" className="text-[var(--accent)] font-medium hover:underline inline-flex items-center gap-1">
                Try all 8 tiers in Console <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          )}
        </div>
      </section>

      {/* ── FAQ ── */}
      <section id="faq" className="py-20 border-t border-[var(--border-default)]">
        <div className="mx-auto max-w-4xl px-4 sm:px-6 space-y-6">
          <div className="text-center mb-10">
            <p className="text-xs font-medium uppercase tracking-widest text-[var(--text-muted)] mb-3">FAQ</p>
            <h2 className="text-2xl sm:text-3xl font-bold">Plain-language answers</h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {[
              {
                q: "Does this move real mainnet funds?",
                a: "No. Market prices and exit quotes use live Solana data, while all rehearsal deposits run on Solana Devnet using test SPL tokens.",
              },
              {
                q: "Why not just pick the biggest pool?",
                a: "Headline pool reserves can differ from actual aggregator payouts. Comparing Jupiter v2/order output directly avoids lower-payout or stale wrappers.",
              },
              {
                q: "What happens when a slice exceeds my cap?",
                a: "It steps down to the largest quoted tier within your max exit cost cap and routes all remaining USDC strictly into the safe USDC buffer.",
              },
              {
                q: "How do I verify a deposit receipt?",
                a: "Click Verify hash in the Console to recompute SHA-256 of the canonical JSON in your browser and match it against the on-chain Devnet SPL Memo.",
              },
            ].map((item) => (
              <div
                key={item.q}
                className="rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-5 space-y-2"
              >
                <h3 className="text-sm font-semibold text-[var(--text-primary)]">{item.q}</h3>
                <p className="text-xs sm:text-sm text-[var(--text-secondary)] leading-relaxed">{item.a}</p>
              </div>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}

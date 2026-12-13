import Link from "next/link";
import { ArrowRight, ShieldCheck, Split, Clock } from "lucide-react";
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

  const gold20k = plan60k?.assets.GOLD;
  const gold50k = plan150k?.assets.GOLD;
  const nvdaWeekend = plan60k?.assets.NVDA.weekendSignal;
  const tslaWeekend = plan60k?.assets.TSLA.weekendSignal;

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-12 sm:py-16 space-y-12">
      <section className="max-w-3xl space-y-6">
        <div className="inline-flex items-center gap-2 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-800">
          <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{APP_NAME} · Monthly Savings Protection on Solana</span>
        </div>

        <h1 className="text-3xl sm:text-5xl font-semibold tracking-tight text-slate-900 leading-tight">
          Same asset, wildly different exit cost. The agent picks the version you can actually sell.
        </h1>

        <p className="text-base sm:text-lg text-slate-600 leading-relaxed">
          Deposit USDC once a month across tokenized Nvidia, Tesla, and gold. Before any split runs,{" "}
          {APP_NAME} checks real Solana sell quotes and pool depth, skips stale or unquoted wrappers,
          and caps oversized slices into a safe USDC buffer.
        </p>

        <div className="flex flex-wrap items-center gap-4 pt-2">
          <Link
            href="/app"
            className="inline-flex items-center gap-2 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white font-medium px-6 py-3 text-sm transition-colors"
          >
            <span>Open Savings Composer</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
          <span className="text-xs text-slate-500">
            {snap
              ? `Live snapshot quoted at ${snap.serverDate ?? snap.finishedUtc}`
              : "Snapshot loading"}
          </span>
        </div>
      </section>

      {snap && plan60k && plan150k ? (
        <section aria-label="Live market proof callouts" className="grid grid-cols-1 md:grid-cols-3 gap-5">
          <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-3">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-emerald-700">
              <Split className="h-4 w-4" aria-hidden="true" />
              <span>Reserve vs. Real Payout Gap</span>
            </div>
            <p className="text-sm text-slate-700 leading-relaxed tabular-nums">
              {gold20k?.disagreement.summary ??
                `At $20,000, ${gold20k?.pickedSymbol ?? "Gold"} is selected by real Jupiter v2/order payout.`}
            </p>
            <p className="text-xs text-slate-500 tabular-nums">
              At a $50,000 slice, Gold automatically shifts to {gold50k?.pickedSymbol ?? "the highest-payout wrapper"} ($
              {gold50k?.allocatedUsd.toLocaleString("en-US")}).
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-3">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-emerald-700">
              <Clock className="h-4 w-4" aria-hidden="true" />
              <span>Stock Weekend Thinning</span>
            </div>
            <p className="text-sm text-slate-700 leading-relaxed tabular-nums">
              {nvdaWeekend && tslaWeekend
                ? `Across ${nvdaWeekend.totalCandles} hourly candles (including zero-volume hours), ${plan60k.assets.NVDA.pickedSymbol} weekend volume is ${(nvdaWeekend.weekendToWeekdayRatio * 100).toFixed(1)}% of weekday volume, and ${plan60k.assets.TSLA.pickedSymbol} is ${(tslaWeekend.weekendToWeekdayRatio * 100).toFixed(1)}%.`
                : "Stock pools show lower hourly volume on weekends."}
            </p>
            <p className="text-xs text-slate-500">
              Measured for tokenized equities only (omitted for gold).
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-3">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-emerald-700">
              <ShieldCheck className="h-4 w-4" aria-hidden="true" />
              <span>Verifiable Devnet Receipt</span>
            </div>
            <p className="text-sm text-slate-700 leading-relaxed">
              Every rehearsal deposit settles in one atomic Solana Devnet transaction with an SPL Memo
              holding the SHA-256 hash of the exact pricing evidence JSON.
            </p>
            <p className="text-xs text-slate-500">
              Verify any hash directly in your browser against the on-chain Devnet Memo.
            </p>
          </div>
        </section>
      ) : (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-6 text-sm text-amber-900">
          Market snapshot not found yet. Open the composer to refresh live data.
        </div>
      )}
    </div>
  );
}

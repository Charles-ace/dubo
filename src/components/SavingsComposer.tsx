"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Coins,
  ExternalLink,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Wallet,
} from "lucide-react";
import { MetricCard } from "@/components/MetricCard";
import {
  APP_NAME,
  AssetClass,
  DEFAULT_MAX_EXIT_COST_PCT,
  MAX_MAX_EXIT_COST_PCT,
  MIN_MAX_EXIT_COST_PCT,
} from "@/lib/config";
import { sha256Hex } from "@/lib/canonical";
import { evaluateSavingsPlan, SavingsPlanResult } from "@/lib/ranking";
import type { DecisionLogEntry, MarketSnapshot } from "@/lib/snapshot-store";

const PRESET_DEPOSITS = [
  { usd: 1500, sliceLabel: "$500/slice" },
  { usd: 3000, sliceLabel: "$1k/slice" },
  { usd: 7500, sliceLabel: "$2.5k/slice" },
  { usd: 15000, sliceLabel: "$5k/slice" },
  { usd: 30000, sliceLabel: "$10k/slice" },
  { usd: 60000, sliceLabel: "$20k/slice" },
  { usd: 150000, sliceLabel: "$50k/slice" },
  { usd: 300000, sliceLabel: "$100k/slice" },
] as const;

interface DepositResponse {
  signature: string;
  explorerUrl: string;
  recipient: string;
  ephemeralRecipient: boolean;
  sha256: string;
  canonicalJson: string;
  allocation: Record<string, number>;
  picks: Record<string, string | null>;
  remainingSponsorSol: number;
  persistenceNote: string;
  error?: string;
}

interface VerifyState {
  loading: boolean;
  browserSha256?: string;
  onChainMemo?: string | null;
  match?: boolean;
  slot?: number;
  error?: string;
}

export default function SavingsComposer() {
  const [snapshot, setSnapshot] = useState<MarketSnapshot | null>(null);
  const [snapMode, setSnapMode] = useState<"live" | "snapshot">("snapshot");
  const [snapBanner, setSnapBanner] = useState<string | null>(null);
  const [loadingSnap, setLoadingSnap] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [snapError, setSnapError] = useState<string | null>(null);

  const [depositUsd, setDepositUsd] = useState<number>(60000);
  const [rawWeights, setRawWeights] = useState<Record<AssetClass, number>>({
    NVDA: 33.34,
    TSLA: 33.33,
    GOLD: 33.33,
  });
  const [maxExitCostPct, setMaxExitCostPct] = useState<number>(DEFAULT_MAX_EXIT_COST_PCT);

  const [recipientInput, setRecipientInput] = useState("");
  const [depositing, setDepositing] = useState(false);
  const [depositError, setDepositError] = useState<string | null>(null);
  const [depositResult, setDepositResult] = useState<DepositResponse | null>(null);
  const [showCanonical, setShowCanonical] = useState(false);
  const [verifyMap, setVerifyMap] = useState<Record<string, VerifyState>>({});

  const [logEntries, setLogEntries] = useState<DecisionLogEntry[]>([]);
  const [loadingLog, setLoadingLog] = useState(true);

  async function fetchSnapshot(refresh = false) {
    if (refresh) setRefreshing(true);
    else setLoadingSnap(true);
    setSnapError(null);
    try {
      const resp = await fetch(`/api/snapshot${refresh ? "?refresh=1" : ""}`);
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || `HTTP ${resp.status}`);
      setSnapshot(data.snapshot);
      setSnapMode(data.mode);
      setSnapBanner(data.banner ?? null);
    } catch (e) {
      setSnapError(e instanceof Error ? e.message : "Failed to load snapshot.");
    } finally {
      setLoadingSnap(false);
      setRefreshing(false);
    }
  }

  async function fetchLog() {
    setLoadingLog(true);
    try {
      const resp = await fetch("/api/log");
      const data = await resp.json();
      if (resp.ok && Array.isArray(data.entries)) {
        setLogEntries(data.entries);
      }
    } finally {
      setLoadingLog(false);
    }
  }

  useEffect(() => {
    void fetchSnapshot(false);
    void fetchLog();
  }, []);

  const normWeights = useMemo(() => {
    const sum = rawWeights.NVDA + rawWeights.TSLA + rawWeights.GOLD;
    if (sum <= 0) return { NVDA: 0, TSLA: 0, GOLD: 0 };
    return {
      NVDA: rawWeights.NVDA / sum,
      TSLA: rawWeights.TSLA / sum,
      GOLD: rawWeights.GOLD / sum,
    };
  }, [rawWeights]);

  const plan: SavingsPlanResult | null = useMemo(() => {
    if (!snapshot) return null;
    return evaluateSavingsPlan({
      depositUsd,
      weights: normWeights,
      maxExitCostPct,
      cgTokensMulti: snapshot.cgTokensMulti,
      quotesByMintAndBucket: snapshot.quotesByMintAndBucket,
      ohlcvByPool: snapshot.ohlcvByPool,
    });
  }, [snapshot, depositUsd, normWeights, maxExitCostPct]);

  const presetTags = useMemo(() => {
    if (!snapshot) return {} as Record<number, string>;
    const basePlan = evaluateSavingsPlan({
      depositUsd: PRESET_DEPOSITS[0].usd,
      weights: { NVDA: 1 / 3, TSLA: 1 / 3, GOLD: 1 / 3 },
      maxExitCostPct,
      cgTokensMulti: snapshot.cgTokensMulti,
      quotesByMintAndBucket: snapshot.quotesByMintAndBucket,
      ohlcvByPool: snapshot.ohlcvByPool,
    });
    const basePicks = {
      NVDA: basePlan.assets.NVDA.pickedSymbol,
      TSLA: basePlan.assets.TSLA.pickedSymbol,
      GOLD: basePlan.assets.GOLD.pickedSymbol,
    };
    const out: Record<number, string> = {};
    for (const p of PRESET_DEPOSITS) {
      const ev = evaluateSavingsPlan({
        depositUsd: p.usd,
        weights: { NVDA: 1 / 3, TSLA: 1 / 3, GOLD: 1 / 3 },
        maxExitCostPct,
        cgTokensMulti: snapshot.cgTokensMulti,
        quotesByMintAndBucket: snapshot.quotesByMintAndBucket,
        ohlcvByPool: snapshot.ohlcvByPool,
      });
      const tags: string[] = [p.sliceLabel];
      if (ev.usdcBufferUsd > 0 || (["NVDA", "TSLA", "GOLD"] as const).some((a) => ev.assets[a].verdict === "CAP")) {
        tags.push("Cap active");
      }
      if ((["NVDA", "TSLA", "GOLD"] as const).some((a) => ev.assets[a].disagreement.disagreement)) {
        tags.push("Disagreement");
      }
      if (
        (["NVDA", "TSLA", "GOLD"] as const).some(
          (a) => ev.assets[a].pickedSymbol && ev.assets[a].pickedSymbol !== basePicks[a]
        )
      ) {
        tags.push("Winner flip");
      }
      out[p.usd] = tags.join(" · ");
    }
    return out;
  }, [snapshot, maxExitCostPct]);

  async function handleRunDeposit() {
    setDepositing(true);
    setDepositError(null);
    try {
      const resp = await fetch("/api/deposit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          depositUsd,
          weights: normWeights,
          maxExitCostPct,
          recipientAddress: recipientInput.trim() || undefined,
        }),
      });
      const data = (await resp.json()) as DepositResponse;
      if (!resp.ok) {
        throw new Error(data.error || `Deposit failed (HTTP ${resp.status})`);
      }
      setDepositResult(data);
      setShowCanonical(false);
    } catch (e) {
      setDepositError(e instanceof Error ? e.message : "Devnet rehearsal failed.");
    } finally {
      setDepositing(false);
    }
  }

  async function handleVerifyHash(key: string, txSignature: string, canonicalJsonOrSha?: string, expectedSha?: string) {
    setVerifyMap((prev) => ({ ...prev, [key]: { loading: true } }));
    try {
      let browserSha256 = expectedSha ?? "";
      if (canonicalJsonOrSha) {
        browserSha256 = await sha256Hex(canonicalJsonOrSha);
      } else if (expectedSha) {
        const evResp = await fetch(`/api/evidence/${expectedSha}`);
        if (evResp.ok) {
          const evData = await evResp.json();
          if (evData.canonicalJson) {
            browserSha256 = await sha256Hex(evData.canonicalJson);
          }
        }
      }

      const vResp = await fetch(`/api/verify?tx=${encodeURIComponent(txSignature)}`);
      const vData = await vResp.json();
      if (!vResp.ok) throw new Error(vData.error || `HTTP ${vResp.status}`);

      const onChainMemo: string | null = vData.memoText ?? null;
      const match = Boolean(browserSha256 && onChainMemo && browserSha256 === onChainMemo);
      setVerifyMap((prev) => ({
        ...prev,
        [key]: { loading: false, browserSha256, onChainMemo, match, slot: vData.slot },
      }));
    } catch (e) {
      setVerifyMap((prev) => ({
        ...prev,
        [key]: { loading: false, error: e instanceof Error ? e.message : "Verification failed." },
      }));
    }
  }

  if (loadingSnap) {
    return (
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-10 space-y-6" aria-busy="true">
        <div className="h-8 w-72 bg-slate-200 rounded-full animate-pulse" />
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 h-72 bg-white border border-slate-200 rounded-2xl animate-pulse" />
          <div className="h-72 bg-white border border-slate-200 rounded-2xl animate-pulse" />
        </div>
      </div>
    );
  }

  if (snapError || !snapshot || !plan) {
    return (
      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-12">
        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-6 space-y-3">
          <h2 className="text-base font-semibold text-rose-900">Unable to load market snapshot</h2>
          <p className="text-sm text-rose-800">{snapError ?? "Snapshot file missing."}</p>
          <button
            type="button"
            onClick={() => void fetchSnapshot(true)}
            className="rounded-full bg-rose-700 text-white text-xs font-medium px-4 py-2 hover:bg-rose-800 transition-colors"
          >
            Retry Live Refresh
          </button>
        </div>
      </div>
    );
  }

  const assetList: AssetClass[] = ["NVDA", "TSLA", "GOLD"];
  const disagreementAssets = assetList.filter((a) => plan.assets[a].disagreement.disagreement);
  const cappedAssets = assetList.filter((a) => plan.assets[a].verdict === "CAP");
  const totalRwaAllocatedUsd =
    plan.assets.NVDA.allocatedUsd + plan.assets.TSLA.allocatedUsd + plan.assets.GOLD.allocatedUsd;

  return (
    <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-8 space-y-8">
      {/* Console Header Bar (RouteDock DashboardHeader rhythm) */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <h1 className="text-lg sm:text-xl font-bold tracking-tight text-[var(--text-primary)]">
            {APP_NAME} Savings Console
          </h1>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--status-pending)]/40 bg-[var(--status-pending)]/10 px-3 py-0.5 text-xs font-medium text-[var(--status-pending)]">
            Devnet rehearsal · Test tokens (MOCKED)
          </span>
          <span className="text-xs text-[var(--text-muted)] tabular-nums">
            Quoted at {snapshot.serverDate ?? snapshot.finishedUtc}
          </span>
        </div>
        <button
          type="button"
          onClick={() => void fetchSnapshot(true)}
          disabled={refreshing}
          className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-default)] bg-[var(--bg-base)] hover:bg-[var(--bg-subtle)] px-3.5 py-1.5 text-xs font-medium text-[var(--text-secondary)] transition-colors disabled:opacity-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`} aria-hidden="true" />
          <span>{refreshing ? "Refreshing..." : "Refresh Live Quotes"}</span>
        </button>
      </div>

      {snapMode === "snapshot" && snapBanner && (
        <div role="status" className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
          {snapBanner}
        </div>
      )}

      {/* 4-Card MetricCard Strip (ported from RouteDock DashboardMetrics) */}
      <section aria-label="Split summary metrics" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <MetricCard
          label="Monthly Deposit"
          value={`$${depositUsd.toLocaleString("en-US")}`}
          sublabel="Snapped to 8 pre-quoted tiers"
          icon={<Wallet className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />}
        />
        <MetricCard
          label="Protected RWA Split"
          value={`$${totalRwaAllocatedUsd.toLocaleString("en-US")}`}
          sublabel={`${plan.assets.NVDA.pickedSymbol ?? "SKIP"} · ${plan.assets.TSLA.pickedSymbol ?? "SKIP"} · ${plan.assets.GOLD.pickedSymbol ?? "SKIP"}`}
          icon={<Activity className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />}
          live
        />
        <MetricCard
          label="USDC Safety Buffer"
          value={`$${plan.usdcBufferUsd.toLocaleString("en-US")}`}
          sublabel={cappedAssets.length > 0 ? `Capped (${cappedAssets.join(", ")}) overflow` : `Within ${maxExitCostPct.toFixed(2)}% exit cap`}
          icon={<Coins className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />}
        />
        <MetricCard
          label="Receipt Anchor"
          value="Devnet · 1 Tx"
          sublabel="SHA-256 Memo · MOCKED tokens"
          icon={<ShieldCheck className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />}
        />
      </section>

      {/* Above-the-fold Composer + Primary Action Card */}
      <section aria-label="Savings Split Composer" className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left 2 cols: Controls */}
        <div className="lg:col-span-2 rounded-2xl border border-slate-200 bg-white p-6 space-y-6">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div>
              <h1 className="text-xl font-semibold tracking-tight text-slate-900">
                Monthly Savings Split Composer
              </h1>
              <p className="text-xs text-slate-500 mt-0.5">
                {APP_NAME} checks real exit quotes before splitting your deposit across Nvidia, Tesla, and gold.
              </p>
            </div>
            <div className="text-right tabular-nums">
              <div className="text-2xl font-semibold text-slate-900">
                ${depositUsd.toLocaleString("en-US")}
              </div>
              <div className="text-xs text-slate-500">Monthly USDC deposit</div>
            </div>
          </div>

          {/* Preset Deposit Pills */}
          <div className="space-y-2">
            <label htmlFor="deposit-slider" className="block text-xs font-medium text-slate-700">
              Deposit amount (snapped to pre-quoted slice tiers)
            </label>
            <input
              id="deposit-slider"
              type="range"
              min={0}
              max={PRESET_DEPOSITS.length - 1}
              step={1}
              value={Math.max(
                0,
                PRESET_DEPOSITS.findIndex((p) => p.usd === depositUsd)
              )}
              onChange={(e) => setDepositUsd(PRESET_DEPOSITS[Number(e.target.value)].usd)}
              className="w-full accent-emerald-600"
            />
            <div className="flex flex-wrap gap-2 pt-1">
              {PRESET_DEPOSITS.map((preset) => {
                const active = depositUsd === preset.usd;
                const labelTag = presetTags[preset.usd] ?? preset.sliceLabel;
                return (
                  <button
                    key={preset.usd}
                    type="button"
                    onClick={() => setDepositUsd(preset.usd)}
                    className={`rounded-full px-3 py-1 text-xs font-medium transition-colors tabular-nums ${
                      active
                        ? "bg-emerald-600 text-white"
                        : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                    }`}
                  >
                    ${preset.usd.toLocaleString("en-US")}{" "}
                    <span className={active ? "text-emerald-100" : "text-slate-500"}>
                      ({labelTag})
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Target Weights + Exit Cost Cap */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 pt-2 border-t border-slate-100">
            <div className="space-y-3">
              <div className="text-xs font-medium text-slate-700">
                Target mix (normalized to 100%)
              </div>
              {assetList.map((asset) => {
                const pct = Math.round(normWeights[asset] * 100);
                const dec = plan.assets[asset];
                const upperTiered =
                  dec.requestedSliceUsd > 0 && dec.requestedSliceUsd !== dec.quotedBucketUsd;
                return (
                  <div key={asset} className="space-y-1">
                    <div className="flex justify-between text-xs tabular-nums">
                      <span className="font-medium text-slate-800">{asset}</span>
                      <span className="text-slate-600">
                        {pct}% (${dec.requestedSliceUsd.toLocaleString("en-US")}
                        {upperTiered ? ` · quoted at $${dec.quotedBucketUsd.toLocaleString("en-US")} tier` : ""})
                      </span>
                    </div>
                    <input
                      aria-label={`${asset} weight`}
                      type="range"
                      min={0}
                      max={100}
                      value={rawWeights[asset]}
                      onChange={(e) =>
                        setRawWeights((prev) => ({ ...prev, [asset]: Number(e.target.value) }))
                      }
                      className="w-full accent-emerald-600"
                    />
                  </div>
                );
              })}
            </div>

            <div className="space-y-3">
              <div className="flex justify-between text-xs tabular-nums">
                <label htmlFor="cap-slider" className="font-medium text-slate-700">
                  Max exit cost cap
                </label>
                <span className="font-semibold text-emerald-700">{maxExitCostPct.toFixed(2)}%</span>
              </div>
              <input
                id="cap-slider"
                type="range"
                min={MIN_MAX_EXIT_COST_PCT}
                max={MAX_MAX_EXIT_COST_PCT}
                step={0.05}
                value={maxExitCostPct}
                onChange={(e) => setMaxExitCostPct(Number(e.target.value))}
                className="w-full accent-emerald-600"
              />
              <div className="flex gap-2">
                {[0.3, 1.0, 2.0].map((v) => (
                  <button
                    key={v}
                    type="button"
                    onClick={() => setMaxExitCostPct(v)}
                    className={`rounded-full px-2.5 py-0.5 text-xs tabular-nums ${
                      Math.abs(maxExitCostPct - v) < 0.01
                        ? "bg-slate-900 text-white"
                        : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                    }`}
                  >
                    {v.toFixed(2)}% {v === 1.0 ? "(Default)" : ""}
                  </button>
                ))}
              </div>
              <p className="text-xs text-slate-500 leading-relaxed">
                Any slice exceeding this cap steps down to a safer tier; overflow routes strictly to
                the USDC buffer.
              </p>
            </div>
          </div>

          {/* Before / After Allocation Strip */}
          <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 grid grid-cols-2 sm:grid-cols-4 gap-3 tabular-nums">
            {assetList.map((asset) => {
              const dec = plan.assets[asset];
              return (
                <div key={asset}>
                  <div className="text-xs text-slate-500">
                    {asset} ({dec.verdict})
                  </div>
                  <div className="text-base font-semibold text-slate-900">
                    ${dec.allocatedUsd.toLocaleString("en-US")}
                  </div>
                  <div className="text-xs text-emerald-700">{dec.pickedSymbol ?? "Skipped"}</div>
                </div>
              );
            })}
            <div>
              <div className="text-xs text-slate-500">USDC Buffer</div>
              <div className="text-base font-semibold text-slate-900">
                ${plan.usdcBufferUsd.toLocaleString("en-US")}
              </div>
              <div className="text-xs text-slate-600">Safe overflow</div>
            </div>
          </div>
        </div>

        {/* Right col: Primary Action Card */}
        <div className="rounded-2xl border border-slate-200 bg-white p-6 flex flex-col justify-between space-y-5">
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-slate-900">Run this month&apos;s deposit</h2>
              <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-medium text-slate-700">
                MOCKED · Devnet
              </span>
            </div>

            <p className="text-xs text-slate-600 leading-relaxed">
              Executes one atomic Solana Devnet transaction using server-recomputed splits, test
              SPL mints, and an SPL Memo containing the SHA-256 hash of the pricing evidence.
            </p>

            <div className="space-y-1.5">
              <label htmlFor="recipient-input" className="block text-xs font-medium text-slate-700">
                Optional Devnet recipient (blank = ephemeral zero-SOL address)
              </label>
              <input
                id="recipient-input"
                type="text"
                value={recipientInput}
                onChange={(e) => setRecipientInput(e.target.value)}
                placeholder="Base58 Solana address (optional)"
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
            </div>

            <button
              type="button"
              onClick={() => void handleRunDeposit()}
              disabled={depositing}
              className="w-full rounded-full bg-emerald-600 hover:bg-emerald-700 text-white font-medium py-2.5 px-4 text-sm transition-colors disabled:opacity-50"
            >
              {depositing ? "Settling on Solana Devnet..." : "Run this month's deposit"}
            </button>

            {depositError && (
              <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">
                {depositError}
              </div>
            )}
          </div>

          {depositResult && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-4 space-y-2.5 text-xs">
              <div className="flex items-center justify-between font-semibold text-emerald-900">
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="h-4 w-4 text-emerald-600" aria-hidden="true" />
                  Settled in 1 Devnet tx
                </span>
                <a
                  href={depositResult.explorerUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-emerald-700 hover:underline"
                >
                  Explorer <ExternalLink className="h-3 w-3" aria-hidden="true" />
                </a>
              </div>

              <div className="text-slate-700 break-all">
                Recipient: <span className="font-mono">{depositResult.recipient}</span>
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() =>
                    void handleVerifyHash(
                      "latest",
                      depositResult.signature,
                      depositResult.canonicalJson,
                      depositResult.sha256
                    )
                  }
                  className="rounded-full bg-slate-900 text-white px-3 py-1 text-xs font-medium hover:bg-slate-800"
                >
                  Verify hash
                </button>
                <a
                  href={`/api/evidence/${depositResult.sha256}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="rounded-full border border-slate-300 bg-white px-3 py-1 text-xs text-slate-700 hover:bg-slate-50"
                >
                  /api/evidence
                </a>
                <button
                  type="button"
                  onClick={() => setShowCanonical((s) => !s)}
                  className="inline-flex items-center gap-1 text-slate-600 hover:text-slate-900"
                >
                  {showCanonical ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                  Evidence JSON
                </button>
              </div>

              {verifyMap["latest"] && (
                <div className="rounded-lg bg-white border border-slate-200 p-2.5 space-y-1 font-mono text-[11px] break-all">
                  {verifyMap["latest"].loading ? (
                    <span>Verifying on Devnet...</span>
                  ) : verifyMap["latest"].error ? (
                    <span className="text-rose-700">{verifyMap["latest"].error}</span>
                  ) : (
                    <>
                      <div>browserSha256: {verifyMap["latest"].browserSha256}</div>
                      <div>onChainMemo:   {verifyMap["latest"].onChainMemo}</div>
                      <div className={verifyMap["latest"].match ? "text-emerald-700 font-semibold" : "text-rose-700"}>
                        match: {String(verifyMap["latest"].match)} (slot {verifyMap["latest"].slot})
                      </div>
                    </>
                  )}
                </div>
              )}

              {showCanonical && (
                <pre className="max-h-40 overflow-auto rounded-lg bg-slate-900 text-slate-100 p-2.5 text-[11px]">
                  {depositResult.canonicalJson}
                </pre>
              )}

              <p className="text-[11px] text-slate-500">{depositResult.persistenceNote}</p>
            </div>
          )}
        </div>
      </section>

      {/* Refusal & Reserve Disagreement Highlight */}
      {(disagreementAssets.length > 0 || cappedAssets.length > 0) && (
        <section
          aria-label="Refusal and Reserve Disagreement Highlight"
          className="rounded-2xl border border-emerald-200 bg-emerald-50/50 p-5 space-y-2"
        >
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-emerald-800">
            <Sparkles className="h-4 w-4" aria-hidden="true" />
            <span>Protection Triggered on This Split</span>
          </div>
          {disagreementAssets.map((a) => (
            <p key={a} className="text-sm text-slate-800 tabular-nums">
              <strong>DISAGREEMENT ({a}):</strong> {plan.assets[a].disagreement.summary}
            </p>
          ))}
          {cappedAssets.map((a) => (
            <p key={a} className="text-sm text-slate-800 tabular-nums">
              <strong>CAP ({a}):</strong> {plan.assets[a].reason}
            </p>
          ))}
        </section>
      )}

      {/* Per-Asset Wrapper Breakdown */}
      <section aria-label="Per-asset wrapper breakdown" className="space-y-6">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold text-slate-900">Wrapper Evaluation Breakdown</h2>
          <span className="text-xs text-slate-500">
            Data by Coingecko API · Exit quotes by Jupiter Swap v2 (read-only)
          </span>
        </div>

        {assetList.map((asset) => {
          const dec = plan.assets[asset];
          return (
            <div key={asset} className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2.5">
                  <h3 className="text-base font-semibold text-slate-900">{asset}</h3>
                  <span className="rounded-full bg-emerald-100 text-emerald-800 px-2.5 py-0.5 text-xs font-medium">
                    {dec.verdict} {dec.pickedSymbol ? `· ${dec.pickedSymbol}` : ""}
                  </span>
                  {dec.disagreement.disagreement && (
                    <span className="rounded-full bg-amber-100 text-amber-900 px-2.5 py-0.5 text-xs font-medium">
                      DISAGREEMENT
                    </span>
                  )}
                </div>
                {dec.weekendSignal && (
                  <div className="text-xs text-slate-600 tabular-nums">
                    Weekend/Weekday vol ratio:{" "}
                    <strong>{(dec.weekendSignal.weekendToWeekdayRatio * 100).toFixed(1)}%</strong> (
                    {dec.weekendSignal.zeroVolCandles}/{dec.weekendSignal.totalCandles} zero-vol hrs)
                  </div>
                )}
              </div>

              <div className="px-6 py-3 bg-slate-50/70 border-b border-slate-100 text-xs text-slate-700">
                {dec.reason}
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                    <tr>
                      <th className="py-2.5 px-4 font-medium">Wrapper</th>
                      <th className="py-2.5 px-4 font-medium">Paired USDC Reserve</th>
                      <th className="py-2.5 px-4 font-medium">Top Pool / DEX</th>
                      <th className="py-2.5 px-4 font-medium">Jupiter v2 Out</th>
                      <th className="py-2.5 px-4 font-medium">Effective Exit Cost</th>
                      <th className="py-2.5 px-4 font-medium">Verdict / Reason</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 tabular-nums">
                    {dec.candidates.map((c) => {
                      const isPick = c.symbol === dec.pickedSymbol && dec.verdict !== "SKIP";
                      const isStale = c.zeroVolRatio !== null && c.zeroVolRatio > 0.5;
                      return (
                        <tr key={c.mint} className={isPick ? "bg-emerald-50/40" : ""}>
                          <td className="py-3 px-4 font-medium text-slate-900">
                            <div>{c.symbol}</div>
                            {isStale && (
                              <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 text-amber-900 px-2 py-0.5 text-[10px] mt-1">
                                <AlertTriangle className="h-2.5 w-2.5" aria-hidden="true" />
                                Stale pool ({((c.zeroVolRatio ?? 0) * 100).toFixed(0)}% zero-vol)
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-4 text-slate-700">
                            {c.pairedUsdcReserveUsd > 0
                              ? `$${c.pairedUsdcReserveUsd.toLocaleString("en-US")}`
                              : c.nonUsdcTopPool
                                ? "Non-USDC top pool"
                                : "No pool"}
                          </td>
                          <td className="py-3 px-4 text-slate-600">
                            {c.topPoolDex ? `${c.topPoolDex} (${c.topPoolName ?? ""})` : "—"}
                          </td>
                          <td className="py-3 px-4 font-medium text-slate-900">
                            {c.outUsd !== null ? `$${c.outUsd.toLocaleString("en-US", { minimumFractionDigits: 2 })}` : "—"}
                          </td>
                          <td className="py-3 px-4">
                            {c.effectiveExitCostPct !== null ? (
                              <div>
                                <div className="font-semibold text-slate-900">
                                  {c.effectiveExitCostPct.toFixed(3)}%
                                </div>
                                <div className="text-[11px] text-slate-500">
                                  router {c.routerImpactPct?.toFixed(3)}% · vs CG {c.shortfallVsCgPct?.toFixed(3)}%
                                </div>
                              </div>
                            ) : (
                              "—"
                            )}
                          </td>
                          <td className="py-3 px-4">
                            {isPick ? (
                              <span className="text-emerald-700 font-medium">
                                {dec.verdict === "CAP" ? "Capped & Picked" : "Picked (highest payout)"}
                              </span>
                            ) : c.status === "SKIP" ? (
                              <span className="text-rose-700">SKIP: {c.skipReason}</span>
                            ) : (
                              <span className="text-slate-500">Eligible (lower payout)</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          );
        })}
      </section>

      {/* Automated Decision Log & Standing Order */}
      <section aria-label="Automated Decision Log and Standing Order" className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-emerald-600" aria-hidden="true" />
            <h2 className="text-base font-semibold text-slate-900">
              Automated Decision Log &amp; Standing Order
            </h2>
          </div>
          <span className="rounded-full bg-amber-50 border border-amber-200 px-2.5 py-0.5 text-[11px] font-medium text-amber-900">
            MOCKED · Accelerated clock (1 &quot;month&quot; every 6h)
          </span>
        </div>

        {loadingLog ? (
          <div className="h-24 bg-slate-100 rounded-xl animate-pulse" />
        ) : logEntries.length === 0 ? (
          <div className="text-xs text-slate-500 py-4">No decision log entries recorded yet.</div>
        ) : (
          <div className="divide-y divide-slate-100">
            {logEntries.map((entry) => {
              const vState = verifyMap[entry.id];
              return (
                <div key={entry.id} className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-mono text-slate-500">{entry.timestampUtc}</span>
                      <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] text-slate-700">
                        {entry.clockMode === "MOCKED_ACCELERATED_6H" ? "Standing Order (MOCKED 6h)" : "Snapshot Check"}
                      </span>
                    </div>
                    <p className="text-xs text-slate-800">{entry.summary}</p>
                    {vState && !vState.loading && (
                      <div className="text-[11px] font-mono text-slate-600 break-all">
                        {vState.error
                          ? `Verify error: ${vState.error}`
                          : `match=${String(vState.match)} · browser=${vState.browserSha256?.slice(0, 16)}… · memo=${vState.onChainMemo?.slice(0, 16)}…`}
                      </div>
                    )}
                  </div>
                  {entry.txSignature && entry.explorerUrl && (
                    <div className="flex items-center gap-2 shrink-0">
                      <a
                        href={entry.explorerUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded-full border border-slate-300 px-3 py-1 text-xs text-slate-700 hover:bg-slate-50"
                      >
                        Explorer <ExternalLink className="h-3 w-3" aria-hidden="true" />
                      </a>
                      <button
                        type="button"
                        onClick={() =>
                          void handleVerifyHash(entry.id, entry.txSignature!, undefined, entry.sha256)
                        }
                        className="rounded-full bg-slate-900 text-white px-3 py-1 text-xs font-medium hover:bg-slate-800"
                      >
                        {vState?.loading ? "Checking..." : "Verify hash"}
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}

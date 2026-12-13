"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  RefreshCw,
} from "lucide-react";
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
  { usd: 1500, group: "Monthly saver", sliceLabel: "$500/slice" },
  { usd: 3000, group: "Monthly saver", sliceLabel: "$1k/slice" },
  { usd: 7500, group: "Monthly saver", sliceLabel: "$2.5k/slice" },
  { usd: 15000, group: "Monthly saver", sliceLabel: "$5k/slice" },
  { usd: 30000, group: "Stress test", sliceLabel: "$10k/slice" },
  { usd: 60000, group: "Stress test", sliceLabel: "$20k/slice" },
  { usd: 150000, group: "Stress test", sliceLabel: "$50k/slice" },
  { usd: 300000, group: "Stress test", sliceLabel: "$100k/slice" },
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

  const [depositUsd, setDepositUsd] = useState<number>(15000);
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
      if (resp.status === 429) {
        throw new Error(data.error ? `${data.error} Wait ~60 seconds and retry.` : "Rate limited — wait ~60 seconds and retry.");
      }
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

  function handleDownloadJson(canonicalJson: string, sha256: string) {
    const blob = new Blob([canonicalJson], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `dubo-evidence-${sha256.slice(0, 12)}.json`;
    a.click();
    URL.revokeObjectURL(url);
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
      <div className="frame" style={{ paddingTop: 32, paddingBottom: 64 }} aria-busy="true">
        <div className="skeleton-bar" style={{ width: 240, height: 24, marginBottom: 24 }} />
        <div className="detail">
          <div className="panel" style={{ height: 320 }} />
          <div className="card buy-card" style={{ height: 320 }} />
        </div>
      </div>
    );
  }

  if (snapError || !snapshot || !plan) {
    return (
      <div className="frame" style={{ paddingTop: 48, paddingBottom: 64 }}>
        <div className="panel" style={{ padding: 28, maxWidth: 560 }}>
          <h2 className="t-h3">Unable to load market snapshot</h2>
          <p className="t-small secondary" style={{ marginTop: 8 }}>{snapError ?? "Snapshot file missing."}</p>
          <button
            type="button"
            onClick={() => void fetchSnapshot(true)}
            className="btn btn-primary"
            style={{ marginTop: 16 }}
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

  return (
    <div className="frame" style={{ paddingTop: 24, paddingBottom: 48 }}>
      {/* Skyback Workspace Header */}
      <div className="workspace-head">
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 10 }}>
            <h1 className="t-h2">{APP_NAME} Savings Console</h1>
            <span className="net-chip">
              <span className="dot wait" aria-hidden="true" />
              Devnet rehearsal · Test tokens (MOCKED)
            </span>
          </div>
          <div className="t-small muted tabular-nums">
            Quoted at {snapshot.serverDate ?? snapshot.finishedUtc} · Data by{" "}
            <a
              href="https://www.coingecko.com/en/api"
              target="_blank"
              rel="noopener noreferrer"
              className="link"
            >
              Coingecko API
            </a>{" "}
            &amp; Jupiter Swap v2 (read-only)
          </div>
        </div>

        <button
          type="button"
          onClick={() => void fetchSnapshot(true)}
          disabled={refreshing}
          className="btn btn-secondary"
        >
          <RefreshCw className={`h-4 w-4 ${refreshing ? "animate-spin" : ""}`} aria-hidden="true" />
          <span>{refreshing ? "Refreshing..." : "Refresh quotes"}</span>
        </button>
      </div>

      {snapMode === "snapshot" && snapBanner && (
        <div role="status" className="banner banner-warning" style={{ marginBottom: 24 }}>
          {snapBanner}
        </div>
      )}

      {/* Skyback .detail two-column workspace: Left Controls/Tables + Right Sticky .inspector .buy-card */}
      <div className="detail">
        <div style={{ display: "flex", flexDirection: "column", gap: 28 }}>
          {/* Composer Panel */}
          <section aria-label="Savings Split Composer" className="panel" style={{ padding: 24 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 16, flexWrap: "wrap", marginBottom: 20 }}>
              <div>
                <h2 className="t-h3">Monthly Savings Split</h2>
                <p className="t-small secondary" style={{ marginTop: 4 }}>
                  Snapped to 8 pre-quoted Jupiter slice tiers ($500–$100k per asset).
                </p>
              </div>
              <div style={{ textAlign: "right" }}>
                <div className="number-xl tabular-nums">${depositUsd.toLocaleString("en-US")}</div>
                <div className="t-label muted">Monthly USDC deposit</div>
              </div>
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <label htmlFor="deposit-slider" className="t-label secondary">
                Deposit amount
              </label>
              <input
                id="deposit-slider"
                type="range"
                className="apple-range"
                min={0}
                max={PRESET_DEPOSITS.length - 1}
                step={1}
                value={Math.max(0, PRESET_DEPOSITS.findIndex((p) => p.usd === depositUsd))}
                onChange={(e) => setDepositUsd(PRESET_DEPOSITS[Number(e.target.value)].usd)}
              />
              <div style={{ display: "flex", flexDirection: "column", gap: 8, paddingTop: 4 }}>
                {(["Monthly saver", "Stress test"] as const).map((group) => (
                  <div key={group} style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 6 }}>
                    <span className="t-label muted" style={{ minWidth: 92 }}>{group}:</span>
                    {PRESET_DEPOSITS.filter((p) => p.group === group).map((preset) => {
                      const active = depositUsd === preset.usd;
                      const labelTag = presetTags[preset.usd] ?? preset.sliceLabel;
                      return (
                        <button
                          key={preset.usd}
                          type="button"
                          onClick={() => setDepositUsd(preset.usd)}
                          className={`tag ${active ? "tag-ink" : ""}`}
                          style={{ cursor: "pointer", height: 28, padding: "0 10px" }}
                        >
                          ${preset.usd.toLocaleString("en-US")} ({labelTag})
                        </button>
                      );
                    })}
                  </div>
                ))}
                <p className="t-label muted" style={{ marginTop: 2 }}>
                  Tip: Try the Stress test tiers labeled &quot;Winner flip&quot; or lower the Max exit cost cap to watch overflow move to USDC.
                </p>
              </div>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 24, marginTop: 24, paddingTop: 20, borderTop: "1px solid var(--border)" }}>
              <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                <div className="t-label secondary">Target mix (normalized to 100%)</div>
                {assetList.map((asset) => {
                  const pct = Math.round(normWeights[asset] * 100);
                  const dec = plan.assets[asset];
                  const upperTiered = dec.requestedSliceUsd > 0 && dec.requestedSliceUsd !== dec.quotedBucketUsd;
                  return (
                    <div key={asset}>
                      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13 }} className="tabular-nums">
                        <strong>{asset}</strong>
                        <span className="secondary">
                          {pct}% (${dec.requestedSliceUsd.toLocaleString("en-US")}
                          {upperTiered ? ` · quoted $${dec.quotedBucketUsd.toLocaleString("en-US")}` : ""})
                        </span>
                      </div>
                      <input
                        aria-label={`${asset} weight`}
                        type="range"
                        className="apple-range"
                        min={0}
                        max={100}
                        value={rawWeights[asset]}
                        onChange={(e) => setRawWeights((prev) => ({ ...prev, [asset]: Number(e.target.value) }))}
                      />
                    </div>
                  );
                })}
              </div>

              <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                <div style={{ display: "flex", justifyContent: "space-between" }} className="tabular-nums">
                  <label htmlFor="cap-slider" className="t-label secondary">Max exit cost cap</label>
                  <strong style={{ color: "var(--accent)" }}>{maxExitCostPct.toFixed(2)}%</strong>
                </div>
                <input
                  id="cap-slider"
                  type="range"
                  className="apple-range"
                  min={MIN_MAX_EXIT_COST_PCT}
                  max={MAX_MAX_EXIT_COST_PCT}
                  step={0.05}
                  value={maxExitCostPct}
                  onChange={(e) => setMaxExitCostPct(Number(e.target.value))}
                />
                <div style={{ display: "flex", gap: 8 }}>
                  {[0.3, 1.0, 2.0].map((v) => (
                    <button
                      key={v}
                      type="button"
                      onClick={() => setMaxExitCostPct(v)}
                      className={`tag ${Math.abs(maxExitCostPct - v) < 0.01 ? "tag-ink" : ""}`}
                      style={{ cursor: "pointer" }}
                    >
                      {v.toFixed(2)}% {v === 1.0 ? "(Default)" : ""}
                    </button>
                  ))}
                </div>
                <p className="t-small muted">
                  Slices above this cap step down to a safer tier; overflow routes strictly to USDC.
                </p>
              </div>
            </div>

            {/* Live Enoch-style allocation & USDC overflow bar */}
            <div style={{ marginTop: 22, paddingTop: 18, borderTop: "1px solid var(--border)", display: "flex", flexDirection: "column", gap: 10 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }} className="t-label secondary tabular-nums">
                <span>Live allocation mix</span>
                <span>
                  NVDA ${plan.assets.NVDA.allocatedUsd.toLocaleString("en-US")} · TSLA ${plan.assets.TSLA.allocatedUsd.toLocaleString("en-US")} · GOLD ${plan.assets.GOLD.allocatedUsd.toLocaleString("en-US")} · USDC buffer ${plan.usdcBufferUsd.toLocaleString("en-US")}
                </span>
              </div>
              <div className="split-bar" role="img" aria-label="Live allocation split bar">
                {plan.assets.NVDA.allocatedUsd > 0 && (
                  <div className="split-seg split-nvda" style={{ width: `${(plan.assets.NVDA.allocatedUsd / depositUsd) * 100}%` }} />
                )}
                {plan.assets.TSLA.allocatedUsd > 0 && (
                  <div className="split-seg split-tsla" style={{ width: `${(plan.assets.TSLA.allocatedUsd / depositUsd) * 100}%` }} />
                )}
                {plan.assets.GOLD.allocatedUsd > 0 && (
                  <div className="split-seg split-gold" style={{ width: `${(plan.assets.GOLD.allocatedUsd / depositUsd) * 100}%` }} />
                )}
                {plan.usdcBufferUsd > 0 && (
                  <div className="split-seg split-usdc" style={{ width: `${(plan.usdcBufferUsd / depositUsd) * 100}%` }} />
                )}
              </div>
            </div>
          </section>

          {/* Disagreement / CAP Highlight */}
          {(disagreementAssets.length > 0 || cappedAssets.length > 0) && (
            <section aria-label="Refusal and Reserve Disagreement Highlight" className="banner banner-success" style={{ flexDirection: "column", alignItems: "flex-start", gap: 6, padding: 16 }}>
              {disagreementAssets.map((a) => (
                <div key={a} className="t-small tabular-nums">
                  <strong>DISAGREEMENT ({a}):</strong> {plan.assets[a].disagreement.summary}
                </div>
              ))}
              {cappedAssets.map((a) => (
                <div key={a} className="t-small tabular-nums">
                  <strong>CAP ({a}):</strong> {plan.assets[a].reason}
                </div>
              ))}
            </section>
          )}

          {/* Per-Asset Wrapper Breakdown */}
          <section aria-label="Per-asset wrapper breakdown" style={{ display: "flex", flexDirection: "column", gap: 20 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", flexWrap: "wrap", gap: 8 }}>
              <h2 className="t-h3">Wrapper Evaluation Breakdown</h2>
              <span className="t-label muted">Data by Coingecko API · Exit quotes by Jupiter Swap v2</span>
            </div>

            {assetList.map((asset) => {
              const dec = plan.assets[asset];
              return (
                <div key={asset} className="panel" style={{ padding: 20 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10, marginBottom: 10 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                      <h3 className="t-h3">{asset}</h3>
                      <span className={`tag ${dec.verdict === "PICK" ? "tag-success" : dec.verdict === "CAP" ? "tag-warning" : "tag-danger"}`}>
                        {dec.verdict} {dec.pickedSymbol ? `· ${dec.pickedSymbol}` : ""}
                      </span>
                      {dec.disagreement.disagreement && (
                        <span className="tag tag-warning">DISAGREEMENT</span>
                      )}
                    </div>
                    {dec.weekendSignal && (
                      <span className="t-label secondary tabular-nums">
                        Weekend/Weekday vol ratio:{" "}
                        <strong>{(dec.weekendSignal.weekendToWeekdayRatio * 100).toFixed(1)}%</strong> (
                        {dec.weekendSignal.zeroVolCandles}/{dec.weekendSignal.totalCandles} zero-vol hrs)
                      </span>
                    )}
                  </div>

                  <p className="t-small secondary" style={{ marginBottom: 14 }}>{dec.reason}</p>

                  <table className="table stack tabular-nums">
                    <thead>
                      <tr>
                        <th>Wrapper</th>
                        <th>Direct USDC pool</th>
                        <th>Top Pool / DEX</th>
                        <th>Quoted payout</th>
                        <th>Exit cost</th>
                        <th>Decision</th>
                      </tr>
                    </thead>
                    <tbody>
                      {dec.candidates.map((c) => {
                        const isPick = c.symbol === dec.pickedSymbol && dec.verdict !== "SKIP";
                        const isStale = c.zeroVolRatio !== null && c.zeroVolRatio > 0.5;
                        return (
                          <tr key={c.mint}>
                            <td data-label="Wrapper" style={{ fontWeight: 600 }}>
                              <div>{c.symbol}</div>
                              {isStale && (
                                <span className="tag tag-warning" style={{ marginTop: 4 }}>
                                  <AlertTriangle size={12} aria-hidden="true" />
                                  Stale ({((c.zeroVolRatio ?? 0) * 100).toFixed(0)}% zero-vol)
                                </span>
                              )}
                            </td>
                            <td data-label="Direct USDC pool">
                              {c.pairedUsdcReserveUsd > 0
                                ? `$${c.pairedUsdcReserveUsd.toLocaleString("en-US")}`
                                : c.nonUsdcTopPool
                                  ? "Non-USDC top pool"
                                  : "No pool"}
                            </td>
                            <td data-label="Top Pool / DEX" className="secondary">
                              {c.topPoolDex ? `${c.topPoolDex} (${c.topPoolName ?? ""})` : "—"}
                            </td>
                            <td data-label="Quoted payout" style={{ fontWeight: 600 }}>
                              {c.outUsd !== null ? `$${c.outUsd.toLocaleString("en-US", { minimumFractionDigits: 2 })}` : "—"}
                              {c.router && (
                                <div className="t-label muted" style={{ fontWeight: 400 }}>{c.router}</div>
                              )}
                            </td>
                            <td data-label="Exit cost">
                              {c.effectiveExitCostPct !== null ? (
                                <div>
                                  <div style={{ fontWeight: 600 }}>{c.effectiveExitCostPct.toFixed(3)}%</div>
                                  <div className="t-label muted">
                                    router {c.routerImpactPct?.toFixed(3)}% · vs CG {c.shortfallVsCgPct?.toFixed(3)}%
                                  </div>
                                </div>
                              ) : (
                                "—"
                              )}
                            </td>
                            <td data-label="Decision">
                              {isPick ? (
                                <span style={{ color: "var(--success)", fontWeight: 600 }}>
                                  {dec.verdict === "CAP" ? "Capped & Picked" : "Picked (highest payout)"}
                                </span>
                              ) : c.status === "SKIP" ? (
                                <span style={{ color: "var(--danger)" }}>SKIP: {c.skipReason}</span>
                              ) : (
                                <span className="muted">Eligible (lower payout)</span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              );
            })}
          </section>

          {/* Automated Decision Log & Standing Order */}
          <section aria-label="Automated Decision Log and Standing Order" className="panel" style={{ padding: 24 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10, marginBottom: 16 }}>
              <h2 className="t-h3">Automated Decision Log &amp; Standing Order</h2>
              <span className="tag tag-warning">MOCKED · Accelerated clock (1 &quot;month&quot; every 6h)</span>
            </div>

            {loadingLog ? (
              <div className="skeleton-bar" style={{ width: "100%", height: 64 }} />
            ) : logEntries.length === 0 ? (
              <p className="t-small muted">No decision log entries recorded yet.</p>
            ) : (
              <div>
                {logEntries.map((entry) => {
                  const vState = verifyMap[entry.id];
                  return (
                    <div key={entry.id} className="queue-row">
                      <div>
                        <span className="tag">
                          {entry.clockMode === "MOCKED_ACCELERATED_6H" ? "Standing Order (MOCKED 6h)" : "Snapshot Check"}
                        </span>
                        <div className="mono muted" style={{ fontSize: 11, marginTop: 4 }}>{entry.timestampUtc}</div>
                      </div>
                      <div style={{ minWidth: 0 }}>
                        <div className="t-small">{entry.summary}</div>
                        {vState && !vState.loading && (
                          <div className="mono muted" style={{ fontSize: 12, marginTop: 4, overflowWrap: "anywhere" }}>
                            {vState.error
                              ? `Verify error: ${vState.error}`
                              : `match=${String(vState.match)} · browser=${vState.browserSha256?.slice(0, 16)}… · memo=${vState.onChainMemo?.slice(0, 16)}…`}
                          </div>
                        )}
                      </div>
                      {entry.txSignature && entry.explorerUrl ? (
                        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                          <a
                            href={entry.explorerUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="btn btn-secondary"
                            style={{ minHeight: 36, padding: "0 12px", fontSize: 13 }}
                          >
                            Explorer <ExternalLink size={13} aria-hidden="true" />
                          </a>
                          <button
                            type="button"
                            onClick={() => void handleVerifyHash(entry.id, entry.txSignature!, undefined, entry.sha256)}
                            className="btn btn-primary"
                            style={{ minHeight: 36, padding: "0 14px", fontSize: 13 }}
                          >
                            {vState?.loading ? "Checking..." : "Verify hash"}
                          </button>
                        </div>
                      ) : <div />}
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>

        {/* Right Sticky Inspector: Skyback .card.buy-card */}
        <aside className="inspector">
          <div className="card buy-card">
            <div className="item">
              <div className="row">
                <span style={{ fontWeight: 600 }}>Run this month&apos;s deposit</span>
                <span className="mono muted" style={{ fontSize: 12 }}>devnet</span>
              </div>
              <div className="number-xl tabular-nums" style={{ marginTop: 8 }}>
                ${depositUsd.toLocaleString("en-US")}
              </div>
              <div className="t-label muted">Max exit cost cap: {maxExitCostPct.toFixed(2)}%</div>
            </div>

            <div className="lines tabular-nums">
              {assetList.map((asset) => {
                const dec = plan.assets[asset];
                return (
                  <div key={asset} className="row t-small">
                    <span className="secondary">
                      {asset} ({dec.pickedSymbol ?? "SKIP"})
                    </span>
                    <span className="mono">${dec.allocatedUsd.toLocaleString("en-US")}</span>
                  </div>
                );
              })}
              <div className="row t-small">
                <span className="secondary">USDC safety buffer</span>
                <span className="mono">${plan.usdcBufferUsd.toLocaleString("en-US")}</span>
              </div>
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <label htmlFor="recipient-input" className="t-label secondary">
                Optional Devnet recipient (leave blank to create a throwaway zero-SOL Devnet address)
              </label>
              <input
                id="recipient-input"
                type="text"
                className="input"
                value={recipientInput}
                onChange={(e) => setRecipientInput(e.target.value)}
                placeholder="Base58 Solana address (optional)"
              />
              <button
                type="button"
                onClick={() => void handleRunDeposit()}
                disabled={depositing}
                className="btn btn-primary btn-block btn-lg"
              >
                {depositing ? "Confirming on Solana Devnet..." : "Run this month's deposit"}
              </button>
              <p className="netline">MOCKED · Devnet test tokens. No wallet needed.</p>
            </div>

            {depositError && (
              <div role="alert" className="banner banner-danger" style={{ marginTop: 14 }}>
                {depositError}
              </div>
            )}

            {depositResult && (
              <div className="inset" style={{ marginTop: 16, padding: 14, display: "flex", flexDirection: "column", gap: 10 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 13 }}>
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 6, color: "var(--success)", fontWeight: 600 }}>
                    <CheckCircle2 size={15} aria-hidden="true" />
                    Settled in 1 Devnet tx
                  </span>
                  <a href={depositResult.explorerUrl} target="_blank" rel="noopener noreferrer" className="link" style={{ fontSize: 12 }}>
                    Explorer
                  </a>
                </div>
                <div className="mono muted" style={{ fontSize: 11, overflowWrap: "anywhere" }}>
                  Recipient: {depositResult.recipient}
                </div>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                  <button
                    type="button"
                    onClick={() =>
                      void handleVerifyHash("latest", depositResult.signature, depositResult.canonicalJson, depositResult.sha256)
                    }
                    className="btn btn-primary"
                    style={{ minHeight: 34, padding: "0 12px", fontSize: 12 }}
                  >
                    Verify hash
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDownloadJson(depositResult.canonicalJson, depositResult.sha256)}
                    className="btn btn-secondary"
                    style={{ minHeight: 34, padding: "0 12px", fontSize: 12 }}
                  >
                    Download JSON
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowCanonical((s) => !s)}
                    className="btn btn-ghost"
                    style={{ minHeight: 34, padding: "0 8px", fontSize: 12 }}
                  >
                    {showCanonical ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                    JSON
                  </button>
                </div>

                {verifyMap["latest"] && (
                  <div className="panel mono" style={{ padding: 10, fontSize: 11, overflowWrap: "anywhere" }}>
                    {verifyMap["latest"].loading ? (
                      <span>Verifying on Devnet...</span>
                    ) : verifyMap["latest"].error ? (
                      <span style={{ color: "var(--danger)" }}>{verifyMap["latest"].error}</span>
                    ) : (
                      <>
                        <div>browserSha256: {verifyMap["latest"].browserSha256}</div>
                        <div>onChainMemo: {verifyMap["latest"].onChainMemo}</div>
                        <div style={{ color: verifyMap["latest"].match ? "var(--success)" : "var(--danger)", fontWeight: 600 }}>
                          match: {String(verifyMap["latest"].match)} (slot {verifyMap["latest"].slot})
                        </div>
                      </>
                    )}
                  </div>
                )}

                {showCanonical && (
                  <pre className="mono" style={{ maxHeight: 160, overflow: "auto", background: "#0f1012", color: "#e9ebef", padding: 10, borderRadius: 8, fontSize: 11 }}>
                    {depositResult.canonicalJson}
                  </pre>
                )}

                <p className="muted" style={{ fontSize: 11 }}>{depositResult.persistenceNote}</p>
              </div>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}

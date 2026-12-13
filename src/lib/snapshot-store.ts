import fs from "node:fs";
import path from "node:path";
import { CgTokensMultiPayload, JupiterV2OrderQuote } from "./ranking";

export interface MarketSnapshot {
  finishedUtc: string;
  localClockUtc?: string;
  serverDate: string | null;
  source: "live" | "snapshot";
  resolution: {
    liveResolvedCount: number;
    fixtureFallbackCount: number;
  };
  cgTokensMulti: CgTokensMultiPayload;
  quotesByMintAndBucket: Record<string, Record<number, JupiterV2OrderQuote>>;
  ohlcvByPool: Record<string, number[][]>;
  quoteStatusSummary: {
    totalCalls: number;
    ok200: number;
    http400: number;
    noRouteOrEmpty: number;
    retries429: number;
  };
}

export interface DecisionLogEntry {
  id: string;
  kind: "snapshot-evaluation" | "standing-order-devnet" | "rehearsal-devnet";
  timestampUtc: string;
  clockMode: "LIVE" | "MOCKED_ACCELERATED_6H";
  summary: string;
  depositUsd?: number;
  maxExitCostPct?: number;
  picks?: Record<string, string | null>;
  allocations?: Record<string, number>;
  txSignature?: string;
  explorerUrl?: string;
  sha256?: string;
}

export function loadLatestSnapshot(): MarketSnapshot | null {
  const p = path.join(process.cwd(), "data", "snapshots", "latest.json");
  if (!fs.existsSync(p)) return null;
  return JSON.parse(fs.readFileSync(p, "utf8")) as MarketSnapshot;
}

export function loadDecisionLog(): DecisionLogEntry[] {
  const p = path.join(process.cwd(), "data", "decision-log.json");
  if (!fs.existsSync(p)) return [];
  const list = JSON.parse(fs.readFileSync(p, "utf8")) as DecisionLogEntry[];
  return [...list].sort((a, b) => Date.parse(b.timestampUtc) - Date.parse(a.timestampUtc));
}

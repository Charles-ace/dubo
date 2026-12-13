import { describe, it, expect, vi, afterEach } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { Keypair } from "@solana/web3.js";
import { canonicalizeJson, sha256Hex } from "../src/lib/canonical";
import { evaluateSavingsPlan, JupiterV2OrderQuote } from "../src/lib/ranking";
import { settleDevnetComposition } from "../src/lib/devnet";
import { GET as getSnapshotRoute } from "../src/app/api/snapshot/route";
import { NextRequest } from "next/server";

const FIXTURES_DIR = path.resolve(__dirname, "../fixtures");

function loadJson<T>(name: string): T {
  return JSON.parse(fs.readFileSync(path.join(FIXTURES_DIR, name), "utf8")) as T;
}

function buildQuotesFromFixtures() {
  const s1 = loadJson<{
    wrappers: Array<{
      symbol: string;
      mint: string;
      jup_v2: Record<string, JupiterV2OrderQuote & { out_usd?: number }>;
    }>;
  }>("step1_probe_summary.json");
  const p5 = loadJson<{
    quotes: Array<{
      symbol: string;
      slice_usd: number;
      status: number;
      out_usd: number | null;
      priceImpactPct: string | null;
      router: string | null;
      errorCode: string | null;
    }>;
  }>("precheck5_50k_100k.json");

  const symbolToMint = new Map<string, string>();
  for (const w of s1.wrappers) symbolToMint.set(w.symbol, w.mint);

  const quotes: Record<string, Record<number, JupiterV2OrderQuote>> = {};
  for (const w of s1.wrappers) {
    quotes[w.mint] = {};
    for (const [bucketStr, q] of Object.entries(w.jup_v2)) {
      quotes[w.mint][Number(bucketStr)] = {
        status: q.status,
        outUsd: q.out_usd ?? null,
        priceImpactPct: q.priceImpactPct ?? null,
        router: q.router ?? null,
        errorCode: q.errorCode ?? null,
        errorMessage: q.errorMessage ?? null,
        routePlan: q.out_usd ? [{}] : [],
      };
    }
  }
  for (const q of p5.quotes) {
    const mint = symbolToMint.get(q.symbol);
    if (!mint) continue;
    quotes[mint] = quotes[mint] ?? {};
    quotes[mint][q.slice_usd] = {
      status: q.status,
      outUsd: q.out_usd,
      priceImpactPct: q.priceImpactPct,
      router: q.router,
      errorCode: q.errorCode,
      routePlan: q.out_usd ? [{}] : [],
    };
  }
  return quotes;
}

function loadOhlcvByPool(): Record<string, number[][]> {
  const files = [
    ["49iMatQtoyabsYAQc8GafVq6aeBFVDxSRH44oiatyyw6", "cg_ohlcv_NVDAx.json"],
    ["Hrxr1QebBryjbHkfpE2t8sBNRNe2hFcRfToaNmkLtEgT", "cg_ohlcv_NVDAon.json"],
    ["39WocYEPr94xTaR7xpc9phndeH7cm1mBzQTkg7aHh1cZ", "cg_ohlcv_NVDABP.json"],
    ["8aDaBQkTrS6HVMjyc6EZebgdiaXhLYGriDWKWWp1NpFF", "cg_ohlcv_TSLAx.json"],
    ["4hZm9mBGP4A8hXM9TB7DnfqfYT7qrXr58q8jYXcXLDo3", "cg_ohlcv_TSLABP.json"],
  ];
  const out: Record<string, number[][]> = {};
  for (const [pool, file] of files) {
    const d = loadJson<{ data?: { attributes?: { ohlcv_list?: number[][] } } }>(file);
    out[pool] = d.data?.attributes?.ohlcv_list ?? [];
  }
  return out;
}

describe("Step 2 Deterministic Ranking Engine & Guards", () => {
  const cgTokensMulti = loadJson<any>("cg_tokens_multi_14.json");
  const quotes = buildQuotesFromFixtures();
  const ohlcvByPool = loadOhlcvByPool();

  afterEach(() => {
    vi.restoreAllMocks();
    delete process.env.SPONSOR_WALLET_SECRET;
  });

  it("NVDAx beats NVDAon at $500, $5,000, and $20,000 despite NVDAon having lower routerImpactPct", () => {
    for (const slice of [500, 5000, 20000]) {
      const plan = evaluateSavingsPlan({
        depositUsd: slice * 2,
        weights: { NVDA: 0.5, TSLA: 0.5, GOLD: 0 },
        maxExitCostPct: 1.0,
        cgTokensMulti,
        quotesByMintAndBucket: quotes,
        ohlcvByPool,
      });
      expect(plan.assets.NVDA.verdict).toBe("PICK");
      expect(plan.assets.NVDA.pickedSymbol).toBe("NVDAx");
      const nvdaon = plan.assets.NVDA.candidates.find((c) => c.symbol === "NVDAon");
      expect(nvdaon?.status).toBe("ELIGIBLE");
      expect(nvdaon?.shortfallVsCgPct).toBeGreaterThan(3.0);
    }
  });

  it("4 unpriced mints (NVDA(Sec), TSLAon, TSLA(Sec), JPGC) all return SKIP with plain-language reasons", () => {
    const plan = evaluateSavingsPlan({
      depositUsd: 15000,
      weights: { NVDA: 1 / 3, TSLA: 1 / 3, GOLD: 1 / 3 },
      maxExitCostPct: 1.0,
      cgTokensMulti,
      quotesByMintAndBucket: quotes,
      ohlcvByPool,
    });
    const allCandidates = [
      ...plan.assets.NVDA.candidates,
      ...plan.assets.TSLA.candidates,
      ...plan.assets.GOLD.candidates,
    ];
    for (const sym of ["NVDA(Sec)", "TSLAon", "TSLA(Sec)", "JPGC"]) {
      const c = allCandidates.find((x) => x.symbol === sym);
      expect(c?.status).toBe("SKIP");
      expect(c?.skipReason).toBeTruthy();
    }
  });

  it("Gold sets DISAGREEMENT = true on Step 1 fixture (picks PAXG over DGLD at $500, $5k, $20k)", () => {
    for (const slice of [500, 5000, 20000]) {
      const plan = evaluateSavingsPlan({
        depositUsd: slice,
        weights: { NVDA: 0, TSLA: 0, GOLD: 1 },
        maxExitCostPct: 1.0,
        cgTokensMulti,
        quotesByMintAndBucket: quotes,
        ohlcvByPool,
      });
      expect(plan.assets.GOLD.pickedSymbol).toBe("PAXG");
      expect(plan.assets.GOLD.disagreement.disagreement).toBe(true);
      expect(plan.assets.GOLD.disagreement.cgTopSymbol).toBe("DGLD");
      expect(plan.assets.GOLD.disagreement.jupTopSymbol).toBe("PAXG");
      expect(plan.assets.GOLD.disagreement.cgTopPairedUsdcReserveUsd).toBeGreaterThan(1_300_000);
    }
  });

  it("Off-bucket slices use conservative next-higher tier without interpolation", () => {
    const offBucket = evaluateSavingsPlan({
      depositUsd: 3500,
      weights: { NVDA: 0, TSLA: 0, GOLD: 1 },
      maxExitCostPct: 1.0,
      cgTokensMulti,
      quotesByMintAndBucket: quotes,
      ohlcvByPool,
    });
    expect(offBucket.assets.GOLD.requestedSliceUsd).toBe(3500);
    expect(offBucket.assets.GOLD.quotedBucketUsd).toBe(5000);
    expect(offBucket.assets.GOLD.pickedSymbol).toBe("PAXG");
  });

  it("CAP step-down iterates descending to select the LARGEST passing tier ($20k Gold at 0.30% -> $5k PAXG, NOT $500)", () => {
    const tightPlan = evaluateSavingsPlan({
      depositUsd: 20000,
      weights: { NVDA: 0, TSLA: 0, GOLD: 1 },
      maxExitCostPct: 0.3,
      cgTokensMulti,
      quotesByMintAndBucket: quotes,
      ohlcvByPool,
    });
    expect(tightPlan.assets.GOLD.verdict).toBe("CAP");
    expect(tightPlan.assets.GOLD.allocatedUsd).toBe(5000);
    expect(tightPlan.assets.GOLD.pickedSymbol).toBe("PAXG");
    expect(tightPlan.usdcBufferUsd).toBe(15000);
    expect(tightPlan.weightsSum).toBeCloseTo(1.0, 5);
  });

  it("CAP step-down re-ranks all eligible wrappers at each smaller tier ($50k Gold at 0.50% -> $20k PAXG, NOT DGLD)", () => {
    const gold50kTight = evaluateSavingsPlan({
      depositUsd: 50000,
      weights: { NVDA: 0, TSLA: 0, GOLD: 1 },
      maxExitCostPct: 0.5,
      cgTokensMulti,
      quotesByMintAndBucket: quotes,
      ohlcvByPool,
    });
    expect(gold50kTight.assets.GOLD.verdict).toBe("CAP");
    expect(gold50kTight.assets.GOLD.allocatedUsd).toBe(20000);
    expect(gold50kTight.assets.GOLD.pickedSymbol).toBe("PAXG");
    expect(gold50kTight.usdcBufferUsd).toBe(30000);
  });

  it("$50k Gold at 1.0% cap flips winner from PAXG (HTTP 400) to DGLD", () => {
    const gold50k = evaluateSavingsPlan({
      depositUsd: 50000,
      weights: { NVDA: 0, TSLA: 0, GOLD: 1 },
      maxExitCostPct: 1.0,
      cgTokensMulti,
      quotesByMintAndBucket: quotes,
      ohlcvByPool,
    });
    expect(gold50k.assets.GOLD.verdict).toBe("PICK");
    expect(gold50k.assets.GOLD.pickedSymbol).toBe("DGLD");
  });

  it("$100k Gold at default 1.0% cap overflows excess to USDC buffer", () => {
    const highCapPlan = evaluateSavingsPlan({
      depositUsd: 100000,
      weights: { NVDA: 0, TSLA: 0, GOLD: 1 },
      maxExitCostPct: 1.0,
      cgTokensMulti,
      quotesByMintAndBucket: quotes,
      ohlcvByPool,
    });
    expect(highCapPlan.assets.GOLD.verdict).toBe("CAP");
    expect(highCapPlan.assets.GOLD.pickedSymbol).toBe("DGLD");
    expect(highCapPlan.assets.GOLD.allocatedUsd).toBe(50000);
    expect(highCapPlan.usdcBufferUsd).toBe(50000);
    expect(highCapPlan.weightsSum).toBeCloseTo(1.0, 5);
  });

  it("Canonical JSON SHA-256 hash is invariant to object key order", async () => {
    const a = { b: 2, a: 1, nested: { z: true, y: [3, { k: "v", j: "u" }] } };
    const b = { nested: { y: [3, { j: "u", k: "v" }], z: true }, a: 1, b: 2 };
    expect(canonicalizeJson(a)).toBe(canonicalizeJson(b));
    expect(await sha256Hex(a)).toBe(await sha256Hex(b));
  });

  it("Gold weekend signal is strictly null while stocks include zero-volume hours", () => {
    const plan = evaluateSavingsPlan({
      depositUsd: 15000,
      weights: { NVDA: 1 / 3, TSLA: 1 / 3, GOLD: 1 / 3 },
      maxExitCostPct: 1.0,
      cgTokensMulti,
      quotesByMintAndBucket: quotes,
      ohlcvByPool,
    });
    expect(plan.assets.GOLD.weekendSignal).toBeNull();
    expect(plan.assets.NVDA.weekendSignal).not.toBeNull();
    expect(plan.assets.TSLA.weekendSignal).not.toBeNull();
    expect(plan.assets.NVDA.weekendSignal!.totalCandles).toBe(500);
    expect(plan.assets.TSLA.weekendSignal!.totalCandles).toBe(500);
    expect(plan.assets.NVDA.weekendSignal!.weekendToWeekdayRatio).toBeGreaterThan(0);
  });

  it("Minimum sponsor SOL balance guard rejects < 0.1 SOL cleanly without leaking secret", async () => {
    const dummyKp = Keypair.generate();
    const secretStr = JSON.stringify(Array.from(dummyKp.secretKey));
    process.env.SPONSOR_WALLET_SECRET = secretStr;
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(JSON.stringify({ jsonrpc: "2.0", result: { context: { slot: 1 }, value: 50_000_000 }, id: 1 }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      })
    );

    let errMsg = "";
    try {
      await settleDevnetComposition({
        allocations: [{ asset: "USDC", usdAmount: 500 }],
        evidencePayload: { test: true },
      });
    } catch (e) {
      errMsg = e instanceof Error ? e.message : String(e);
    }
    expect(errMsg).toContain("below minimum 0.1 SOL");
    expect(errMsg).not.toContain(secretStr.slice(0, 12));
  });

  it("GET /api/snapshot?refresh=1 falls back to committed snapshot with original serverDate when Jupiter fails", async () => {
    process.env.COINGECKO_API_KEY = "test_key_placeholder";
    process.env.COINGECKO_BASE_URL = "https://pro-api.coingecko.com/api/v3";
    process.env.COINGECKO_KEY_HEADER = "x-cg-pro-api-key";
    process.env.SNAPSHOT_ONLY = "false";

    try {
      vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
        const url = typeof input === "string" ? input : input.toString();
        if (url.includes("api.jup.ag")) {
          throw new Error("Simulated Jupiter network outage");
        }
        if (url.includes("/rwas/")) {
          return new Response(JSON.stringify({ tokens: [] }), { status: 200, headers: { "Content-Type": "application/json" } });
        }
        return new Response(JSON.stringify(cgTokensMulti), {
          status: 200,
          headers: { "Content-Type": "application/json", Date: "Sun, 13 Dec 2026 20:59:00 GMT" },
        });
      });

      const req = new NextRequest("http://127.0.0.1:3000/api/snapshot?refresh=1");
      const resp = await getSnapshotRoute(req);
      const body = (await resp.json()) as {
        mode: string;
        liveUnavailable: boolean;
        banner: string;
        snapshot: { serverDate: string };
      };
      expect(resp.status).toBe(200);
      expect(body.mode).toBe("snapshot");
      expect(body.liveUnavailable).toBe(true);
      expect(body.snapshot.serverDate).toBe("Sun, 13 Dec 2026 20:11:49 GMT");
      expect(body.banner).toContain("Showing a snapshot from Sun, 13 Dec 2026 20:11:49 GMT. Live data unavailable.");
    } finally {
      vi.restoreAllMocks();
      delete process.env.COINGECKO_API_KEY;
      delete process.env.COINGECKO_BASE_URL;
      delete process.env.COINGECKO_KEY_HEADER;
      delete process.env.SNAPSHOT_ONLY;
    }
  });
});

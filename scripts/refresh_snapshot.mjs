import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const esbuild = require("esbuild");

const REPO_DIR = process.cwd();
const EXT_ENV = "C:\\Users\\akpan\\.gemini\\antigravity\\scratch\\flitch-probe\\.env";

if (!process.env.COINGECKO_API_KEY && fs.existsSync(EXT_ENV)) {
  for (const line of fs.readFileSync(EXT_ENV, "utf8").split(/\r?\n/)) {
    const idx = line.indexOf("=");
    if (idx > 0) {
      const k = line.slice(0, idx).trim();
      const v = line.slice(idx + 1).trim();
      if (k === "CG_DEMO_KEY" && !process.env.COINGECKO_API_KEY) process.env.COINGECKO_API_KEY = v;
      if ((k === "COINGECKO_API_KEY" || k === "COINGECKO_BASE_URL" || k === "COINGECKO_KEY_HEADER") && !process.env[k]) {
        process.env[k] = v;
      }
    }
  }
}

function loadTs(relPath) {
  const out = esbuild.buildSync({
    entryPoints: [path.join(REPO_DIR, relPath)],
    bundle: true,
    platform: "node",
    format: "cjs",
    write: false,
  });
  const mod = { exports: {} };
  new Function("exports", "require", "module", out.outputFiles[0].text)(mod.exports, require, mod);
  return mod.exports;
}

const { SLICE_BUCKETS_USD } = loadTs("src/lib/config.ts");
const { resolveSolanaWrappers, fetchTokensMulti, fetchStockOhlcvHour } = loadTs("src/lib/coingecko.ts");
const { fetchJupiterV2OrderQuote } = loadTs("src/lib/jupiter.ts");
const { evaluateSavingsPlan } = loadTs("src/lib/ranking.ts");

const { wrappers, liveResolvedCount, fixtureFallbackCount } = await resolveSolanaWrappers();
console.log(`RESOLVED_WRAPPERS: live=${liveResolvedCount} fallback=${fixtureFallbackCount}`);

const { payload: cgTokensMulti, dateHeader: cgDate } = await fetchTokensMulti(wrappers.map((w) => w.mint));
const tokenMap = new Map((cgTokensMulti.data ?? []).map((t) => [t.attributes?.address, t]));

const quotesByMintAndBucket = {};
const ohlcvByPool = {};
let totalCalls = 0, ok200 = 0, http400 = 0, noRouteOrEmpty = 0, retries429 = 0;
let lastServerDate = cgDate;

for (const w of wrappers) {
  const cgTok = tokenMap.get(w.mint);
  const px = cgTok?.attributes?.price_usd ? Number(cgTok.attributes.price_usd) : null;
  const topPoolId = cgTok?.relationships?.top_pools?.data?.[0]?.id;
  const topPoolAddr = topPoolId?.split("_")[1];

  if (w.asset !== "GOLD" && topPoolAddr && !ohlcvByPool[topPoolAddr]) {
    try {
      const { candles } = await fetchStockOhlcvHour(topPoolAddr);
      ohlcvByPool[topPoolAddr] = candles;
    } catch {
      // ignore non-fatal
    }
  }

  if (!px || px <= 0) continue;
  quotesByMintAndBucket[w.mint] = {};
  for (const bucket of SLICE_BUCKETS_USD) {
    totalCalls++;
    const rawAmt = BigInt(Math.round((bucket / px) * 10 ** w.decimals));
    const q = await fetchJupiterV2OrderQuote(w.mint, rawAmt);
    retries429 += q.retries429;
    if (q.serverDate) lastServerDate = q.serverDate;
    if (q.status === 200 && !q.errorCode) ok200++;
    else if (q.status === 400) http400++;
    else noRouteOrEmpty++;
    quotesByMintAndBucket[w.mint][bucket] = q;
  }
}

const canonicalUtc = lastServerDate ? new Date(lastServerDate).toISOString() : new Date().toISOString();
const snapshot = {
  finishedUtc: canonicalUtc,
  localClockUtc: new Date().toISOString(),
  serverDate: lastServerDate,
  source: "live",
  resolution: { liveResolvedCount, fixtureFallbackCount },
  cgTokensMulti,
  quotesByMintAndBucket,
  ohlcvByPool,
  quoteStatusSummary: { totalCalls, ok200, http400, noRouteOrEmpty, retries429 },
};

fs.mkdirSync(path.join(REPO_DIR, "data", "snapshots"), { recursive: true });
fs.writeFileSync(path.join(REPO_DIR, "data", "snapshots", "latest.json"), JSON.stringify(snapshot, null, 2));
console.log("SNAPSHOT_SAVED:", JSON.stringify({ finishedUtc: snapshot.finishedUtc, serverDate: snapshot.serverDate, resolution: snapshot.resolution, quoteStatusSummary: snapshot.quoteStatusSummary }));

// Seed data/evidence/ from fixtures/evidence/
const srcEvDir = path.join(REPO_DIR, "fixtures", "evidence");
const dstEvDir = path.join(REPO_DIR, "data", "evidence");
fs.mkdirSync(dstEvDir, { recursive: true });
if (fs.existsSync(srcEvDir)) {
  for (const f of fs.readdirSync(srcEvDir)) {
    const obj = JSON.parse(fs.readFileSync(path.join(srcEvDir, f), "utf8"));
    obj.storageMode = "data-evidence";
    fs.writeFileSync(path.join(dstEvDir, f), JSON.stringify(obj, null, 2));
  }
}

// Initialize data/decision-log.json if missing
const logPath = path.join(REPO_DIR, "data", "decision-log.json");
if (!fs.existsSync(logPath)) {
  const eval15k = evaluateSavingsPlan({
    depositUsd: 15000,
    weights: { NVDA: 1 / 3, TSLA: 1 / 3, GOLD: 1 / 3 },
    maxExitCostPct: 1.0,
    cgTokensMulti,
    quotesByMintAndBucket,
    ohlcvByPool,
  });

  const proofs = JSON.parse(fs.readFileSync(path.join(REPO_DIR, "fixtures", "step3_devnet_proofs.json"), "utf8"));
  const logEntries = [
    {
      id: `snap-${snapshot.finishedUtc}`,
      kind: "snapshot-evaluation",
      timestampUtc: snapshot.finishedUtc,
      clockMode: "LIVE",
      summary: `Live snapshot refresh (${ok200}/${totalCalls} Jupiter v2/order quotes OK). $15k 1/3 split picks NVDA=${eval15k.assets.NVDA.pickedSymbol}, TSLA=${eval15k.assets.TSLA.pickedSymbol}, GOLD=${eval15k.assets.GOLD.pickedSymbol} (DISAGREEMENT=${eval15k.assets.GOLD.disagreement.disagreement}).`,
      depositUsd: 15000,
      maxExitCostPct: 1.0,
      picks: {
        NVDA: eval15k.assets.NVDA.pickedSymbol,
        TSLA: eval15k.assets.TSLA.pickedSymbol,
        GOLD: eval15k.assets.GOLD.pickedSymbol,
      },
      allocations: {
        NVDA: eval15k.assets.NVDA.allocatedUsd,
        TSLA: eval15k.assets.TSLA.allocatedUsd,
        GOLD: eval15k.assets.GOLD.allocatedUsd,
        USDC: eval15k.usdcBufferUsd,
      },
    },
  ];

  for (const run of proofs.runs) {
    const ev = JSON.parse(fs.readFileSync(path.join(dstEvDir, `${run.sha256}.json`), "utf8"));
    logEntries.push({
      id: run.sha256,
      kind: "rehearsal-devnet",
      timestampUtc: ev.payload?.timestampUtc ?? ev.createdAtUtc,
      clockMode: "MOCKED_ACCELERATED_6H",
      summary: `Devnet rehearsal (${run.label}): $${ev.payload?.depositUsd} split at ${ev.payload?.maxExitCostPct}% cap -> USDC buffer $${ev.payload?.allocations?.USDC ?? 0}.`,
      depositUsd: ev.payload?.depositUsd,
      maxExitCostPct: ev.payload?.maxExitCostPct,
      picks: ev.payload?.picks,
      allocations: ev.payload?.allocations,
      txSignature: run.signature,
      explorerUrl: run.explorerUrl,
      sha256: run.sha256,
    });
  }

  fs.writeFileSync(logPath, JSON.stringify(logEntries, null, 2));
  console.log("DECISION_LOG_INITIALIZED:", logEntries.length);
}

import fs from "node:fs";
import path from "node:path";
import { execSync } from "node:child_process";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const esbuild = require("esbuild");
const REPO_DIR = process.cwd();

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

// 1. Refresh live snapshot
execSync("node scripts/refresh_snapshot.mjs", { stdio: "inherit" });

const snap = JSON.parse(fs.readFileSync(path.join(REPO_DIR, "data", "snapshots", "latest.json"), "utf8"));
const logPath = path.join(REPO_DIR, "data", "decision-log.json");
const log = fs.existsSync(logPath) ? JSON.parse(fs.readFileSync(logPath, "utf8")) : [];

const { APP_NAME } = loadTs("src/lib/config.ts");
const { evaluateSavingsPlan } = loadTs("src/lib/ranking.ts");
const { settleDevnetComposition } = loadTs("src/lib/devnet.ts");

const plan = evaluateSavingsPlan({
  depositUsd: 15000,
  weights: { NVDA: 1 / 3, TSLA: 1 / 3, GOLD: 1 / 3 },
  maxExitCostPct: 1.0,
  cgTokensMulti: snap.cgTokensMulti,
  quotesByMintAndBucket: snap.quotesByMintAndBucket,
  ohlcvByPool: snap.ohlcvByPool,
});

const canonicalUtc = snap.serverDate ? new Date(snap.serverDate).toISOString() : snap.finishedUtc;
const entry = {
  id: `sched-${canonicalUtc}`,
  kind: "snapshot-evaluation",
  timestampUtc: canonicalUtc,
  localClockUtc: new Date().toISOString(),
  clockMode: "LIVE",
  summary: `Scheduled snapshot refresh: NVDA=${plan.assets.NVDA.pickedSymbol}, TSLA=${plan.assets.TSLA.pickedSymbol}, GOLD=${plan.assets.GOLD.pickedSymbol}, USDC buffer=$${plan.usdcBufferUsd}.`,
  depositUsd: 15000,
  maxExitCostPct: 1.0,
  picks: {
    NVDA: plan.assets.NVDA.pickedSymbol,
    TSLA: plan.assets.TSLA.pickedSymbol,
    GOLD: plan.assets.GOLD.pickedSymbol,
  },
  allocations: {
    NVDA: plan.assets.NVDA.allocatedUsd,
    TSLA: plan.assets.TSLA.allocatedUsd,
    GOLD: plan.assets.GOLD.allocatedUsd,
    USDC: plan.usdcBufferUsd,
  },
};

if (process.env.SPONSOR_WALLET_SECRET?.trim()) {
  const payload = {
    app: APP_NAME,
    mode: "standing-order-devnet-mocked-6h",
    depositUsd: 15000,
    maxExitCostPct: 1.0,
    picks: entry.picks,
    allocation: entry.allocations,
    timestampUtc: new Date().toISOString(),
  };
  const settled = await settleDevnetComposition({
    allocations: [
      { asset: "NVDA", usdAmount: plan.assets.NVDA.allocatedUsd },
      { asset: "TSLA", usdAmount: plan.assets.TSLA.allocatedUsd },
      { asset: "GOLD", usdAmount: plan.assets.GOLD.allocatedUsd },
      { asset: "USDC", usdAmount: plan.usdcBufferUsd },
    ],
    evidencePayload: payload,
  });

  const evDir = path.join(REPO_DIR, "data", "evidence");
  fs.mkdirSync(evDir, { recursive: true });
  fs.writeFileSync(
    path.join(evDir, `${settled.sha256Memo}.json`),
    JSON.stringify(
      {
        id: settled.sha256Memo,
        sha256: settled.sha256Memo,
        canonicalJson: settled.canonicalEvidenceJson,
        payload,
        txSignature: settled.txSignature,
        explorerUrl: settled.explorerUrl,
        createdAtUtc: payload.timestampUtc,
        storageMode: "data-evidence",
      },
      null,
      2
    )
  );

  entry.id = settled.sha256Memo;
  entry.kind = "standing-order-devnet";
  entry.clockMode = "MOCKED_ACCELERATED_6H";
  entry.txSignature = settled.txSignature;
  entry.explorerUrl = settled.explorerUrl;
  entry.sha256 = settled.sha256Memo;
}

log.unshift(entry);
fs.writeFileSync(logPath, JSON.stringify(log.slice(0, 50), null, 2));

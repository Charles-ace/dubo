import { NextRequest, NextResponse } from "next/server";
import { PublicKey } from "@solana/web3.js";
import { APP_NAME, DEFAULT_MAX_EXIT_COST_PCT, MAX_MAX_EXIT_COST_PCT, MIN_MAX_EXIT_COST_PCT } from "@/lib/config";
import { settleDevnetComposition, DevnetSliceAllocation } from "@/lib/devnet";
import { INTERACTIVE_PERSISTENCE_NOTE, saveLiveEvidence } from "@/lib/evidence-store";
import { evaluateSavingsPlan } from "@/lib/ranking";
import { loadLatestSnapshot } from "@/lib/snapshot-store";

// Best-effort per serverless instance on Vercel Hobby (in-memory state resets on cold starts).
const ipWindowMap = new Map<string, { count: number; resetAt: number }>();
const dailyRunState = { day: "", count: 0 };

const MAX_PER_IP_PER_MIN = 5;
const MAX_DAILY_RUNS = 50;

function checkGuards(ip: string): string | null {
  const now = Date.now();
  const today = new Date(now).toISOString().slice(0, 10);
  if (dailyRunState.day !== today) {
    dailyRunState.day = today;
    dailyRunState.count = 0;
  }
  if (dailyRunState.count >= MAX_DAILY_RUNS) {
    return "Daily Devnet demo run cap reached (best-effort per instance).";
  }

  const entry = ipWindowMap.get(ip);
  if (!entry || now > entry.resetAt) {
    ipWindowMap.set(ip, { count: 1, resetAt: now + 60_000 });
  } else {
    if (entry.count >= MAX_PER_IP_PER_MIN) {
      return "Per-IP rate limit exceeded (max 5 requests/minute per instance).";
    }
    entry.count++;
  }
  dailyRunState.count++;
  return null;
}

export async function POST(req: NextRequest) {
  try {
    const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
    const guardErr = checkGuards(ip);
    if (guardErr) {
      return NextResponse.json({ error: guardErr }, { status: 429 });
    }

    const body = (await req.json()) as {
      depositUsd?: unknown;
      weights?: { NVDA?: unknown; TSLA?: unknown; GOLD?: unknown };
      maxExitCostPct?: unknown;
      recipientAddress?: unknown;
    };

    const depositUsd = Number(body.depositUsd);
    if (!Number.isFinite(depositUsd) || depositUsd < 500 || depositUsd > 300_000) {
      return NextResponse.json({ error: "depositUsd must be between $500 and $300,000." }, { status: 400 });
    }

    const wNvda = Number(body.weights?.NVDA ?? 0);
    const wTsla = Number(body.weights?.TSLA ?? 0);
    const wGold = Number(body.weights?.GOLD ?? 0);
    const wSum = wNvda + wTsla + wGold;
    if (
      ![wNvda, wTsla, wGold].every((w) => Number.isFinite(w) && w >= 0 && w <= 1) ||
      Math.abs(wSum - 1) > 0.01
    ) {
      return NextResponse.json({ error: "weights (NVDA, TSLA, GOLD) must be non-negative and sum to 1.0." }, { status: 400 });
    }

    const maxExitCostPct =
      body.maxExitCostPct !== undefined ? Number(body.maxExitCostPct) : DEFAULT_MAX_EXIT_COST_PCT;
    if (!Number.isFinite(maxExitCostPct) || maxExitCostPct < MIN_MAX_EXIT_COST_PCT || maxExitCostPct > MAX_MAX_EXIT_COST_PCT) {
      return NextResponse.json(
        { error: `maxExitCostPct must be between ${MIN_MAX_EXIT_COST_PCT}% and ${MAX_MAX_EXIT_COST_PCT}%.` },
        { status: 400 }
      );
    }

    let recipientAddress: string | undefined;
    if (typeof body.recipientAddress === "string" && body.recipientAddress.trim().length > 0) {
      const trimmed = body.recipientAddress.trim();
      try {
        new PublicKey(trimmed);
        recipientAddress = trimmed;
      } catch {
        return NextResponse.json({ error: "Invalid recipientAddress: must be a valid base58 Solana public key." }, { status: 400 });
      }
    }

    const snapshot = loadLatestSnapshot();
    if (!snapshot) {
      return NextResponse.json({ error: "Market snapshot unavailable." }, { status: 503 });
    }

    // Recompute splits strictly on the server; never trust client-supplied token amounts or wrapper choices.
    const plan = evaluateSavingsPlan({
      depositUsd,
      weights: { NVDA: wNvda / wSum, TSLA: wTsla / wSum, GOLD: wGold / wSum },
      maxExitCostPct,
      cgTokensMulti: snapshot.cgTokensMulti,
      quotesByMintAndBucket: snapshot.quotesByMintAndBucket,
      ohlcvByPool: snapshot.ohlcvByPool,
    });

    const allocations: DevnetSliceAllocation[] = [
      { asset: "NVDA", usdAmount: plan.assets.NVDA.allocatedUsd },
      { asset: "TSLA", usdAmount: plan.assets.TSLA.allocatedUsd },
      { asset: "GOLD", usdAmount: plan.assets.GOLD.allocatedUsd },
      { asset: "USDC", usdAmount: plan.usdcBufferUsd },
    ];

    const evidencePayload = {
      app: APP_NAME,
      mode: "devnet-rehearsal-mocked-tokens",
      depositUsd: plan.depositUsd,
      maxExitCostPct: plan.maxExitCostPct,
      snapshotFinishedUtc: snapshot.finishedUtc,
      picks: {
        NVDA: plan.assets.NVDA.pickedSymbol,
        TSLA: plan.assets.TSLA.pickedSymbol,
        GOLD: plan.assets.GOLD.pickedSymbol,
      },
      allocation: {
        NVDA: plan.assets.NVDA.allocatedUsd,
        TSLA: plan.assets.TSLA.allocatedUsd,
        GOLD: plan.assets.GOLD.allocatedUsd,
        USDC: plan.usdcBufferUsd,
      },
      timestampUtc: new Date().toISOString(),
    };

    const result = await settleDevnetComposition({
      recipientAddress,
      allocations,
      evidencePayload,
    });

    saveLiveEvidence({
      id: result.sha256Memo,
      sha256: result.sha256Memo,
      canonicalJson: result.canonicalEvidenceJson,
      payload: evidencePayload,
      txSignature: result.txSignature,
      explorerUrl: result.explorerUrl,
      createdAtUtc: evidencePayload.timestampUtc,
      storageMode: "ephemeral-tmp",
      persistenceNote: INTERACTIVE_PERSISTENCE_NOTE,
    });

    return NextResponse.json(
      {
        signature: result.txSignature,
        explorerUrl: result.explorerUrl,
        recipient: result.recipientAddress,
        ephemeralRecipient: result.ephemeralRecipient,
        sha256: result.sha256Memo,
        canonicalJson: result.canonicalEvidenceJson,
        allocation: evidencePayload.allocation,
        picks: evidencePayload.picks,
        remainingSponsorSol: result.remainingSponsorSol,
        persistenceNote: INTERACTIVE_PERSISTENCE_NOTE,
        plan,
      },
      { status: 200 }
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : "Settlement failed.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

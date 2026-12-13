import { NextRequest, NextResponse } from "next/server";
import { SLICE_BUCKETS_USD } from "@/lib/config";
import { fetchStockOhlcvHour, fetchTokensMulti, resolveSolanaWrappers } from "@/lib/coingecko";
import { fetchJupiterV2OrderQuote } from "@/lib/jupiter";
import { loadLatestSnapshot, MarketSnapshot } from "@/lib/snapshot-store";

let lastRefreshMs = 0;
let liveCache: MarketSnapshot | null = null;
const REFRESH_COOLDOWN_MS = 120_000;

export async function GET(req: NextRequest) {
  const wantRefresh = req.nextUrl.searchParams.get("refresh") === "1";
  const snapshotOnly = process.env.SNAPSHOT_ONLY === "true";
  const committed = loadLatestSnapshot();

  if (!wantRefresh || snapshotOnly) {
    if (!committed) {
      return NextResponse.json({ error: "No committed snapshot found." }, { status: 503 });
    }
    return NextResponse.json(
      {
        mode: "snapshot",
        banner: wantRefresh && snapshotOnly
          ? `Showing a snapshot from ${committed.serverDate ?? committed.finishedUtc}. Live refresh disabled (SNAPSHOT_ONLY=true).`
          : null,
        snapshot: committed,
      },
      { status: 200 }
    );
  }

  const now = Date.now();
  if (liveCache && now - lastRefreshMs < REFRESH_COOLDOWN_MS) {
    return NextResponse.json(
      {
        mode: "live",
        cached: true,
        banner: null,
        snapshot: liveCache,
      },
      { status: 200 }
    );
  }

  try {
    const { wrappers, liveResolvedCount, fixtureFallbackCount } = await resolveSolanaWrappers();
    const { payload: cgTokensMulti, dateHeader: cgDate } = await fetchTokensMulti(
      wrappers.map((w) => w.mint)
    );

    const tokenMap = new Map((cgTokensMulti.data ?? []).map((t) => [t.attributes?.address, t]));
    const quotesByMintAndBucket: MarketSnapshot["quotesByMintAndBucket"] = {};
    const ohlcvByPool: Record<string, number[][]> = {};
    let totalCalls = 0;
    let ok200 = 0;
    let http400 = 0;
    let noRouteOrEmpty = 0;
    let retries429 = 0;
    let lastServerDate: string | null = cgDate;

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
          // Non-fatal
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

    const fresh: MarketSnapshot = {
      finishedUtc: new Date().toISOString(),
      serverDate: lastServerDate,
      source: "live",
      resolution: { liveResolvedCount, fixtureFallbackCount },
      cgTokensMulti,
      quotesByMintAndBucket,
      ohlcvByPool,
      quoteStatusSummary: { totalCalls, ok200, http400, noRouteOrEmpty, retries429 },
    };

    liveCache = fresh;
    lastRefreshMs = Date.now();
    return NextResponse.json({ mode: "live", cached: false, banner: null, snapshot: fresh }, { status: 200 });
  } catch {
    if (!committed) {
      return NextResponse.json({ error: "Live refresh failed and no fallback snapshot exists." }, { status: 503 });
    }
    return NextResponse.json(
      {
        mode: "snapshot",
        banner: `Showing a snapshot from ${committed.serverDate ?? committed.finishedUtc}. Live data unavailable.`,
        snapshot: committed,
      },
      { status: 200 }
    );
  }
}

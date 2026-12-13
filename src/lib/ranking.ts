import {
  AssetClass,
  DEFAULT_MAX_EXIT_COST_PCT,
  MAINNET_WRAPPERS,
  SLICE_BUCKETS_USD,
  USDC_MINT_MAINNET,
  WrapperConfig,
} from "./config";

export interface JupiterV2OrderQuote {
  status?: number;
  outAmount?: string | number | null;
  outUsd?: number | null;
  priceImpactPct?: string | number | null;
  routePlan?: unknown[] | null;
  router?: string | null;
  errorCode?: string | number | null;
  errorMessage?: string | null;
}

export interface CgMultiTokenItem {
  id?: string;
  attributes?: {
    address?: string;
    price_usd?: string | number | null;
  };
  relationships?: {
    top_pools?: {
      data?: Array<{ id?: string }>;
    };
  };
}

export interface CgMultiPoolItem {
  id?: string;
  type?: string;
  attributes?: {
    address?: string;
    name?: string;
    base_token_liquidity_usd?: string | number | null;
    quote_token_liquidity_usd?: string | number | null;
  };
  relationships?: {
    dex?: { data?: { id?: string } };
    base_token?: { data?: { id?: string } };
    quote_token?: { data?: { id?: string } };
  };
}

export interface CgTokensMultiPayload {
  data?: CgMultiTokenItem[];
  included?: CgMultiPoolItem[];
}

export type WrapperStatus = "ELIGIBLE" | "SKIP";
export type AssetVerdict = "PICK" | "CAP" | "SKIP";

export interface WrapperEvaluation {
  asset: AssetClass;
  symbol: string;
  mint: string;
  omitted: boolean;
  cgPriceUsd: number | null;
  topPoolAddress: string | null;
  topPoolDex: string | null;
  topPoolName: string | null;
  pairedUsdcReserveUsd: number;
  nonUsdcTopPool: boolean;
  sliceUsd: number;
  outUsd: number | null;
  shortfallVsCgPct: number | null;
  routerImpactPct: number | null;
  effectiveExitCostPct: number | null;
  router: string | null;
  status: WrapperStatus;
  skipReason: string | null;
  zeroVolCandles: number | null;
  totalCandles: number | null;
  zeroVolRatio: number | null;
}

export interface WeekendSignal {
  weekdayAvgHourlyVol: number;
  weekendAvgHourlyVol: number;
  weekendToWeekdayRatio: number;
  weekdayCandles: number;
  weekendCandles: number;
  zeroVolCandles: number;
  totalCandles: number;
  stalePoolNote: string | null;
}

export interface DisagreementInfo {
  disagreement: boolean;
  cgTopSymbol: string | null;
  cgTopPairedUsdcReserveUsd: number | null;
  cgTopOutUsd: number | null;
  jupTopSymbol: string | null;
  jupTopOutUsd: number | null;
  dollarDiff: number | null;
  summary: string | null;
}

export interface AssetDecision {
  asset: AssetClass;
  targetSliceUsd: number;
  requestedSliceUsd: number;
  quotedBucketUsd: number;
  evaluatedBucketUsd: number;
  allocatedUsd: number;
  freedToUsdcUsd: number;
  verdict: AssetVerdict;
  pickedSymbol: string | null;
  pickedMint: string | null;
  reason: string;
  disagreement: DisagreementInfo;
  weekendSignal: WeekendSignal | null;
  candidates: WrapperEvaluation[];
}

export interface SavingsPlanResult {
  depositUsd: number;
  maxExitCostPct: number;
  usdcBufferUsd: number;
  totalAllocatedUsd: number;
  weightsSum: number;
  assets: Record<AssetClass, AssetDecision>;
}

export interface EvaluatePlanInput {
  depositUsd: number;
  weights: Record<AssetClass, number>;
  maxExitCostPct?: number;
  cgTokensMulti: CgTokensMultiPayload;
  quotesByMintAndBucket: Record<string, Record<number, JupiterV2OrderQuote>>;
  ohlcvByPool?: Record<string, number[][]>;
}

const USDC_CG_ID = `solana_${USDC_MINT_MAINNET}`;

function parseUsdNum(val: unknown): number | null {
  if (val === null || val === undefined || val === "") return null;
  const n = Number(val);
  return Number.isFinite(n) ? n : null;
}

/**
 * Never interpolates synthetic quotes between buckets.
 * Uses the conservative next-higher pre-quoted bucket (or max bucket if above $100k).
 */
export function snapToBucket(usd: number): number {
  if (usd <= 0) return 0;
  for (const b of SLICE_BUCKETS_USD) {
    if (b >= usd) return b;
  }
  return SLICE_BUCKETS_USD[SLICE_BUCKETS_USD.length - 1];
}

export function computeWeekendSignal(candles: number[][] | undefined): WeekendSignal | null {
  if (!candles || candles.length === 0) return null;
  let weekdayVol = 0;
  let weekdayCount = 0;
  let weekendVol = 0;
  let weekendCount = 0;
  let zeroVolCandles = 0;

  for (const c of candles) {
    if (!Array.isArray(c) || c.length < 6) continue;
    const tsSec = Number(c[0]);
    const vol = Number(c[5]);
    if (!Number.isFinite(tsSec) || !Number.isFinite(vol)) continue;
    if (vol === 0) zeroVolCandles++;
    const day = new Date(tsSec * 1000).getUTCDay();
    if (day === 0 || day === 6) {
      weekendVol += vol;
      weekendCount++;
    } else {
      weekdayVol += vol;
      weekdayCount++;
    }
  }

  const totalCandles = weekdayCount + weekendCount;
  const zeroRatio = totalCandles > 0 ? zeroVolCandles / totalCandles : 0;
  const stalePoolNote =
    zeroRatio > 0.5
      ? `Low-activity pool: ${zeroVolCandles}/${totalCandles} hours (${(zeroRatio * 100).toFixed(1)}%) had zero volume.`
      : null;

  if (weekdayCount < 24 || weekendCount < 24) {
    return null;
  }

  const weekdayAvg = weekdayVol / weekdayCount;
  const weekendAvg = weekendVol / weekendCount;
  const ratio = weekdayAvg > 0 ? weekendAvg / weekdayAvg : 0;

  return {
    weekdayAvgHourlyVol: Number(weekdayAvg.toFixed(4)),
    weekendAvgHourlyVol: Number(weekendAvg.toFixed(4)),
    weekendToWeekdayRatio: Number(ratio.toFixed(4)),
    weekdayCandles: weekdayCount,
    weekendCandles: weekendCount,
    zeroVolCandles,
    totalCandles,
    stalePoolNote,
  };
}

function evaluateSingleWrapper(
  wrapper: WrapperConfig,
  sliceUsd: number,
  tokenMap: Map<string, CgMultiTokenItem>,
  poolMap: Map<string, CgMultiPoolItem>,
  quote: JupiterV2OrderQuote | undefined,
  ohlcvByPool?: Record<string, number[][]>
): WrapperEvaluation {
  const cgTok = tokenMap.get(wrapper.mint);
  if (!cgTok) {
    return {
      asset: wrapper.asset,
      symbol: wrapper.symbol,
      mint: wrapper.mint,
      omitted: true,
      cgPriceUsd: null,
      topPoolAddress: null,
      topPoolDex: null,
      topPoolName: null,
      pairedUsdcReserveUsd: 0,
      nonUsdcTopPool: false,
      sliceUsd,
      outUsd: null,
      shortfallVsCgPct: null,
      routerImpactPct: null,
      effectiveExitCostPct: null,
      router: null,
      status: "SKIP",
      skipReason: `OMITTED from CoinGecko tokens/multi response for ${wrapper.symbol}.`,
      zeroVolCandles: null,
      totalCandles: null,
      zeroVolRatio: null,
    };
  }

  const cgPriceUsd = parseUsdNum(cgTok.attributes?.price_usd);
  const topPools = cgTok.relationships?.top_pools?.data ?? [];
  const firstPoolId = topPools[0]?.id ?? null;
  const firstPool = firstPoolId ? poolMap.get(firstPoolId) : undefined;
  const topPoolAddress = firstPool?.attributes?.address ?? (firstPoolId?.split("_")[1] ?? null);
  const topPoolDex = firstPool?.relationships?.dex?.data?.id ?? null;
  const topPoolName = firstPool?.attributes?.name ?? null;

  // Strictly read paired USDC reserve from base_token_liquidity_usd / quote_token_liquidity_usd
  let pairedUsdcReserveUsd = 0;
  let nonUsdcTopPool = false;
  if (firstPool) {
    const bid = firstPool.relationships?.base_token?.data?.id ?? "";
    const qid = firstPool.relationships?.quote_token?.data?.id ?? "";
    if (qid === USDC_CG_ID) {
      pairedUsdcReserveUsd = parseUsdNum(firstPool.attributes?.quote_token_liquidity_usd) ?? 0;
    } else if (bid === USDC_CG_ID) {
      pairedUsdcReserveUsd = parseUsdNum(firstPool.attributes?.base_token_liquidity_usd) ?? 0;
    } else {
      nonUsdcTopPool = true;
      // Check if any secondary top_pool is USDC-paired
      for (const tp of topPools.slice(1)) {
        const pObj = tp.id ? poolMap.get(tp.id) : undefined;
        if (!pObj) continue;
        const b = pObj.relationships?.base_token?.data?.id ?? "";
        const q = pObj.relationships?.quote_token?.data?.id ?? "";
        if (q === USDC_CG_ID) {
          pairedUsdcReserveUsd = Math.max(
            pairedUsdcReserveUsd,
            parseUsdNum(pObj.attributes?.quote_token_liquidity_usd) ?? 0
          );
        } else if (b === USDC_CG_ID) {
          pairedUsdcReserveUsd = Math.max(
            pairedUsdcReserveUsd,
            parseUsdNum(pObj.attributes?.base_token_liquidity_usd) ?? 0
          );
        }
      }
    }
  }

  const candles = topPoolAddress && ohlcvByPool ? ohlcvByPool[topPoolAddress] : undefined;
  let zeroVolCandles: number | null = null;
  let totalCandles: number | null = null;
  let zeroVolRatio: number | null = null;
  if (candles && candles.length > 0) {
    totalCandles = candles.length;
    zeroVolCandles = candles.filter((c) => Array.isArray(c) && Number(c[5]) === 0).length;
    zeroVolRatio = totalCandles > 0 ? Number((zeroVolCandles / totalCandles).toFixed(4)) : 0;
  }

  if (topPools.length === 0) {
    return {
      asset: wrapper.asset,
      symbol: wrapper.symbol,
      mint: wrapper.mint,
      omitted: false,
      cgPriceUsd,
      topPoolAddress: null,
      topPoolDex: null,
      topPoolName: null,
      pairedUsdcReserveUsd: 0,
      nonUsdcTopPool: false,
      sliceUsd,
      outUsd: null,
      shortfallVsCgPct: null,
      routerImpactPct: null,
      effectiveExitCostPct: null,
      router: null,
      status: "SKIP",
      skipReason: `${wrapper.symbol} has 0 indexed Solana pools on CoinGecko.`,
      zeroVolCandles,
      totalCandles,
      zeroVolRatio,
    };
  }

  if (cgPriceUsd === null || cgPriceUsd <= 0) {
    return {
      asset: wrapper.asset,
      symbol: wrapper.symbol,
      mint: wrapper.mint,
      omitted: false,
      cgPriceUsd: null,
      topPoolAddress,
      topPoolDex,
      topPoolName,
      pairedUsdcReserveUsd,
      nonUsdcTopPool,
      sliceUsd,
      outUsd: null,
      shortfallVsCgPct: null,
      routerImpactPct: null,
      effectiveExitCostPct: null,
      router: null,
      status: "SKIP",
      skipReason: `${wrapper.symbol} has null CoinGecko price_usd.`,
      zeroVolCandles,
      totalCandles,
      zeroVolRatio,
    };
  }

  if (!quote || (quote.status !== undefined && quote.status !== 200)) {
    return {
      asset: wrapper.asset,
      symbol: wrapper.symbol,
      mint: wrapper.mint,
      omitted: false,
      cgPriceUsd,
      topPoolAddress,
      topPoolDex,
      topPoolName,
      pairedUsdcReserveUsd,
      nonUsdcTopPool,
      sliceUsd,
      outUsd: null,
      shortfallVsCgPct: null,
      routerImpactPct: null,
      effectiveExitCostPct: null,
      router: quote?.router ?? null,
      status: "SKIP",
      skipReason: `${wrapper.symbol} returned no Jupiter v2/order route (HTTP ${quote?.status ?? "missing"}).`,
      zeroVolCandles,
      totalCandles,
      zeroVolRatio,
    };
  }

  if (quote.errorCode !== undefined && quote.errorCode !== null) {
    return {
      asset: wrapper.asset,
      symbol: wrapper.symbol,
      mint: wrapper.mint,
      omitted: false,
      cgPriceUsd,
      topPoolAddress,
      topPoolDex,
      topPoolName,
      pairedUsdcReserveUsd,
      nonUsdcTopPool,
      sliceUsd,
      outUsd: null,
      shortfallVsCgPct: null,
      routerImpactPct: null,
      effectiveExitCostPct: null,
      router: quote.router ?? null,
      status: "SKIP",
      skipReason: `${wrapper.symbol} Jupiter v2/order errorCode=${quote.errorCode}: ${quote.errorMessage ?? "no route"}.`,
      zeroVolCandles,
      totalCandles,
      zeroVolRatio,
    };
  }

  const hasEmptyRoute = Array.isArray(quote.routePlan) && quote.routePlan.length === 0;
  const outUsd =
    quote.outUsd !== undefined && quote.outUsd !== null
      ? Number(quote.outUsd)
      : quote.outAmount !== undefined && quote.outAmount !== null
        ? Number(quote.outAmount) / 1e6
        : null;

  if (hasEmptyRoute || outUsd === null || !Number.isFinite(outUsd) || outUsd <= 0) {
    return {
      asset: wrapper.asset,
      symbol: wrapper.symbol,
      mint: wrapper.mint,
      omitted: false,
      cgPriceUsd,
      topPoolAddress,
      topPoolDex,
      topPoolName,
      pairedUsdcReserveUsd,
      nonUsdcTopPool,
      sliceUsd,
      outUsd: null,
      shortfallVsCgPct: null,
      routerImpactPct: null,
      effectiveExitCostPct: null,
      router: quote.router ?? null,
      status: "SKIP",
      skipReason: `${wrapper.symbol} returned HTTP 200 with empty routePlan or zero output.`,
      zeroVolCandles,
      totalCandles,
      zeroVolRatio,
    };
  }

  const rawPi = Number(quote.priceImpactPct ?? 0);
  const routerImpactPct = Number((-rawPi * 100).toFixed(4));
  const shortfallVsCgPct = Number((((sliceUsd - outUsd) / sliceUsd) * 100).toFixed(4));
  const effectiveExitCostPct = Number(Math.max(shortfallVsCgPct, routerImpactPct).toFixed(4));

  if (outUsd < 0.9 * sliceUsd) {
    return {
      asset: wrapper.asset,
      symbol: wrapper.symbol,
      mint: wrapper.mint,
      omitted: false,
      cgPriceUsd,
      topPoolAddress,
      topPoolDex,
      topPoolName,
      pairedUsdcReserveUsd,
      nonUsdcTopPool,
      sliceUsd,
      outUsd: Number(outUsd.toFixed(2)),
      shortfallVsCgPct,
      routerImpactPct,
      effectiveExitCostPct,
      router: quote.router ?? null,
      status: "SKIP",
      skipReason: `${wrapper.symbol} exit output $${outUsd.toFixed(2)} is below 90% of $${sliceUsd} slice.`,
      zeroVolCandles,
      totalCandles,
      zeroVolRatio,
    };
  }

  if (effectiveExitCostPct >= 5.0) {
    return {
      asset: wrapper.asset,
      symbol: wrapper.symbol,
      mint: wrapper.mint,
      omitted: false,
      cgPriceUsd,
      topPoolAddress,
      topPoolDex,
      topPoolName,
      pairedUsdcReserveUsd,
      nonUsdcTopPool,
      sliceUsd,
      outUsd: Number(outUsd.toFixed(2)),
      shortfallVsCgPct,
      routerImpactPct,
      effectiveExitCostPct,
      router: quote.router ?? null,
      status: "SKIP",
      skipReason: `${wrapper.symbol} effective exit cost ${effectiveExitCostPct.toFixed(2)}% is >= 5.0% hard limit.`,
      zeroVolCandles,
      totalCandles,
      zeroVolRatio,
    };
  }

  return {
    asset: wrapper.asset,
    symbol: wrapper.symbol,
    mint: wrapper.mint,
    omitted: false,
    cgPriceUsd,
    topPoolAddress,
    topPoolDex,
    topPoolName,
    pairedUsdcReserveUsd: Number(pairedUsdcReserveUsd.toFixed(2)),
    nonUsdcTopPool,
    sliceUsd,
    outUsd: Number(outUsd.toFixed(2)),
    shortfallVsCgPct,
    routerImpactPct,
    effectiveExitCostPct,
    router: quote.router ?? null,
    status: "ELIGIBLE",
    skipReason: null,
    zeroVolCandles,
    totalCandles,
    zeroVolRatio,
  };
}

function rankEligible(evals: WrapperEvaluation[]): WrapperEvaluation[] {
  return evals
    .filter((e) => e.status === "ELIGIBLE")
    .sort((a, b) => {
      const outDiff = (b.outUsd ?? 0) - (a.outUsd ?? 0);
      if (Math.abs(outDiff) > 1e-6) return outDiff;
      const impDiff = (a.routerImpactPct ?? 999) - (b.routerImpactPct ?? 999);
      if (Math.abs(impDiff) > 1e-6) return impDiff;
      return b.pairedUsdcReserveUsd - a.pairedUsdcReserveUsd;
    });
}

export function evaluateSavingsPlan(input: EvaluatePlanInput): SavingsPlanResult {
  const maxExitCostPct = input.maxExitCostPct ?? DEFAULT_MAX_EXIT_COST_PCT;

  const tokenMap = new Map<string, CgMultiTokenItem>();
  for (const t of input.cgTokensMulti.data ?? []) {
    const addr = t.attributes?.address;
    if (addr) tokenMap.set(addr, t);
  }
  const poolMap = new Map<string, CgMultiPoolItem>();
  for (const inc of input.cgTokensMulti.included ?? []) {
    if (inc.type === "pool" && inc.id) poolMap.set(inc.id, inc);
  }

  const assetsResult = {} as Record<AssetClass, AssetDecision>;
  let usdcBufferUsd = 0;

  for (const asset of ["NVDA", "TSLA", "GOLD"] as const) {
    const weight = input.weights[asset] ?? 0;
    const targetSliceUsd = Number((input.depositUsd * weight).toFixed(2));
    const bucketUsd = snapToBucket(targetSliceUsd);
    const wrappers = MAINNET_WRAPPERS.filter((w) => w.asset === asset);

    if (targetSliceUsd <= 0 || bucketUsd <= 0) {
      assetsResult[asset] = {
        asset,
        targetSliceUsd: 0,
        requestedSliceUsd: 0,
        quotedBucketUsd: 0,
        evaluatedBucketUsd: 0,
        allocatedUsd: 0,
        freedToUsdcUsd: 0,
        verdict: "SKIP",
        pickedSymbol: null,
        pickedMint: null,
        reason: "Zero target weight.",
        disagreement: {
          disagreement: false,
          cgTopSymbol: null,
          cgTopPairedUsdcReserveUsd: null,
          cgTopOutUsd: null,
          jupTopSymbol: null,
          jupTopOutUsd: null,
          dollarDiff: null,
          summary: null,
        },
        weekendSignal: null,
        candidates: [],
      };
      continue;
    }

    const candidates = wrappers.map((w) =>
      evaluateSingleWrapper(
        w,
        bucketUsd,
        tokenMap,
        poolMap,
        input.quotesByMintAndBucket[w.mint]?.[bucketUsd],
        input.ohlcvByPool
      )
    );
    const ranked = rankEligible(candidates);
    const best = ranked[0] ?? null;

    // Disagreement check: #1 by CoinGecko paired USDC reserve vs #1 by Jupiter outUsd
    const cgRanked = [...candidates]
      .filter((c) => c.pairedUsdcReserveUsd > 0)
      .sort((a, b) => b.pairedUsdcReserveUsd - a.pairedUsdcReserveUsd);
    const cgTop = cgRanked[0] ?? null;
    let disagreement: DisagreementInfo = {
      disagreement: false,
      cgTopSymbol: cgTop?.symbol ?? null,
      cgTopPairedUsdcReserveUsd: cgTop?.pairedUsdcReserveUsd ?? null,
      cgTopOutUsd: cgTop?.outUsd ?? null,
      jupTopSymbol: best?.symbol ?? null,
      jupTopOutUsd: best?.outUsd ?? null,
      dollarDiff: null,
      summary: null,
    };
    if (cgTop && best && cgTop.mint !== best.mint) {
      const diff =
        best.outUsd !== null && cgTop.outUsd !== null
          ? Number((best.outUsd - cgTop.outUsd).toFixed(2))
          : null;
      disagreement = {
        disagreement: true,
        cgTopSymbol: cgTop.symbol,
        cgTopPairedUsdcReserveUsd: cgTop.pairedUsdcReserveUsd,
        cgTopOutUsd: cgTop.outUsd,
        jupTopSymbol: best.symbol,
        jupTopOutUsd: best.outUsd,
        dollarDiff: diff,
        summary: `CoinGecko paired USDC reserve #1 is ${cgTop.symbol} ($${cgTop.pairedUsdcReserveUsd.toLocaleString("en-US")}), but Jupiter v2/order #1 is ${best.symbol} ($${best.pairedUsdcReserveUsd.toLocaleString("en-US")} paired USDC)${diff !== null ? ` with +$${diff.toFixed(2)} higher exit output` : ""}.`,
      };
    }

    let verdict: AssetVerdict = "SKIP";
    let allocatedUsd = 0;
    let picked: WrapperEvaluation | null = best;
    let reason = "";

    if (!best) {
      verdict = "SKIP";
      allocatedUsd = 0;
      reason = `All ${asset} wrappers skipped at $${bucketUsd}.`;
    } else if ((best.effectiveExitCostPct ?? 0) <= maxExitCostPct) {
      verdict = "PICK";
      allocatedUsd = targetSliceUsd;
      reason = `Picked ${best.symbol} with $${best.outUsd?.toFixed(2)} exit output (${best.effectiveExitCostPct?.toFixed(3)}% effective exit cost <= ${maxExitCostPct.toFixed(2)}% cap).`;
    } else {
      // CAP: step down to largest quoted bucket within maxExitCostPct
      let cappedBucket = 0;
      let cappedWinner: WrapperEvaluation | null = null;
      const smallerBuckets = [...SLICE_BUCKETS_USD]
        .filter((b) => b < bucketUsd)
        .sort((a, b) => b - a);

      for (const sb of smallerBuckets) {
        const subEvals = wrappers.map((w) =>
          evaluateSingleWrapper(
            w,
            sb,
            tokenMap,
            poolMap,
            input.quotesByMintAndBucket[w.mint]?.[sb],
            input.ohlcvByPool
          )
        );
        const subBest = rankEligible(subEvals)[0];
        if (subBest && (subBest.effectiveExitCostPct ?? 999) <= maxExitCostPct) {
          cappedBucket = sb;
          cappedWinner = subBest;
          break;
        }
      }

      const impactNote =
        (best.shortfallVsCgPct ?? 0) <= 0 && (best.routerImpactPct ?? 0) > maxExitCostPct
          ? `routing price impact (${best.routerImpactPct?.toFixed(3)}%) exceeded ${maxExitCostPct.toFixed(2)}% cap despite a payout at or above CoinGecko's reference price`
          : `$${bucketUsd} effective exit cost ${best.effectiveExitCostPct?.toFixed(3)}% exceeded ${maxExitCostPct.toFixed(2)}% cap`;

      verdict = "CAP";
      allocatedUsd = cappedBucket;
      if (cappedWinner) {
        picked = cappedWinner;
        reason = `Capped ${asset} from $${targetSliceUsd} to $${cappedBucket} (${cappedWinner.symbol}) because ${impactNote}; overflow routed to USDC buffer.`;
      } else {
        picked = null;
        reason = `Capped ${asset} from $${targetSliceUsd} to $0 because even smallest quoted bucket exceeded ${maxExitCostPct.toFixed(2)}% cap (${impactNote}); full slice routed to USDC buffer.`;
      }
    }

    const freedToUsdcUsd = Number(Math.max(0, targetSliceUsd - allocatedUsd).toFixed(2));
    usdcBufferUsd = Number((usdcBufferUsd + freedToUsdcUsd).toFixed(2));

    // Weekend signal for stock wrappers ONLY; omit (null) for GOLD.
    // Keep visible even if CAPped to $0 by falling back to best eligible wrapper's top pool.
    let weekendSignal: WeekendSignal | null = null;
    const stockPoolAddr = picked?.topPoolAddress ?? best?.topPoolAddress;
    if (asset !== "GOLD" && stockPoolAddr && input.ohlcvByPool) {
      weekendSignal = computeWeekendSignal(input.ohlcvByPool[stockPoolAddr]);
    }

    assetsResult[asset] = {
      asset,
      targetSliceUsd,
      requestedSliceUsd: targetSliceUsd,
      quotedBucketUsd: bucketUsd,
      evaluatedBucketUsd: bucketUsd,
      allocatedUsd,
      freedToUsdcUsd,
      verdict,
      pickedSymbol: picked?.symbol ?? null,
      pickedMint: picked?.mint ?? null,
      reason,
      disagreement,
      weekendSignal,
      candidates,
    };
  }

  const totalAllocatedUsd = Number(
    (
      assetsResult.NVDA.allocatedUsd +
      assetsResult.TSLA.allocatedUsd +
      assetsResult.GOLD.allocatedUsd +
      usdcBufferUsd
    ).toFixed(2)
  );

  const weightsSum =
    input.depositUsd > 0 ? Number((totalAllocatedUsd / input.depositUsd).toFixed(6)) : 0;

  return {
    depositUsd: input.depositUsd,
    maxExitCostPct,
    usdcBufferUsd,
    totalAllocatedUsd,
    weightsSum,
    assets: assetsResult,
  };
}

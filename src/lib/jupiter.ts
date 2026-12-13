import { USDC_MINT_MAINNET } from "./config";
import { JupiterV2OrderQuote } from "./ranking";

function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

function computeServerAwareWaitMs(resetHeader: string | null, dateHeader: string | null): number {
  if (!resetHeader) return 1500;
  const resetMs = Number(resetHeader) * 1000;
  const serverNowMs = dateHeader ? Date.parse(dateHeader) : NaN;
  if (!Number.isFinite(resetMs) || !Number.isFinite(serverNowMs)) {
    return 1500;
  }
  const diff = resetMs - serverNowMs + 500;
  return Math.max(500, Math.min(15_000, diff));
}

export interface JupiterQuoteFetchResult extends JupiterV2OrderQuote {
  serverDate: string | null;
  retries429: number;
}

/**
 * Read-only GET https://api.jup.ag/swap/v2/order (omits taker; never submits a swap).
 * Computes rate-limit wait strictly from HTTP Date header vs x-ratelimit-reset.
 */
export async function fetchJupiterV2OrderQuote(
  inputMint: string,
  rawAmount: bigint | number | string
): Promise<JupiterQuoteFetchResult> {
  const url = `https://api.jup.ag/swap/v2/order?inputMint=${inputMint}&outputMint=${USDC_MINT_MAINNET}&amount=${rawAmount.toString()}`;
  const headers: Record<string, string> = {
    Accept: "application/json",
    "User-Agent": "SolanaRwaComposer/1.0",
  };
  const jupKey = process.env.JUPITER_API_KEY?.trim();
  if (jupKey) headers["x-api-key"] = jupKey;

  let retries429 = 0;
  const maxRetries = 3;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    await sleep(1100);
    const resp = await fetch(url, { headers, cache: "no-store" });
    const dateHeader = resp.headers.get("date");
    const remHeader = resp.headers.get("x-ratelimit-remaining");
    const resetHeader = resp.headers.get("x-ratelimit-reset");

    if (resp.status === 429) {
      retries429++;
      if (attempt < maxRetries) {
        const backoff = Math.min(15_000, 1500 * 2 ** attempt);
        const serverWait = computeServerAwareWaitMs(resetHeader, dateHeader);
        await sleep(Math.max(backoff, serverWait));
        continue;
      }
      return {
        status: 429,
        outUsd: null,
        priceImpactPct: null,
        routePlan: [],
        errorCode: "RATE_LIMITED",
        errorMessage: "Jupiter v2/order HTTP 429 after retries",
        serverDate: dateHeader,
        retries429,
      };
    }

    if (remHeader !== null && Number(remHeader) <= 2) {
      await sleep(computeServerAwareWaitMs(resetHeader, dateHeader));
    }

    let data: Record<string, unknown> = {};
    try {
      data = (await resp.json()) as Record<string, unknown>;
    } catch {
      return {
        status: resp.status,
        outUsd: null,
        priceImpactPct: null,
        routePlan: [],
        errorCode: `HTTP_${resp.status}`,
        errorMessage: "Non-JSON response from Jupiter v2/order",
        serverDate: dateHeader,
        retries429,
      };
    }

    if (!resp.ok) {
      return {
        status: resp.status,
        outUsd: null,
        priceImpactPct: null,
        routePlan: [],
        errorCode: (data.errorCode as string | number) ?? `HTTP_${resp.status}`,
        errorMessage: (data.error as string) ?? (data.errorMessage as string) ?? `HTTP ${resp.status}`,
        serverDate: dateHeader,
        retries429,
      };
    }

    const outAmount = data.outAmount ? Number(data.outAmount) : null;
    const outUsd = outAmount !== null && Number.isFinite(outAmount) ? Number((outAmount / 1e6).toFixed(2)) : null;
    const routePlan = Array.isArray(data.routePlan) ? data.routePlan : [];
    const errorCode = (data.errorCode as string | number | null | undefined) ?? null;
    const errorMessage = (data.errorMessage as string | null | undefined) ?? null;

    if (errorCode !== null || routePlan.length === 0 || outUsd === null || outUsd <= 0) {
      return {
        status: resp.status,
        outAmount: data.outAmount as string | number | null,
        outUsd,
        priceImpactPct: (data.priceImpactPct as string | number | null) ?? null,
        routePlan,
        router: (data.router as string | null) ?? null,
        errorCode: errorCode ?? "NO_ROUTE",
        errorMessage: errorMessage ?? "Empty routePlan or zero outAmount on HTTP 200",
        serverDate: dateHeader,
        retries429,
      };
    }

    return {
      status: resp.status,
      outAmount: data.outAmount as string | number,
      outUsd,
      priceImpactPct: (data.priceImpactPct as string | number | null) ?? null,
      routePlan,
      router: (data.router as string | null) ?? null,
      errorCode: null,
      errorMessage: null,
      serverDate: dateHeader,
      retries429,
    };
  }

  return {
    status: 429,
    outUsd: null,
    priceImpactPct: null,
    routePlan: [],
    errorCode: "RATE_LIMITED",
    errorMessage: "Exhausted retries",
    serverDate: null,
    retries429,
  };
}

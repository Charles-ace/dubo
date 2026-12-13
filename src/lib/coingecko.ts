import { AssetClass, MAINNET_WRAPPERS, WrapperConfig } from "./config";
import { CgTokensMultiPayload } from "./ranking";

const SLEEP_MS = 400;

function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

function getCgConfig() {
  const baseUrl = process.env.COINGECKO_BASE_URL?.trim();
  const keyHeader = process.env.COINGECKO_KEY_HEADER?.trim();
  const apiKey = process.env.COINGECKO_API_KEY?.trim();
  if (!baseUrl || !keyHeader || !apiKey) {
    throw new Error("Missing COINGECKO_BASE_URL, COINGECKO_KEY_HEADER, or COINGECKO_API_KEY in environment.");
  }
  return { baseUrl: baseUrl.replace(/\/$/, ""), keyHeader, apiKey };
}

async function cgFetch<T>(path: string): Promise<{ status: number; dateHeader: string | null; data: T }> {
  const { baseUrl, keyHeader, apiKey } = getCgConfig();
  await sleep(SLEEP_MS);
  const resp = await fetch(`${baseUrl}${path}`, {
    headers: {
      Accept: "application/json",
      [keyHeader]: apiKey,
      "User-Agent": "SolanaRwaComposer/1.0",
    },
    cache: "no-store",
  });
  const dateHeader = resp.headers.get("date");
  if (!resp.ok) {
    const txt = await resp.text();
    throw new Error(`CoinGecko ${path} HTTP ${resp.status}: ${txt.slice(0, 240)}`);
  }
  const data = (await resp.json()) as T;
  return { status: resp.status, dateHeader, data };
}

interface RwaCategoryResponse {
  tokens?: Array<{
    id?: string;
    symbol?: string;
    name?: string;
    platforms?: Record<string, string>;
  }>;
}

export interface ResolvedWrapper extends WrapperConfig {
  resolutionSource: "rwas-live" | "fixture-fallback";
}

export async function resolveSolanaWrappers(): Promise<{
  wrappers: ResolvedWrapper[];
  liveResolvedCount: number;
  fixtureFallbackCount: number;
}> {
  const rwaPaths: Array<[AssetClass, string]> = [
    ["NVDA", "/rwas/nvidia?tokens=true"],
    ["TSLA", "/rwas/tesla?tokens=true"],
    ["GOLD", "/rwas/gold?tokens=true"],
  ];

  const liveMints = new Map<string, { asset: AssetClass; symbol: string }>();
  for (const [asset, path] of rwaPaths) {
    try {
      const { data } = await cgFetch<RwaCategoryResponse>(path);
      for (const t of data.tokens ?? []) {
        const solMint = t.platforms?.solana?.trim();
        if (solMint) {
          liveMints.set(solMint, { asset, symbol: t.symbol ?? t.name ?? solMint.slice(0, 6) });
        }
      }
    } catch {
      // Fallback handled below
    }
  }

  let liveResolvedCount = 0;
  let fixtureFallbackCount = 0;
  const wrappers: ResolvedWrapper[] = MAINNET_WRAPPERS.map((fw) => {
    if (liveMints.has(fw.mint)) {
      liveResolvedCount++;
      return { ...fw, resolutionSource: "rwas-live" };
    }
    fixtureFallbackCount++;
    return { ...fw, resolutionSource: "fixture-fallback" };
  });

  return { wrappers, liveResolvedCount, fixtureFallbackCount };
}

export async function fetchTokensMulti(mints: string[]): Promise<{
  payload: CgTokensMultiPayload;
  status: number;
  dateHeader: string | null;
}> {
  const csv = mints.join(",");
  const { status, dateHeader, data } = await cgFetch<CgTokensMultiPayload>(
    `/onchain/networks/solana/tokens/multi/${csv}?include=top_pools&include_composition=true`
  );
  return { payload: data, status, dateHeader };
}

export async function fetchStockOhlcvHour(poolAddress: string): Promise<{
  candles: number[][];
  status: number;
}> {
  const { status, data } = await cgFetch<{
    data?: { attributes?: { ohlcv_list?: number[][] } };
  }>(`/onchain/networks/solana/pools/${poolAddress}/ohlcv/hour?limit=500&include_empty_intervals=true`);
  return {
    candles: data.data?.attributes?.ohlcv_list ?? [],
    status,
  };
}

export const APP_NAME = "FLITCH";

export const LOCKED_TRACK = "Consumer Apps";

export const USDC_MINT_MAINNET = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";

export const SLICE_BUCKETS_USD = [
  500,
  1000,
  2500,
  5000,
  10000,
  20000,
  50000,
  100000,
] as const;

export type SliceBucketUsd = (typeof SLICE_BUCKETS_USD)[number];

export const DEFAULT_MAX_EXIT_COST_PCT = 1.0;
export const MIN_MAX_EXIT_COST_PCT = 0.25;
export const MAX_MAX_EXIT_COST_PCT = 3.0;

export type AssetClass = "NVDA" | "TSLA" | "GOLD";

export interface WrapperConfig {
  asset: AssetClass;
  symbol: string;
  mint: string;
  decimals: number;
}

export const MAINNET_WRAPPERS: readonly WrapperConfig[] = [
  { asset: "NVDA", symbol: "NVDAx", mint: "Xsc9qvGR1efVDFGLrVsmkzv3qi45LTBjeUKSPmx9qEh", decimals: 8 },
  { asset: "NVDA", symbol: "NVDAon", mint: "gEGtLTPNQ7jcg25zTetkbmF7teoDLcrfTnQfmn2ondo", decimals: 9 },
  { asset: "NVDA", symbol: "NVDA(BP)", mint: "NVDAVuiB7hwd3m5Wa1JuHNovPaPG6BH1QNztbKFxNjv", decimals: 6 },
  { asset: "NVDA", symbol: "NVDA(Sec)", mint: "6yqHep7MGiy3tTkQv54BkjiATGdVszWZCp36j1VPCsF3", decimals: 6 },
  { asset: "TSLA", symbol: "TSLAx", mint: "XsDoVfqeBukxuZHWhdvWHBhgEHjGNst4MLodqsJHzoB", decimals: 8 },
  { asset: "TSLA", symbol: "TSLAon", mint: "KeGv7bsfR4MheC1CkmnAVceoApjrkvBhHYjWb67ondo", decimals: 9 },
  { asset: "TSLA", symbol: "TSLA(BP)", mint: "TSLAqBbv4CNCnzWFeB7LmydAyEiNMJtve7DYKLpdK4S", decimals: 6 },
  { asset: "TSLA", symbol: "TSLA(Sec)", mint: "HMgreFGFGZswE8L2zF2hNeWaSunwFAV93gWiTB9tjFUv", decimals: 6 },
  { asset: "GOLD", symbol: "PAXG", mint: "5GgRAEmv8ZxF2PR5hY72Qs5x1bnQ6UK2RbTPoqJ3wSwW", decimals: 6 },
  { asset: "GOLD", symbol: "XAUt0", mint: "AymATz4TCL9sWNEEV9Kvyz45CHVhDZ6kUgjTJPzLpU9P", decimals: 6 },
  { asset: "GOLD", symbol: "VNXAU", mint: "9TPL8droGJ7jThsq4momaoz6uhTcvX2SeMqipoPmNa8R", decimals: 9 },
  { asset: "GOLD", symbol: "XAUM", mint: "5aLhp9VnUEKcsdtkfsf2DUgpJfomx7GmYVny24dHUZoB", decimals: 9 },
  { asset: "GOLD", symbol: "DGLD", mint: "dg1dmo6NZNagkwB6EAfUeaco6CFXFLRhb1KCrsqXTVz", decimals: 9 },
  { asset: "GOLD", symbol: "JPGC", mint: "JPGCPKWfGCEMRraSKhsCcn1qvs7qVaLjmq6ihveXn62", decimals: 8 },
] as const;

// Reused Devnet test mints from Phase 2 + test-USDC mint created in Step 3
export const DEVNET_MINTS = {
  NVDA: "ABU2R6yNJZAiMbNWfcxDa8bHsuRLqs5zjh78H6fGFM8R",
  TSLA: "HHbb9TPQwnA4UzV63w3jAiUCMZjErDiP6GojsSLrS2mV",
  GOLD: "B2ULUPg2wUUfQqnekvYDjpzaUjcJrHnhZraENKgaaqiQ",
  USDC: "H4RrhqtrHVJW2BYryG9Te6W1zzKNvUFzHQFyPb1Y6aXL",
} as const;

export const SPL_MEMO_PROGRAM_ID = "MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr";

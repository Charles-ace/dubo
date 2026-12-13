import { APP_NAME } from "@/lib/config";

export function PublicFooter() {
  return (
    <footer className="border-t border-[var(--border-default)] bg-[var(--bg-surface)] mt-16">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-8 flex flex-col md:flex-row items-start md:items-center justify-between gap-4 text-xs text-[var(--text-muted)]">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span className="font-semibold text-[var(--text-primary)]">{APP_NAME}</span>
          <span>
            Exit-cost checks are deterministic off-chain rules anchored via a Solana Devnet SHA-256 Memo.
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
          <a
            href="https://www.coingecko.com/en/api"
            target="_blank"
            rel="noopener noreferrer"
            className="text-[var(--accent)] hover:underline font-medium"
          >
            Data by Coingecko API · Powered by Coingecko API
          </a>
          <span>Exit quotes by Jupiter Swap v2 (read-only)</span>
        </div>
      </div>
    </footer>
  );
}

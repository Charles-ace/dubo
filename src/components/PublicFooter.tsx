import { APP_NAME } from "@/lib/config";

export function PublicFooter() {
  return (
    <footer className="frame">
      <div className="footer">
        <span>
          {APP_NAME} · Exit-cost checks are deterministic off-chain rules anchored via a Solana Devnet SHA-256 Memo.
        </span>
        <nav aria-label="Footer">
          <a
            href="https://www.coingecko.com/en/api"
            target="_blank"
            rel="noopener noreferrer"
            className="link"
          >
            Data by Coingecko API · Powered by Coingecko API
          </a>
          <span>Exit quotes by Jupiter Swap v2 (read-only)</span>
        </nav>
      </div>
    </footer>
  );
}

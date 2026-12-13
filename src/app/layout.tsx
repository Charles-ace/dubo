import type { Metadata } from "next";
import Link from "next/link";
import { APP_NAME } from "@/lib/config";
import "./globals.css";

export const metadata: Metadata = {
  title: `${APP_NAME} — Liquidity-Safe Monthly Savings on Solana`,
  description:
    "Checks real Solana exit liquidity before splitting monthly savings into tokenized gold, Nvidia, and Tesla.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen flex flex-col bg-[#F8FAFC] text-[#0F172A]">
        <header className="border-b border-[#E2E8F0] bg-white/90 backdrop-blur-sm sticky top-0 z-30">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between">
            <Link href="/" className="flex items-center gap-2.5 font-semibold tracking-tight text-slate-900">
              <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-emerald-600 text-white text-xs font-bold">
                {APP_NAME.slice(0, 1)}
              </span>
              <span>{APP_NAME}</span>
            </Link>
            <nav aria-label="Primary" className="flex items-center gap-3">
              <Link
                href="/"
                className="text-sm text-slate-600 hover:text-slate-900 transition-colors px-2 py-1"
              >
                Overview
              </Link>
              <Link
                href="/app"
                className="inline-flex items-center rounded-full bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-medium px-4 py-1.5 transition-colors"
              >
                Open Composer
              </Link>
            </nav>
          </div>
        </header>

        <main className="flex-1">{children}</main>

        <footer className="border-t border-[#E2E8F0] bg-white mt-16">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs text-slate-500">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-medium text-slate-700">{APP_NAME}</span>
              <span>·</span>
              <span>
                Exit-cost rules are deterministic off-chain checks anchored via a Devnet SHA-256 Memo.
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <a
                href="https://www.coingecko.com/en/api"
                target="_blank"
                rel="noopener noreferrer"
                className="text-emerald-700 hover:underline font-medium"
              >
                Data by Coingecko API · Powered by Coingecko API
              </a>
              <span>·</span>
              <span>Exit quotes by Jupiter Swap v2 (read-only)</span>
            </div>
          </div>
        </footer>
      </body>
    </html>
  );
}

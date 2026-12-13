import type { Metadata } from "next";
import { APP_NAME } from "@/lib/config";
import { PublicNav } from "@/components/PublicNav";
import { PublicFooter } from "@/components/PublicFooter";
import "./globals.css";

export const metadata: Metadata = {
  title: `${APP_NAME} — Liquidity-Safe Monthly Savings on Solana`,
  description:
    "Checks real Solana exit liquidity before splitting monthly savings into tokenized gold, Nvidia, and Tesla.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen flex flex-col bg-[var(--bg-base)] text-[var(--text-primary)]">
        <PublicNav />
        <main className="flex-1">{children}</main>
        <PublicFooter />
      </body>
    </html>
  );
}

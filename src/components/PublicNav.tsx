"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { APP_NAME } from "@/lib/config";

export function PublicNav() {
  const pathname = usePathname();
  const isApp = pathname?.startsWith("/app");

  return (
    <div className="topbar-wrap">
      <header className="frame topbar">
        <Link
          href="/"
          aria-label={`${APP_NAME} home`}
          className="flex items-center gap-2 font-semibold text-[19px] tracking-[-0.035em] text-[var(--ink)]"
        >
          <span>{APP_NAME}</span>
          <span className="h-2 w-2 rounded-full bg-[var(--accent)]" aria-hidden="true" />
        </Link>
        <nav aria-label="Main">
          <Link href="/#problem" className="hide-sm">
            Solana tx
          </Link>
          <Link href="/#how-it-works" className="hide-sm">
            How it works
          </Link>
          <Link href="/#faq" className="hide-sm">
            Summary
          </Link>
          <Link href="/app" aria-current={isApp ? "page" : undefined}>
            Console
          </Link>
        </nav>
      </header>
    </div>
  );
}

"use client";

import { useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Menu, X } from "lucide-react";
import { APP_NAME } from "@/lib/config";

const LINKS = [
  { href: "/#problem", label: "Why Exit Cost" },
  { href: "/#how-it-works", label: "How it Works" },
  { href: "/#faq", label: "FAQ" },
  { href: "/app", label: "Console" },
];

export function PublicNav() {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuId = useId();
  const menuButton = useRef<HTMLButtonElement>(null);
  const pathname = usePathname();
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    function onScroll() {
      setScrolled(window.scrollY > 12);
    }
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  const isConsole = pathname?.startsWith("/app");

  return (
    <nav
      aria-label="Main"
      onKeyDown={(event) => {
        if (event.key === "Escape" && menuOpen) {
          setMenuOpen(false);
          menuButton.current?.focus();
        }
      }}
      className={`sticky top-0 inset-x-0 z-50 transition-all duration-200 ${
        scrolled || isConsole
          ? "bg-[var(--bg-base)]/90 backdrop-blur-sm border-b border-[var(--border-default)]"
          : "bg-[var(--bg-base)]/75 backdrop-blur-sm border-b border-transparent"
      }`}
    >
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="flex h-16 items-center justify-between">
          <Link href="/" className="flex items-center gap-2.5">
            <span className="font-bold text-base text-[var(--text-primary)] tracking-tight">
              {APP_NAME}
              <span className="text-[var(--accent)]">.</span>
            </span>
            <span
              className="h-1.5 w-1.5 rounded-full bg-[var(--status-success)] motion-safe:animate-pulse"
              aria-hidden="true"
            />
          </Link>

          <div className="hidden md:flex items-center gap-6">
            {LINKS.map((link) => {
              const active = link.href === "/app" ? isConsole : pathname === link.href;
              return (
                <Link
                  key={link.href}
                  href={link.href}
                  aria-current={active ? "page" : undefined}
                  className={`text-sm transition-colors ${
                    active
                      ? "font-medium text-[var(--text-primary)]"
                      : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                  }`}
                >
                  {link.label}
                </Link>
              );
            })}
          </div>

          <div className="flex items-center gap-3">
            <button
              ref={menuButton}
              type="button"
              aria-label="Menu"
              aria-expanded={menuOpen}
              aria-controls={menuId}
              onClick={() => setMenuOpen(!menuOpen)}
              className="md:hidden inline-flex h-10 w-10 items-center justify-center rounded-lg border border-[var(--border-default)] text-[var(--text-primary)]"
            >
              {menuOpen ? (
                <X aria-hidden="true" className="h-5 w-5" />
              ) : (
                <Menu aria-hidden="true" className="h-5 w-5" />
              )}
            </button>
            <Link
              href="/app"
              className="inline-flex items-center rounded-full bg-[var(--accent)] hover:bg-[var(--accent-hover)] px-4 py-2 text-xs sm:text-sm font-medium text-[var(--accent-foreground)] transition-colors"
            >
              Open Console
            </Link>
          </div>
        </div>

        <div
          id={menuId}
          hidden={!menuOpen}
          className="md:hidden rounded-xl border border-[var(--border-default)] bg-[var(--bg-base)] p-2 mb-3"
        >
          {LINKS.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              onClick={() => setMenuOpen(false)}
              className="block rounded-lg px-3 py-2.5 text-sm text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
            >
              {link.label}
            </Link>
          ))}
        </div>
      </div>
    </nav>
  );
}

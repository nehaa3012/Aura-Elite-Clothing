"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ShoppingBag } from "lucide-react";

const NAV_ITEMS = [
  { href: "/rack-poc", label: "Atelier Rack" },
  { href: "/viewer-360-poc", label: "360° Viewer" },
  { href: "/scroll-hero-poc", label: "Scroll Hero" },
  { href: "/fly-to-cart-poc", label: "Cart & Fly" },
  { href: "/concepts-preview", label: "All Concepts" },
];

interface SiteHeaderProps {
  bagCount?: number;
  onBagClick?: () => void;
  dark?: boolean;
}

export function SiteHeader({ bagCount = 0, onBagClick, dark = false }: SiteHeaderProps) {
  const pathname = usePathname();
  const baseClass = dark
    ? "bg-espresso/95 text-ivory border-hairline-dark"
    : "bg-ivory/95 text-obsidian border-hairline";

  return (
    <header
      className={`sticky top-0 z-30 border-b backdrop-blur-sm transition-colors duration-300 ${baseClass}`}
    >
      <div className="mx-auto flex h-16 max-w-[1440px] items-center justify-between px-4 sm:px-6 lg:px-12">
        <div className="flex items-center gap-4">
          <Link
            href="/"
            className="font-editorial whitespace-nowrap text-xl tracking-tight sm:text-2xl"
          >
            Aura Elite
          </Link>
          <span
            className={`hidden border px-2 py-0.5 text-[10px] tracking-[0.08em] uppercase sm:inline-block ${
              dark ? "border-hairline-dark text-muted-gold" : "border-hairline text-neutral-gray"
            }`}
          >
            E1 Lab
          </span>
        </div>

        <nav
          aria-label="Playground experiments"
          className="no-scrollbar flex items-center gap-4 overflow-x-auto px-2 sm:gap-7"
        >
          {NAV_ITEMS.map((item) => {
            const active = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`relative whitespace-nowrap py-1 text-xs tracking-[0.06em] transition-colors ${
                  active
                    ? dark
                      ? "text-ivory"
                      : "text-obsidian"
                    : dark
                      ? "text-ivory/65 hover:text-ivory"
                      : "text-neutral-gray hover:text-obsidian"
                }`}
              >
                {item.label}
                {active && (
                  <span
                    className={`absolute right-0 bottom-0 left-0 h-px ${
                      dark ? "bg-muted-gold" : "bg-obsidian"
                    }`}
                  />
                )}
              </Link>
            );
          })}
        </nav>

        <div className="flex items-center gap-3">
          {onBagClick ? (
            <button
              id="playground-bag-target"
              type="button"
              onClick={onBagClick}
              aria-label={`Open shopping bag (${bagCount} items)`}
              className={`relative flex min-h-11 min-w-11 cursor-pointer items-center justify-center gap-2 px-2 text-xs transition-colors ${
                dark ? "text-ivory hover:text-muted-gold" : "text-obsidian hover:text-charcoal"
              }`}
            >
              <ShoppingBag className="h-4 w-4" strokeWidth={1.5} />
              <span className="tabular-nums font-medium">{bagCount}</span>
            </button>
          ) : (
            <Link
              id="playground-bag-target"
              href="/fly-to-cart-poc"
              aria-label="Go to Cart & Fly-to-Bag demo"
              className={`flex min-h-11 min-w-11 items-center justify-center gap-1.5 px-2 text-xs transition-colors ${
                dark ? "text-ivory/80 hover:text-ivory" : "text-obsidian hover:text-charcoal"
              }`}
            >
              <ShoppingBag className="h-4 w-4" strokeWidth={1.5} />
              <span className="tabular-nums">{bagCount}</span>
            </Link>
          )}
        </div>
      </div>
    </header>
  );
}

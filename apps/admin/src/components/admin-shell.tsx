"use client";

import {
  Boxes,
  FileSpreadsheet,
  FolderTree,
  LayoutDashboard,
  Layers,
  LogOut,
  Menu,
  Ruler,
  ScrollText,
  ShieldCheck,
  Shirt,
  Users,
  X,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, type ComponentType, type ReactNode } from "react";
import { Badge, Button, cn } from "@aura/ui";
import { adminAuthClient } from "@/lib/auth-client";
import { StaffGuard, useCurrentStaff } from "./staff-guard";

interface NavItem {
  href: string;
  label: string;
  icon: ComponentType<{ className?: string }>;
  matchExact?: boolean;
}

const NAV_GROUPS: Array<{ title: string; items: NavItem[] }> = [
  {
    title: "Operations",
    items: [
      { href: "/", label: "Overview", icon: LayoutDashboard, matchExact: true },
      { href: "/products", label: "Products", icon: Shirt },
      { href: "/inventory", label: "Inventory", icon: Boxes },
      { href: "/imports", label: "CSV Imports", icon: FileSpreadsheet },
    ],
  },
  {
    title: "Catalog Taxonomy",
    items: [
      { href: "/categories", label: "Categories", icon: FolderTree },
      { href: "/collections", label: "Collections", icon: Layers },
      { href: "/size-guides", label: "Size Guides", icon: Ruler },
    ],
  },
  {
    title: "Security & Audit",
    items: [
      { href: "/staff", label: "Staff", icon: Users },
      { href: "/audit-logs", label: "Audit Logs", icon: ScrollText },
    ],
  },
];

function isActiveRoute(pathname: string, item: NavItem): boolean {
  if (item.matchExact) return pathname === item.href;
  return pathname === item.href || pathname.startsWith(`${item.href}/`);
}

function SidebarContent({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname();
  const router = useRouter();
  const staff = useCurrentStaff();
  const [signingOut, setSigningOut] = useState(false);

  async function handleSignOut() {
    setSigningOut(true);
    try {
      await adminAuthClient.signOut();
    } finally {
      router.replace("/login");
    }
  }

  return (
    <div className="flex h-full flex-col bg-pure-white">
      <div className="border-b border-hairline px-5 py-5">
        <Link
          href="/"
          onClick={onNavigate}
          className="block focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian"
        >
          <p className="text-[11px] font-semibold tracking-[0.22em] text-muted-gold uppercase">
            Aura Elite
          </p>
          <p className="mt-1 text-sm font-semibold tracking-[0.04em] text-obsidian">
            Operations Console
          </p>
        </Link>
      </div>

      <nav aria-label="Admin navigation" className="flex-1 overflow-y-auto px-3 py-4">
        <div className="space-y-6">
          {NAV_GROUPS.map((group) => (
            <div key={group.title}>
              <p className="px-2.5 pb-2 text-[10px] font-semibold tracking-[0.16em] text-neutral-gray uppercase">
                {group.title}
              </p>
              <ul className="space-y-0.5">
                {group.items.map((item) => {
                  const active = isActiveRoute(pathname, item);
                  const Icon = item.icon;
                  return (
                    <li key={item.href}>
                      <Link
                        href={item.href}
                        onClick={onNavigate}
                        aria-current={active ? "page" : undefined}
                        className={cn(
                          "flex items-center gap-2.5 border-l-2 px-2.5 py-2 text-[13px] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-obsidian",
                          active
                            ? "border-obsidian bg-ivory text-obsidian"
                            : "border-transparent text-charcoal/80 hover:bg-ivory/60 hover:text-obsidian",
                        )}
                      >
                        <Icon
                          className={cn(
                            "h-4 w-4 shrink-0",
                            active ? "text-obsidian" : "text-neutral-gray",
                          )}
                        />
                        <span>{item.label}</span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </div>
      </nav>

      <div className="border-t border-hairline p-4">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="truncate text-xs font-semibold text-obsidian">{staff.name}</p>
            <p className="truncate text-[11px] text-neutral-gray">{staff.email}</p>
          </div>
          <Badge tone="gold" className="shrink-0 gap-1">
            <ShieldCheck className="h-3 w-3" />
            MFA
          </Badge>
        </div>
        <Button
          variant="secondary"
          size="sm"
          className="mt-3 w-full"
          disabled={signingOut}
          onClick={handleSignOut}
        >
          <LogOut className="h-3.5 w-3.5" />
          {signingOut ? "Signing out…" : "Sign out"}
        </Button>
      </div>
    </div>
  );
}

function AdminShellInner({ children }: { children: ReactNode }) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMobileMenuOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [mobileMenuOpen]);

  return (
    <div className="min-h-screen bg-ivory lg:flex">
      {/* Desktop sidebar */}
      <aside className="hidden lg:fixed lg:inset-y-0 lg:left-0 lg:block lg:w-60 lg:border-r lg:border-hairline">
        <SidebarContent />
      </aside>

      {/* Mobile header */}
      <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-hairline bg-pure-white px-4 lg:hidden">
        <Link href="/" className="flex items-baseline gap-2">
          <span className="text-[11px] font-semibold tracking-[0.2em] text-muted-gold uppercase">
            Aura Elite
          </span>
          <span className="text-xs font-medium text-obsidian">Admin</span>
        </Link>
        <button
          type="button"
          aria-label="Toggle navigation menu"
          aria-expanded={mobileMenuOpen}
          onClick={() => setMobileMenuOpen((v) => !v)}
          className="flex h-9 w-9 cursor-pointer items-center justify-center border border-hairline text-obsidian"
        >
          {mobileMenuOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
        </button>
      </header>

      {/* Mobile drawer */}
      {mobileMenuOpen ? (
        <div
          className="fixed inset-0 z-40 flex bg-obsidian/50 lg:hidden"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) {
              setMobileMenuOpen(false);
            }
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Admin navigation menu"
            className="h-full w-64 border-r border-hairline bg-pure-white"
          >
            <SidebarContent onNavigate={() => setMobileMenuOpen(false)} />
          </div>
        </div>
      ) : null}

      {/* Main content */}
      <div className="flex min-w-0 flex-1 flex-col lg:pl-60">
        <main className="mx-auto w-full max-w-[1360px] flex-1 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
          {children}
        </main>
      </div>
    </div>
  );
}

export function AdminShell({ children }: { children: ReactNode }) {
  return (
    <StaffGuard>
      <AdminShellInner>{children}</AdminShellInner>
    </StaffGuard>
  );
}

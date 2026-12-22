"use client";

import { AlertTriangle, ArrowRight, Boxes, FolderTree, Layers, Shirt } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import type { AuditLogsPage, InventoryLevelDto } from "@aura/contracts";
import {
  Badge,
  FormMessage,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@aura/ui";
import { AdminShell } from "@/components/admin-shell";
import { PageHeader } from "@/components/page-header";
import { useCurrentStaff } from "@/components/staff-guard";
import { adminApi, getErrorMessage } from "@/lib/admin-api";
import { formatDateTime } from "@/lib/money";

interface DashboardState {
  loading: boolean;
  error: string | null;
  activeProductsCount: string | null;
  draftProductsCount: string | null;
  categoriesCount: number | null;
  collectionsCount: number | null;
  lowStockHasMore: boolean;
  lowStockItems: InventoryLevelDto[];
  recentAudits: AuditLogsPage["items"];
}

function formatCountLabel(count: number, hasMore: boolean): string {
  return hasMore ? `${count}+` : String(count);
}

function OverviewContent() {
  const staff = useCurrentStaff();
  const [state, setState] = useState<DashboardState>({
    loading: true,
    error: null,
    activeProductsCount: null,
    draftProductsCount: null,
    categoriesCount: null,
    collectionsCount: null,
    lowStockHasMore: false,
    lowStockItems: [],
    recentAudits: [],
  });

  useEffect(() => {
    let active = true;
    async function load() {
      const results = await Promise.allSettled([
        adminApi.listProducts({ status: "ACTIVE", limit: 100 }),
        adminApi.listProducts({ status: "DRAFT", limit: 100 }),
        adminApi.listCategories(),
        adminApi.listCollections(),
        adminApi.listInventory({ lowStockOnly: true, limit: 100 }),
        adminApi.listAuditLogs({ limit: 8 }),
      ]);
      if (!active) return;

      const errors = results
        .filter((r): r is PromiseRejectedResult => r.status === "rejected")
        .map((r) => getErrorMessage(r.reason));

      setState({
        loading: false,
        error: errors.length > 0 ? (errors[0] ?? "Unable to load some dashboard metrics.") : null,
        activeProductsCount:
          results[0].status === "fulfilled"
            ? formatCountLabel(results[0].value.items.length, results[0].value.nextCursor !== null)
            : null,
        draftProductsCount:
          results[1].status === "fulfilled"
            ? formatCountLabel(results[1].value.items.length, results[1].value.nextCursor !== null)
            : null,
        categoriesCount: results[2].status === "fulfilled" ? results[2].value.items.length : null,
        collectionsCount: results[3].status === "fulfilled" ? results[3].value.items.length : null,
        lowStockHasMore:
          results[4].status === "fulfilled" ? results[4].value.nextCursor !== null : false,
        lowStockItems: results[4].status === "fulfilled" ? results[4].value.items : [],
        recentAudits: results[5].status === "fulfilled" ? results[5].value.items : [],
      });
    }
    void load();
    return () => {
      active = false;
    };
  }, []);

  const stats = [
    {
      label: "Active Products",
      value: state.activeProductsCount,
      sub:
        state.draftProductsCount !== null ? `${state.draftProductsCount} draft` : "Loading drafts…",
      href: "/products",
      icon: Shirt,
    },
    {
      label: "Categories",
      value: state.categoriesCount,
      sub: "Catalog hierarchy nodes",
      href: "/categories",
      icon: FolderTree,
    },
    {
      label: "Collections",
      value: state.collectionsCount,
      sub: "Seasonal & campaign edits",
      href: "/collections",
      icon: Layers,
    },
    {
      label: "Low-Stock Alerts",
      value: state.loading
        ? null
        : formatCountLabel(state.lowStockItems.length, state.lowStockHasMore),
      sub: "SKUs at or below threshold",
      href: "/inventory",
      icon: AlertTriangle,
    },
  ];

  return (
    <div>
      <PageHeader
        eyebrow="Overview"
        title={`Welcome back, ${staff.name}`}
        description="Live catalog, inventory, and audit snapshot for Aura Elite Clothing."
        actions={
          <Link
            href="/products"
            className="inline-flex h-9 items-center gap-2 border border-obsidian bg-obsidian px-4 text-xs font-medium tracking-[0.1em] text-pure-white uppercase transition-colors hover:bg-charcoal"
          >
            Manage Products
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        }
      />

      {state.error ? (
        <FormMessage tone="error" className="mb-6">
          {state.error}
        </FormMessage>
      ) : null}

      <section
        aria-label="Key metrics"
        className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4"
      >
        {stats.map((stat) => {
          const Icon = stat.icon;
          const isAlert = stat.label === "Low-Stock Alerts" && state.lowStockItems.length > 0;
          return (
            <Link
              key={stat.label}
              href={stat.href}
              className="group border border-hairline bg-pure-white p-5 transition-colors hover:border-obsidian"
            >
              <div className="flex items-start justify-between gap-2">
                <p className="text-[11px] font-semibold tracking-[0.12em] text-neutral-gray uppercase">
                  {stat.label}
                </p>
                <Icon className={`h-4 w-4 ${isAlert ? "text-warning" : "text-muted-gold"}`} />
              </div>
              <p className="mt-3 text-3xl font-semibold text-obsidian tabular-nums">
                {stat.value === null ? "—" : stat.value}
              </p>
              <p className="mt-1 text-xs text-neutral-gray">{stat.sub}</p>
            </Link>
          );
        })}
      </section>

      <div className="mt-8 grid grid-cols-1 gap-6 xl:grid-cols-2">
        <section aria-labelledby="low-stock-heading">
          <div className="mb-3 flex items-center justify-between gap-3">
            <h2
              id="low-stock-heading"
              className="text-sm font-semibold tracking-[0.06em] text-obsidian uppercase"
            >
              Low-Stock Alerts
            </h2>
            <Link
              href="/inventory"
              className="text-xs font-medium text-neutral-gray underline underline-offset-4 hover:text-obsidian"
            >
              View inventory
            </Link>
          </div>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>SKU</TableHead>
                <TableHead>Product</TableHead>
                <TableHead className="text-right">Avail.</TableHead>
                <TableHead>Status</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {state.loading ? (
                <TableRow>
                  <TableCell colSpan={4} className="py-8 text-center text-xs text-neutral-gray">
                    Loading inventory alerts…
                  </TableCell>
                </TableRow>
              ) : state.lowStockItems.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={4} className="py-8 text-center text-xs text-neutral-gray">
                    No low-stock SKUs right now.
                  </TableCell>
                </TableRow>
              ) : (
                state.lowStockItems.slice(0, 6).map((item) => (
                  <TableRow key={item.id}>
                    <TableCell className="font-mono text-xs">{item.sku}</TableCell>
                    <TableCell>
                      <p className="max-w-[200px] truncate text-xs font-medium text-obsidian">
                        {item.productTitle}
                      </p>
                      <p className="text-[11px] text-neutral-gray">{item.titleSuffix}</p>
                    </TableCell>
                    <TableCell className="text-right font-medium tabular-nums">
                      {item.available}
                    </TableCell>
                    <TableCell>
                      <Badge tone={item.available === 0 ? "danger" : "warning"}>
                        {item.available === 0 ? "Out" : "Low"}
                      </Badge>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </section>

        <section aria-labelledby="recent-audit-heading">
          <div className="mb-3 flex items-center justify-between gap-3">
            <h2
              id="recent-audit-heading"
              className="text-sm font-semibold tracking-[0.06em] text-obsidian uppercase"
            >
              Recent Audit Activity
            </h2>
            <Link
              href="/audit-logs"
              className="text-xs font-medium text-neutral-gray underline underline-offset-4 hover:text-obsidian"
            >
              Full log
            </Link>
          </div>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Action</TableHead>
                <TableHead>Entity</TableHead>
                <TableHead>Time</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {state.loading ? (
                <TableRow>
                  <TableCell colSpan={3} className="py-8 text-center text-xs text-neutral-gray">
                    Loading audit activity…
                  </TableCell>
                </TableRow>
              ) : state.recentAudits.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={3} className="py-8 text-center text-xs text-neutral-gray">
                    No audit entries recorded yet.
                  </TableCell>
                </TableRow>
              ) : (
                state.recentAudits.map((log) => (
                  <TableRow key={log.id}>
                    <TableCell className="font-mono text-xs">{log.action}</TableCell>
                    <TableCell className="text-xs text-neutral-gray">{log.entityType}</TableCell>
                    <TableCell className="text-xs whitespace-nowrap text-neutral-gray tabular-nums">
                      {formatDateTime(log.createdAt)}
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </section>
      </div>

      <section aria-label="Quick actions" className="mt-8 border border-hairline bg-pure-white p-5">
        <p className="text-[11px] font-semibold tracking-[0.14em] text-neutral-gray uppercase">
          Quick Actions
        </p>
        <div className="mt-3 flex flex-wrap gap-3">
          <Link
            href="/products"
            className="inline-flex h-9 items-center gap-2 border border-hairline bg-ivory px-4 text-xs font-medium tracking-[0.08em] text-obsidian uppercase hover:border-obsidian"
          >
            <Shirt className="h-3.5 w-3.5" />
            Products
          </Link>
          <Link
            href="/inventory"
            className="inline-flex h-9 items-center gap-2 border border-hairline bg-ivory px-4 text-xs font-medium tracking-[0.08em] text-obsidian uppercase hover:border-obsidian"
          >
            <Boxes className="h-3.5 w-3.5" />
            Stock Adjustments
          </Link>
          <Link
            href="/imports"
            className="inline-flex h-9 items-center gap-2 border border-hairline bg-ivory px-4 text-xs font-medium tracking-[0.08em] text-obsidian uppercase hover:border-obsidian"
          >
            CSV Import / Export
          </Link>
          <Link
            href="/size-guides"
            className="inline-flex h-9 items-center gap-2 border border-hairline bg-ivory px-4 text-xs font-medium tracking-[0.08em] text-obsidian uppercase hover:border-obsidian"
          >
            Size Guides
          </Link>
        </div>
      </section>
    </div>
  );
}

export default function AdminHomePage() {
  return (
    <AdminShell>
      <OverviewContent />
    </AdminShell>
  );
}

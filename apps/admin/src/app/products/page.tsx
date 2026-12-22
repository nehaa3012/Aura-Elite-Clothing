"use client";

import { Download, Plus, Search } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import type { AdminProductsPage, CategoryDto, ProductStatus } from "@aura/contracts";
import {
  Button,
  FormMessage,
  Modal,
  Pagination,
  Select,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  TextField,
} from "@aura/ui";
import { formatInrFromPaise } from "@aura/utils";
import { AdminShell } from "@/components/admin-shell";
import { PageHeader } from "@/components/page-header";
import { ProductStatusBadge } from "@/components/status-badges";
import { adminApi, getErrorMessage } from "@/lib/admin-api";
import { formatDateTime, parseRupeesToPaise } from "@/lib/money";

type ProductSummary = AdminProductsPage["items"][number];

function ProductsContent() {
  const router = useRouter();
  const [items, setItems] = useState<ProductSummary[]>([]);
  const [categories, setCategories] = useState<CategoryDto[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [cursorStack, setCursorStack] = useState<Array<string | undefined>>([undefined]);
  const [searchInput, setSearchInput] = useState("");
  const [appliedSearch, setAppliedSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"" | ProductStatus>("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);

  const [createOpen, setCreateOpen] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [newSlug, setNewSlug] = useState("");
  const [newMrpRupees, setNewMrpRupees] = useState("2999");
  const [newPriceRupees, setNewPriceRupees] = useState("2499");
  const [newCategoryId, setNewCategoryId] = useState("");
  const [createError, setCreateError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  const currentCursor = cursorStack[cursorStack.length - 1];

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await adminApi.listProducts({
        limit: 25,
        ...(currentCursor ? { cursor: currentCursor } : {}),
        ...(appliedSearch ? { q: appliedSearch } : {}),
        ...(statusFilter ? { status: statusFilter } : {}),
      });
      setItems(res.items);
      setNextCursor(res.nextCursor);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [currentCursor, appliedSearch, statusFilter]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    let active = true;
    adminApi
      .listCategories()
      .then((res) => {
        if (active) setCategories(res.items);
      })
      .catch(() => {
        // Optional dropdown enrichment; main list error already surfaces if API fails.
      });
    return () => {
      active = false;
    };
  }, []);

  function handleSearchSubmit(event: FormEvent) {
    event.preventDefault();
    setCursorStack([undefined]);
    setAppliedSearch(searchInput.trim());
  }

  async function handleExportCsv() {
    setExporting(true);
    setError(null);
    try {
      await adminApi.downloadProductsCsv({
        ...(statusFilter ? { status: statusFilter } : {}),
      });
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setExporting(false);
    }
  }

  async function handleCreateProduct(event: FormEvent) {
    event.preventDefault();
    setCreateError(null);

    const mrpPaise = parseRupeesToPaise(newMrpRupees);
    const sellingPaise = parseRupeesToPaise(newPriceRupees);
    if (mrpPaise === null || sellingPaise === null) {
      setCreateError("Enter valid INR amounts with up to 2 decimal places.");
      return;
    }
    if (sellingPaise > mrpPaise) {
      setCreateError("Selling price cannot exceed MRP.");
      return;
    }

    setCreating(true);
    try {
      const created = await adminApi.createProduct({
        title: newTitle.trim(),
        ...(newSlug.trim() ? { slug: newSlug.trim() } : {}),
        description: "",
        countryOfOrigin: "IN",
        baseMrpPaise: mrpPaise,
        baseSellingPricePaise: sellingPaise,
        currency: "INR",
        isReturnable: true,
        ...(newCategoryId
          ? { categoryIds: [newCategoryId], primaryCategoryId: newCategoryId }
          : {}),
      });
      setCreateOpen(false);
      router.push(`/products/${created.id}`);
    } catch (err) {
      setCreateError(getErrorMessage(err));
    } finally {
      setCreating(false);
    }
  }

  return (
    <div>
      <PageHeader
        eyebrow="Operations"
        title="Products"
        description="Manage garments, Legal Metrology compliance, variant matrices, media, and publishing."
        actions={
          <>
            <Button variant="secondary" size="sm" onClick={handleExportCsv} disabled={exporting}>
              <Download className="h-3.5 w-3.5" />
              {exporting ? "Exporting…" : "Export CSV"}
            </Button>
            <Button
              size="sm"
              onClick={() => {
                setNewTitle("");
                setNewSlug("");
                setCreateError(null);
                setCreateOpen(true);
              }}
            >
              <Plus className="h-3.5 w-3.5" />
              New Product
            </Button>
          </>
        }
      />

      <form
        onSubmit={handleSearchSubmit}
        className="mb-5 grid grid-cols-1 items-end gap-3 border border-hairline bg-pure-white p-4 sm:grid-cols-[1fr_200px_auto]"
      >
        <TextField
          label="Search Products"
          placeholder="Title or slug…"
          value={searchInput}
          onChange={(e) => setSearchInput(e.target.value)}
        />
        <Select
          label="Status"
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value as "" | ProductStatus);
            setCursorStack([undefined]);
          }}
          options={[
            { value: "", label: "All statuses" },
            { value: "DRAFT", label: "Draft" },
            { value: "ACTIVE", label: "Active" },
            { value: "UNPUBLISHED", label: "Unpublished" },
            { value: "ARCHIVED", label: "Archived" },
          ]}
        />
        <Button type="submit" size="md">
          <Search className="h-3.5 w-3.5" />
          Filter
        </Button>
      </form>

      {error ? (
        <FormMessage tone="error" className="mb-4">
          {error}
        </FormMessage>
      ) : null}

      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Product</TableHead>
            <TableHead>Status</TableHead>
            <TableHead className="text-right">Selling Price</TableHead>
            <TableHead className="text-right">MRP</TableHead>
            <TableHead className="text-right">Variants</TableHead>
            <TableHead>Updated</TableHead>
            <TableHead className="text-right">Action</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {loading ? (
            <TableRow>
              <TableCell colSpan={7} className="py-10 text-center text-xs text-neutral-gray">
                Loading products…
              </TableCell>
            </TableRow>
          ) : items.length === 0 ? (
            <TableRow>
              <TableCell colSpan={7} className="py-10 text-center text-xs text-neutral-gray">
                No products match your filters.
              </TableCell>
            </TableRow>
          ) : (
            items.map((product) => (
              <TableRow key={product.id}>
                <TableCell>
                  <div className="flex items-center gap-3">
                    <div className="h-12 w-10 shrink-0 overflow-hidden border border-hairline bg-ivory">
                      {product.primaryImageUrl ? (
                        <img
                          src={product.primaryImageUrl}
                          alt={product.title}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center text-[10px] text-neutral-gray">
                          —
                        </div>
                      )}
                    </div>
                    <div className="min-w-0">
                      <Link
                        href={`/products/${product.id}`}
                        className="block max-w-[260px] truncate font-medium text-obsidian hover:underline"
                      >
                        {product.title}
                      </Link>
                      <p className="truncate font-mono text-[11px] text-neutral-gray">
                        {product.slug}
                      </p>
                    </div>
                  </div>
                </TableCell>
                <TableCell>
                  <ProductStatusBadge status={product.status} />
                </TableCell>
                <TableCell className="text-right font-medium tabular-nums">
                  {formatInrFromPaise(product.baseSellingPricePaise)}
                </TableCell>
                <TableCell className="text-right text-xs text-neutral-gray tabular-nums">
                  {formatInrFromPaise(product.baseMrpPaise)}
                </TableCell>
                <TableCell className="text-right text-xs tabular-nums">
                  {product.variantCount}
                </TableCell>
                <TableCell className="text-xs whitespace-nowrap text-neutral-gray tabular-nums">
                  {formatDateTime(product.updatedAt)}
                </TableCell>
                <TableCell className="text-right">
                  <Link
                    href={`/products/${product.id}`}
                    className="inline-flex h-8 items-center border border-hairline bg-pure-white px-3 text-xs font-medium tracking-[0.08em] text-obsidian uppercase hover:border-obsidian"
                  >
                    Edit
                  </Link>
                </TableCell>
              </TableRow>
            ))
          )}
        </TableBody>
      </Table>

      <Pagination
        hasPrev={cursorStack.length > 1}
        hasNext={nextCursor !== null}
        label={`Page ${cursorStack.length}`}
        disabled={loading}
        onPrev={() => setCursorStack((prev) => (prev.length > 1 ? prev.slice(0, -1) : prev))}
        onNext={() => {
          if (nextCursor) setCursorStack((prev) => [...prev, nextCursor]);
        }}
      />

      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Create Draft Product"
        description="Starts in DRAFT. Complete compliance, variants, and primary image inside the editor before publishing."
        size="md"
        footer={
          <>
            <Button variant="secondary" size="sm" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" form="create-product-form" size="sm" disabled={creating}>
              {creating ? "Creating…" : "Create & Edit"}
            </Button>
          </>
        }
      >
        <form id="create-product-form" onSubmit={handleCreateProduct} className="space-y-4">
          {createError ? <FormMessage tone="error">{createError}</FormMessage> : null}
          <TextField
            label="Product Title"
            required
            placeholder="Structured Linen Overshirt"
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value)}
          />
          <TextField
            label="Slug (Optional)"
            hint="Auto-generated from title if omitted."
            value={newSlug}
            onChange={(e) => setNewSlug(e.target.value)}
          />
          <div className="grid grid-cols-2 gap-4">
            <TextField
              label="Base MRP (₹)"
              required
              inputMode="decimal"
              value={newMrpRupees}
              onChange={(e) => setNewMrpRupees(e.target.value)}
            />
            <TextField
              label="Selling Price (₹)"
              required
              inputMode="decimal"
              value={newPriceRupees}
              onChange={(e) => setNewPriceRupees(e.target.value)}
            />
          </div>
          <Select
            label="Primary Category (Optional)"
            placeholder="Assign later"
            options={categories.map((c) => ({ value: c.id, label: c.name }))}
            value={newCategoryId}
            onChange={(e) => setNewCategoryId(e.target.value)}
          />
        </form>
      </Modal>
    </div>
  );
}

export default function ProductsPage() {
  return (
    <AdminShell>
      <ProductsContent />
    </AdminShell>
  );
}

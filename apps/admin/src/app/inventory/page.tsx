"use client";

import { History, SlidersHorizontal } from "lucide-react";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import type {
  InventoryLevelDto,
  InventoryMovementDto,
  StockBucket,
  WarehouseDto,
} from "@aura/contracts";
import {
  Badge,
  Button,
  Drawer,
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
  Textarea,
} from "@aura/ui";
import { AdminShell } from "@/components/admin-shell";
import { PageHeader } from "@/components/page-header";
import { useStepUp } from "@/components/step-up-dialog";
import { adminApi, getErrorMessage } from "@/lib/admin-api";
import { formatDateTime } from "@/lib/money";

function InventoryContent() {
  const stepUp = useStepUp();
  const [warehouses, setWarehouses] = useState<WarehouseDto[]>([]);
  const [warehouseId, setWarehouseId] = useState("");
  const [searchInput, setSearchInput] = useState("");
  const [appliedSearch, setAppliedSearch] = useState("");
  const [lowStockOnly, setLowStockOnly] = useState(false);

  const [levels, setLevels] = useState<InventoryLevelDto[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [cursorStack, setCursorStack] = useState<Array<string | undefined>>([undefined]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Adjustment modal
  const [adjustTarget, setAdjustTarget] = useState<InventoryLevelDto | null>(null);
  const [bucket, setBucket] = useState<StockBucket>("SELLABLE");
  const [deltaInput, setDeltaInput] = useState("");
  const [reasonCode, setReasonCode] = useState("CYCLE_COUNT");
  const [note, setNote] = useState("");
  const [adjustError, setAdjustError] = useState<string | null>(null);
  const [adjusting, setAdjusting] = useState(false);

  // Movement history drawer
  const [historyTarget, setHistoryTarget] = useState<InventoryLevelDto | null>(null);
  const [movements, setMovements] = useState<InventoryMovementDto[]>([]);
  const [movementsNextCursor, setMovementsNextCursor] = useState<string | null>(null);
  const [movementsLoading, setMovementsLoading] = useState(false);
  const [movementsError, setMovementsError] = useState<string | null>(null);

  const currentCursor = cursorStack[cursorStack.length - 1];

  useEffect(() => {
    let active = true;
    adminApi
      .listWarehouses()
      .then((res) => {
        if (!active) return;
        setWarehouses(res.items);
      })
      .catch((err) => {
        if (active) setError(getErrorMessage(err));
      });
    return () => {
      active = false;
    };
  }, []);

  const loadLevels = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await adminApi.listInventory({
        limit: 30,
        ...(currentCursor ? { cursor: currentCursor } : {}),
        ...(warehouseId ? { warehouseId } : {}),
        ...(lowStockOnly ? { lowStockOnly: true } : {}),
        ...(appliedSearch ? { q: appliedSearch } : {}),
      });
      setLevels(res.items);
      setNextCursor(res.nextCursor);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [currentCursor, warehouseId, lowStockOnly, appliedSearch]);

  useEffect(() => {
    void loadLevels();
  }, [loadLevels]);

  function openAdjustment(level: InventoryLevelDto) {
    setAdjustTarget(level);
    setBucket("SELLABLE");
    setDeltaInput("");
    setReasonCode("CYCLE_COUNT");
    setNote("");
    setAdjustError(null);
  }

  async function handleAdjustSubmit(event: FormEvent) {
    event.preventDefault();
    if (!adjustTarget) return;
    setAdjustError(null);

    const delta = Number(deltaInput.trim());
    if (!Number.isInteger(delta) || delta === 0) {
      setAdjustError("Delta must be a non-zero whole number (e.g. +10 or -2).");
      return;
    }

    setAdjusting(true);
    try {
      const result = await stepUp.run(() =>
        adminApi.createStockAdjustment({
          warehouseId: adjustTarget.warehouseId,
          variantId: adjustTarget.variantId,
          bucket,
          delta,
          reasonCode: reasonCode.trim(),
          note: note.trim() || null,
        }),
      );
      setAdjustTarget(null);
      setNotice(
        `Adjusted ${adjustTarget.sku} (${bucket} ${delta > 0 ? `+${delta}` : delta}). Available: ${result.available}.`,
      );
      await loadLevels();
    } catch (err) {
      setAdjustError(getErrorMessage(err));
    } finally {
      setAdjusting(false);
    }
  }

  async function openHistory(level: InventoryLevelDto, cursor?: string) {
    setHistoryTarget(level);
    setMovementsLoading(true);
    setMovementsError(null);
    try {
      const res = await adminApi.listInventoryMovements(level.id, {
        limit: 40,
        ...(cursor ? { cursor } : {}),
      });
      setMovements((prev) => (cursor ? [...prev, ...res.items] : res.items));
      setMovementsNextCursor(res.nextCursor);
    } catch (err) {
      setMovementsError(getErrorMessage(err));
    } finally {
      setMovementsLoading(false);
    }
  }

  return (
    <div>
      {stepUp.dialog}
      <PageHeader
        eyebrow="Operations"
        title="Inventory"
        description="Authoritative PostgreSQL SKU balances, low-stock alerts, MFA-gated adjustments, and append-only movement ledger."
      />

      {notice ? (
        <FormMessage tone="success" className="mb-4">
          {notice}
        </FormMessage>
      ) : null}
      {error ? (
        <FormMessage tone="error" className="mb-4">
          {error}
        </FormMessage>
      ) : null}

      <form
        onSubmit={(e) => {
          e.preventDefault();
          setCursorStack([undefined]);
          setAppliedSearch(searchInput.trim());
        }}
        className="mb-5 flex flex-wrap items-end gap-3 border border-hairline bg-pure-white p-4"
      >
        <div className="min-w-[200px]">
          <Select
            label="Warehouse"
            value={warehouseId}
            onChange={(e) => {
              setWarehouseId(e.target.value);
              setCursorStack([undefined]);
            }}
            placeholder="All warehouses"
            options={warehouses.map((w) => ({
              value: w.id,
              label: `${w.code} — ${w.name}`,
            }))}
          />
        </div>
        <div className="min-w-[220px] flex-1">
          <TextField
            label="Search SKU or Product"
            placeholder="e.g. AURA-LIN-M"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
          />
        </div>
        <label className="flex h-11 cursor-pointer items-center gap-2 border border-hairline px-3.5 text-xs font-medium tracking-[0.06em] text-obsidian uppercase">
          <input
            type="checkbox"
            className="h-4 w-4 accent-obsidian"
            checked={lowStockOnly}
            onChange={(e) => {
              setLowStockOnly(e.target.checked);
              setCursorStack([undefined]);
            }}
          />
          Low Stock Only
        </label>
        <Button type="submit" size="md">
          Filter
        </Button>
      </form>

      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>SKU</TableHead>
            <TableHead>Product / Variant</TableHead>
            <TableHead>Warehouse</TableHead>
            <TableHead className="text-right">On Hand</TableHead>
            <TableHead className="text-right">Reserved</TableHead>
            <TableHead className="text-right">Available</TableHead>
            <TableHead className="text-right">Damaged</TableHead>
            <TableHead>Status</TableHead>
            <TableHead className="text-right">Actions</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {loading ? (
            <TableRow>
              <TableCell colSpan={9} className="py-10 text-center text-xs text-neutral-gray">
                Loading inventory levels…
              </TableCell>
            </TableRow>
          ) : levels.length === 0 ? (
            <TableRow>
              <TableCell colSpan={9} className="py-10 text-center text-xs text-neutral-gray">
                No inventory records match this filter.
              </TableCell>
            </TableRow>
          ) : (
            levels.map((level) => (
              <TableRow key={level.id}>
                <TableCell className="font-mono text-xs">{level.sku}</TableCell>
                <TableCell>
                  <p className="max-w-[220px] truncate text-xs font-medium text-obsidian">
                    {level.productTitle}
                  </p>
                  <p className="text-[11px] text-neutral-gray">{level.titleSuffix}</p>
                </TableCell>
                <TableCell className="font-mono text-xs text-neutral-gray">
                  {level.warehouseCode}
                </TableCell>
                <TableCell className="text-right text-xs tabular-nums">
                  {level.onHandSellable}
                </TableCell>
                <TableCell className="text-right text-xs text-neutral-gray tabular-nums">
                  {level.reserved}
                </TableCell>
                <TableCell className="text-right font-semibold tabular-nums">
                  {level.available}
                </TableCell>
                <TableCell className="text-right text-xs text-neutral-gray tabular-nums">
                  {level.damaged}
                </TableCell>
                <TableCell>
                  {level.available === 0 ? (
                    <Badge tone="danger">Out</Badge>
                  ) : level.isLowStock ? (
                    <Badge tone="warning">Low (&le;{level.lowStockThreshold})</Badge>
                  ) : (
                    <Badge tone="success">Healthy</Badge>
                  )}
                </TableCell>
                <TableCell className="text-right">
                  <div className="inline-flex items-center gap-1">
                    <Button variant="secondary" size="sm" onClick={() => openAdjustment(level)}>
                      <SlidersHorizontal className="h-3.5 w-3.5" />
                      Adjust
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      aria-label={`View movements for ${level.sku}`}
                      onClick={() => void openHistory(level)}
                    >
                      <History className="h-3.5 w-3.5" />
                    </Button>
                  </div>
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
        open={adjustTarget !== null}
        onClose={() => setAdjustTarget(null)}
        title={adjustTarget ? `Adjust Stock: ${adjustTarget.sku}` : "Adjust Stock"}
        description={
          adjustTarget
            ? `${adjustTarget.warehouseCode} • On hand: ${adjustTarget.onHandSellable} • Reserved: ${adjustTarget.reserved} • Damaged: ${adjustTarget.damaged}. Requires recent MFA step-up.`
            : undefined
        }
        size="md"
        footer={
          <>
            <Button variant="secondary" size="sm" onClick={() => setAdjustTarget(null)}>
              Cancel
            </Button>
            <Button type="submit" form="stock-adjustment-form" size="sm" disabled={adjusting}>
              {adjusting ? "Applying…" : "Apply Adjustment"}
            </Button>
          </>
        }
      >
        <form id="stock-adjustment-form" onSubmit={handleAdjustSubmit} className="space-y-4">
          {adjustError ? <FormMessage tone="error">{adjustError}</FormMessage> : null}
          <Select
            label="Stock Bucket"
            value={bucket}
            onChange={(e) => setBucket(e.target.value === "DAMAGED" ? "DAMAGED" : "SELLABLE")}
            options={[
              { value: "SELLABLE", label: "Sellable (onHandSellable)" },
              { value: "DAMAGED", label: "Damaged" },
            ]}
          />
          <TextField
            label="Quantity Delta"
            required
            type="number"
            step="1"
            placeholder="e.g. 25 or -3"
            hint="Positive adds stock; negative deducts stock."
            value={deltaInput}
            onChange={(e) => setDeltaInput(e.target.value)}
          />
          <Select
            label="Reason Code"
            value={reasonCode}
            onChange={(e) => setReasonCode(e.target.value)}
            options={[
              { value: "CYCLE_COUNT", label: "Cycle Count Reconciliation" },
              { value: "SUPPLIER_RECEIPT", label: "Supplier Receipt / PO" },
              { value: "DAMAGE_WRITEOFF", label: "Damage Write-off" },
              { value: "SHOWROOM_TRANSFER", label: "Showroom / Studio Transfer" },
              { value: "CORRECTION", label: "Manual Correction" },
            ]}
          />
          <Textarea
            label="Note (Optional)"
            rows={2}
            placeholder="PO reference or audit note…"
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
        </form>
      </Modal>

      <Drawer
        open={historyTarget !== null}
        onClose={() => {
          setHistoryTarget(null);
          setMovements([]);
          setMovementsNextCursor(null);
        }}
        title={historyTarget ? `Movement Ledger: ${historyTarget.sku}` : "Movement Ledger"}
        description={
          historyTarget
            ? `${historyTarget.warehouseCode} • ${historyTarget.productTitle} (${historyTarget.titleSuffix})`
            : undefined
        }
        size="lg"
      >
        {movementsError ? (
          <FormMessage tone="error" className="mb-4">
            {movementsError}
          </FormMessage>
        ) : null}

        {movementsLoading && movements.length === 0 ? (
          <p className="py-10 text-center text-xs text-neutral-gray">Loading movement history…</p>
        ) : movements.length === 0 ? (
          <p className="py-10 text-center text-xs text-neutral-gray">
            No stock movements recorded for this SKU yet.
          </p>
        ) : (
          <div className="space-y-4">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Time</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead className="text-right">Qty Δ</TableHead>
                  <TableHead className="text-right">Res Δ</TableHead>
                  <TableHead className="text-right">Dmg Δ</TableHead>
                  <TableHead>Reason</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {movements.map((mov) => (
                  <TableRow key={mov.id}>
                    <TableCell className="text-[11px] whitespace-nowrap text-neutral-gray tabular-nums">
                      {formatDateTime(mov.createdAt)}
                    </TableCell>
                    <TableCell>
                      <Badge tone="neutral" className="font-mono">
                        {mov.movementType}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right font-mono text-xs tabular-nums">
                      {mov.quantityDelta > 0 ? `+${mov.quantityDelta}` : mov.quantityDelta}
                    </TableCell>
                    <TableCell className="text-right font-mono text-xs text-neutral-gray tabular-nums">
                      {mov.reservedDelta > 0 ? `+${mov.reservedDelta}` : mov.reservedDelta}
                    </TableCell>
                    <TableCell className="text-right font-mono text-xs text-neutral-gray tabular-nums">
                      {mov.damagedDelta > 0 ? `+${mov.damagedDelta}` : mov.damagedDelta}
                    </TableCell>
                    <TableCell className="max-w-[180px] truncate text-xs text-neutral-gray">
                      {mov.reason ?? mov.referenceType}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            {movementsNextCursor && historyTarget ? (
              <div className="flex justify-center">
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={movementsLoading}
                  onClick={() => void openHistory(historyTarget, movementsNextCursor)}
                >
                  {movementsLoading ? "Loading…" : "Load Older Movements"}
                </Button>
              </div>
            ) : null}
          </div>
        )}
      </Drawer>
    </div>
  );
}

export default function InventoryPage() {
  return (
    <AdminShell>
      <InventoryContent />
    </AdminShell>
  );
}

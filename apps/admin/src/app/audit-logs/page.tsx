"use client";

import { Eye } from "lucide-react";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import type { AuditLogsPage } from "@aura/contracts";
import {
  Badge,
  Button,
  FormMessage,
  Modal,
  Pagination,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  TextField,
} from "@aura/ui";
import { AdminShell } from "@/components/admin-shell";
import { PageHeader } from "@/components/page-header";
import { adminApi, getErrorMessage } from "@/lib/admin-api";
import { formatDateTime } from "@/lib/money";

type AuditLogItem = AuditLogsPage["items"][number];

function AuditLogsContent() {
  const [items, setItems] = useState<AuditLogItem[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [cursorStack, setCursorStack] = useState<Array<string | undefined>>([undefined]);
  const [entityTypeFilter, setEntityTypeFilter] = useState("");
  const [appliedEntityType, setAppliedEntityType] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<AuditLogItem | null>(null);

  const currentCursor = cursorStack[cursorStack.length - 1];

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await adminApi.listAuditLogs({
        limit: 30,
        ...(currentCursor ? { cursor: currentCursor } : {}),
        ...(appliedEntityType ? { entityType: appliedEntityType } : {}),
      });
      setItems(res.items);
      setNextCursor(res.nextCursor);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [currentCursor, appliedEntityType]);

  useEffect(() => {
    void load();
  }, [load]);

  function handleFilterSubmit(event: FormEvent) {
    event.preventDefault();
    setCursorStack([undefined]);
    setAppliedEntityType(entityTypeFilter.trim());
  }

  return (
    <div>
      <PageHeader
        eyebrow="Security & Audit"
        title="Audit Logs"
        description="Append-only operational trail with before/after JSON snapshots."
      />

      <form
        onSubmit={handleFilterSubmit}
        className="mb-5 flex flex-wrap items-end gap-3 border border-hairline bg-pure-white p-4"
      >
        <div className="min-w-[220px] flex-1">
          <TextField
            label="Filter by Entity Type"
            placeholder="e.g. product, category, inventory_level"
            value={entityTypeFilter}
            onChange={(e) => setEntityTypeFilter(e.target.value)}
          />
        </div>
        <Button type="submit" size="md">
          Apply Filter
        </Button>
        {appliedEntityType ? (
          <Button
            type="button"
            variant="secondary"
            size="md"
            onClick={() => {
              setEntityTypeFilter("");
              setAppliedEntityType("");
              setCursorStack([undefined]);
            }}
          >
            Clear
          </Button>
        ) : null}
      </form>

      {error ? (
        <FormMessage tone="error" className="mb-4">
          {error}
        </FormMessage>
      ) : null}

      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Timestamp</TableHead>
            <TableHead>Action</TableHead>
            <TableHead>Entity</TableHead>
            <TableHead>Actor ID</TableHead>
            <TableHead>Request ID</TableHead>
            <TableHead className="text-right">Payload</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {loading ? (
            <TableRow>
              <TableCell colSpan={6} className="py-10 text-center text-xs text-neutral-gray">
                Loading audit logs…
              </TableCell>
            </TableRow>
          ) : items.length === 0 ? (
            <TableRow>
              <TableCell colSpan={6} className="py-10 text-center text-xs text-neutral-gray">
                No audit entries match this filter.
              </TableCell>
            </TableRow>
          ) : (
            items.map((log) => (
              <TableRow key={log.id}>
                <TableCell className="text-xs whitespace-nowrap text-neutral-gray tabular-nums">
                  {formatDateTime(log.createdAt)}
                </TableCell>
                <TableCell>
                  <Badge tone="neutral" className="font-mono normal-case">
                    {log.action}
                  </Badge>
                </TableCell>
                <TableCell className="text-xs">
                  <p className="font-medium text-obsidian">{log.entityType}</p>
                  {log.entityId ? (
                    <p className="font-mono text-[11px] text-neutral-gray">
                      {log.entityId.slice(0, 12)}…
                    </p>
                  ) : null}
                </TableCell>
                <TableCell className="font-mono text-[11px] text-neutral-gray">
                  {log.actorStaffId ? `${log.actorStaffId.slice(0, 8)}…` : "system"}
                </TableCell>
                <TableCell className="font-mono text-[11px] text-neutral-gray">
                  {log.requestId ? `${log.requestId.slice(0, 8)}…` : "—"}
                </TableCell>
                <TableCell className="text-right">
                  <Button variant="ghost" size="sm" onClick={() => setSelected(log)}>
                    <Eye className="h-3.5 w-3.5" />
                    Inspect
                  </Button>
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
        open={selected !== null}
        onClose={() => setSelected(null)}
        title={selected ? `Audit Entry: ${selected.action}` : "Audit Entry"}
        description={
          selected
            ? `${selected.entityType} • ${selected.entityId ?? "n/a"} • ${formatDateTime(selected.createdAt)}`
            : undefined
        }
        size="xl"
        footer={
          <Button variant="secondary" size="sm" onClick={() => setSelected(null)}>
            Close
          </Button>
        }
      >
        {selected ? (
          <div className="space-y-4">
            <div className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-3">
              <div className="border border-hairline bg-ivory/60 p-3">
                <p className="text-[10px] font-semibold text-neutral-gray uppercase">Actor ID</p>
                <p className="mt-1 font-mono break-all text-obsidian">
                  {selected.actorStaffId ?? "system"}
                </p>
              </div>
              <div className="border border-hairline bg-ivory/60 p-3">
                <p className="text-[10px] font-semibold text-neutral-gray uppercase">Request ID</p>
                <p className="mt-1 font-mono break-all text-obsidian">
                  {selected.requestId ?? "—"}
                </p>
              </div>
              <div className="border border-hairline bg-ivory/60 p-3">
                <p className="text-[10px] font-semibold text-neutral-gray uppercase">Entity ID</p>
                <p className="mt-1 font-mono break-all text-obsidian">{selected.entityId ?? "—"}</p>
              </div>
            </div>
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              <div>
                <p className="mb-1.5 text-[11px] font-semibold tracking-[0.12em] text-neutral-gray uppercase">
                  Before
                </p>
                <pre className="max-h-80 overflow-auto border border-hairline bg-ivory p-3 font-mono text-xs text-obsidian">
                  {selected.beforeJson ? JSON.stringify(selected.beforeJson, null, 2) : "null"}
                </pre>
              </div>
              <div>
                <p className="mb-1.5 text-[11px] font-semibold tracking-[0.12em] text-neutral-gray uppercase">
                  After
                </p>
                <pre className="max-h-80 overflow-auto border border-hairline bg-ivory p-3 font-mono text-xs text-obsidian">
                  {selected.afterJson ? JSON.stringify(selected.afterJson, null, 2) : "null"}
                </pre>
              </div>
            </div>
          </div>
        ) : null}
      </Modal>
    </div>
  );
}

export default function AuditLogsPage() {
  return (
    <AdminShell>
      <AuditLogsContent />
    </AdminShell>
  );
}

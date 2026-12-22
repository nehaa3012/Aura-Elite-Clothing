"use client";

import { Download, Play, Search, Upload } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  CSV_IMPORT_MAX_BYTES,
  type CategoryDto,
  type ImportJobDto,
  type ProductStatus,
} from "@aura/contracts";
import {
  Button,
  FormMessage,
  Select,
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
import { ImportStatusBadge } from "@/components/status-badges";
import { useStepUp } from "@/components/step-up-dialog";
import { adminApi, getErrorMessage } from "@/lib/admin-api";
import { formatDateTime } from "@/lib/money";

function isTerminal(status: ImportJobDto["status"]): boolean {
  return status === "COMPLETED" || status === "COMPLETED_WITH_ERRORS" || status === "FAILED";
}

function ImportsContent() {
  const stepUp = useStepUp();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [uploadingFile, setUploadingFile] = useState(false);
  const [storageKey, setStorageKey] = useState("");
  const [originalFilename, setOriginalFilename] = useState("");
  const [starting, setStarting] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);

  const [lookupId, setLookupId] = useState("");
  const [lookingUp, setLookingUp] = useState(false);
  const [activeJob, setActiveJob] = useState<ImportJobDto | null>(null);

  const [categories, setCategories] = useState<CategoryDto[]>([]);
  const [exportStatus, setExportStatus] = useState<"" | ProductStatus>("");
  const [exportCategoryId, setExportCategoryId] = useState("");
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    adminApi
      .listCategories()
      .then((res) => {
        if (active) setCategories(res.items);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const activeJobId = activeJob?.id ?? null;
  const activeJobStatus = activeJob?.status ?? null;

  // Poll non-terminal import job sequentially with cancellation & error surfacing
  useEffect(() => {
    if (!activeJobId || !activeJobStatus || isTerminal(activeJobStatus)) return;
    let cancelled = false;
    let consecutiveFailures = 0;
    let timerId: number | undefined;

    const poll = async () => {
      if (cancelled) return;
      try {
        const updated = await adminApi.getCsvImportJob(activeJobId);
        if (cancelled) return;
        consecutiveFailures = 0;
        setActiveJob(updated);
        if (!isTerminal(updated.status)) {
          timerId = window.setTimeout(() => {
            void poll();
          }, 2000);
        }
      } catch (err) {
        if (cancelled) return;
        consecutiveFailures += 1;
        if (consecutiveFailures >= 3) {
          setImportError(`Stopped polling job status: ${getErrorMessage(err)}`);
          return;
        }
        timerId = window.setTimeout(() => {
          void poll();
        }, 2000);
      }
    };

    timerId = window.setTimeout(() => {
      void poll();
    }, 2000);

    return () => {
      cancelled = true;
      if (timerId !== undefined) window.clearTimeout(timerId);
    };
  }, [activeJobId, activeJobStatus]);

  async function handleUploadAndImport(event: FormEvent) {
    event.preventDefault();
    setImportError(null);
    if (!selectedFile) {
      setImportError("Choose a CSV file to upload.");
      return;
    }
    if (selectedFile.size === 0) {
      setImportError("Selected CSV file is empty (0 bytes).");
      return;
    }
    if (selectedFile.size > CSV_IMPORT_MAX_BYTES) {
      setImportError("CSV file exceeds the 5 MB maximum upload limit.");
      return;
    }

    setUploadingFile(true);
    try {
      const presigned = await stepUp.run(() =>
        adminApi.presignCsvImport({
          originalFilename: selectedFile.name,
          contentType: "text/csv",
          sizeBytes: selectedFile.size,
        }),
      );

      const putResponse = await fetch(presigned.uploadUrl, {
        method: presigned.method,
        headers: {
          "Content-Type": presigned.headers["Content-Type"],
        },
        body: selectedFile,
      });
      if (!putResponse.ok) {
        throw new Error(`CSV upload failed (${putResponse.status}). Check MinIO/S3 CORS.`);
      }

      const created = await stepUp.run(() =>
        adminApi.createCsvImport({
          storageKey: presigned.storageKey,
          originalFilename: selectedFile.name,
        }),
      );
      setSelectedFile(null);
      if (fileInputRef.current) fileInputRef.current.value = "";
      setActiveJob(created);
      setLookupId(created.id);
    } catch (err) {
      setImportError(getErrorMessage(err));
    } finally {
      setUploadingFile(false);
    }
  }

  async function handleStartImport(event: FormEvent) {
    event.preventDefault();
    setImportError(null);
    setStarting(true);
    try {
      const created = await stepUp.run(() =>
        adminApi.createCsvImport({
          storageKey: storageKey.trim(),
          ...(originalFilename.trim() ? { originalFilename: originalFilename.trim() } : {}),
        }),
      );
      setActiveJob(created);
      setLookupId(created.id);
    } catch (err) {
      setImportError(getErrorMessage(err));
    } finally {
      setStarting(false);
    }
  }

  async function handleLookup(event: FormEvent) {
    event.preventDefault();
    setImportError(null);
    if (!lookupId.trim()) return;
    setLookingUp(true);
    try {
      const job = await adminApi.getCsvImportJob(lookupId.trim());
      setActiveJob(job);
    } catch (err) {
      setImportError(getErrorMessage(err));
    } finally {
      setLookingUp(false);
    }
  }

  async function handleExport() {
    setExportError(null);
    setExporting(true);
    try {
      await adminApi.downloadProductsCsv({
        ...(exportStatus ? { status: exportStatus } : {}),
        ...(exportCategoryId ? { categoryId: exportCategoryId } : {}),
      });
    } catch (err) {
      setExportError(getErrorMessage(err));
    } finally {
      setExporting(false);
    }
  }

  return (
    <div className="space-y-6">
      {stepUp.dialog}
      <PageHeader
        eyebrow="Operations"
        title="CSV Imports & Exports"
        description="Trigger bulk catalog import jobs processed asynchronously by the worker, inspect row-level errors, or export the live catalog."
      />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section className="border border-hairline bg-pure-white p-6">
          <h2 className="text-sm font-semibold tracking-[0.08em] text-obsidian uppercase">
            Start Bulk Import Job
          </h2>
          <p className="mt-1.5 text-xs leading-relaxed text-neutral-gray">
            Upload a CSV file directly to private quarantine (max 5 MB) and enqueue async
            processing. Requires recent MFA step-up verification.
          </p>

          {importError ? (
            <FormMessage tone="error" className="mt-4">
              {importError}
            </FormMessage>
          ) : null}

          <form onSubmit={handleUploadAndImport} className="mt-5 space-y-4">
            <div className="border border-dashed border-hairline bg-ivory/60 p-4">
              <input
                ref={fileInputRef}
                type="file"
                aria-label="Choose CSV file to import"
                accept=".csv,text/csv"
                onChange={(e) => {
                  setImportError(null);
                  setSelectedFile(e.target.files?.[0] ?? null);
                }}
                className="block w-full text-xs text-obsidian file:mr-3 file:cursor-pointer file:border file:border-obsidian file:bg-pure-white file:px-3 file:py-1.5 file:text-xs file:font-medium file:tracking-[0.08em] file:uppercase hover:file:bg-obsidian hover:file:text-pure-white"
              />
              <p className="mt-1.5 text-[11px] text-neutral-gray">
                Allowed: text/csv • Max 5 MB
                {selectedFile ? ` • Selected: ${selectedFile.name}` : ""}
              </p>
            </div>
            <Button type="submit" size="sm" disabled={uploadingFile || !selectedFile}>
              <Upload className="h-3.5 w-3.5" />
              {uploadingFile ? "Uploading & Enqueueing…" : "Upload CSV & Start Import"}
            </Button>
          </form>

          <details className="mt-6 border-t border-hairline pt-4">
            <summary className="cursor-pointer text-xs font-medium tracking-[0.06em] text-neutral-gray uppercase hover:text-obsidian">
              Advanced: Import from existing storageKey
            </summary>
            <form onSubmit={handleStartImport} className="mt-4 space-y-4">
              <TextField
                label="Private Storage Key"
                required
                placeholder="uploads/pending/2026-catalog.csv"
                value={storageKey}
                onChange={(e) => setStorageKey(e.target.value)}
              />
              <TextField
                label="Original Filename (Optional)"
                placeholder="autumn-collection.csv"
                value={originalFilename}
                onChange={(e) => setOriginalFilename(e.target.value)}
              />
              <Button type="submit" variant="secondary" size="sm" disabled={starting}>
                <Play className="h-3.5 w-3.5" />
                {starting ? "Enqueueing…" : "Enqueue Import Job"}
              </Button>
            </form>
          </details>
        </section>

        <section className="space-y-6">
          <div className="border border-hairline bg-pure-white p-6">
            <h2 className="text-sm font-semibold tracking-[0.08em] text-obsidian uppercase">
              Export Catalog CSV
            </h2>
            <p className="mt-1.5 text-xs text-neutral-gray">
              Streams a formula-injection-safe CSV directly from{" "}
              <code className="font-mono text-obsidian">GET /admin/products/export-csv</code>.
            </p>
            {exportError ? (
              <FormMessage tone="error" className="mt-4">
                {exportError}
              </FormMessage>
            ) : null}
            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Select
                label="Status Filter"
                value={exportStatus}
                onChange={(e) => setExportStatus(e.target.value as "" | ProductStatus)}
                options={[
                  { value: "", label: "All statuses" },
                  { value: "ACTIVE", label: "Active" },
                  { value: "DRAFT", label: "Draft" },
                  { value: "UNPUBLISHED", label: "Unpublished" },
                  { value: "ARCHIVED", label: "Archived" },
                ]}
              />
              <Select
                label="Category Filter"
                placeholder="All categories"
                value={exportCategoryId}
                onChange={(e) => setExportCategoryId(e.target.value)}
                options={categories.map((c) => ({ value: c.id, label: c.name }))}
              />
            </div>
            <Button
              variant="secondary"
              size="sm"
              className="mt-4"
              disabled={exporting}
              onClick={handleExport}
            >
              <Download className="h-3.5 w-3.5" />
              {exporting ? "Downloading…" : "Download CSV Export"}
            </Button>
          </div>

          <div className="border border-hairline bg-pure-white p-6">
            <h2 className="text-sm font-semibold tracking-[0.08em] text-obsidian uppercase">
              Lookup Import Job Status
            </h2>
            <form onSubmit={handleLookup} className="mt-4 flex items-end gap-3">
              <div className="flex-1">
                <TextField
                  label="Job ID (UUID)"
                  placeholder="019..."
                  value={lookupId}
                  onChange={(e) => setLookupId(e.target.value)}
                />
              </div>
              <Button type="submit" variant="secondary" size="md" disabled={lookingUp}>
                <Search className="h-3.5 w-3.5" />
                {lookingUp ? "Checking…" : "Check"}
              </Button>
            </form>
          </div>
        </section>
      </div>

      {activeJob ? (
        <section className="border border-hairline bg-pure-white p-6">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-hairline pb-4">
            <div>
              <p className="font-mono text-xs text-neutral-gray">{activeJob.id}</p>
              <h2 className="mt-1 text-base font-semibold text-obsidian">
                {activeJob.originalFilename ?? "Catalog Import Job"}
              </h2>
            </div>
            <ImportStatusBadge status={activeJob.status} />
          </div>

          <div className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-4">
            <div className="border border-hairline bg-ivory/60 p-3">
              <p className="text-[10px] font-semibold text-neutral-gray uppercase">Total Rows</p>
              <p className="mt-1 text-xl font-semibold text-obsidian tabular-nums">
                {activeJob.totalRows}
              </p>
            </div>
            <div className="border border-hairline bg-ivory/60 p-3">
              <p className="text-[10px] font-semibold text-neutral-gray uppercase">Processed</p>
              <p className="mt-1 text-xl font-semibold text-obsidian tabular-nums">
                {activeJob.processedRows}
              </p>
            </div>
            <div className="border border-hairline bg-ivory/60 p-3">
              <p className="text-[10px] font-semibold text-neutral-gray uppercase">Errors</p>
              <p className="mt-1 text-xl font-semibold text-obsidian tabular-nums">
                {activeJob.errorCount}
              </p>
            </div>
            <div className="border border-hairline bg-ivory/60 p-3">
              <p className="text-[10px] font-semibold text-neutral-gray uppercase">Completed</p>
              <p className="mt-1 text-xs font-medium text-obsidian tabular-nums">
                {formatDateTime(activeJob.completedAt)}
              </p>
            </div>
          </div>

          {activeJob.errorsJson && activeJob.errorsJson.length > 0 ? (
            <div className="mt-5">
              <p className="mb-2 text-xs font-semibold tracking-[0.12em] text-danger uppercase">
                Row Errors ({activeJob.errorsJson.length})
              </p>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Row</TableHead>
                    <TableHead>Field</TableHead>
                    <TableHead>Message</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {activeJob.errorsJson.map((err, idx) => (
                    <TableRow key={`${err.row}-${idx}`}>
                      <TableCell className="font-mono text-xs tabular-nums">{err.row}</TableCell>
                      <TableCell className="font-mono text-xs text-neutral-gray">
                        {err.field ?? "—"}
                      </TableCell>
                      <TableCell className="text-xs text-danger">{err.message}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          ) : null}
        </section>
      ) : null}
    </div>
  );
}

export default function ImportsPage() {
  return (
    <AdminShell>
      <ImportsContent />
    </AdminShell>
  );
}

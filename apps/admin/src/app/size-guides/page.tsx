"use client";

import { Pencil, Plus, Trash2 } from "lucide-react";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import type { SizeGuideDto, SizeGuideMeasurementInput, SizeUnit } from "@aura/contracts";
import {
  Badge,
  Button,
  FormMessage,
  Modal,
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
import { adminApi, getErrorMessage } from "@/lib/admin-api";

interface MeasurementRow {
  sizeLabel: string;
  chestIn: string;
  shoulderIn: string;
  lengthIn: string;
  waistIn: string;
  hipIn: string;
  inseamIn: string;
}

const DEFAULT_ROW: MeasurementRow = {
  sizeLabel: "M",
  chestIn: "",
  shoulderIn: "",
  lengthIn: "",
  waistIn: "",
  hipIn: "",
  inseamIn: "",
};

function toNullableNumber(value: string): number | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  const num = Number(trimmed);
  if (!Number.isFinite(num) || num <= 0) return null;
  return num;
}

function SizeGuidesContent() {
  const [guides, setGuides] = useState<SizeGuideDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<SizeGuideDto | null>(null);
  const [name, setName] = useState("");
  const [garmentType, setGarmentType] = useState("SHIRT");
  const [unit, setUnit] = useState<SizeUnit>("INCH");
  const [notes, setNotes] = useState("");
  const [rows, setRows] = useState<MeasurementRow[]>([{ ...DEFAULT_ROW }]);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await adminApi.listSizeGuides();
      setGuides(res.items);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  function openCreate() {
    setEditing(null);
    setName("");
    setGarmentType("SHIRT");
    setUnit("INCH");
    setNotes("");
    setRows([
      { ...DEFAULT_ROW, sizeLabel: "S" },
      { ...DEFAULT_ROW, sizeLabel: "M" },
      { ...DEFAULT_ROW, sizeLabel: "L" },
    ]);
    setFormError(null);
    setModalOpen(true);
  }

  function openEdit(guide: SizeGuideDto) {
    setEditing(guide);
    setName(guide.name);
    setGarmentType(guide.garmentType);
    setUnit(guide.unit);
    setNotes(guide.notes ?? "");
    setRows(
      guide.measurements.length > 0
        ? guide.measurements.map((m) => ({
            sizeLabel: m.sizeLabel,
            chestIn: m.chestIn !== null ? String(m.chestIn) : "",
            shoulderIn: m.shoulderIn !== null ? String(m.shoulderIn) : "",
            lengthIn: m.lengthIn !== null ? String(m.lengthIn) : "",
            waistIn: m.waistIn !== null ? String(m.waistIn) : "",
            hipIn: m.hipIn !== null ? String(m.hipIn) : "",
            inseamIn: m.inseamIn !== null ? String(m.inseamIn) : "",
          }))
        : [{ ...DEFAULT_ROW }],
    );
    setFormError(null);
    setModalOpen(true);
  }

  function updateRow(index: number, patch: Partial<MeasurementRow>) {
    setRows((prev) => prev.map((row, i) => (i === index ? { ...row, ...patch } : row)));
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setFormError(null);

    const measurements: SizeGuideMeasurementInput[] = [];
    for (let i = 0; i < rows.length; i += 1) {
      const row = rows[i];
      if (!row || !row.sizeLabel.trim()) {
        setFormError(`Row ${i + 1}: size label is required.`);
        return;
      }
      measurements.push({
        sizeLabel: row.sizeLabel.trim(),
        chestIn: toNullableNumber(row.chestIn),
        shoulderIn: toNullableNumber(row.shoulderIn),
        lengthIn: toNullableNumber(row.lengthIn),
        waistIn: toNullableNumber(row.waistIn),
        hipIn: toNullableNumber(row.hipIn),
        inseamIn: toNullableNumber(row.inseamIn),
        sortOrder: i,
      });
    }

    const payload = {
      name: name.trim(),
      garmentType: garmentType.trim(),
      unit,
      notes: notes.trim() || null,
      measurements,
    };

    setSaving(true);
    try {
      if (editing) {
        await adminApi.updateSizeGuide(editing.id, payload);
      } else {
        await adminApi.createSizeGuide(payload);
      }
      setModalOpen(false);
      await load();
    } catch (err) {
      setFormError(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div>
      <PageHeader
        eyebrow="Catalog Taxonomy"
        title="Size Guides"
        description="Define garment measurement tables displayed on product detail pages."
        actions={
          <Button size="sm" onClick={openCreate}>
            <Plus className="h-3.5 w-3.5" />
            New Size Guide
          </Button>
        }
      />

      {error ? (
        <FormMessage tone="error" className="mb-4">
          {error}
        </FormMessage>
      ) : null}

      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Name</TableHead>
            <TableHead>Garment Type</TableHead>
            <TableHead>Unit</TableHead>
            <TableHead>Sizes</TableHead>
            <TableHead className="text-right">Actions</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {loading ? (
            <TableRow>
              <TableCell colSpan={5} className="py-10 text-center text-xs text-neutral-gray">
                Loading size guides…
              </TableCell>
            </TableRow>
          ) : guides.length === 0 ? (
            <TableRow>
              <TableCell colSpan={5} className="py-10 text-center text-xs text-neutral-gray">
                No size guides created yet.
              </TableCell>
            </TableRow>
          ) : (
            guides.map((guide) => (
              <TableRow key={guide.id}>
                <TableCell className="font-medium text-obsidian">{guide.name}</TableCell>
                <TableCell className="text-xs text-neutral-gray uppercase">
                  {guide.garmentType}
                </TableCell>
                <TableCell>
                  <Badge tone="neutral">{guide.unit}</Badge>
                </TableCell>
                <TableCell className="text-xs text-obsidian">
                  {guide.measurements.map((m) => m.sizeLabel).join(", ")}
                </TableCell>
                <TableCell className="text-right">
                  <Button variant="ghost" size="sm" onClick={() => openEdit(guide)}>
                    <Pencil className="h-3.5 w-3.5" />
                    Edit
                  </Button>
                </TableCell>
              </TableRow>
            ))
          )}
        </TableBody>
      </Table>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? `Edit Size Guide: ${editing.name}` : "Create Size Guide"}
        description="Measurements are stored in inches (unit controls storefront display)."
        size="xl"
        footer={
          <>
            <Button variant="secondary" size="sm" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" form="size-guide-form" size="sm" disabled={saving}>
              {saving ? "Saving…" : editing ? "Save Changes" : "Create Size Guide"}
            </Button>
          </>
        }
      >
        <form id="size-guide-form" onSubmit={handleSubmit} className="space-y-5">
          {formError ? <FormMessage tone="error">{formError}</FormMessage> : null}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <TextField
              label="Guide Name"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
            <TextField
              label="Garment Type"
              required
              placeholder="SHIRT / TROUSER / BLAZER"
              value={garmentType}
              onChange={(e) => setGarmentType(e.target.value)}
            />
            <Select
              label="Display Unit"
              value={unit}
              onChange={(e) => setUnit(e.target.value === "CM" ? "CM" : "INCH")}
              options={[
                { value: "INCH", label: "Inches (IN)" },
                { value: "CM", label: "Centimeters (CM)" },
              ]}
            />
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold tracking-[0.12em] text-obsidian uppercase">
                Measurement Rows (inches)
              </p>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => setRows((prev) => [...prev, { ...DEFAULT_ROW, sizeLabel: "" }])}
              >
                <Plus className="h-3.5 w-3.5" />
                Add Row
              </Button>
            </div>
            <div className="overflow-x-auto border border-hairline">
              <table className="w-full min-w-[680px] border-collapse text-xs">
                <thead className="border-b border-hairline bg-ivory/70">
                  <tr>
                    <th className="px-2 py-2 text-left font-semibold text-neutral-gray uppercase">
                      Size
                    </th>
                    <th className="px-2 py-2 text-left font-semibold text-neutral-gray uppercase">
                      Chest
                    </th>
                    <th className="px-2 py-2 text-left font-semibold text-neutral-gray uppercase">
                      Shoulder
                    </th>
                    <th className="px-2 py-2 text-left font-semibold text-neutral-gray uppercase">
                      Length
                    </th>
                    <th className="px-2 py-2 text-left font-semibold text-neutral-gray uppercase">
                      Waist
                    </th>
                    <th className="px-2 py-2 text-left font-semibold text-neutral-gray uppercase">
                      Hip
                    </th>
                    <th className="px-2 py-2 text-left font-semibold text-neutral-gray uppercase">
                      Inseam
                    </th>
                    <th className="w-10 px-2 py-2" aria-label="Remove" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-hairline">
                  {rows.map((row, index) => (
                    <tr key={index}>
                      {(
                        [
                          ["sizeLabel", "S"],
                          ["chestIn", "38"],
                          ["shoulderIn", "17.5"],
                          ["lengthIn", "28"],
                          ["waistIn", "32"],
                          ["hipIn", "39"],
                          ["inseamIn", "30"],
                        ] as const
                      ).map(([field, placeholder]) => (
                        <td key={field} className="p-1.5">
                          <input
                            type={field === "sizeLabel" ? "text" : "number"}
                            step={field === "sizeLabel" ? undefined : "0.1"}
                            min={field === "sizeLabel" ? undefined : "0"}
                            placeholder={placeholder}
                            value={row[field]}
                            onChange={(e) => updateRow(index, { [field]: e.target.value })}
                            className="h-9 w-full border border-hairline bg-pure-white px-2 text-xs text-obsidian tabular-nums focus:border-obsidian focus:outline-none"
                          />
                        </td>
                      ))}
                      <td className="p-1.5 text-center">
                        <button
                          type="button"
                          disabled={rows.length <= 1}
                          aria-label={`Remove row ${index + 1}`}
                          onClick={() => setRows((prev) => prev.filter((_, i) => i !== index))}
                          className="inline-flex h-8 w-8 cursor-pointer items-center justify-center text-neutral-gray hover:text-danger disabled:opacity-30"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <Textarea
            label="Fit Notes (Optional)"
            rows={2}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
          />
        </form>
      </Modal>
    </div>
  );
}

export default function SizeGuidesPage() {
  return (
    <AdminShell>
      <SizeGuidesContent />
    </AdminShell>
  );
}

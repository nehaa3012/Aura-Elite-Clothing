"use client";

import { Plus, Save } from "lucide-react";
import { useMemo, useState, type FormEvent } from "react";
import type {
  AdminProductDetail,
  AdminVariantDto,
  AttributeDisplayType,
  AttributeDto,
} from "@aura/contracts";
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
} from "@aura/ui";
import { adminApi, getErrorMessage } from "@/lib/admin-api";
import { paiseToRupeeInput, parseRupeesToPaise, slugifyText } from "@/lib/money";

interface VariantsTabProps {
  product: AdminProductDetail;
  attributes: AttributeDto[];
  onRefresh: () => Promise<void>;
  onAttributesChanged: () => Promise<void>;
}

interface VariantRowDraft {
  mrpRupees: string;
  sellingRupees: string;
  weightGrams: string;
  isActive: boolean;
}

function cartesianProduct<T>(arrays: T[][]): T[][] {
  return arrays.reduce<T[][]>(
    (acc, curr) => acc.flatMap((prev) => curr.map((item) => [...prev, item])),
    [[]],
  );
}

export function VariantsTab({
  product,
  attributes,
  onRefresh,
  onAttributesChanged,
}: VariantsTabProps) {
  const variantAxes = useMemo(() => attributes.filter((attr) => attr.isVariantAxis), [attributes]);

  // Selected attributeValueIds grouped by attributeId
  const [selectedByAttr, setSelectedByAttr] = useState<Record<string, string[]>>({});
  const [skuPrefix, setSkuPrefix] = useState(() => {
    const clean = slugifyText(product.title).replace(/-/g, "").toUpperCase().slice(0, 6);
    return clean ? `AEC-${clean}` : "AEC-SKU";
  });
  const [defaultMrp, setDefaultMrp] = useState(paiseToRupeeInput(product.baseMrpPaise));
  const [defaultPrice, setDefaultPrice] = useState(
    paiseToRupeeInput(product.baseSellingPricePaise),
  );
  const [defaultWeight, setDefaultWeight] = useState("350");
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Inline variant edits
  const [drafts, setDrafts] = useState<Record<string, VariantRowDraft>>({});
  const [savingVariantId, setSavingVariantId] = useState<string | null>(null);

  // Quick attribute / value creation modal
  const [attrModalOpen, setAttrModalOpen] = useState(false);
  const [newAttrCode, setNewAttrCode] = useState("");
  const [newAttrName, setNewAttrName] = useState("");
  const [newAttrDisplay, setNewAttrDisplay] = useState<AttributeDisplayType>("TEXT");
  const [attrError, setAttrError] = useState<string | null>(null);

  const [valueModalAttr, setValueModalAttr] = useState<AttributeDto | null>(null);
  const [newValCode, setNewValCode] = useState("");
  const [newValLabel, setNewValLabel] = useState("");
  const [newValHex, setNewValHex] = useState("#111111");
  const [valError, setValError] = useState<string | null>(null);

  function toggleValue(attrId: string, valId: string) {
    setSelectedByAttr((prev) => {
      const current = prev[attrId] ?? [];
      const next = current.includes(valId)
        ? current.filter((id) => id !== valId)
        : [...current, valId];
      return { ...prev, [attrId]: next };
    });
  }

  const combinationsPreview = useMemo(() => {
    const activeGroups = variantAxes
      .map((attr) => {
        const chosenIds = selectedByAttr[attr.id] ?? [];
        const chosenVals = attr.values.filter((v) => chosenIds.includes(v.id));
        return chosenVals.map((val) => ({ attr, val }));
      })
      .filter((group) => group.length > 0);

    if (activeGroups.length === 0) return [];
    const prefix =
      skuPrefix
        .trim()
        .toUpperCase()
        .replace(/[^A-Z0-9-]/g, "") || "AEC";
    return cartesianProduct(activeGroups).map((tuple, idx) => {
      const suffixCode = tuple
        .map((t) =>
          t.val.code
            .toUpperCase()
            .replace(/[^A-Z0-9]/g, "")
            .slice(0, 6),
        )
        .join("-");
      return {
        sku: `${prefix}-${suffixCode}`.slice(0, 64),
        titleSuffix: tuple.map((t) => t.val.label).join(" / "),
        attributeValues: tuple.map((t) => ({
          attributeId: t.attr.id,
          attributeValueId: t.val.id,
        })),
        sortOrder: product.variants.length + idx,
      };
    });
  }, [variantAxes, selectedByAttr, skuPrefix, product.variants.length]);

  async function handleGenerate() {
    setError(null);
    setNotice(null);
    if (combinationsPreview.length === 0) {
      setError("Select at least one attribute value (e.g. Color and/or Size) first.");
      return;
    }

    const mrpPaise = parseRupeesToPaise(defaultMrp);
    const sellingPaise = parseRupeesToPaise(defaultPrice);
    const weightGrams = Number.parseInt(defaultWeight, 10);

    if (mrpPaise === null || sellingPaise === null || sellingPaise > mrpPaise) {
      setError("Enter valid default MRP and selling price (selling <= MRP).");
      return;
    }
    if (!Number.isInteger(weightGrams) || weightGrams <= 0) {
      setError("Default weight must be a positive integer (grams).");
      return;
    }

    setGenerating(true);
    try {
      const res = await adminApi.generateVariants(product.id, {
        ...(skuPrefix.trim() ? { skuPrefix: skuPrefix.trim().toUpperCase() } : {}),
        combinations: combinationsPreview.map((combo) => ({
          sku: combo.sku,
          titleSuffix: combo.titleSuffix,
          mrpPaise,
          sellingPricePaise: sellingPaise,
          weightGrams,
          sortOrder: combo.sortOrder,
          attributeValues: combo.attributeValues,
        })),
      });
      setNotice(`Generated ${res.items.length} variant(s).`);
      setSelectedByAttr({});
      await onRefresh();
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setGenerating(false);
    }
  }

  function getRowDraft(variant: AdminVariantDto): VariantRowDraft {
    return (
      drafts[variant.id] ?? {
        mrpRupees: paiseToRupeeInput(variant.mrpPaise),
        sellingRupees: paiseToRupeeInput(variant.sellingPricePaise),
        weightGrams: String(variant.weightGrams),
        isActive: variant.isActive,
      }
    );
  }

  function updateRowDraft(variant: AdminVariantDto, patch: Partial<VariantRowDraft>) {
    setDrafts((prev) => ({
      ...prev,
      [variant.id]: { ...getRowDraft(variant), ...patch },
    }));
  }

  async function handleSaveVariant(variant: AdminVariantDto) {
    setError(null);
    setNotice(null);
    const draft = getRowDraft(variant);
    const mrpPaise = parseRupeesToPaise(draft.mrpRupees);
    const sellingPaise = parseRupeesToPaise(draft.sellingRupees);
    const weightGrams = Number.parseInt(draft.weightGrams, 10);

    if (mrpPaise === null || sellingPaise === null || sellingPaise > mrpPaise) {
      setError(`${variant.sku}: enter valid MRP and selling price (selling <= MRP).`);
      return;
    }
    if (!Number.isInteger(weightGrams) || weightGrams <= 0) {
      setError(`${variant.sku}: weight must be a positive integer in grams.`);
      return;
    }

    setSavingVariantId(variant.id);
    try {
      await adminApi.updateVariant(variant.id, {
        mrpPaise,
        sellingPricePaise: sellingPaise,
        weightGrams,
        isActive: draft.isActive,
      });
      setDrafts((prev) => {
        const next = { ...prev };
        delete next[variant.id];
        return next;
      });
      setNotice(`Updated ${variant.sku}.`);
      await onRefresh();
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSavingVariantId(null);
    }
  }

  async function handleCreateAttribute(event: FormEvent) {
    event.preventDefault();
    setAttrError(null);
    try {
      await adminApi.createAttribute({
        code: newAttrCode.trim().toLowerCase(),
        name: newAttrName.trim(),
        displayType: newAttrDisplay,
        isVariantAxis: true,
        sortOrder: attributes.length,
      });
      setAttrModalOpen(false);
      setNewAttrCode("");
      setNewAttrName("");
      await onAttributesChanged();
    } catch (err) {
      setAttrError(getErrorMessage(err));
    }
  }

  async function handleCreateValue(event: FormEvent) {
    event.preventDefault();
    if (!valueModalAttr) return;
    setValError(null);
    try {
      await adminApi.createAttributeValue(valueModalAttr.id, {
        code: newValCode.trim().toLowerCase(),
        label: newValLabel.trim(),
        ...(valueModalAttr.displayType === "SWATCH" && newValHex.trim()
          ? { swatchHex: newValHex.trim() }
          : {}),
        sortOrder: valueModalAttr.values.length,
      });
      setValueModalAttr(null);
      setNewValCode("");
      setNewValLabel("");
      await onAttributesChanged();
    } catch (err) {
      setValError(getErrorMessage(err));
    }
  }

  return (
    <div className="space-y-6">
      {error ? <FormMessage tone="error">{error}</FormMessage> : null}
      {notice ? <FormMessage tone="success">{notice}</FormMessage> : null}

      <section className="border border-hairline bg-pure-white p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold tracking-[0.08em] text-obsidian uppercase">
              Variant Matrix Generator
            </h2>
            <p className="mt-1 text-xs text-neutral-gray">
              Select values across axes (e.g. Color × Size) to generate unique SKU combinations.
            </p>
          </div>
          <Button variant="secondary" size="sm" onClick={() => setAttrModalOpen(true)}>
            <Plus className="h-3.5 w-3.5" />
            New Attribute
          </Button>
        </div>

        <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-4">
          <TextField
            label="SKU Prefix"
            value={skuPrefix}
            onChange={(e) => setSkuPrefix(e.target.value.toUpperCase())}
          />
          <TextField
            label="Default MRP (₹)"
            inputMode="decimal"
            value={defaultMrp}
            onChange={(e) => setDefaultMrp(e.target.value)}
          />
          <TextField
            label="Default Selling (₹)"
            inputMode="decimal"
            value={defaultPrice}
            onChange={(e) => setDefaultPrice(e.target.value)}
          />
          <TextField
            label="Weight (grams)"
            type="number"
            min={1}
            value={defaultWeight}
            onChange={(e) => setDefaultWeight(e.target.value)}
          />
        </div>

        <div className="mt-5 space-y-4">
          {variantAxes.length === 0 ? (
            <p className="border border-hairline bg-ivory/60 p-4 text-xs text-neutral-gray">
              No variant attributes yet. Create &ldquo;color&rdquo; (SWATCH) or &ldquo;size&rdquo;
              (SIZE_BUTTON) attributes to begin.
            </p>
          ) : (
            variantAxes.map((attr) => {
              const selectedIds = selectedByAttr[attr.id] ?? [];
              return (
                <div key={attr.id} className="border border-hairline bg-ivory/40 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs font-semibold tracking-[0.1em] text-obsidian uppercase">
                      {attr.name}{" "}
                      <span className="font-mono text-[11px] font-normal text-neutral-gray">
                        ({attr.code})
                      </span>
                    </p>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        setValError(null);
                        setValueModalAttr(attr);
                      }}
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Add {attr.name} Value
                    </Button>
                  </div>
                  <div className="mt-3 flex flex-wrap gap-2">
                    {attr.values.length === 0 ? (
                      <p className="text-xs text-neutral-gray">No values yet.</p>
                    ) : (
                      attr.values.map((val) => {
                        const checked = selectedIds.includes(val.id);
                        return (
                          <button
                            key={val.id}
                            type="button"
                            onClick={() => toggleValue(attr.id, val.id)}
                            className={`inline-flex cursor-pointer items-center gap-2 border px-3 py-1.5 text-xs font-medium transition-colors ${
                              checked
                                ? "border-obsidian bg-obsidian text-pure-white"
                                : "border-hairline bg-pure-white text-obsidian hover:border-obsidian"
                            }`}
                          >
                            {val.swatchHex ? (
                              <span
                                className="h-3 w-3 border border-black/15"
                                style={{ backgroundColor: val.swatchHex }}
                              />
                            ) : null}
                            {val.label}
                          </button>
                        );
                      })
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>

        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-hairline pt-4">
          <p className="text-xs text-neutral-gray tabular-nums">
            {combinationsPreview.length} combination(s) selected
            {combinationsPreview.length > 0 ? ` (e.g. ${combinationsPreview[0]?.sku ?? ""})` : ""}
          </p>
          <Button
            size="sm"
            disabled={generating || combinationsPreview.length === 0}
            onClick={handleGenerate}
          >
            {generating ? "Generating…" : `Generate ${combinationsPreview.length} Variant(s)`}
          </Button>
        </div>
      </section>

      <section>
        <h2 className="mb-3 text-sm font-semibold tracking-[0.08em] text-obsidian uppercase">
          Existing Variants ({product.variants.length})
        </h2>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>SKU</TableHead>
              <TableHead>Combination</TableHead>
              <TableHead>MRP (₹)</TableHead>
              <TableHead>Selling (₹)</TableHead>
              <TableHead>Weight (g)</TableHead>
              <TableHead>Active</TableHead>
              <TableHead className="text-right">Action</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {product.variants.length === 0 ? (
              <TableRow>
                <TableCell colSpan={7} className="py-8 text-center text-xs text-neutral-gray">
                  No variants generated yet.
                </TableCell>
              </TableRow>
            ) : (
              product.variants.map((variant) => {
                const draft = getRowDraft(variant);
                const isDirty = drafts[variant.id] !== undefined;
                return (
                  <TableRow key={variant.id}>
                    <TableCell className="font-mono text-xs">{variant.sku}</TableCell>
                    <TableCell>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {variant.attributeValues.map((av) => (
                          <Badge key={av.attributeValueId} tone="neutral" className="gap-1">
                            {av.swatchHex ? (
                              <span
                                className="inline-block h-2.5 w-2.5 border border-black/15"
                                style={{ backgroundColor: av.swatchHex }}
                              />
                            ) : null}
                            {av.label}
                          </Badge>
                        ))}
                      </div>
                    </TableCell>
                    <TableCell>
                      <input
                        type="text"
                        inputMode="decimal"
                        aria-label={`MRP for ${variant.sku}`}
                        value={draft.mrpRupees}
                        onChange={(e) => updateRowDraft(variant, { mrpRupees: e.target.value })}
                        className="h-9 w-24 border border-hairline bg-pure-white px-2 text-xs tabular-nums focus:border-obsidian focus:outline-none"
                      />
                    </TableCell>
                    <TableCell>
                      <input
                        type="text"
                        inputMode="decimal"
                        aria-label={`Selling price for ${variant.sku}`}
                        value={draft.sellingRupees}
                        onChange={(e) => updateRowDraft(variant, { sellingRupees: e.target.value })}
                        className="h-9 w-24 border border-hairline bg-pure-white px-2 text-xs tabular-nums focus:border-obsidian focus:outline-none"
                      />
                    </TableCell>
                    <TableCell>
                      <input
                        type="number"
                        min={1}
                        aria-label={`Weight for ${variant.sku}`}
                        value={draft.weightGrams}
                        onChange={(e) => updateRowDraft(variant, { weightGrams: e.target.value })}
                        className="h-9 w-20 border border-hairline bg-pure-white px-2 text-xs tabular-nums focus:border-obsidian focus:outline-none"
                      />
                    </TableCell>
                    <TableCell>
                      <input
                        type="checkbox"
                        aria-label={`Active status for ${variant.sku}`}
                        className="h-4 w-4 accent-obsidian"
                        checked={draft.isActive}
                        onChange={(e) => updateRowDraft(variant, { isActive: e.target.checked })}
                      />
                    </TableCell>
                    <TableCell className="text-right">
                      <Button
                        variant={isDirty ? "primary" : "ghost"}
                        size="sm"
                        disabled={!isDirty || savingVariantId === variant.id}
                        onClick={() => void handleSaveVariant(variant)}
                      >
                        <Save className="h-3.5 w-3.5" />
                        {savingVariantId === variant.id ? "Saving…" : "Save"}
                      </Button>
                    </TableCell>
                  </TableRow>
                );
              })
            )}
          </TableBody>
        </Table>
      </section>

      <Modal
        open={attrModalOpen}
        onClose={() => setAttrModalOpen(false)}
        title="Create Variant Attribute"
        size="sm"
        footer={
          <>
            <Button variant="secondary" size="sm" onClick={() => setAttrModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" form="new-attr-form" size="sm">
              Create
            </Button>
          </>
        }
      >
        <form id="new-attr-form" onSubmit={handleCreateAttribute} className="space-y-4">
          {attrError ? <FormMessage tone="error">{attrError}</FormMessage> : null}
          <TextField
            label="Code"
            required
            placeholder="color"
            hint="Lowercase alphanumeric (e.g. color, size)."
            value={newAttrCode}
            onChange={(e) => setNewAttrCode(e.target.value)}
          />
          <TextField
            label="Display Name"
            required
            placeholder="Color"
            value={newAttrName}
            onChange={(e) => setNewAttrName(e.target.value)}
          />
          <Select
            label="Display Type"
            value={newAttrDisplay}
            onChange={(e) => setNewAttrDisplay(e.target.value as AttributeDisplayType)}
            options={[
              { value: "SWATCH", label: "Swatch (Hex color)" },
              { value: "SIZE_BUTTON", label: "Size Button" },
              { value: "TEXT", label: "Text" },
            ]}
          />
        </form>
      </Modal>

      <Modal
        open={valueModalAttr !== null}
        onClose={() => setValueModalAttr(null)}
        title={valueModalAttr ? `Add Value to ${valueModalAttr.name}` : "Add Value"}
        size="sm"
        footer={
          <>
            <Button variant="secondary" size="sm" onClick={() => setValueModalAttr(null)}>
              Cancel
            </Button>
            <Button type="submit" form="new-attr-value-form" size="sm">
              Add Value
            </Button>
          </>
        }
      >
        <form id="new-attr-value-form" onSubmit={handleCreateValue} className="space-y-4">
          {valError ? <FormMessage tone="error">{valError}</FormMessage> : null}
          <TextField
            label="Code"
            required
            placeholder={valueModalAttr?.displayType === "SWATCH" ? "obsidian" : "m"}
            value={newValCode}
            onChange={(e) => setNewValCode(e.target.value)}
          />
          <TextField
            label="Label"
            required
            placeholder={valueModalAttr?.displayType === "SWATCH" ? "Obsidian Black" : "M"}
            value={newValLabel}
            onChange={(e) => setNewValLabel(e.target.value)}
          />
          {valueModalAttr?.displayType === "SWATCH" ? (
            <TextField
              label="Swatch Hex Color"
              placeholder="#111111"
              value={newValHex}
              onChange={(e) => setNewValHex(e.target.value)}
            />
          ) : null}
        </form>
      </Modal>
    </div>
  );
}

"use client";

import { useState, type FormEvent } from "react";
import type { AdminProductDetail, CategoryDto, CollectionDto, SizeGuideDto } from "@aura/contracts";
import { Button, FormMessage, Select, TextField, Textarea } from "@aura/ui";
import { adminApi, getErrorMessage } from "@/lib/admin-api";
import { paiseToRupeeInput, parseRupeesToPaise } from "@/lib/money";

interface DetailsTabProps {
  product: AdminProductDetail;
  categories: CategoryDto[];
  collections: CollectionDto[];
  sizeGuides: SizeGuideDto[];
  onSaved: (updated: AdminProductDetail) => void;
}

export function DetailsTab({
  product,
  categories,
  collections,
  sizeGuides,
  onSaved,
}: DetailsTabProps) {
  const [title, setTitle] = useState(product.title);
  const [subtitle, setSubtitle] = useState(product.subtitle ?? "");
  const [slug, setSlug] = useState(product.slug);
  const [description, setDescription] = useState(product.description);
  const [mrpRupees, setMrpRupees] = useState(paiseToRupeeInput(product.baseMrpPaise));
  const [sellingRupees, setSellingRupees] = useState(
    paiseToRupeeInput(product.baseSellingPricePaise),
  );

  const [primaryCategoryId, setPrimaryCategoryId] = useState(product.primaryCategoryId ?? "");
  const [categoryIds, setCategoryIds] = useState<string[]>(product.categoryIds);
  const [collectionIds, setCollectionIds] = useState<string[]>(product.collectionIds);
  const [sizeGuideId, setSizeGuideId] = useState(product.sizeGuideId ?? "");

  const [genderTarget, setGenderTarget] = useState(product.genderTarget ?? "");
  const [fitType, setFitType] = useState(product.fitType ?? "");
  const [fabricComposition, setFabricComposition] = useState(product.fabricComposition ?? "");
  const [gsm, setGsm] = useState(product.gsm !== null ? String(product.gsm) : "");
  const [washCare, setWashCare] = useState(product.washCare ?? "");
  const [modelMeasurements, setModelMeasurements] = useState(product.modelMeasurements ?? "");

  const [genericName, setGenericName] = useState(product.genericName ?? "");
  const [hsnCode, setHsnCode] = useState(product.hsnCode ?? "");
  const [countryOfOrigin, setCountryOfOrigin] = useState(product.countryOfOrigin);
  const [manufacturerDetails, setManufacturerDetails] = useState(product.manufacturerDetails ?? "");
  const [netQuantity, setNetQuantity] = useState(product.netQuantity ?? "");

  const [isReturnable, setIsReturnable] = useState(product.isReturnable);
  const [returnWindowDays, setReturnWindowDays] = useState(
    product.returnWindowDays !== null ? String(product.returnWindowDays) : "7",
  );
  const [seoTitle, setSeoTitle] = useState(product.seoTitle ?? "");
  const [seoDescription, setSeoDescription] = useState(product.seoDescription ?? "");

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  function toggleCategory(id: string) {
    setCategoryIds((prev) => {
      if (prev.includes(id)) {
        const next = prev.filter((item) => item !== id);
        if (primaryCategoryId === id) {
          setPrimaryCategoryId(next[0] ?? "");
        }
        return next;
      }
      if (!primaryCategoryId) {
        setPrimaryCategoryId(id);
      }
      return [...prev, id];
    });
  }

  function toggleCollection(id: string) {
    setCollectionIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setSuccess(null);

    const mrpPaise = parseRupeesToPaise(mrpRupees);
    const sellingPaise = parseRupeesToPaise(sellingRupees);
    if (mrpPaise === null || sellingPaise === null) {
      setError("Enter valid INR amounts (max 2 decimal places).");
      return;
    }
    if (sellingPaise > mrpPaise) {
      setError("Selling price cannot exceed MRP.");
      return;
    }

    const gsmValue = gsm.trim() ? Number.parseInt(gsm.trim(), 10) : null;
    if (gsm.trim() && (gsmValue === null || !Number.isInteger(gsmValue) || gsmValue <= 0)) {
      setError("GSM must be a positive whole number.");
      return;
    }

    const returnDaysValue = returnWindowDays.trim()
      ? Number.parseInt(returnWindowDays.trim(), 10)
      : null;
    if (
      returnWindowDays.trim() &&
      (returnDaysValue === null || !Number.isInteger(returnDaysValue) || returnDaysValue < 0)
    ) {
      setError("Return window days must be a non-negative integer.");
      return;
    }

    const normalizedCategories =
      primaryCategoryId && !categoryIds.includes(primaryCategoryId)
        ? [...categoryIds, primaryCategoryId]
        : categoryIds;

    setSaving(true);
    try {
      const updated = await adminApi.updateProduct(product.id, {
        title: title.trim(),
        subtitle: subtitle.trim() || null,
        slug: slug.trim(),
        description,
        baseMrpPaise: mrpPaise,
        baseSellingPricePaise: sellingPaise,
        categoryIds: normalizedCategories,
        primaryCategoryId: primaryCategoryId || null,
        collectionIds,
        sizeGuideId: sizeGuideId || null,
        genderTarget: genderTarget.trim() || null,
        fitType: fitType.trim() || null,
        fabricComposition: fabricComposition.trim() || null,
        gsm: gsmValue,
        washCare: washCare.trim() || null,
        modelMeasurements: modelMeasurements.trim() || null,
        genericName: genericName.trim() || null,
        hsnCode: hsnCode.trim() || null,
        countryOfOrigin: countryOfOrigin.trim().toUpperCase(),
        manufacturerDetails: manufacturerDetails.trim() || null,
        netQuantity: netQuantity.trim() || null,
        isReturnable,
        returnWindowDays: isReturnable ? returnDaysValue : null,
        seoTitle: seoTitle.trim() || null,
        seoDescription: seoDescription.trim() || null,
      });
      onSaved(updated);
      setSuccess("Product details saved.");
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      {error ? <FormMessage tone="error">{error}</FormMessage> : null}
      {success ? <FormMessage tone="success">{success}</FormMessage> : null}

      <section className="border border-hairline bg-pure-white p-6">
        <h2 className="text-sm font-semibold tracking-[0.08em] text-obsidian uppercase">
          Core Information &amp; Pricing
        </h2>
        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
          <TextField
            label="Title"
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
          <TextField label="Slug" required value={slug} onChange={(e) => setSlug(e.target.value)} />
          <TextField
            label="Subtitle (Optional)"
            value={subtitle}
            onChange={(e) => setSubtitle(e.target.value)}
          />
          <div className="grid grid-cols-2 gap-3">
            <TextField
              label="Base MRP (₹)"
              required
              inputMode="decimal"
              value={mrpRupees}
              onChange={(e) => setMrpRupees(e.target.value)}
            />
            <TextField
              label="Selling Price (₹)"
              required
              inputMode="decimal"
              value={sellingRupees}
              onChange={(e) => setSellingRupees(e.target.value)}
            />
          </div>
        </div>
        <div className="mt-4">
          <Textarea
            label="Description"
            rows={4}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
        </div>
      </section>

      <section className="border border-hairline bg-pure-white p-6">
        <h2 className="text-sm font-semibold tracking-[0.08em] text-obsidian uppercase">
          Taxonomy &amp; Size Guide
        </h2>
        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Select
            label="Primary Category"
            placeholder="None selected"
            value={primaryCategoryId}
            onChange={(e) => {
              const next = e.target.value;
              setPrimaryCategoryId(next);
              if (next && !categoryIds.includes(next)) {
                setCategoryIds((prev) => [...prev, next]);
              }
            }}
            options={categories.map((c) => ({ value: c.id, label: c.name }))}
          />
          <Select
            label="Size Guide"
            placeholder="None assigned"
            value={sizeGuideId}
            onChange={(e) => setSizeGuideId(e.target.value)}
            options={sizeGuides.map((g) => ({
              value: g.id,
              label: `${g.name} (${g.garmentType})`,
            }))}
          />
        </div>

        <div className="mt-5 grid grid-cols-1 gap-5 sm:grid-cols-2">
          <div>
            <p className="mb-2 text-xs font-medium tracking-[0.12em] text-obsidian uppercase">
              Assigned Categories
            </p>
            <div className="max-h-44 space-y-1.5 overflow-y-auto border border-hairline bg-ivory/40 p-3">
              {categories.length === 0 ? (
                <p className="text-xs text-neutral-gray">No categories available.</p>
              ) : (
                categories.map((cat) => (
                  <label key={cat.id} className="flex cursor-pointer items-center gap-2 text-xs">
                    <input
                      type="checkbox"
                      className="h-3.5 w-3.5 accent-obsidian"
                      checked={categoryIds.includes(cat.id)}
                      onChange={() => toggleCategory(cat.id)}
                    />
                    <span className="text-obsidian">{cat.name}</span>
                  </label>
                ))
              )}
            </div>
          </div>

          <div>
            <p className="mb-2 text-xs font-medium tracking-[0.12em] text-obsidian uppercase">
              Collections
            </p>
            <div className="max-h-44 space-y-1.5 overflow-y-auto border border-hairline bg-ivory/40 p-3">
              {collections.length === 0 ? (
                <p className="text-xs text-neutral-gray">No collections available.</p>
              ) : (
                collections.map((col) => (
                  <label key={col.id} className="flex cursor-pointer items-center gap-2 text-xs">
                    <input
                      type="checkbox"
                      className="h-3.5 w-3.5 accent-obsidian"
                      checked={collectionIds.includes(col.id)}
                      onChange={() => toggleCollection(col.id)}
                    />
                    <span className="text-obsidian">{col.name}</span>
                  </label>
                ))
              )}
            </div>
          </div>
        </div>
      </section>

      <section className="border border-hairline bg-pure-white p-6">
        <h2 className="text-sm font-semibold tracking-[0.08em] text-obsidian uppercase">
          Garment Craft &amp; Care
        </h2>
        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-3">
          <TextField
            label="Gender Target"
            placeholder="MEN / WOMEN / UNISEX"
            value={genderTarget}
            onChange={(e) => setGenderTarget(e.target.value)}
          />
          <TextField
            label="Fit Type"
            placeholder="Tailored / Relaxed"
            value={fitType}
            onChange={(e) => setFitType(e.target.value)}
          />
          <TextField
            label="Fabric Weight (GSM)"
            type="number"
            min={1}
            value={gsm}
            onChange={(e) => setGsm(e.target.value)}
          />
          <TextField
            label="Fabric Composition"
            placeholder="100% European Linen"
            value={fabricComposition}
            onChange={(e) => setFabricComposition(e.target.value)}
          />
          <TextField
            label="Model Measurements"
            placeholder="6'1&quot; wearing size M"
            value={modelMeasurements}
            onChange={(e) => setModelMeasurements(e.target.value)}
          />
        </div>
        <div className="mt-4">
          <Textarea
            label="Wash & Care Instructions"
            rows={2}
            value={washCare}
            onChange={(e) => setWashCare(e.target.value)}
          />
        </div>
      </section>

      <section className="border border-hairline bg-pure-white p-6">
        <h2 className="text-sm font-semibold tracking-[0.08em] text-obsidian uppercase">
          Indian Legal Metrology &amp; GST Compliance
        </h2>
        <p className="mt-1 text-xs text-neutral-gray">
          All fields below are required before the product can transition to ACTIVE.
        </p>
        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <TextField
            label="Generic Name"
            placeholder="Men's Linen Overshirt"
            value={genericName}
            onChange={(e) => setGenericName(e.target.value)}
          />
          <TextField
            label="HSN Code"
            placeholder="620520"
            hint="4 to 10 digits."
            value={hsnCode}
            onChange={(e) => setHsnCode(e.target.value)}
          />
          <TextField
            label="Country of Origin"
            placeholder="IN"
            hint="ISO alpha-2 code."
            maxLength={2}
            value={countryOfOrigin}
            onChange={(e) => setCountryOfOrigin(e.target.value.toUpperCase())}
          />
          <TextField
            label="Net Quantity"
            placeholder="1 Shirt"
            value={netQuantity}
            onChange={(e) => setNetQuantity(e.target.value)}
          />
        </div>
        <div className="mt-4">
          <Textarea
            label="Manufacturer / Packer / Importer Details"
            rows={2}
            placeholder="Aura Elite Clothing Pvt. Ltd., Bandra West, Mumbai 400050"
            value={manufacturerDetails}
            onChange={(e) => setManufacturerDetails(e.target.value)}
          />
        </div>
      </section>

      <section className="border border-hairline bg-pure-white p-6">
        <h2 className="text-sm font-semibold tracking-[0.08em] text-obsidian uppercase">
          Returns &amp; SEO
        </h2>
        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div className="flex items-end pb-2">
            <label className="flex cursor-pointer items-center gap-2 text-sm text-obsidian">
              <input
                type="checkbox"
                className="h-4 w-4 accent-obsidian"
                checked={isReturnable}
                onChange={(e) => setIsReturnable(e.target.checked)}
              />
              Returnable item
            </label>
          </div>
          <TextField
            label="Return Window (Days)"
            type="number"
            min={0}
            max={90}
            disabled={!isReturnable}
            value={returnWindowDays}
            onChange={(e) => setReturnWindowDays(e.target.value)}
          />
        </div>
        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
          <TextField
            label="SEO Title"
            value={seoTitle}
            onChange={(e) => setSeoTitle(e.target.value)}
          />
          <TextField
            label="SEO Description"
            value={seoDescription}
            onChange={(e) => setSeoDescription(e.target.value)}
          />
        </div>
      </section>

      <div className="flex justify-end">
        <Button type="submit" disabled={saving}>
          {saving ? "Saving…" : "Save Details & Compliance"}
        </Button>
      </div>
    </form>
  );
}

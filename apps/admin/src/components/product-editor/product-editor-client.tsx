"use client";

import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import type {
  AdminProductDetail,
  AttributeDto,
  CategoryDto,
  CollectionDto,
  SizeGuideDto,
} from "@aura/contracts";
import { Badge, FormMessage, TabPanel, Tabs } from "@aura/ui";
import { formatInrFromPaise } from "@aura/utils";
import { AdminShell } from "@/components/admin-shell";
import { ProductStatusBadge } from "@/components/status-badges";
import { adminApi, getErrorMessage } from "@/lib/admin-api";
import { evaluatePublishChecklist } from "@/lib/publish-checklist";
import { DetailsTab } from "./details-tab";
import { MediaTab } from "./media-tab";
import { PublishTab } from "./publish-tab";
import { VariantsTab } from "./variants-tab";

export function ProductEditorClient({ productId }: { productId: string }) {
  const [product, setProduct] = useState<AdminProductDetail | null>(null);
  const [categories, setCategories] = useState<CategoryDto[]>([]);
  const [collections, setCollections] = useState<CollectionDto[]>([]);
  const [sizeGuides, setSizeGuides] = useState<SizeGuideDto[]>([]);
  const [attributes, setAttributes] = useState<AttributeDto[]>([]);
  const [activeTab, setActiveTab] = useState("details");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadProduct = useCallback(async () => {
    const data = await adminApi.getProduct(productId);
    setProduct(data);
  }, [productId]);

  const loadAttributes = useCallback(async () => {
    const res = await adminApi.listAttributes();
    setAttributes(res.items);
  }, []);

  useEffect(() => {
    let active = true;
    async function loadAll() {
      setLoading(true);
      setError(null);
      try {
        const [prod, cats, cols, guides, attrs] = await Promise.all([
          adminApi.getProduct(productId),
          adminApi.listCategories(),
          adminApi.listCollections(),
          adminApi.listSizeGuides(),
          adminApi.listAttributes(),
        ]);
        if (!active) return;
        setProduct(prod);
        setCategories(cats.items);
        setCollections(cols.items);
        setSizeGuides(guides.items);
        setAttributes(attrs.items);
      } catch (err) {
        if (active) setError(getErrorMessage(err));
      } finally {
        if (active) setLoading(false);
      }
    }
    void loadAll();
    return () => {
      active = false;
    };
  }, [productId]);

  const checklist = product ? evaluatePublishChecklist(product) : null;

  return (
    <AdminShell>
      <div className="mb-4">
        <Link
          href="/products"
          className="inline-flex items-center gap-1.5 text-xs font-medium tracking-[0.08em] text-neutral-gray uppercase hover:text-obsidian"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Products
        </Link>
      </div>

      {loading ? (
        <div className="border border-hairline bg-pure-white px-6 py-16 text-center text-sm text-neutral-gray">
          Loading product editor…
        </div>
      ) : error || !product ? (
        <FormMessage tone="error">{error ?? "Product not found."}</FormMessage>
      ) : (
        <div>
          <div className="mb-6 flex flex-wrap items-end justify-between gap-4 border-b border-hairline pb-5">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2.5">
                <ProductStatusBadge status={product.status} />
                <span className="font-mono text-xs text-neutral-gray">{product.slug}</span>
              </div>
              <h1 className="mt-2 text-2xl font-semibold tracking-[-0.01em] text-obsidian">
                {product.title}
              </h1>
            </div>
            <div className="text-right tabular-nums">
              <p className="text-xs text-neutral-gray">Base Selling Price</p>
              <p className="text-xl font-semibold text-obsidian">
                {formatInrFromPaise(product.baseSellingPricePaise)}
              </p>
            </div>
          </div>

          <Tabs
            ariaLabel="Product editor sections"
            activeId={activeTab}
            onChange={setActiveTab}
            items={[
              { id: "details", label: "Details & Compliance" },
              {
                id: "variants",
                label: "Variants",
                badge: (
                  <Badge tone="neutral" className="tabular-nums">
                    {product.variants.length}
                  </Badge>
                ),
              },
              {
                id: "media",
                label: "Media & 3D",
                badge: (
                  <Badge tone="neutral" className="tabular-nums">
                    {product.media.length}
                  </Badge>
                ),
              },
              {
                id: "publish",
                label: "Publish",
                badge: checklist ? (
                  <Badge tone={checklist.ok ? "success" : "warning"}>
                    {checklist.ok ? "Ready" : "Check"}
                  </Badge>
                ) : undefined,
              },
            ]}
          />

          <TabPanel id="details" activeId={activeTab}>
            <DetailsTab
              key={product.updatedAt}
              product={product}
              categories={categories}
              collections={collections}
              sizeGuides={sizeGuides}
              onSaved={(updated) => setProduct(updated)}
            />
          </TabPanel>

          <TabPanel id="variants" activeId={activeTab}>
            <VariantsTab
              product={product}
              attributes={attributes}
              onRefresh={loadProduct}
              onAttributesChanged={loadAttributes}
            />
          </TabPanel>

          <TabPanel id="media" activeId={activeTab}>
            <MediaTab product={product} attributes={attributes} onRefresh={loadProduct} />
          </TabPanel>

          <TabPanel id="publish" activeId={activeTab}>
            <PublishTab product={product} onRefresh={loadProduct} />
          </TabPanel>
        </div>
      )}
    </AdminShell>
  );
}

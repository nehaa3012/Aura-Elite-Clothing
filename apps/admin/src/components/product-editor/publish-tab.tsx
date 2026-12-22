"use client";

import { Archive, CheckCircle2, EyeOff, Rocket, XCircle } from "lucide-react";
import { useState } from "react";
import type { AdminProductDetail } from "@aura/contracts";
import { Badge, Button, FormMessage } from "@aura/ui";
import { ProductStatusBadge } from "@/components/status-badges";
import { useStepUp } from "@/components/step-up-dialog";
import { adminApi, getErrorMessage } from "@/lib/admin-api";
import { formatDateTime } from "@/lib/money";
import { evaluatePublishChecklist } from "@/lib/publish-checklist";

interface PublishTabProps {
  product: AdminProductDetail;
  onRefresh: () => Promise<void>;
}

export function PublishTab({ product, onRefresh }: PublishTabProps) {
  const stepUp = useStepUp();
  const [busy, setBusy] = useState<"publish" | "unpublish" | "archive" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const checklist = evaluatePublishChecklist(product);
  const required = checklist.items.filter((i) => !i.optional);
  const optional = checklist.items.filter((i) => i.optional);

  async function runTransition(action: "publish" | "unpublish" | "archive") {
    setError(null);
    setNotice(null);
    setBusy(action);
    try {
      await stepUp.run(async (): Promise<unknown> => {
        if (action === "publish") return adminApi.publishProduct(product.id);
        if (action === "unpublish") return adminApi.unpublishProduct(product.id);
        return adminApi.archiveProduct(product.id);
      });
      await onRefresh();
      setNotice(
        action === "publish"
          ? "Product published and now visible on storefront."
          : action === "unpublish"
            ? "Product unpublished from storefront."
            : "Product archived.",
      );
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-6">
      {stepUp.dialog}
      {error ? <FormMessage tone="error">{error}</FormMessage> : null}
      {notice ? <FormMessage tone="success">{notice}</FormMessage> : null}

      <section className="flex flex-wrap items-center justify-between gap-4 border border-hairline bg-pure-white p-6">
        <div>
          <p className="text-[11px] font-semibold tracking-[0.14em] text-neutral-gray uppercase">
            Lifecycle Status
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-3">
            <ProductStatusBadge status={product.status} />
            <span className="text-xs text-neutral-gray tabular-nums">
              Published: {formatDateTime(product.publishedAt)}
            </span>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          {product.status !== "ACTIVE" && product.status !== "ARCHIVED" ? (
            <Button
              size="sm"
              disabled={!checklist.ok || busy !== null}
              onClick={() => void runTransition("publish")}
            >
              <Rocket className="h-3.5 w-3.5" />
              {busy === "publish" ? "Publishing…" : "Publish Product"}
            </Button>
          ) : null}
          {product.status === "ACTIVE" ? (
            <Button
              variant="secondary"
              size="sm"
              disabled={busy !== null}
              onClick={() => void runTransition("unpublish")}
            >
              <EyeOff className="h-3.5 w-3.5" />
              {busy === "unpublish" ? "Unpublishing…" : "Unpublish"}
            </Button>
          ) : null}
          {product.status !== "ARCHIVED" ? (
            <Button
              variant="danger"
              size="sm"
              disabled={busy !== null}
              onClick={() => void runTransition("archive")}
            >
              <Archive className="h-3.5 w-3.5" />
              {busy === "archive" ? "Archiving…" : "Archive"}
            </Button>
          ) : null}
        </div>
      </section>

      <section className="border border-hairline bg-pure-white p-6">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-hairline pb-4">
          <div>
            <h2 className="text-sm font-semibold tracking-[0.08em] text-obsidian uppercase">
              Required Publish Checklist
            </h2>
            <p className="mt-1 text-xs text-neutral-gray">
              All items below are enforced server-side before publishing. State transitions require
              MFA step-up verification.
            </p>
          </div>
          <Badge tone={checklist.ok ? "success" : "warning"}>
            {checklist.ok ? "Ready to Publish" : "Incomplete"}
          </Badge>
        </div>

        <ul className="divide-y divide-hairline">
          {required.map((item) => (
            <li key={item.key} className="flex items-start gap-3 py-3.5">
              {item.passed ? (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-success" />
              ) : (
                <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-danger" />
              )}
              <div>
                <p className="text-sm font-medium text-obsidian">{item.label}</p>
                <p className="text-xs text-neutral-gray">{item.detail}</p>
              </div>
            </li>
          ))}
        </ul>
      </section>

      <section className="border border-hairline bg-pure-white p-6">
        <h2 className="text-sm font-semibold tracking-[0.08em] text-obsidian uppercase">
          Experience Enhancements (Strictly Optional)
        </h2>
        <p className="mt-1 text-xs text-neutral-gray">
          3D models, 360° turntables, and videos never block publishing — 100% of products remain
          purchasable with 2D photography alone.
        </p>
        <ul className="mt-3 divide-y divide-hairline">
          {optional.map((item) => (
            <li key={item.key} className="flex items-start justify-between gap-3 py-3">
              <div>
                <p className="text-sm font-medium text-obsidian">{item.label}</p>
                <p className="text-xs text-neutral-gray">{item.detail}</p>
              </div>
              <Badge tone={item.passed ? "gold" : "neutral"}>
                {item.passed ? "Attached & Ready" : "Optional"}
              </Badge>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

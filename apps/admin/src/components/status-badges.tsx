import type { ImportJobStatus, MediaValidationStatus, ProductStatus } from "@aura/contracts";
import { Badge, type BadgeTone } from "@aura/ui";

export function ProductStatusBadge({ status }: { status: ProductStatus }) {
  const toneMap: Record<ProductStatus, BadgeTone> = {
    ACTIVE: "success",
    DRAFT: "neutral",
    UNPUBLISHED: "warning",
    ARCHIVED: "danger",
  };
  return <Badge tone={toneMap[status]}>{status}</Badge>;
}

export function MediaStatusBadge({ status }: { status: MediaValidationStatus }) {
  const toneMap: Record<MediaValidationStatus, BadgeTone> = {
    READY: "success",
    PENDING: "warning",
    PROCESSING: "gold",
    REJECTED: "danger",
  };
  return <Badge tone={toneMap[status]}>{status}</Badge>;
}

export function ImportStatusBadge({ status }: { status: ImportJobStatus }) {
  const toneMap: Record<ImportJobStatus, BadgeTone> = {
    COMPLETED: "success",
    COMPLETED_WITH_ERRORS: "warning",
    PROCESSING: "gold",
    PENDING: "neutral",
    FAILED: "danger",
  };
  return <Badge tone={toneMap[status]}>{status.replace(/_/g, " ")}</Badge>;
}

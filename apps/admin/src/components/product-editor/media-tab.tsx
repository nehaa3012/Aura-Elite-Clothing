"use client";

import { ArrowDown, ArrowUp, Crosshair, RefreshCw, Star, Trash2, Upload } from "lucide-react";
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
  type MouseEvent,
} from "react";
import {
  MEDIA_UPLOAD_LIMITS,
  type AdminProductDetail,
  type AttributeDto,
  type HookCalibration,
  type ProductMediaItem,
  type ProductMediaRole,
  type UploadableMediaAssetType,
} from "@aura/contracts";
import { Badge, Button, FormMessage, Modal, Select, TextField } from "@aura/ui";
import { MediaStatusBadge } from "@/components/status-badges";
import { adminApi, getErrorMessage } from "@/lib/admin-api";
import { formatBytes } from "@/lib/money";

interface MediaTabProps {
  product: AdminProductDetail;
  attributes: AttributeDto[];
  onRefresh: () => Promise<void>;
}

const ROLE_OPTIONS: Array<{
  value: ProductMediaRole;
  label: string;
  assetType: UploadableMediaAssetType;
}> = [
  { value: "GALLERY_PRIMARY", label: "Gallery Primary (2D Image)", assetType: "IMAGE" },
  { value: "GALLERY_SECONDARY", label: "Gallery Secondary (2D Image)", assetType: "IMAGE" },
  { value: "HOVER_ALT", label: "Hover Alternate (2D Image)", assetType: "IMAGE" },
  { value: "RACK_THUMBNAIL", label: "Rack Cutout Thumbnail (PNG/WebP)", assetType: "IMAGE" },
  { value: "POSTER_FALLBACK", label: "3D / Video Poster Fallback (2D Image)", assetType: "IMAGE" },
  { value: "SWATCH_TEXTURE", label: "Swatch Texture (2D Image)", assetType: "IMAGE" },
  { value: "FABRIC_MACRO", label: "Fabric Macro Close-up (2D Image)", assetType: "IMAGE" },
  { value: "HERO_3D", label: "Hero 3D Model (.glb, optional)", assetType: "GLB_MODEL" },
  {
    value: "TURNTABLE_360",
    label: "360° Turntable Manifest (.json, optional)",
    assetType: "SEQUENCE_MANIFEST",
  },
  { value: "LOOKBOOK_VIDEO", label: "Lookbook Video (MP4/WebM, optional)", assetType: "VIDEO" },
];

const DEFAULT_HOOK: HookCalibration = {
  hookX: 0.5,
  apexY: 0.08,
  widthScale: 1,
  needsSvgHook: false,
  svgHookTopPct: 0,
  svgHookHeightPct: 12,
};

function inferMimeType(file: File, assetType: UploadableMediaAssetType): string {
  if (file.type && file.type.trim().length > 0) {
    return file.type.toLowerCase();
  }
  const lower = file.name.toLowerCase();
  if (assetType === "GLB_MODEL" && lower.endsWith(".glb")) return "model/gltf-binary";
  if (assetType === "SEQUENCE_MANIFEST" && lower.endsWith(".json")) return "application/json";
  if (assetType === "IMAGE") {
    if (lower.endsWith(".png")) return "image/png";
    if (lower.endsWith(".webp")) return "image/webp";
    if (lower.endsWith(".avif")) return "image/avif";
    if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
  }
  if (assetType === "VIDEO") {
    if (lower.endsWith(".webm")) return "video/webm";
    if (lower.endsWith(".mp4")) return "video/mp4";
  }
  return "";
}

function formatRole(role: ProductMediaRole): string {
  return role.replace(/_/g, " ");
}

function getPreviewUrl(item: ProductMediaItem): string | null {
  return item.mediaAsset.cdnUrl ?? null;
}

export function MediaTab({ product, attributes, onRefresh }: MediaTabProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [role, setRole] = useState<ProductMediaRole>("GALLERY_PRIMARY");
  const [colorValueId, setColorValueId] = useState("");
  const [altText, setAltText] = useState("");
  const [posterAssetId, setPosterAssetId] = useState("");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadStep, setUploadStep] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [pendingAttach, setPendingAttach] = useState<{
    mediaAssetId: string;
    role: ProductMediaRole;
    colorAttributeValueId: string | null;
    posterAssetId: string | null;
    sortOrder: number;
    validationStatus: string;
  } | null>(null);

  // Rail Hook Calibration modal state
  const [calibrating, setCalibrating] = useState<ProductMediaItem | null>(null);
  const [hookDraft, setHookDraft] = useState<HookCalibration>(DEFAULT_HOOK);
  const [savingHook, setSavingHook] = useState(false);
  const [hookError, setHookError] = useState<string | null>(null);

  // Metadata edit modal state (altText + posterAssetId)
  const [editingMeta, setEditingMeta] = useState<ProductMediaItem | null>(null);
  const [metaAltText, setMetaAltText] = useState("");
  const [metaPosterId, setMetaPosterId] = useState("");
  const [metaError, setMetaError] = useState<string | null>(null);
  const [savingMeta, setSavingMeta] = useState(false);

  const selectedRoleConfig = ROLE_OPTIONS.find((opt) => opt.value === role) ?? ROLE_OPTIONS[0]!;
  const assetType = selectedRoleConfig.assetType;
  const uploadLimit = MEDIA_UPLOAD_LIMITS[assetType];
  const needsPoster = assetType === "GLB_MODEL" || assetType === "VIDEO";

  // Color swatch options from catalog attributes (preferring SWATCH / code="color")
  const colorOptions = useMemo(() => {
    const colorAttr = attributes.find((a) => a.code === "color" || a.displayType === "SWATCH");
    if (!colorAttr) return [];
    return colorAttr.values.map((v) => ({
      value: v.id,
      label: v.label,
      hex: v.swatchHex,
    }));
  }, [attributes]);

  const colorLabelById = useMemo(
    () => new Map(colorOptions.map((c) => [c.value, c])),
    [colorOptions],
  );

  // READY IMAGE assets eligible as poster fallbacks for 3D / Video
  const readyImageAssets = useMemo(
    () =>
      product.media
        .filter(
          (m) => m.mediaAsset.assetType === "IMAGE" && m.mediaAsset.validationStatus === "READY",
        )
        .map((m) => ({
          value: m.mediaAssetId,
          label: `${formatRole(m.role)}${m.mediaAsset.altText ? ` — ${m.mediaAsset.altText}` : ""} (${m.mediaAssetId.slice(0, 8)})`,
        })),
    [product.media],
  );

  // Poll any attached media still in PENDING or PROCESSING sequentially with cancellation safety
  const pendingAssetIds = useMemo(
    () =>
      product.media
        .filter(
          (m) =>
            m.mediaAsset.validationStatus === "PENDING" ||
            m.mediaAsset.validationStatus === "PROCESSING",
        )
        .map((m) => m.mediaAssetId),
    [product.media],
  );
  const pendingAssetKey = pendingAssetIds.join(",");

  useEffect(() => {
    if (!pendingAssetKey) return;
    const ids = pendingAssetKey.split(",");
    let cancelled = false;
    let consecutiveFailures = 0;
    let timerId: number | undefined;

    const poll = async () => {
      if (cancelled) return;
      const results = await Promise.allSettled(ids.map((id) => adminApi.getMediaAsset(id)));
      if (cancelled) return;

      const settled = results.some(
        (r) =>
          r.status === "fulfilled" &&
          (r.value.validationStatus === "READY" || r.value.validationStatus === "REJECTED"),
      );
      const anyFulfilled = results.some((r) => r.status === "fulfilled");

      if (anyFulfilled) {
        consecutiveFailures = 0;
      } else {
        consecutiveFailures += 1;
        if (consecutiveFailures >= 3) {
          setError("Unable to poll media validation status. Refresh the page to retry.");
          return;
        }
      }

      if (settled) {
        await onRefresh();
        return;
      }

      if (!cancelled) {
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
  }, [pendingAssetKey, onRefresh]);

  function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    setError(null);
    const file = event.target.files?.[0] ?? null;
    setSelectedFile(file);
  }

  async function handleUpload(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setNotice(null);

    if (!selectedFile) {
      setError("Choose a file to upload.");
      return;
    }

    if (needsPoster && !posterAssetId) {
      setError(
        readyImageAssets.length === 0
          ? `Upload and validate a READY 2D image first — ${assetType === "GLB_MODEL" ? "3D models" : "videos"} require a poster fallback before uploading.`
          : `Select a READY poster fallback image before uploading a ${assetType === "GLB_MODEL" ? "3D model" : "video"}.`,
      );
      return;
    }

    const mimeType = inferMimeType(selectedFile, assetType);
    if (!uploadLimit.allowedMimeTypes.includes(mimeType)) {
      setError(
        `Unsupported MIME type (${mimeType || "unknown"}). Allowed for ${assetType}: ${uploadLimit.allowedMimeTypes.join(", ")}.`,
      );
      return;
    }
    if (selectedFile.size === 0) {
      setError("Selected file is empty (0 bytes).");
      return;
    }
    if (selectedFile.size > uploadLimit.maxBytes) {
      setError(
        `File exceeds max allowed size (${formatBytes(uploadLimit.maxBytes)}) for ${assetType}.`,
      );
      return;
    }

    setUploading(true);
    let confirmedAsset: {
      mediaAssetId: string;
      role: ProductMediaRole;
      colorAttributeValueId: string | null;
      posterAssetId: string | null;
      sortOrder: number;
      validationStatus: string;
    } | null = null;
    try {
      setUploadStep("Requesting private upload URL…");
      const presigned = await adminApi.presignMedia({
        productId: product.id,
        role,
        assetType,
        mimeType,
        sizeBytes: selectedFile.size,
        ...(altText.trim() ? { altText: altText.trim() } : {}),
        ...(needsPoster && posterAssetId ? { posterAssetId } : {}),
      });

      setUploadStep("Uploading file directly to private object storage…");
      const putResponse = await fetch(presigned.uploadUrl, {
        method: presigned.method,
        headers: {
          "Content-Type": presigned.headers["Content-Type"],
        },
        body: selectedFile,
      });
      if (!putResponse.ok) {
        throw new Error(`Storage upload failed (${putResponse.status}). Check MinIO/S3 CORS.`);
      }

      setUploadStep("Confirming upload & queuing validation…");
      const confirmed = await adminApi.confirmMedia(presigned.mediaAssetId);
      confirmedAsset = {
        mediaAssetId: presigned.mediaAssetId,
        role,
        colorAttributeValueId: colorValueId || null,
        posterAssetId: needsPoster && posterAssetId ? posterAssetId : null,
        sortOrder: product.media.length,
        validationStatus: confirmed.validationStatus,
      };
      setPendingAttach(confirmedAsset);

      setUploadStep("Attaching asset to product…");
      await adminApi.attachProductMedia(product.id, {
        mediaAssetId: confirmedAsset.mediaAssetId,
        role: confirmedAsset.role,
        colorAttributeValueId: confirmedAsset.colorAttributeValueId,
        posterAssetId: confirmedAsset.posterAssetId,
        isPrimary: false,
        sortOrder: confirmedAsset.sortOrder,
      });

      setPendingAttach(null);
      setSelectedFile(null);
      setAltText("");
      if (fileInputRef.current) fileInputRef.current.value = "";
      setNotice(
        `Uploaded and attached (${confirmed.validationStatus}). Once READY, click Primary to promote it.`,
      );
      await onRefresh();
    } catch (err) {
      setError(
        confirmedAsset
          ? `Upload confirmed (${confirmedAsset.mediaAssetId.slice(0, 8)}), but attaching failed: ${getErrorMessage(err)} Use Retry Attach below.`
          : getErrorMessage(err),
      );
    } finally {
      setUploading(false);
      setUploadStep(null);
    }
  }

  async function handleRetryAttach() {
    if (!pendingAttach) return;
    setError(null);
    setUploading(true);
    setUploadStep("Retrying product attachment…");
    try {
      await adminApi.attachProductMedia(product.id, {
        mediaAssetId: pendingAttach.mediaAssetId,
        role: pendingAttach.role,
        colorAttributeValueId: pendingAttach.colorAttributeValueId,
        posterAssetId: pendingAttach.posterAssetId,
        isPrimary: false,
        sortOrder: pendingAttach.sortOrder,
      });
      setSelectedFile(null);
      setAltText("");
      if (fileInputRef.current) fileInputRef.current.value = "";
      setNotice(
        `Attached (${pendingAttach.validationStatus}). Once READY, click Primary to promote it.`,
      );
      setPendingAttach(null);
      await onRefresh();
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setUploading(false);
      setUploadStep(null);
    }
  }

  async function handleMove(index: number, direction: -1 | 1) {
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= product.media.length) return;
    const reordered = [...product.media];
    const [moved] = reordered.splice(index, 1);
    if (!moved) return;
    reordered.splice(targetIndex, 0, moved);

    setError(null);
    try {
      await adminApi.reorderProductMedia(product.id, {
        items: reordered.map((item, idx) => ({
          productMediaId: item.id,
          sortOrder: idx,
        })),
      });
      await onRefresh();
    } catch (err) {
      setError(getErrorMessage(err));
    }
  }

  async function handleSetPrimary(item: ProductMediaItem) {
    if (item.mediaAsset.validationStatus !== "READY") {
      setError("Only READY assets can be set as primary.");
      return;
    }
    setError(null);
    try {
      await adminApi.reorderProductMedia(product.id, {
        items: product.media.map((m, idx) => {
          const sameScope =
            m.role === item.role &&
            m.colorAttributeValueId === item.colorAttributeValueId &&
            m.variantId === item.variantId;
          return {
            productMediaId: m.id,
            sortOrder: idx,
            ...(sameScope ? { isPrimary: m.id === item.id } : {}),
          };
        }),
      });
      await onRefresh();
    } catch (err) {
      setError(getErrorMessage(err));
    }
  }

  async function handleDetach(item: ProductMediaItem) {
    setError(null);
    try {
      await adminApi.detachProductMedia(product.id, item.id);
      await onRefresh();
    } catch (err) {
      setError(getErrorMessage(err));
    }
  }

  function openHookModal(item: ProductMediaItem) {
    const existing = item.mediaAsset.metadataJson?.hookCalibration;
    setHookDraft(
      existing
        ? {
            ...DEFAULT_HOOK,
            ...existing,
          }
        : { ...DEFAULT_HOOK },
    );
    setHookError(null);
    setCalibrating(item);
  }

  function handlePreviewClick(event: MouseEvent<HTMLDivElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    const x = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
    const y = Math.min(1, Math.max(0, (event.clientY - rect.top) / rect.height));
    setHookDraft((prev) => ({
      ...prev,
      hookX: Number(x.toFixed(3)),
      apexY: Number(y.toFixed(3)),
    }));
  }

  async function handleSaveHook() {
    if (!calibrating) return;
    setHookError(null);
    setSavingHook(true);
    try {
      await adminApi.updateMediaMetadata(calibrating.mediaAssetId, {
        hookCalibration: {
          hookX: hookDraft.hookX,
          apexY: hookDraft.apexY,
          widthScale: hookDraft.widthScale,
          needsSvgHook: hookDraft.needsSvgHook,
          ...(hookDraft.needsSvgHook
            ? {
                svgHookTopPct: hookDraft.svgHookTopPct ?? 0,
                svgHookHeightPct: hookDraft.svgHookHeightPct ?? 12,
              }
            : {}),
        },
      });
      setCalibrating(null);
      setNotice("Rail hook calibration saved.");
      await onRefresh();
    } catch (err) {
      setHookError(getErrorMessage(err));
    } finally {
      setSavingHook(false);
    }
  }

  function openMetaModal(item: ProductMediaItem) {
    setEditingMeta(item);
    setMetaAltText(item.mediaAsset.altText ?? "");
    setMetaPosterId(item.mediaAsset.posterAssetId ?? "");
    setMetaError(null);
  }

  async function handleSaveMeta(event: FormEvent) {
    event.preventDefault();
    if (!editingMeta) return;
    const canSetPoster =
      editingMeta.mediaAsset.assetType === "GLB_MODEL" ||
      editingMeta.mediaAsset.assetType === "VIDEO";

    if (canSetPoster && !metaPosterId) {
      setMetaError("A READY poster fallback image is required for 3D models and videos.");
      return;
    }

    setSavingMeta(true);
    setMetaError(null);
    try {
      await adminApi.updateMediaMetadata(editingMeta.mediaAssetId, {
        altText: metaAltText.trim() || null,
        ...(canSetPoster ? { posterAssetId: metaPosterId } : {}),
      });
      setEditingMeta(null);
      setMetaError(null);
      setNotice("Media metadata updated.");
      await onRefresh();
    } catch (err) {
      setMetaError(getErrorMessage(err));
    } finally {
      setSavingMeta(false);
    }
  }

  return (
    <div className="space-y-6">
      {error ? <FormMessage tone="error">{error}</FormMessage> : null}
      {notice ? <FormMessage tone="success">{notice}</FormMessage> : null}

      {/* Color-scoped Uploader */}
      <section className="border border-hairline bg-pure-white p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold tracking-[0.08em] text-obsidian uppercase">
              Upload Media &amp; 3D Assets
            </h2>
            <p className="mt-1 text-xs text-neutral-gray">
              Files upload directly to the private bucket, undergo worker validation (magic bytes,
              sanitization, glTF bounds), and only appear on storefront once{" "}
              <strong className="text-obsidian">READY</strong>.
            </p>
          </div>
          <Button variant="ghost" size="sm" onClick={() => void onRefresh()}>
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh Status
          </Button>
        </div>

        <form onSubmit={handleUpload} className="mt-5 space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Select
              label="Media Role"
              value={role}
              onChange={(e) => {
                setRole(e.target.value as ProductMediaRole);
                setSelectedFile(null);
                if (fileInputRef.current) fileInputRef.current.value = "";
              }}
              options={ROLE_OPTIONS.map((opt) => ({ value: opt.value, label: opt.label }))}
            />
            <Select
              label="Color Scope (Optional)"
              placeholder="Product default (all colors)"
              value={colorValueId}
              onChange={(e) => setColorValueId(e.target.value)}
              options={colorOptions.map((opt) => ({ value: opt.value, label: opt.label }))}
            />
            <TextField
              label="Alt Text (Optional)"
              placeholder="Front studio shot in ivory linen"
              value={altText}
              onChange={(e) => setAltText(e.target.value)}
            />
            {needsPoster ? (
              <Select
                label="Poster Fallback (Required)"
                required
                placeholder={
                  readyImageAssets.length === 0
                    ? "Upload a READY image first…"
                    : "Select a READY image…"
                }
                hint={
                  readyImageAssets.length === 0
                    ? "Upload and wait for at least one 2D image to reach READY before uploading this asset."
                    : undefined
                }
                value={posterAssetId}
                onChange={(e) => setPosterAssetId(e.target.value)}
                options={readyImageAssets}
              />
            ) : null}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 border border-dashed border-hairline bg-ivory/60 p-4">
            <div className="min-w-0">
              <input
                ref={fileInputRef}
                type="file"
                aria-label="Choose media file to upload"
                accept={uploadLimit.allowedMimeTypes.join(",")}
                onChange={handleFileChange}
                className="block text-xs text-obsidian file:mr-3 file:cursor-pointer file:border file:border-obsidian file:bg-pure-white file:px-3 file:py-1.5 file:text-xs file:font-medium file:tracking-[0.08em] file:uppercase hover:file:bg-obsidian hover:file:text-pure-white"
              />
              <p className="mt-1.5 text-[11px] text-neutral-gray">
                Allowed: {uploadLimit.allowedMimeTypes.join(", ")} • Max{" "}
                {formatBytes(uploadLimit.maxBytes)}
                {selectedFile
                  ? ` • Selected: ${selectedFile.name} (${formatBytes(selectedFile.size)})`
                  : ""}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {pendingAttach ? (
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={uploading}
                  onClick={() => void handleRetryAttach()}
                >
                  Retry Attach
                </Button>
              ) : null}
              <Button
                type="submit"
                size="sm"
                disabled={uploading || !selectedFile || (needsPoster && !posterAssetId)}
              >
                <Upload className="h-3.5 w-3.5" />
                {uploading ? (uploadStep ?? "Uploading…") : "Upload & Attach"}
              </Button>
            </div>
          </div>
        </form>
      </section>

      {/* Attached media gallery */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold tracking-[0.08em] text-obsidian uppercase">
            Attached Assets ({product.media.length})
          </h2>
          {pendingAssetIds.length > 0 ? (
            <Badge tone="gold">Polling {pendingAssetIds.length} validating asset(s)…</Badge>
          ) : null}
        </div>

        {product.media.length === 0 ? (
          <div className="border border-hairline bg-pure-white px-6 py-12 text-center text-xs text-neutral-gray">
            No media attached yet. Upload a{" "}
            <strong className="text-obsidian">GALLERY_PRIMARY</strong> image first — it is required
            to publish.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {product.media.map((item, idx) => {
              const previewUrl = getPreviewUrl(item);
              const colorMeta = item.colorAttributeValueId
                ? colorLabelById.get(item.colorAttributeValueId)
                : undefined;
              const isCutout = item.role === "RACK_THUMBNAIL";
              const is3dOrVideo =
                item.mediaAsset.assetType === "GLB_MODEL" || item.mediaAsset.assetType === "VIDEO";
              const isReady = item.mediaAsset.validationStatus === "READY";
              const scopeHasPrimary = product.media.some(
                (m) =>
                  m.isPrimary &&
                  m.role === item.role &&
                  m.colorAttributeValueId === item.colorAttributeValueId &&
                  m.variantId === item.variantId,
              );
              const needsPrimaryPromotion =
                item.role === "GALLERY_PRIMARY" && isReady && !item.isPrimary && !scopeHasPrimary;

              return (
                <article
                  key={item.id}
                  className="flex flex-col border border-hairline bg-pure-white sm:flex-row"
                >
                  <div
                    className={`relative h-44 w-full shrink-0 overflow-hidden border-b border-hairline sm:h-auto sm:w-36 sm:border-r sm:border-b-0 ${
                      isCutout ? "checkerboard-surface" : "bg-ivory"
                    }`}
                  >
                    {previewUrl && item.mediaAsset.assetType === "IMAGE" ? (
                      <img
                        src={previewUrl}
                        alt={item.mediaAsset.altText ?? formatRole(item.role)}
                        className={`h-full w-full ${isCutout ? "object-contain p-2" : "object-cover"}`}
                      />
                    ) : (
                      <div className="flex h-full w-full flex-col items-center justify-center p-3 text-center">
                        <p className="font-mono text-[11px] font-semibold text-obsidian">
                          {item.mediaAsset.assetType}
                        </p>
                        <p className="mt-1 text-[10px] text-neutral-gray">
                          {formatBytes(item.mediaAsset.sizeBytes)}
                        </p>
                      </div>
                    )}
                  </div>

                  <div className="flex min-w-0 flex-1 flex-col justify-between p-4">
                    <div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge tone="neutral">{formatRole(item.role)}</Badge>
                        <MediaStatusBadge status={item.mediaAsset.validationStatus} />
                        {item.isPrimary ? <Badge tone="gold">Primary</Badge> : null}
                      </div>

                      <div className="mt-2 space-y-1 text-xs text-neutral-gray">
                        <p>
                          Scope:{" "}
                          <span className="font-medium text-obsidian">
                            {colorMeta ? colorMeta.label : "Product Default"}
                          </span>
                        </p>
                        {item.mediaAsset.altText ? (
                          <p className="truncate">Alt: {item.mediaAsset.altText}</p>
                        ) : null}
                        {item.mediaAsset.width && item.mediaAsset.height ? (
                          <p className="tabular-nums">
                            {item.mediaAsset.width} × {item.mediaAsset.height}px •{" "}
                            {formatBytes(item.mediaAsset.sizeBytes)}
                          </p>
                        ) : (
                          <p className="tabular-nums">{formatBytes(item.mediaAsset.sizeBytes)}</p>
                        )}
                        {is3dOrVideo ? (
                          <p>
                            Poster:{" "}
                            {item.mediaAsset.posterAssetId ? (
                              <span className="font-mono text-success">
                                {item.mediaAsset.posterAssetId.slice(0, 8)}…
                              </span>
                            ) : (
                              <span className="text-warning">Missing (hidden on storefront)</span>
                            )}
                          </p>
                        ) : null}
                        {item.mediaAsset.validationError ? (
                          <p className="border border-danger/30 bg-red-50 px-2 py-1 text-[11px] text-danger">
                            {item.mediaAsset.validationError}
                          </p>
                        ) : null}
                        {needsPrimaryPromotion ? (
                          <p className="border border-muted-gold/40 bg-[#faf6ee] px-2 py-1 text-[11px] text-[#6d5832]">
                            Ready — click Primary below to promote this image for its scope.
                          </p>
                        ) : null}
                      </div>
                    </div>

                    <div className="mt-4 flex flex-wrap items-center gap-1.5 border-t border-hairline pt-3">
                      <Button
                        variant="ghost"
                        size="sm"
                        disabled={idx === 0}
                        aria-label="Move up"
                        onClick={() => void handleMove(idx, -1)}
                      >
                        <ArrowUp className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        disabled={idx === product.media.length - 1}
                        aria-label="Move down"
                        onClick={() => void handleMove(idx, 1)}
                      >
                        <ArrowDown className="h-3.5 w-3.5" />
                      </Button>
                      {!item.isPrimary ? (
                        <Button
                          variant="ghost"
                          size="sm"
                          disabled={!isReady}
                          title={
                            isReady
                              ? "Set as primary for this role and color scope"
                              : "Asset must be READY before setting as primary"
                          }
                          onClick={() => void handleSetPrimary(item)}
                        >
                          <Star className="h-3.5 w-3.5" />
                          Primary
                        </Button>
                      ) : null}
                      <Button variant="secondary" size="sm" onClick={() => openMetaModal(item)}>
                        Metadata
                      </Button>
                      {isCutout ? (
                        <Button variant="secondary" size="sm" onClick={() => openHookModal(item)}>
                          <Crosshair className="h-3.5 w-3.5" />
                          Hook
                        </Button>
                      ) : null}
                      <Button
                        variant="ghost"
                        size="sm"
                        aria-label="Detach asset"
                        className="ml-auto text-danger hover:bg-red-50"
                        onClick={() => void handleDetach(item)}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Rail Hook Alignment Preview Modal */}
      <Modal
        open={calibrating !== null}
        onClose={() => setCalibrating(null)}
        title="Rail Hook Alignment Preview"
        description="Click anywhere on the cutout stage to set the hanger anchor (hookX, apexY) relative to the brushed steel rail."
        size="lg"
        footer={
          <>
            <Button variant="secondary" size="sm" onClick={() => setCalibrating(null)}>
              Cancel
            </Button>
            <Button size="sm" disabled={savingHook} onClick={() => void handleSaveHook()}>
              {savingHook ? "Saving…" : "Save Hook Calibration"}
            </Button>
          </>
        }
      >
        {calibrating ? (
          <div className="grid grid-cols-1 gap-6 md:grid-cols-[1fr_240px]">
            <div>
              <div
                onClick={handlePreviewClick}
                className="checkerboard-surface relative mx-auto aspect-[3/4] max-w-[340px] cursor-crosshair overflow-hidden border border-hairline"
              >
                {/* Simulated studio rail line aligned to apexY */}
                <div
                  className="pointer-events-none absolute right-0 left-0 z-10 h-1.5 bg-gradient-to-b from-[#d8d5ce] via-[#8f8c84] to-[#57544f]"
                  style={{ top: `${hookDraft.apexY * 100}%`, transform: "translateY(-50%)" }}
                />

                {/* Garment cutout scaled around hook anchor */}
                <div
                  className="pointer-events-none absolute inset-0 flex items-start justify-center"
                  style={{
                    transform: `scale(${hookDraft.widthScale})`,
                    transformOrigin: `${hookDraft.hookX * 100}% ${hookDraft.apexY * 100}%`,
                  }}
                >
                  {getPreviewUrl(calibrating) ? (
                    <img
                      src={getPreviewUrl(calibrating) ?? ""}
                      alt="Rack cutout preview"
                      className="h-full w-full object-contain"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center text-xs text-neutral-gray">
                      No CDN preview yet
                    </div>
                  )}
                </div>

                {/* Optional SVG hanger hook overlay */}
                {hookDraft.needsSvgHook ? (
                  <svg
                    viewBox="0 0 24 40"
                    className="pointer-events-none absolute z-20 w-5 text-charcoal"
                    style={{
                      left: `${hookDraft.hookX * 100}%`,
                      top: `${hookDraft.svgHookTopPct ?? 0}%`,
                      height: `${hookDraft.svgHookHeightPct ?? 12}%`,
                      transform: "translateX(-50%)",
                    }}
                  >
                    <path
                      d="M12 38 L12 18 C12 12 18 11 18 6 C18 3 15 1.5 12 1.5 C9 1.5 7 3.5 7 6"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.2"
                      strokeLinecap="round"
                    />
                  </svg>
                ) : null}

                {/* Crosshair pin at (hookX, apexY) */}
                <div
                  className="pointer-events-none absolute z-30 h-4 w-4 rounded-full border-2 border-danger bg-pure-white/80"
                  style={{
                    left: `${hookDraft.hookX * 100}%`,
                    top: `${hookDraft.apexY * 100}%`,
                    transform: "translate(-50%, -50%)",
                  }}
                />
              </div>
              <p className="mt-2 text-center text-[11px] text-neutral-gray tabular-nums">
                hookX: {hookDraft.hookX.toFixed(3)} • apexY: {hookDraft.apexY.toFixed(3)} •
                widthScale: {hookDraft.widthScale.toFixed(2)}
              </p>
            </div>

            <div className="space-y-4">
              {hookError ? <FormMessage tone="error">{hookError}</FormMessage> : null}
              <label className="block space-y-1 text-xs">
                <span className="font-medium tracking-[0.1em] text-obsidian uppercase">
                  Hook X ({hookDraft.hookX.toFixed(3)})
                </span>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.005}
                  value={hookDraft.hookX}
                  onChange={(e) => setHookDraft((p) => ({ ...p, hookX: Number(e.target.value) }))}
                  className="w-full accent-obsidian"
                />
              </label>

              <label className="block space-y-1 text-xs">
                <span className="font-medium tracking-[0.1em] text-obsidian uppercase">
                  Apex Y ({hookDraft.apexY.toFixed(3)})
                </span>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.005}
                  value={hookDraft.apexY}
                  onChange={(e) => setHookDraft((p) => ({ ...p, apexY: Number(e.target.value) }))}
                  className="w-full accent-obsidian"
                />
              </label>

              <label className="block space-y-1 text-xs">
                <span className="font-medium tracking-[0.1em] text-obsidian uppercase">
                  Width Scale ({hookDraft.widthScale.toFixed(2)})
                </span>
                <input
                  type="range"
                  min={0.4}
                  max={1.8}
                  step={0.02}
                  value={hookDraft.widthScale}
                  onChange={(e) =>
                    setHookDraft((p) => ({ ...p, widthScale: Number(e.target.value) }))
                  }
                  className="w-full accent-obsidian"
                />
              </label>

              <label className="flex cursor-pointer items-center gap-2 text-xs text-obsidian">
                <input
                  type="checkbox"
                  className="h-4 w-4 accent-obsidian"
                  checked={hookDraft.needsSvgHook}
                  onChange={(e) => setHookDraft((p) => ({ ...p, needsSvgHook: e.target.checked }))}
                />
                Render SVG hanger hook overlay
              </label>

              {hookDraft.needsSvgHook ? (
                <>
                  <label className="block space-y-1 text-xs">
                    <span className="font-medium text-obsidian uppercase">
                      SVG Hook Top ({hookDraft.svgHookTopPct ?? 0}%)
                    </span>
                    <input
                      type="range"
                      min={0}
                      max={40}
                      step={0.5}
                      value={hookDraft.svgHookTopPct ?? 0}
                      onChange={(e) =>
                        setHookDraft((p) => ({ ...p, svgHookTopPct: Number(e.target.value) }))
                      }
                      className="w-full accent-obsidian"
                    />
                  </label>
                  <label className="block space-y-1 text-xs">
                    <span className="font-medium text-obsidian uppercase">
                      SVG Hook Height ({hookDraft.svgHookHeightPct ?? 12}%)
                    </span>
                    <input
                      type="range"
                      min={4}
                      max={35}
                      step={0.5}
                      value={hookDraft.svgHookHeightPct ?? 12}
                      onChange={(e) =>
                        setHookDraft((p) => ({ ...p, svgHookHeightPct: Number(e.target.value) }))
                      }
                      className="w-full accent-obsidian"
                    />
                  </label>
                </>
              ) : null}
            </div>
          </div>
        ) : null}
      </Modal>

      {/* Asset Metadata Edit Modal */}
      <Modal
        open={editingMeta !== null}
        onClose={() => {
          setEditingMeta(null);
          setMetaError(null);
        }}
        title="Edit Asset Metadata"
        size="sm"
        footer={
          <>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                setEditingMeta(null);
                setMetaError(null);
              }}
            >
              Cancel
            </Button>
            <Button type="submit" form="media-meta-form" size="sm" disabled={savingMeta}>
              {savingMeta ? "Saving…" : "Save Metadata"}
            </Button>
          </>
        }
      >
        <form id="media-meta-form" onSubmit={handleSaveMeta} className="space-y-4">
          {metaError ? <FormMessage tone="error">{metaError}</FormMessage> : null}
          <TextField
            label="Alt Text"
            value={metaAltText}
            onChange={(e) => setMetaAltText(e.target.value)}
          />
          {editingMeta &&
          (editingMeta.mediaAsset.assetType === "GLB_MODEL" ||
            editingMeta.mediaAsset.assetType === "VIDEO") ? (
            <Select
              label="Poster Fallback Image (Required)"
              required
              value={metaPosterId}
              onChange={(e) => {
                setMetaPosterId(e.target.value);
                setMetaError(null);
              }}
              hint={
                readyImageAssets.length === 0
                  ? "No READY images available on this product yet."
                  : undefined
              }
            >
              {!metaPosterId ? (
                <option value="" disabled>
                  Select a READY image…
                </option>
              ) : null}
              {readyImageAssets.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </Select>
          ) : null}
        </form>
      </Modal>
    </div>
  );
}

"use client";

import dynamic from "next/dynamic";
import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Box, Image as ImageIcon, Orbit, RotateCcw, Sparkles } from "lucide-react";
import { SiteHeader } from "@/components/site-header";
import { Turntable360 } from "@/components/turntable-360";
import { WebGLBoundary, useCapabilityTier } from "@/components/webgl-boundary";
import { PLAYGROUND_GARMENTS } from "@/data/catalog";
import { formatInrFromPaise } from "@/lib/format-price";

const Viewer360Canvas = dynamic(() => import("@/components/viewer-360-canvas"), {
  ssr: false,
  loading: () => (
    <div className="flex h-full w-full items-center justify-center bg-stone">
      <p className="text-xs tracking-[0.08em] text-neutral-gray uppercase">Preparing 3D Stage</p>
    </div>
  ),
});

type ViewTier = "GLB_3D" | "TURNTABLE_360" | "STATIC";

function Viewer360Content() {
  const params = useSearchParams();
  const initialSlug = params.get("item");
  const initialGarment =
    PLAYGROUND_GARMENTS.find((g) => g.slug === initialSlug) ?? PLAYGROUND_GARMENTS[0]!;

  const capability = useCapabilityTier();
  const [garmentId, setGarmentId] = useState(initialGarment.id);
  const garment = PLAYGROUND_GARMENTS.find((g) => g.id === garmentId) ?? PLAYGROUND_GARMENTS[0]!;

  const [swatchCode, setSwatchCode] = useState(garment.swatches[0]!.code);
  const swatch = garment.swatches.find((s) => s.code === swatchCode) ?? garment.swatches[0]!;

  const [selectedSize, setSelectedSize] = useState(garment.sizes[1] ?? garment.sizes[0]!);
  const [tier, setTier] = useState<ViewTier>("GLB_3D");
  const [showHotspots, setShowHotspots] = useState(true);
  const [activeHotspotId, setActiveHotspotId] = useState<string | null>(null);
  const [resetSignal, setResetSignal] = useState(0);
  const [bagCount, setBagCount] = useState(0);

  const hasTurntable = Boolean(garment.turntableFrames?.length);
  const activeHotspot = garment.hotspots.find((h) => h.id === activeHotspotId) ?? null;

  const handleSelectGarment = (id: string) => {
    const next = PLAYGROUND_GARMENTS.find((g) => g.id === id) ?? PLAYGROUND_GARMENTS[0]!;
    setGarmentId(next.id);
    setSwatchCode(next.swatches[0]!.code);
    setSelectedSize(next.sizes[1] ?? next.sizes[0]!);
    setActiveHotspotId(null);
    if (tier === "TURNTABLE_360" && !next.turntableFrames?.length) {
      setTier("GLB_3D");
    }
  };

  const resolvedTier: ViewTier =
    tier === "GLB_3D" && (capability === "LOW" || capability === "REDUCED_MOTION")
      ? hasTurntable
        ? "TURNTABLE_360"
        : "STATIC"
      : tier;

  return (
    <div className="min-h-screen bg-ivory text-obsidian">
      <SiteHeader bagCount={bagCount} />

      <main className="mx-auto max-w-[1440px] px-4 py-8 sm:px-6 lg:px-12 lg:py-12">
        {/* Piece selector bar */}
        <div className="no-scrollbar mb-8 flex items-center gap-2 overflow-x-auto border-b border-hairline pb-4">
          {PLAYGROUND_GARMENTS.map((g) => (
            <button
              key={g.id}
              type="button"
              onClick={() => handleSelectGarment(g.id)}
              className={`min-h-10 cursor-pointer whitespace-nowrap px-4 text-xs transition-colors ${
                g.id === garment.id
                  ? "bg-obsidian text-ivory"
                  : "border border-hairline bg-pure-white text-obsidian hover:border-obsidian"
              }`}
            >
              {g.title}
            </button>
          ))}
        </div>

        <div className="grid gap-10 lg:grid-cols-12 lg:gap-14">
          {/* Left: Fixed 3:4 Progressive Viewer Stage (CLS = 0 across all 3 tiers) */}
          <div className="lg:col-span-7">
            <div className="relative aspect-[3/4] max-h-[720px] w-full overflow-hidden border border-hairline bg-stone">
              {resolvedTier === "GLB_3D" && (
                <WebGLBoundary
                  fallback={
                    <img
                      src={garment.posterUrl}
                      alt={garment.title}
                      className="h-full w-full object-cover"
                    />
                  }
                >
                  <Viewer360Canvas
                    garment={garment}
                    swatch={swatch}
                    showHotspots={showHotspots}
                    activeHotspotId={activeHotspotId}
                    onSelectHotspot={setActiveHotspotId}
                    resetSignal={resetSignal}
                    onContextLost={() => setTier(hasTurntable ? "TURNTABLE_360" : "STATIC")}
                  />
                </WebGLBoundary>
              )}

              {resolvedTier === "TURNTABLE_360" && hasTurntable && (
                <Turntable360 frames={garment.turntableFrames!} alt={garment.title} />
              )}

              {resolvedTier === "STATIC" && (
                <img
                  src={garment.posterUrl}
                  alt={`${garment.title} static gallery fallback`}
                  className="h-full w-full object-cover"
                />
              )}

              {/* Active hotspot detail card */}
              {resolvedTier === "GLB_3D" && activeHotspot && (
                <div className="absolute right-4 bottom-4 left-4 border border-hairline bg-pure-white/95 p-4 sm:right-auto sm:max-w-sm">
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <p className="text-xs font-medium text-obsidian">{activeHotspot.label}</p>
                      <p className="mt-1 text-xs leading-relaxed text-neutral-gray">
                        {activeHotspot.detail}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setActiveHotspotId(null)}
                      className="cursor-pointer text-xs text-neutral-gray hover:text-obsidian"
                    >
                      Close
                    </button>
                  </div>
                </div>
              )}

              {/* Top-left subtle 3D controls */}
              {resolvedTier === "GLB_3D" && (
                <div className="absolute top-4 left-4 flex gap-2">
                  <button
                    type="button"
                    onClick={() => setResetSignal((s) => s + 1)}
                    aria-label="Reset camera angle"
                    className="inline-flex h-9 cursor-pointer items-center gap-1.5 border border-obsidian/15 bg-ivory/90 px-3 text-[11px] hover:border-obsidian"
                  >
                    <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.5} />
                    Reset
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowHotspots((v) => !v)}
                    className={`inline-flex h-9 cursor-pointer items-center gap-1.5 border px-3 text-[11px] transition-colors ${
                      showHotspots
                        ? "border-obsidian bg-obsidian text-ivory"
                        : "border-obsidian/15 bg-ivory/90 text-obsidian hover:border-obsidian"
                    }`}
                  >
                    <Sparkles className="h-3.5 w-3.5" strokeWidth={1.5} />
                    Details
                  </button>
                </div>
              )}
            </div>

            {/* 3-Tier Switcher */}
            <div className="mt-4 grid grid-cols-3 border border-hairline bg-pure-white">
              <button
                type="button"
                onClick={() => setTier("GLB_3D")}
                className={`flex min-h-11 cursor-pointer items-center justify-center gap-2 text-xs transition-colors ${
                  resolvedTier === "GLB_3D"
                    ? "bg-obsidian text-ivory"
                    : "text-neutral-gray hover:text-obsidian"
                }`}
              >
                <Box className="h-3.5 w-3.5" strokeWidth={1.5} />
                Tier 1: Live 3D
              </button>
              <button
                type="button"
                disabled={!hasTurntable}
                onClick={() => setTier("TURNTABLE_360")}
                title={
                  hasTurntable
                    ? "24-frame Blender turntable sequence (304 KB)"
                    : "Only blazer has turntable rendered in E1"
                }
                className={`flex min-h-11 cursor-pointer items-center justify-center gap-2 border-x border-hairline text-xs transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
                  resolvedTier === "TURNTABLE_360"
                    ? "bg-obsidian text-ivory"
                    : "text-neutral-gray hover:text-obsidian"
                }`}
              >
                <Orbit className="h-3.5 w-3.5" strokeWidth={1.5} />
                Tier 2: 360° Frames
              </button>
              <button
                type="button"
                onClick={() => setTier("STATIC")}
                className={`flex min-h-11 cursor-pointer items-center justify-center gap-2 text-xs transition-colors ${
                  resolvedTier === "STATIC"
                    ? "bg-obsidian text-ivory"
                    : "text-neutral-gray hover:text-obsidian"
                }`}
              >
                <ImageIcon className="h-3.5 w-3.5" strokeWidth={1.5} />
                Tier 3: Static Poster
              </button>
            </div>
          </div>

          {/* Right: Sticky Editorial Product Specs */}
          <div className="flex flex-col justify-start lg:col-span-5 lg:pt-2">
            <p className="text-[11px] tracking-[0.08em] text-neutral-gray uppercase">
              {garment.category} · Look {garment.lookNumber}
            </p>
            <h1 className="font-editorial mt-2 text-4xl leading-tight sm:text-5xl">
              {garment.title}
            </h1>
            <p className="mt-1 text-sm text-neutral-gray">{garment.subtitle}</p>

            <div className="mt-5 flex items-baseline gap-3 border-b border-hairline pb-5">
              <span className="tabular-nums text-2xl font-medium">
                {formatInrFromPaise(garment.pricePaise)}
              </span>
              <span className="tabular-nums text-sm text-neutral-gray line-through">
                {formatInrFromPaise(garment.mrpPaise)}
              </span>
              <span className="text-xs text-neutral-gray">Incl. all taxes</span>
            </div>

            <p className="mt-5 text-sm leading-relaxed text-charcoal/85">{garment.description}</p>

            {/* Colour swatch switcher */}
            <div className="mt-7">
              <p className="mb-3 text-xs text-neutral-gray">
                Colour: <span className="font-medium text-obsidian">{swatch.label}</span>
              </p>
              <div className="flex items-center gap-3">
                {garment.swatches.map((sw) => {
                  const active = sw.code === swatch.code;
                  return (
                    <button
                      key={sw.code}
                      type="button"
                      aria-label={`Select colour ${sw.label}`}
                      aria-pressed={active}
                      onClick={() => setSwatchCode(sw.code)}
                      className={`flex h-11 w-11 cursor-pointer items-center justify-center rounded-full border transition-all ${
                        active ? "border-obsidian" : "border-transparent hover:border-hairline"
                      }`}
                    >
                      <span
                        className="h-7 w-7 rounded-full border border-obsidian/15"
                        style={{ backgroundColor: sw.hex }}
                      />
                    </button>
                  );
                })}
              </div>
              {resolvedTier !== "GLB_3D" && (
                <p className="mt-2 text-[11px] text-neutral-gray">
                  Real-time fabric shader colour swap previews in Tier 1 (Live 3D).
                </p>
              )}
            </div>

            {/* Size selector */}
            <div className="mt-7">
              <div className="mb-3 flex items-center justify-between text-xs">
                <span className="text-neutral-gray">
                  Size: <span className="font-medium text-obsidian">{selectedSize}</span>
                </span>
                <span className="text-neutral-gray underline underline-offset-4">Size guide</span>
              </div>
              <div className="grid grid-cols-5 gap-2">
                {garment.sizes.map((sz) => (
                  <button
                    key={sz}
                    type="button"
                    onClick={() => setSelectedSize(sz)}
                    className={`min-h-11 cursor-pointer border text-xs transition-colors ${
                      sz === selectedSize
                        ? "border-obsidian bg-obsidian text-ivory"
                        : "border-hairline bg-pure-white text-obsidian hover:border-obsidian"
                    }`}
                  >
                    {sz}
                  </button>
                ))}
              </div>
            </div>

            <button
              type="button"
              onClick={() => setBagCount((c) => c + 1)}
              className="mt-8 min-h-12 w-full cursor-pointer bg-obsidian text-xs tracking-[0.1em] text-ivory uppercase transition-colors hover:bg-charcoal"
            >
              Add to Bag — {formatInrFromPaise(garment.pricePaise)}
            </button>

            {/* Fabric & Indian Legal Metrology specs */}
            <dl className="mt-8 divide-y divide-hairline border-y border-hairline text-xs">
              <div className="flex justify-between gap-4 py-3">
                <dt className="text-neutral-gray">Composition</dt>
                <dd className="text-right text-obsidian">{garment.fabric}</dd>
              </div>
              <div className="flex justify-between gap-4 py-3">
                <dt className="text-neutral-gray">Fabric Weight</dt>
                <dd className="tabular-nums text-obsidian">{garment.gsm} GSM</dd>
              </div>
              <div className="flex justify-between gap-4 py-3">
                <dt className="text-neutral-gray">Silhouette</dt>
                <dd className="text-right text-obsidian">{garment.fit}</dd>
              </div>
              <div className="flex justify-between gap-4 py-3">
                <dt className="text-neutral-gray">Country of Origin</dt>
                <dd className="text-right text-obsidian">{garment.origin}</dd>
              </div>
              <div className="flex justify-between gap-4 py-3">
                <dt className="text-neutral-gray">Care</dt>
                <dd className="text-right text-obsidian">{garment.care}</dd>
              </div>
            </dl>
          </div>
        </div>
      </main>
    </div>
  );
}

export default function Viewer360PocPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-ivory p-12 text-xs text-neutral-gray">
          Loading viewer...
        </div>
      }
    >
      <Viewer360Content />
    </Suspense>
  );
}

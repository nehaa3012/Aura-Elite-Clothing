"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { ChevronLeft, ChevronRight, Eye, EyeOff } from "lucide-react";
import { SiteHeader } from "@/components/site-header";
import { WebGLBoundary, useCapabilityTier } from "@/components/webgl-boundary";
import { PLAYGROUND_GARMENTS } from "@/data/catalog";
import { formatInrFromPaise } from "@/lib/format-price";

const AtelierRackCanvas = dynamic(() => import("@/components/atelier-rack-canvas"), {
  ssr: false,
  loading: () => (
    <div className="flex h-full w-full items-center justify-center bg-[#f0ece4]">
      <div className="flex flex-col items-center gap-3 text-center">
        <span className="h-px w-24 animate-pulse bg-muted-gold" />
        <p className="text-xs tracking-[0.08em] text-neutral-gray uppercase">
          Loading Atelier Rail
        </p>
      </div>
    </div>
  ),
});

export default function RackPocPage() {
  const tier = useCapabilityTier();
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [forceFallback, setForceFallback] = useState(false);
  const [contextLost, setContextLost] = useState(false);
  const [selectedSwatches, setSelectedSwatches] = useState<Record<string, string>>(() =>
    Object.fromEntries(PLAYGROUND_GARMENTS.map((g) => [g.id, g.swatches[0]!.code])),
  );
  const [bagCount, setBagCount] = useState(0);
  const [addedNotice, setAddedNotice] = useState<string | null>(null);

  const activeGarment = PLAYGROUND_GARMENTS[selectedIndex]!;
  const activeSwatch =
    activeGarment.swatches.find((s) => s.code === selectedSwatches[activeGarment.id]) ??
    activeGarment.swatches[0]!;

  const goPrev = useCallback(() => {
    setSelectedIndex((i) => Math.max(0, i - 1));
  }, []);

  const goNext = useCallback(() => {
    setSelectedIndex((i) => Math.min(PLAYGROUND_GARMENTS.length - 1, i + 1));
  }, []);

  // Full keyboard operability mirroring the 3D rail (WCAG 2.2 AA)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key === "ArrowLeft") goPrev();
      if (e.key === "ArrowRight") goNext();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [goPrev, goNext]);

  const showStaticRail =
    forceFallback || contextLost || tier === "LOW" || tier === "REDUCED_MOTION";

  const handleQuickAdd = () => {
    setBagCount((c) => c + 1);
    setAddedNotice(`Added ${activeGarment.title} (${activeSwatch.label}) to preview bag.`);
    window.setTimeout(() => setAddedNotice(null), 2800);
  };

  return (
    <div className="flex min-h-screen flex-col bg-ivory text-obsidian">
      <SiteHeader bagCount={bagCount} />

      <main className="flex flex-1 flex-col">
        {/* Top quiet heading & QA toggles */}
        <div className="mx-auto flex w-full max-w-[1440px] flex-wrap items-end justify-between gap-4 border-b border-hairline px-4 py-6 sm:px-6 lg:px-12">
          <div>
            <p className="text-[11px] tracking-[0.08em] text-neutral-gray uppercase">
              Concept 1 — Flagship Homepage Centerpiece
            </p>
            <h1 className="font-editorial mt-1 text-3xl sm:text-4xl">The Atelier Rail</h1>
          </div>

          <div className="flex flex-wrap items-center gap-3 text-xs">
            <span className="border border-hairline bg-pure-white px-2.5 py-1.5 text-neutral-gray">
              Device tier: <strong className="font-medium text-obsidian">{tier}</strong>
            </span>
            <button
              type="button"
              onClick={() => {
                setContextLost(false);
                setForceFallback((v) => !v);
              }}
              className="inline-flex min-h-9 cursor-pointer items-center gap-1.5 border border-obsidian px-3 py-1.5 text-xs transition-colors hover:bg-obsidian hover:text-ivory"
            >
              {showStaticRail ? (
                <>
                  <Eye className="h-3.5 w-3.5" strokeWidth={1.5} />
                  Enable 3D Rail
                </>
              ) : (
                <>
                  <EyeOff className="h-3.5 w-3.5" strokeWidth={1.5} />
                  Test Static Fallback
                </>
              )}
            </button>
          </div>
        </div>

        {/* Locked-aspect Stage (Zero CLS between 3D canvas & static rail fallback) */}
        <section
          aria-label="Interactive clothing rack"
          className="relative h-[54vh] min-h-[400px] max-h-[580px] w-full overflow-hidden border-b border-hairline bg-[#f0ece4]"
        >
          {showStaticRail ? (
            <div className="no-scrollbar flex h-full items-center gap-6 overflow-x-auto px-6 py-8 sm:justify-center sm:px-12">
              {PLAYGROUND_GARMENTS.map((g, idx) => {
                const active = idx === selectedIndex;
                return (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() => setSelectedIndex(idx)}
                    className={`group relative h-full shrink-0 cursor-pointer overflow-hidden border transition-all duration-300 ${
                      active
                        ? "w-64 border-obsidian opacity-100"
                        : "w-48 border-hairline opacity-65 hover:opacity-100"
                    }`}
                  >
                    <img
                      src={g.posterUrl}
                      alt={`${g.title} static poster`}
                      className="h-full w-full object-cover"
                    />
                  </button>
                );
              })}
            </div>
          ) : (
            <WebGLBoundary
              fallback={
                <div className="flex h-full items-center justify-center gap-6 px-6 py-8">
                  {PLAYGROUND_GARMENTS.map((g) => (
                    <img
                      key={g.id}
                      src={g.posterUrl}
                      alt={g.title}
                      className="h-full max-h-[400px] object-contain"
                    />
                  ))}
                </div>
              }
            >
              <AtelierRackCanvas
                garments={PLAYGROUND_GARMENTS}
                selectedSwatches={selectedSwatches}
                selectedIndex={selectedIndex}
                onSelect={setSelectedIndex}
                onContextLost={() => setContextLost(true)}
              />
            </WebGLBoundary>
          )}

          {/* Subtle left/right accessible rail arrows */}
          <button
            type="button"
            onClick={goPrev}
            disabled={selectedIndex === 0}
            aria-label="Previous garment on rail"
            className="absolute top-1/2 left-4 flex h-11 w-11 -translate-y-1/2 cursor-pointer items-center justify-center border border-obsidian/20 bg-ivory/90 text-obsidian transition-colors hover:border-obsidian disabled:cursor-not-allowed disabled:opacity-30 sm:left-6"
          >
            <ChevronLeft className="h-4 w-4" strokeWidth={1.5} />
          </button>
          <button
            type="button"
            onClick={goNext}
            disabled={selectedIndex === PLAYGROUND_GARMENTS.length - 1}
            aria-label="Next garment on rail"
            className="absolute top-1/2 right-4 flex h-11 w-11 -translate-y-1/2 cursor-pointer items-center justify-center border border-obsidian/20 bg-ivory/90 text-obsidian transition-colors hover:border-obsidian disabled:cursor-not-allowed disabled:opacity-30 sm:right-6"
          >
            <ChevronRight className="h-4 w-4" strokeWidth={1.5} />
          </button>

          <p className="pointer-events-none absolute top-3 right-4 bg-ivory/85 px-2.5 py-1 text-[11px] text-neutral-gray">
            {showStaticRail
              ? "Static fallback active (100% shoppable without WebGL)"
              : "Drag, click a hanger, or use arrow keys"}
          </p>
        </section>

        {/* Pull-forward editorial inspection strip (Pure DOM, SEO readable) */}
        <section className="mx-auto grid w-full max-w-[1440px] gap-8 px-4 py-8 sm:px-6 lg:grid-cols-12 lg:items-center lg:px-12">
          <div className="lg:col-span-5">
            <p className="text-[11px] tracking-[0.08em] text-neutral-gray uppercase">
              Look {activeGarment.lookNumber} / 0{PLAYGROUND_GARMENTS.length} ·{" "}
              {activeGarment.category}
            </p>
            <h2 className="font-editorial mt-1 text-3xl sm:text-4xl">{activeGarment.title}</h2>
            <p className="mt-2 max-w-[52ch] text-sm leading-relaxed text-neutral-gray">
              {activeGarment.fabric} ({activeGarment.gsm} GSM). {activeGarment.fit}. Crafted in{" "}
              {activeGarment.origin}.
            </p>
          </div>

          <div className="lg:col-span-4">
            <p className="mb-2 text-xs text-neutral-gray">
              Colourway: <span className="text-obsidian">{activeSwatch.label}</span>
            </p>
            <div className="flex items-center gap-3">
              {activeGarment.swatches.map((sw) => {
                const isSelected = sw.code === activeSwatch.code;
                return (
                  <button
                    key={sw.code}
                    type="button"
                    aria-label={`Select colour ${sw.label}`}
                    aria-pressed={isSelected}
                    onClick={() =>
                      setSelectedSwatches((prev) => ({
                        ...prev,
                        [activeGarment.id]: sw.code,
                      }))
                    }
                    className={`flex h-9 w-9 cursor-pointer items-center justify-center rounded-full border transition-all ${
                      isSelected
                        ? "border-obsidian scale-105"
                        : "border-transparent hover:border-hairline"
                    }`}
                  >
                    <span
                      className="h-6 w-6 rounded-full border border-obsidian/15"
                      style={{ backgroundColor: sw.hex }}
                    />
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-4 lg:col-span-3 lg:justify-end">
            <div className="text-left lg:text-right">
              <p className="tabular-nums text-lg font-medium text-obsidian">
                {formatInrFromPaise(activeGarment.pricePaise)}
              </p>
              <p className="tabular-nums text-xs text-neutral-gray line-through">
                {formatInrFromPaise(activeGarment.mrpPaise)}
              </p>
            </div>
            <button
              type="button"
              onClick={handleQuickAdd}
              className="min-h-11 cursor-pointer bg-obsidian px-5 text-xs tracking-[0.08em] text-ivory uppercase transition-colors hover:bg-charcoal"
            >
              Add to Bag
            </button>
            <Link
              href={`/viewer-360-poc?item=${activeGarment.slug}`}
              className="inline-flex min-h-11 items-center border border-obsidian px-4 text-xs tracking-[0.06em] uppercase transition-colors hover:bg-obsidian hover:text-ivory"
            >
              360° View
            </Link>
          </div>

          {addedNotice && (
            <p
              role="status"
              aria-live="polite"
              className="border-l-2 border-success bg-pure-white px-4 py-2 text-xs text-obsidian lg:col-span-12"
            >
              {addedNotice}
            </p>
          )}
        </section>

        {/* Keyboard-accessible look index strip */}
        <div className="mt-auto border-t border-hairline bg-pure-white">
          <div className="mx-auto grid max-w-[1440px] grid-cols-2 divide-x divide-hairline sm:grid-cols-4">
            {PLAYGROUND_GARMENTS.map((g, idx) => {
              const active = idx === selectedIndex;
              return (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => setSelectedIndex(idx)}
                  className={`cursor-pointer px-4 py-4 text-left transition-colors ${
                    active ? "bg-ivory text-obsidian" : "text-neutral-gray hover:bg-ivory/60"
                  }`}
                >
                  <span className="block text-[10px] tracking-[0.08em] uppercase">
                    Look {g.lookNumber}
                  </span>
                  <span className="mt-0.5 block truncate text-xs font-medium">{g.title}</span>
                </button>
              );
            })}
          </div>
        </div>
      </main>
    </div>
  );
}

"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ArrowLeft, Check, Ruler, ShoppingBag, X } from "lucide-react";
import { STUDIO_GARMENTS, formatStudioInr } from "@/data/studio-catalog";

/**
 * Brand-Aligned Monochrome Product Detail Preview (V4).
 * Uses high-resolution photography first; static fallback guaranteed on all pieces.
 * Concept placeholder specs only — zero invented production claims.
 */
export default function MonochromeProductDetailPage() {
  const params = useParams<{ slug: string }>();
  const garment = STUDIO_GARMENTS.find((g) => g.id === params.slug) ?? STUDIO_GARMENTS[0]!;

  const [colorIdx, setColorIdx] = useState(0);
  const [size, setSize] = useState(garment.sizes[1] ?? garment.sizes[0]!);
  const [activeImg, setActiveImg] = useState(0);
  const [sizeGuideOpen, setSizeGuideOpen] = useState(false);
  const [bagCount, setBagCount] = useState(0);
  const [toast, setToast] = useState<string | null>(null);

  const color = garment.colors[colorIdx] ?? garment.colors[0]!;

  const gallery = [
    { src: garment.image, alt: `${garment.title} front studio photograph`, cls: "" },
    {
      src: garment.cutout,
      alt: `${garment.title} silhouette cutout view`,
      cls: "bg-[#f5f5f2] p-8 object-contain",
    },
    {
      src: "/studio/fabric-macro-linen.jpg",
      alt: `${garment.title} weave detail (concept placeholder)`,
      cls: "grayscale contrast-[1.14]",
    },
  ];

  const handleAdd = () => {
    setBagCount((c) => c + 1);
    setToast(`Added ${garment.title} — ${color.name}, Size ${size}`);
    window.setTimeout(() => setToast(null), 2400);
  };

  return (
    <div className="min-h-screen bg-[#ffffff] text-[#111111]">
      <header className="sticky top-0 z-40 border-b border-[#d4d4d0] bg-[#ffffff]/94 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-[1520px] items-center justify-between px-5 sm:px-8 lg:px-14">
          <Link href="/creative-studio/flagship" className="flex items-center gap-3">
            <img src="/brand/ae-monogram-black.png" alt="AE" className="h-7 w-auto" />
            <img
              src="/brand/aura-elite-wordmark-black.png"
              alt="Aura Elite Clothing"
              className="hidden h-5 w-auto sm:block"
            />
          </Link>

          <Link
            href="/creative-studio/flagship#aura-rail"
            className="inline-flex items-center gap-2 text-xs text-[#555555] hover:text-[#000000]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Aura Rail
          </Link>

          <div className="flex items-center gap-2 text-xs">
            <ShoppingBag className="h-4 w-4" strokeWidth={1.5} />
            <span className="font-inter tabular-nums">{bagCount}</span>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1520px] px-5 py-10 sm:px-8 lg:px-14 lg:py-16">
        <div className="grid gap-12 lg:grid-cols-12">
          {/* Left: High-Res Editorial Gallery */}
          <div className="lg:col-span-7">
            <div className="aspect-[3/4] max-h-[780px] w-full overflow-hidden bg-[#f5f5f2]">
              <img
                src={gallery[activeImg]!.src}
                alt={gallery[activeImg]!.alt}
                style={{ filter: activeImg < 2 ? color.filter : undefined }}
                className={`h-full w-full transition-all duration-500 ${gallery[activeImg]!.cls || "object-cover"}`}
              />
            </div>
            <div className="mt-4 grid grid-cols-3 gap-3">
              {gallery.map((item, i) => (
                <button
                  key={item.alt}
                  type="button"
                  onClick={() => setActiveImg(i)}
                  className={`aspect-[3/4] cursor-pointer overflow-hidden border transition-colors ${
                    i === activeImg
                      ? "border-[#000000]"
                      : "border-[#d4d4d0] opacity-70 hover:opacity-100"
                  }`}
                >
                  <img
                    src={item.src}
                    alt={item.alt}
                    className={`h-full w-full ${item.cls || "object-cover"}`}
                  />
                </button>
              ))}
            </div>
          </div>

          {/* Right: Sticky Product Details */}
          <div className="lg:col-span-5 lg:pt-2">
            <p className="font-inter text-[11px] tracking-[0.16em] text-[#777777] uppercase">
              Look {garment.look} — {garment.category}
            </p>
            <h1 className="font-bodoni mt-2 text-4xl leading-[1.04] sm:text-5xl">
              {garment.title}
            </h1>
            <p className="font-inter mt-2 text-sm text-[#777777]">{garment.subtitle}</p>

            <p className="font-inter tabular-nums mt-6 border-b border-[#d4d4d0] pb-6 text-2xl font-medium">
              {formatStudioInr(garment.pricePaise)}{" "}
              <span className="text-xs font-normal text-[#777777]">Incl. all taxes</span>
            </p>

            <p className="mt-6 text-sm leading-relaxed text-[#333333]">{garment.note}</p>

            {/* Colour Dots */}
            <div className="mt-8">
              <p className="font-inter mb-3 text-xs text-[#777777]">
                Colour: <span className="font-medium text-[#000000]">{color.name}</span>
              </p>
              <div className="flex gap-3">
                {garment.colors.map((c, idx) => (
                  <button
                    key={c.name}
                    type="button"
                    onClick={() => setColorIdx(idx)}
                    aria-label={c.name}
                    className={`flex h-10 w-10 cursor-pointer items-center justify-center rounded-full border ${
                      idx === colorIdx ? "border-[#000000]" : "border-transparent"
                    }`}
                  >
                    <span
                      className="h-6 w-6 rounded-full border border-black/15"
                      style={{ backgroundColor: c.hex }}
                    />
                  </button>
                ))}
              </div>
            </div>

            {/* Sizes + Size Guide */}
            <div className="mt-8">
              <div className="mb-3 flex items-center justify-between text-xs">
                <span className="text-[#777777]">
                  Size: <span className="font-medium text-[#000000]">{size}</span>
                </span>
                <button
                  type="button"
                  onClick={() => setSizeGuideOpen(true)}
                  className="inline-flex cursor-pointer items-center gap-1.5 underline underline-offset-4"
                >
                  <Ruler className="h-3.5 w-3.5" />
                  Size Guide
                </button>
              </div>
              <div className="grid grid-cols-5 gap-2">
                {garment.sizes.map((sz) => (
                  <button
                    key={sz}
                    type="button"
                    onClick={() => setSize(sz)}
                    className={`font-inter min-h-11 cursor-pointer border text-xs transition-colors ${
                      sz === size
                        ? "border-[#000000] bg-[#000000] text-[#ffffff]"
                        : "border-[#d4d4d0] hover:border-[#000000]"
                    }`}
                  >
                    {sz}
                  </button>
                ))}
              </div>
            </div>

            <button
              type="button"
              onClick={handleAdd}
              className="font-inter-tight mt-8 min-h-12 w-full cursor-pointer bg-[#000000] text-xs font-semibold tracking-[0.16em] text-[#ffffff] uppercase transition-colors hover:bg-[#222222]"
            >
              Add to Bag — {formatStudioInr(garment.pricePaise)}
            </button>

            <div className="mt-8 border-t border-[#d4d4d0] pt-6 text-xs leading-relaxed text-[#777777]">
              <p>
                Concept placeholder preview — actual fabric composition, garment care, and statutory
                Legal Metrology disclosures will populate dynamically from the catalog database.
              </p>
            </div>
          </div>
        </div>
      </main>

      <footer className="mt-20 bg-[#000000] py-16 text-[#ffffff]">
        <div className="mx-auto flex max-w-[1520px] flex-wrap items-center justify-between gap-8 px-5 sm:px-8 lg:px-14">
          <img
            src="/brand/aura-elite-lockup-white.png"
            alt="Aura Elite Clothing official lockup"
            className="h-24 w-auto"
          />
          <p className="font-inter-tight text-[11px] tracking-[0.22em] text-white/60 uppercase">
            Wear Your Aura.
          </p>
        </div>
      </footer>

      <AnimatePresence>
        {sizeGuideOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setSizeGuideOpen(false)}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md bg-[#ffffff] p-7 text-[#111111]"
            >
              <div className="flex items-center justify-between border-b border-[#d4d4d0] pb-4">
                <h2 className="font-bodoni text-2xl">Size Guide (Preview)</h2>
                <button
                  type="button"
                  onClick={() => setSizeGuideOpen(false)}
                  className="cursor-pointer p-1"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <p className="mt-4 text-xs leading-relaxed text-[#555555]">
                Exact garment measurement tables (inches / cm) will load per category from the Phase
                3 Size Guides database.
              </p>
              <button
                type="button"
                onClick={() => setSizeGuideOpen(false)}
                className="mt-6 min-h-10 w-full cursor-pointer bg-[#000000] text-xs tracking-[0.12em] text-[#ffffff] uppercase"
              >
                Close
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {toast && (
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 12 }}
            className="fixed right-6 bottom-6 z-50 flex items-center gap-2 bg-[#000000] px-5 py-3 text-xs text-[#ffffff]"
          >
            <Check className="h-3.5 w-3.5" />
            {toast}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

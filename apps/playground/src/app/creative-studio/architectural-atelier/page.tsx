"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useGSAP } from "@gsap/react";
import { AnimatePresence, motion } from "motion/react";
import { Check, Minus, Plus, ShoppingBag, X } from "lucide-react";
import { PhotographicRack } from "@/components/studio/photographic-rack";
import { STUDIO_GARMENTS, formatStudioInr, type StudioGarment } from "@/data/studio-catalog";

gsap.registerPlugin(ScrollTrigger, useGSAP);

interface BagItem {
  key: string;
  garment: StudioGarment;
  color: string;
  size: string;
  qty: number;
}

/**
 * Concept B — Architectural Atelier (Complete Customer-Facing Flagship Prototype).
 * Zero engineering labels, zero technical jargon. Pure Aura Elite luxury storefront.
 */
export default function ArchitecturalAtelierPage() {
  const scopeRef = useRef<HTMLDivElement>(null);
  const [bag, setBag] = useState<BagItem[]>([]);
  const [bagOpen, setBagOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const bagCount = bag.reduce((s, l) => s + l.qty, 0);
  const subtotal = bag.reduce((s, l) => s + l.garment.pricePaise * l.qty, 0);

  useGSAP(
    () => {
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
      gsap.to(".atelier-hero-bg", {
        yPercent: 7,
        scale: 1.04,
        ease: "none",
        scrollTrigger: {
          trigger: ".atelier-hero",
          start: "top top",
          end: "bottom top",
          scrub: 0.6,
        },
      });
    },
    { scope: scopeRef },
  );

  const handleAddToBag = (garment: StudioGarment, color: string, size: string) => {
    const key = `${garment.id}-${color}-${size}`;
    setBag((prev) => {
      const hit = prev.find((l) => l.key === key);
      if (hit) return prev.map((l) => (l.key === key ? { ...l, qty: l.qty + 1 } : l));
      return [...prev, { key, garment, color, size, qty: 1 }];
    });
    setToast(`${garment.title} added to bag`);
    window.setTimeout(() => setToast(null), 2400);
  };

  const adjustQty = (key: string, delta: number) => {
    setBag((prev) =>
      prev
        .map((l) => (l.key === key ? { ...l, qty: Math.max(0, l.qty + delta) } : l))
        .filter((l) => l.qty > 0),
    );
  };

  return (
    <div ref={scopeRef} className="min-h-screen bg-[#f7f5f0] text-[#181614]">
      {/* Refined Sticky Flagship Navigation */}
      <header className="sticky top-0 z-40 border-b border-[#181614]/10 bg-[#f7f5f0]/92 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-[1480px] items-center justify-between px-5 sm:px-8 lg:px-14">
          <Link href="/creative-studio" className="font-editorial whitespace-nowrap text-2xl">
            Aura Elite
          </Link>
          <nav
            aria-label="Primary navigation"
            className="hidden items-center gap-8 text-xs tracking-[0.08em] text-[#57524b] md:flex"
          >
            <a href="#atelier-rail" className="hover:text-[#181614]">
              New Arrivals
            </a>
            <a href="#wardrobe" className="hover:text-[#181614]">
              Collections
            </a>
            <a href="#craft" className="hover:text-[#181614]">
              Atelier Craft
            </a>
            <Link href="/creative-studio" className="text-[#8f7446] hover:text-[#181614]">
              Concepts
            </Link>
          </nav>
          <button
            type="button"
            onClick={() => setBagOpen(true)}
            aria-label={`Open shopping bag (${bagCount})`}
            className="flex min-h-11 cursor-pointer items-center gap-2 text-xs tracking-[0.06em]"
          >
            <ShoppingBag className="h-4 w-4" strokeWidth={1.4} />
            <span className="tabular-nums">{bagCount}</span>
          </button>
        </div>
      </header>

      {/* Sunlit Architectural Hero */}
      <section className="atelier-hero relative h-[calc(100vh-4rem)] min-h-[600px] w-full overflow-hidden">
        <img
          src="/studio/hero-architectural-atelier.jpg"
          alt="Aura Elite sunlit travertine flagship campaign"
          className="atelier-hero-bg absolute inset-0 h-full w-full object-cover object-[78%_15%] lg:object-right"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-t from-[#f7f5f0] via-[#f7f5f0]/65 to-transparent lg:bg-gradient-to-r lg:from-[#f7f5f0]/88 lg:via-[#f7f5f0]/40 lg:to-transparent"
        />

        <div className="relative z-10 mx-auto flex h-full max-w-[1480px] flex-col justify-end px-5 pb-12 sm:px-8 lg:justify-center lg:px-14 lg:pb-0">
          <p className="text-[11px] tracking-[0.18em] text-[#635d54] uppercase">
            Autumn / Winter Edition
          </p>
          <h1 className="font-editorial mt-4 max-w-[12ch] text-5xl leading-[0.99] tracking-tight sm:text-6xl lg:text-7xl">
            Quiet tailoring, bathed in daylight.
          </h1>
          <div className="my-7 h-px w-20 bg-[#b69a68]" />
          <p className="max-w-[42ch] text-sm leading-relaxed text-[#3f3b36] sm:text-base">
            Relaxed wool coats, unlined flax blazers, and liquid mulberry silk conceived for
            unhurried modern dressing.
          </p>
          <div className="mt-9 flex flex-wrap gap-4">
            <a
              href="#atelier-rail"
              className="inline-flex min-h-12 items-center bg-[#181614] px-8 text-xs tracking-[0.1em] text-[#f7f5f0] uppercase transition-colors hover:bg-[#312e2a]"
            >
              Browse the Rail
            </a>
            <a
              href="#wardrobe"
              className="inline-flex min-h-12 items-center border border-[#181614] bg-[#f7f5f0]/70 px-7 text-xs tracking-[0.1em] uppercase transition-colors hover:bg-[#181614] hover:text-[#f7f5f0]"
            >
              Shop Collection
            </a>
          </div>
        </div>
      </section>

      {/* Signature Interactive Showroom Clothing Rack (Photographic 2.5D) */}
      <div id="atelier-rail">
        <PhotographicRack
          garments={STUDIO_GARMENTS}
          theme="atelier"
          subtitle="Flagship Showroom"
          title="The Atelier Rail"
          onAddToBag={handleAddToBag}
        />
      </div>

      {/* Editorial Collection Presentation & Product Discovery */}
      <section id="wardrobe" className="mx-auto max-w-[1480px] px-5 py-24 sm:px-8 lg:px-14">
        <div className="mb-12 flex flex-wrap items-end justify-between gap-4 border-b border-[#181614]/12 pb-6">
          <div>
            <p className="text-[11px] tracking-[0.16em] text-[#6c655c] uppercase">
              Curated Wardrobe
            </p>
            <h2 className="font-editorial mt-2 text-4xl sm:text-5xl">Essential Silhouettes</h2>
          </div>
          <p className="max-w-[38ch] text-xs leading-relaxed text-[#6c655c]">
            Select any garment below to add straight to your bag, or drag along the sunlit rail
            above.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-8 sm:grid-cols-2 lg:grid-cols-4">
          {STUDIO_GARMENTS.slice(0, 4).map((g) => (
            <article key={g.id} className="group flex flex-col">
              <div className="aspect-[3/4] overflow-hidden bg-[#e8e3da]">
                <img
                  src={g.image}
                  alt={g.title}
                  className="h-full w-full object-cover transition-transform duration-700 group-hover:scale-[1.03]"
                />
              </div>
              <div className="mt-4 flex items-baseline justify-between gap-2">
                <h3 className="text-sm font-medium">{g.title}</h3>
                <span className="tabular-nums text-xs text-[#635d54]">
                  {formatStudioInr(g.pricePaise)}
                </span>
              </div>
              <p className="mt-1 text-xs text-[#6c655c]">{g.subtitle}</p>
              <button
                type="button"
                onClick={() => handleAddToBag(g, g.colors[0]!.name, g.sizes[1] ?? g.sizes[0]!)}
                className="mt-4 min-h-10 w-full cursor-pointer border border-[#181614]/25 text-[11px] tracking-[0.08em] uppercase transition-colors hover:border-[#181614] hover:bg-[#181614] hover:text-[#f7f5f0]"
              >
                Add to Bag
              </button>
            </article>
          ))}
        </div>
      </section>

      {/* Fabric & Craftsmanship Storytelling */}
      <section id="craft" className="border-y border-[#181614]/10 bg-[#ece7de]">
        <div className="mx-auto grid max-w-[1480px] gap-12 px-5 py-20 sm:px-8 lg:grid-cols-12 lg:items-center lg:px-14 lg:py-28">
          <div className="lg:col-span-7">
            <div className="aspect-[16/10] overflow-hidden bg-[#ddd7cc]">
              <img
                src="/studio/fabric-macro-linen.jpg"
                alt="Hand-basted raw linen and wool cloth close-up"
                className="h-full w-full object-cover"
              />
            </div>
          </div>
          <div className="lg:col-span-5">
            <p className="text-[11px] tracking-[0.16em] text-[#6c655c] uppercase">
              Material Provenance
            </p>
            <h2 className="font-editorial mt-3 text-4xl leading-tight sm:text-5xl">
              Honest cloth, finished slowly.
            </h2>
            <p className="mt-5 text-sm leading-relaxed text-[#4f4a43]">
              Every silhouette begins with natural fibres — long-staple flax, brushed wool twill,
              and fluid mulberry silk — chosen for how they soften and drape across seasons rather
              than shine under harsh lights.
            </p>
            <div className="mt-8 space-y-3 border-t border-[#181614]/12 pt-6 text-xs text-[#4f4a43]">
              <p>Complimentary insured shipping across India above ₹1,999</p>
              <p>Easy 7-day exchanges and returns from delivery</p>
              <p>Dispatched in breathable cotton garment bags</p>
            </div>
          </div>
        </div>
      </section>

      {/* Editorial Footer */}
      <footer className="bg-[#181614] py-16 text-[#f7f5f0]">
        <div className="mx-auto grid max-w-[1480px] gap-10 px-5 sm:px-8 lg:grid-cols-12 lg:px-14">
          <div className="lg:col-span-5">
            <p className="font-editorial text-3xl">Aura Elite</p>
            <p className="mt-3 max-w-[38ch] text-xs leading-relaxed text-white/60">
              Contemporary Indian luxury tailoring crafted for calm everyday rituals.
            </p>
          </div>
          <div className="grid grid-cols-2 gap-8 text-xs text-white/70 sm:grid-cols-3 lg:col-span-7">
            <div className="space-y-2.5">
              <p className="text-white/40 uppercase tracking-[0.1em]">Shop</p>
              <p>Outerwear</p>
              <p>Tailoring</p>
              <p>Knitwear</p>
              <p>Evening</p>
            </div>
            <div className="space-y-2.5">
              <p className="text-white/40 uppercase tracking-[0.1em]">Atelier</p>
              <p>Materials</p>
              <p>Care Guide</p>
              <p>Size Guide</p>
            </div>
            <div className="space-y-2.5">
              <p className="text-white/40 uppercase tracking-[0.1em]">Preview</p>
              <Link href="/creative-studio" className="block hover:text-white">
                All 3 Concepts
              </Link>
              <Link href="/creative-studio/rack-lab" className="block hover:text-white">
                Rack Comparison
              </Link>
            </div>
          </div>
        </div>
        <div className="mx-auto mt-12 flex max-w-[1480px] flex-wrap justify-between gap-4 border-t border-white/10 px-5 pt-6 text-[11px] text-white/45 sm:px-8 lg:px-14">
          <span>© Aura Elite Clothing</span>
          <span>Temporary concept photography for creative direction review</span>
        </div>
      </footer>

      {/* Slide-Over Shopping Bag Drawer */}
      <AnimatePresence>
        {bagOpen && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setBagOpen(false)}
              className="fixed inset-0 z-50 bg-black/45"
            />
            <motion.aside
              role="dialog"
              aria-modal="true"
              aria-label="Shopping bag"
              initial={{ x: "100%" }}
              animate={{ x: 0 }}
              exit={{ x: "100%" }}
              transition={{ duration: 0.36, ease: [0.16, 1, 0.3, 1] }}
              className="fixed top-0 right-0 z-50 flex h-full w-full max-w-md flex-col bg-[#f7f5f0] text-[#181614]"
            >
              <div className="flex items-center justify-between border-b border-[#181614]/12 px-6 py-5">
                <h2 className="font-editorial text-2xl">Your Bag ({bagCount})</h2>
                <button
                  type="button"
                  onClick={() => setBagOpen(false)}
                  aria-label="Close bag"
                  className="cursor-pointer p-2"
                >
                  <X className="h-4 w-4" strokeWidth={1.5} />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto px-6 py-4">
                {bag.length === 0 ? (
                  <p className="py-16 text-center text-sm text-[#6c655c]">
                    Select a piece from the rail or collection to begin.
                  </p>
                ) : (
                  <ul className="divide-y divide-[#181614]/10">
                    {bag.map((line) => (
                      <li key={line.key} className="flex gap-4 py-4">
                        <img
                          src={line.garment.image}
                          alt={line.garment.title}
                          className="h-24 w-18 object-cover"
                        />
                        <div className="flex flex-1 flex-col justify-between">
                          <div>
                            <p className="text-sm font-medium">{line.garment.title}</p>
                            <p className="text-xs text-[#6c655c]">
                              {line.color} · Size {line.size}
                            </p>
                          </div>
                          <div className="flex items-center justify-between">
                            <div className="flex items-center border border-[#181614]/20">
                              <button
                                type="button"
                                onClick={() => adjustQty(line.key, -1)}
                                className="flex h-7 w-7 cursor-pointer items-center justify-center"
                              >
                                <Minus className="h-3 w-3" />
                              </button>
                              <span className="tabular-nums w-6 text-center text-xs">
                                {line.qty}
                              </span>
                              <button
                                type="button"
                                onClick={() => adjustQty(line.key, 1)}
                                className="flex h-7 w-7 cursor-pointer items-center justify-center"
                              >
                                <Plus className="h-3 w-3" />
                              </button>
                            </div>
                            <span className="tabular-nums text-xs font-medium">
                              {formatStudioInr(line.garment.pricePaise * line.qty)}
                            </span>
                          </div>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="border-t border-[#181614]/12 p-6">
                <div className="mb-4 flex justify-between text-sm font-medium">
                  <span>Subtotal</span>
                  <span className="tabular-nums">{formatStudioInr(subtotal)}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setBagOpen(false)}
                  className="min-h-12 w-full cursor-pointer bg-[#181614] text-xs tracking-[0.1em] text-[#f7f5f0] uppercase"
                >
                  Continue to Checkout
                </button>
              </div>
            </motion.aside>
          </>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {toast && (
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 12 }}
            className="fixed right-6 bottom-6 z-50 flex items-center gap-2 bg-[#181614] px-5 py-3 text-xs text-[#f7f5f0]"
          >
            <Check className="h-3.5 w-3.5 text-[#b69a68]" />
            {toast}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

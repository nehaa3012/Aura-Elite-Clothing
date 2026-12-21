"use client";

import { useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "motion/react";
import { SiteHeader } from "@/components/site-header";
import { PLAYGROUND_GARMENTS } from "@/data/catalog";
import { formatInrFromPaise } from "@/lib/format-price";

type ConceptTab = "INDEX" | "CUTTING_TABLE" | "RUNWAY";

export default function ConceptsPreviewPage() {
  const [tab, setTab] = useState<ConceptTab>("INDEX");
  const [hoveredIdx, setHoveredIdx] = useState(0);
  const [shopLookOpen, setShopLookOpen] = useState(false);

  const isDark = tab === "RUNWAY";
  const activePiece = PLAYGROUND_GARMENTS[hoveredIdx] ?? PLAYGROUND_GARMENTS[0]!;

  return (
    <div
      className={`min-h-screen transition-colors duration-300 ${
        isDark ? "dark-surface bg-espresso text-ivory" : "bg-ivory text-obsidian"
      }`}
    >
      <SiteHeader dark={isDark} />

      <main className="mx-auto max-w-[1440px] px-4 py-10 sm:px-6 lg:px-12">
        <div
          className={`mb-10 flex flex-wrap items-end justify-between gap-4 border-b pb-6 ${
            isDark ? "border-hairline-dark" : "border-hairline"
          }`}
        >
          <div>
            <p
              className={`text-[11px] tracking-[0.08em] uppercase ${
                isDark ? "text-muted-gold" : "text-neutral-gray"
              }`}
            >
              Full-Site Multi-Concept Allocation
            </p>
            <h1 className="font-editorial mt-1 text-4xl sm:text-5xl">
              Concepts 4, 5 &amp; 6 Live Preview
            </h1>
          </div>

          <div
            className={`flex border ${isDark ? "border-hairline-dark" : "border-hairline bg-pure-white"}`}
          >
            {(
              [
                ["INDEX", "4. Split Index (/collections)"],
                ["CUTTING_TABLE", "5. Cutting Table (/craft)"],
                ["RUNWAY", "6. Runway (/runway)"],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setTab(key)}
                className={`min-h-10 cursor-pointer px-4 text-xs transition-colors ${
                  tab === key
                    ? isDark
                      ? "bg-ivory text-obsidian"
                      : "bg-obsidian text-ivory"
                    : isDark
                      ? "text-ivory/70 hover:text-ivory"
                      : "text-neutral-gray hover:text-obsidian"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {/* Concept 4: Split Editorial / Brutalist Index */}
        {tab === "INDEX" && (
          <section className="grid gap-10 lg:grid-cols-12 lg:items-start">
            <div className="divide-y divide-hairline border-y border-hairline lg:col-span-7">
              {PLAYGROUND_GARMENTS.map((g, idx) => {
                const active = idx === hoveredIdx;
                return (
                  <button
                    key={g.id}
                    type="button"
                    onMouseEnter={() => setHoveredIdx(idx)}
                    onFocus={() => setHoveredIdx(idx)}
                    onClick={() => setHoveredIdx(idx)}
                    className={`flex w-full cursor-pointer items-baseline justify-between gap-4 py-6 text-left transition-colors ${
                      active ? "text-obsidian" : "text-neutral-gray hover:text-obsidian"
                    }`}
                  >
                    <div className="flex items-baseline gap-5">
                      <span className="tabular-nums text-xs">{g.lookNumber}</span>
                      <span className="font-editorial text-3xl sm:text-4xl">{g.title}</span>
                    </div>
                    <span className="tabular-nums text-xs">{formatInrFromPaise(g.pricePaise)}</span>
                  </button>
                );
              })}
            </div>

            <div className="lg:col-span-5">
              <div className="aspect-[3/4] overflow-hidden border border-hairline bg-stone">
                <AnimatePresence mode="wait">
                  <motion.img
                    key={activePiece.id}
                    src={activePiece.posterUrl}
                    alt={activePiece.title}
                    initial={{ opacity: 0.2, scale: 1.03 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0.2 }}
                    transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
                    className="h-full w-full object-cover"
                  />
                </AnimatePresence>
              </div>
              <div className="mt-4 flex items-center justify-between text-xs">
                <span className="text-neutral-gray">{activePiece.fabric}</span>
                <Link
                  href={`/viewer-360-poc?item=${activePiece.slug}`}
                  className="underline underline-offset-4"
                >
                  Open 360° Viewer
                </Link>
              </div>
            </div>
          </section>
        )}

        {/* Concept 5: Tailor's Cutting Table (Material-First) */}
        {tab === "CUTTING_TABLE" && (
          <section className="grid gap-px bg-hairline md:grid-cols-2">
            {PLAYGROUND_GARMENTS.map((g) => (
              <article key={g.id} className="grid gap-6 bg-ivory p-8 sm:grid-cols-12">
                <div className="aspect-[3/4] overflow-hidden bg-stone sm:col-span-5">
                  <img src={g.posterUrl} alt={g.title} className="h-full w-full object-cover" />
                </div>
                <div className="flex flex-col justify-between sm:col-span-7">
                  <div>
                    <p className="text-[11px] tracking-[0.08em] text-neutral-gray uppercase">
                      Textile Study · {g.origin}
                    </p>
                    <h2 className="font-editorial mt-2 text-3xl">{g.title}</h2>
                    <p className="mt-3 text-sm leading-relaxed text-neutral-gray">
                      {g.description}
                    </p>
                  </div>
                  <div className="mt-6 grid grid-cols-2 gap-4 border-t border-hairline pt-4 text-xs">
                    <div>
                      <span className="block text-neutral-gray">Weight</span>
                      <span className="tabular-nums font-medium">{g.gsm} GSM</span>
                    </div>
                    <div>
                      <span className="block text-neutral-gray">Swatches</span>
                      <div className="mt-1 flex gap-1.5">
                        {g.swatches.map((sw) => (
                          <span
                            key={sw.code}
                            title={sw.label}
                            className="h-4 w-4 rounded-full border border-obsidian/20"
                            style={{ backgroundColor: sw.hex }}
                          />
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              </article>
            ))}
          </section>
        )}

        {/* Concept 6: Runway Sequence (Dark Espresso Editorial) */}
        {tab === "RUNWAY" && (
          <section className="space-y-12">
            <div className="grid gap-8 border-b border-hairline-dark pb-12 lg:grid-cols-12 lg:items-center">
              <div className="lg:col-span-5">
                <p className="tabular-nums text-xs tracking-[0.12em] text-muted-gold uppercase">
                  Capsule Drop 01 · Shop the Look
                </p>
                <h2 className="font-editorial mt-3 text-5xl leading-tight">
                  Evening Tailoring Sequence
                </h2>
                <p className="mt-4 text-sm leading-relaxed text-ivory/70">
                  Sequential vertical look plates pair full silhouettes with an instant multi-item
                  drawer to raise AOV without interrupting runway pacing.
                </p>
                <button
                  type="button"
                  onClick={() => setShopLookOpen(true)}
                  className="mt-8 min-h-12 cursor-pointer border border-ivory px-7 text-xs tracking-[0.08em] text-ivory uppercase transition-colors hover:bg-ivory hover:text-obsidian"
                >
                  Shop This Look (2 Pieces)
                </button>
              </div>
              <div className="grid grid-cols-2 gap-4 lg:col-span-7">
                {PLAYGROUND_GARMENTS.filter((_, i) => i === 0 || i === 2).map((g) => (
                  <div key={g.id}>
                    <div className="aspect-[3/4] overflow-hidden bg-charcoal">
                      <img src={g.posterUrl} alt={g.title} className="h-full w-full object-cover" />
                    </div>
                    <p className="tabular-nums mt-2 text-xs text-muted-gold">
                      Look {g.lookNumber} — {formatInrFromPaise(g.pricePaise)}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          </section>
        )}
      </main>

      <AnimatePresence>
        {shopLookOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setShopLookOpen(false)}
            className="fixed inset-0 z-50 flex justify-end bg-obsidian/60"
          >
            <motion.div
              initial={{ x: "100%" }}
              animate={{ x: 0 }}
              exit={{ x: "100%" }}
              transition={{ duration: 0.32, ease: [0.16, 1, 0.3, 1] }}
              onClick={(e) => e.stopPropagation()}
              className="flex h-full w-full max-w-md flex-col border-l border-hairline-dark bg-espresso p-6 text-ivory"
            >
              <div className="flex items-center justify-between border-b border-hairline-dark pb-4">
                <h3 className="font-editorial text-2xl">Shop Look 01</h3>
                <button
                  type="button"
                  onClick={() => setShopLookOpen(false)}
                  className="cursor-pointer text-xs text-ivory/70 hover:text-ivory"
                >
                  Close
                </button>
              </div>
              <div className="mt-6 space-y-6">
                {PLAYGROUND_GARMENTS.filter((_, i) => i === 0 || i === 2).map((g) => (
                  <div key={g.id} className="flex gap-4">
                    <img src={g.posterUrl} alt={g.title} className="h-28 w-20 object-cover" />
                    <div className="flex flex-1 flex-col justify-between">
                      <div>
                        <p className="text-sm font-medium">{g.title}</p>
                        <p className="tabular-nums text-xs text-muted-gold">
                          {formatInrFromPaise(g.pricePaise)}
                        </p>
                      </div>
                      <Link
                        href={`/viewer-360-poc?item=${g.slug}`}
                        className="text-xs underline underline-offset-4 text-ivory/80 hover:text-ivory"
                      >
                        Select size &amp; view 360°
                      </Link>
                    </div>
                  </div>
                ))}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useGSAP } from "@gsap/react";
import { AnimatePresence, motion } from "motion/react";
import { Check, ShoppingBag } from "lucide-react";
import { PhotographicRack } from "@/components/studio/photographic-rack";
import { STUDIO_GARMENTS, formatStudioInr, type StudioGarment } from "@/data/studio-catalog";

gsap.registerPlugin(ScrollTrigger, useGSAP);

/**
 * Concept C — Urban Archive (Contemporary Luxury Streetwear / Brutalist Editorial).
 * Zero engineering labels. Completely different typography, rhythm, palette & rack styling.
 */
export default function UrbanArchivePage() {
  const scopeRef = useRef<HTMLDivElement>(null);
  const [bagCount, setBagCount] = useState(0);
  const [toast, setToast] = useState<string | null>(null);

  useGSAP(
    () => {
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
      gsap.to(".archive-marquee", {
        xPercent: -25,
        ease: "none",
        scrollTrigger: {
          trigger: ".archive-marquee-wrap",
          start: "top bottom",
          end: "bottom top",
          scrub: 0.4,
        },
      });
    },
    { scope: scopeRef },
  );

  const handleAdd = (g: StudioGarment, color: string, size: string) => {
    setBagCount((c) => c + 1);
    setToast(`${g.title} — ${color}, ${size}`);
    window.setTimeout(() => setToast(null), 2400);
  };

  return (
    <div ref={scopeRef} className="font-inter-tight min-h-screen bg-[#e7e6e1] text-[#111112]">
      {/* Brutalist Hairline Top Bar */}
      <header className="sticky top-0 z-40 border-b border-[#111112] bg-[#e7e6e1]/95 backdrop-blur-sm">
        <div className="mx-auto flex h-14 max-w-[1520px] items-center justify-between px-4 sm:px-6 lg:px-10">
          <Link
            href="/creative-studio"
            className="font-syne text-lg font-extrabold tracking-tight uppercase"
          >
            Aura Elite
          </Link>
          <nav className="hidden items-center gap-7 text-[11px] font-medium tracking-[0.1em] uppercase md:flex">
            <a href="#archive-rail" className="hover:underline underline-offset-4">
              Rail
            </a>
            <a href="#looks" className="hover:underline underline-offset-4">
              Archive
            </a>
            <Link href="/creative-studio" className="text-[#5d6065] hover:text-[#111112]">
              Concepts
            </Link>
          </nav>
          <div className="flex items-center gap-2 text-xs font-medium">
            <ShoppingBag className="h-4 w-4" strokeWidth={1.6} />
            <span className="tabular-nums">{bagCount}</span>
          </div>
        </div>
      </header>

      {/* Asymmetric Steel & Concrete Hero */}
      <section className="grid min-h-[82vh] border-b border-[#111112] lg:grid-cols-12">
        <div className="flex flex-col justify-between p-5 sm:p-8 lg:col-span-5 lg:border-r lg:border-[#111112] lg:p-12">
          <div className="flex items-center justify-between text-[11px] font-medium tracking-[0.12em] uppercase">
            <span>AW26 Edition</span>
            <span>Bengaluru / Mumbai</span>
          </div>

          <div className="my-12 lg:my-0">
            <h1 className="font-syne text-5xl leading-[0.9] font-extrabold tracking-[-0.04em] uppercase sm:text-6xl xl:text-[5.25rem]">
              Raw
              <br />
              Utility
              <br />
              Archive
            </h1>
            <p className="mt-6 max-w-[38ch] text-sm leading-relaxed text-[#3a3c40]">
              Oversized technical outerwear, dry wool trousers, and architectural knitwear built for
              concrete daylight and heavy transit.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <a
                href="#archive-rail"
                className="inline-flex min-h-12 items-center bg-[#111112] px-7 text-[11px] font-semibold tracking-[0.12em] text-[#e7e6e1] uppercase hover:bg-[#2a2b2f]"
              >
                Pull the Rail
              </a>
              <a
                href="#looks"
                className="inline-flex min-h-12 items-center border border-[#111112] px-6 text-[11px] font-semibold tracking-[0.12em] uppercase hover:bg-[#111112] hover:text-[#e7e6e1]"
              >
                View Index
              </a>
            </div>
          </div>

          <div className="flex items-center justify-between border-t border-[#111112]/25 pt-4 text-[11px] text-[#575a60]">
            <span>05 Core Silhouettes</span>
            <span>Limited Run</span>
          </div>
        </div>

        <div className="relative min-h-[420px] overflow-hidden bg-[#cfd1d4] lg:col-span-7">
          <img
            src="/studio/hero-urban-archive.jpg"
            alt="Aura Elite Urban Archive outerwear editorial"
            className="h-full w-full object-cover object-right"
          />
        </div>
      </section>

      {/* Scroll-Velocity Kinetic Typography Band */}
      <div className="archive-marquee-wrap overflow-hidden border-b border-[#111112] bg-[#111112] py-4 text-[#e7e6e1]">
        <div className="archive-marquee font-syne flex whitespace-nowrap text-xl font-bold tracking-[0.12em] uppercase sm:text-3xl">
          <span className="pr-12">Heavyweight Tailoring</span>
          <span className="pr-12 text-[#80848a]">/</span>
          <span className="pr-12">AW26 Archive</span>
          <span className="pr-12 text-[#80848a]">/</span>
          <span className="pr-12">Storm Flap Outerwear</span>
          <span className="pr-12 text-[#80848a]">/</span>
          <span className="pr-12">Heavyweight Tailoring</span>
          <span className="pr-12 text-[#80848a]">/</span>
          <span className="pr-12">AW26 Archive</span>
        </div>
      </div>

      {/* Staggered Offset Steel-Rail Clothing Rack */}
      <div id="archive-rail" className="border-b border-[#111112]">
        <PhotographicRack
          garments={STUDIO_GARMENTS}
          theme="archive"
          subtitle="Index Rail"
          title="Drop 01"
          onAddToBag={handleAdd}
        />
      </div>

      {/* Asymmetric Staggered Contact-Sheet Grid */}
      <section id="looks" className="mx-auto max-w-[1520px] px-4 py-20 sm:px-6 lg:px-10">
        <div className="mb-10 flex items-end justify-between border-b border-[#111112] pb-4">
          <h2 className="font-syne text-3xl font-bold uppercase sm:text-5xl">Look Index</h2>
          <span className="tabular-nums text-xs text-[#575a60]">01 — 04</span>
        </div>

        <div className="grid gap-6 md:grid-cols-12">
          {STUDIO_GARMENTS.slice(0, 4).map((g, i) => {
            const spanClass =
              i === 0
                ? "md:col-span-5"
                : i === 1
                  ? "md:col-span-7"
                  : i === 2
                    ? "md:col-span-6"
                    : "md:col-span-6";
            const imgAspect = i === 1 ? "aspect-[16/10]" : "aspect-[4/5]";
            return (
              <article
                key={g.id}
                className={`${spanClass} group border border-[#111112]/15 bg-[#eeede8]`}
              >
                <div className={`${imgAspect} overflow-hidden bg-[#dfded8]`}>
                  <img
                    src={g.image}
                    alt={g.title}
                    className="h-full w-full object-cover transition-transform duration-700 group-hover:scale-[1.04]"
                  />
                </div>
                <div className="flex items-center justify-between border-t border-[#111112]/15 p-4">
                  <div>
                    <span className="tabular-nums text-[10px] text-[#575a60]">{g.look}</span>
                    <h3 className="text-sm font-semibold">{g.title}</h3>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="tabular-nums text-xs">{formatStudioInr(g.pricePaise)}</span>
                    <button
                      type="button"
                      onClick={() => handleAdd(g, g.colors[0]!.name, g.sizes[1] ?? g.sizes[0]!)}
                      className="cursor-pointer bg-[#111112] px-3 py-2 text-[10px] font-semibold tracking-[0.1em] text-[#e7e6e1] uppercase hover:bg-[#313338]"
                    >
                      Add
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      <footer className="border-t border-[#111112] bg-[#111112] py-12 text-[#e7e6e1]">
        <div className="mx-auto flex max-w-[1520px] flex-wrap items-center justify-between gap-4 px-4 text-xs sm:px-6 lg:px-10">
          <span className="font-syne text-lg font-bold uppercase">Aura Elite</span>
          <span className="text-white/55">Temporary concept imagery · AW26 preview</span>
          <Link href="/creative-studio" className="underline underline-offset-4">
            Switch Concept
          </Link>
        </div>
      </footer>

      <AnimatePresence>
        {toast && (
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 12 }}
            className="fixed right-5 bottom-5 z-50 flex items-center gap-2 bg-[#111112] px-4 py-3 text-xs text-[#e7e6e1]"
          >
            <Check className="h-3.5 w-3.5" />
            {toast}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

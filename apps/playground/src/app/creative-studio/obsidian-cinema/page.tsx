"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useGSAP } from "@gsap/react";
import { Check, ShoppingBag } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { PhotographicRack } from "@/components/studio/photographic-rack";
import { STUDIO_GARMENTS, formatStudioInr, type StudioGarment } from "@/data/studio-catalog";

gsap.registerPlugin(ScrollTrigger, useGSAP);

export default function ObsidianCinemaPage() {
  const scopeRef = useRef<HTMLDivElement>(null);
  const [bagCount, setBagCount] = useState(0);
  const [toast, setToast] = useState<string | null>(null);

  useGSAP(
    () => {
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
      gsap.to(".cinema-hero-img", {
        scale: 1.09,
        yPercent: 8,
        ease: "none",
        scrollTrigger: {
          trigger: ".cinema-hero",
          start: "top top",
          end: "bottom top",
          scrub: 0.7,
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
    <div ref={scopeRef} className="font-inter-tight min-h-screen bg-[#080809] text-[#f0ece4]">
      {/* Floating Cinema Navigation */}
      <header className="fixed top-0 right-0 left-0 z-40 border-b border-white/10 bg-[#080809]/65 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-[1480px] items-center justify-between px-5 sm:px-8 lg:px-14">
          <Link href="/creative-studio" className="font-bodoni text-2xl tracking-[0.04em]">
            AURA ELITE
          </Link>
          <nav className="hidden items-center gap-9 text-[11px] tracking-[0.14em] text-white/70 uppercase md:flex">
            <a href="#rack" className="hover:text-white">
              Collection
            </a>
            <a href="#campaign" className="hover:text-white">
              Campaign
            </a>
            <a href="#atelier" className="hover:text-white">
              Craft
            </a>
            <Link href="/creative-studio" className="text-[#b69a68] hover:text-[#f0ece4]">
              Concepts
            </Link>
          </nav>
          <div className="flex items-center gap-2 text-xs">
            <ShoppingBag className="h-4 w-4 text-[#f0ece4]" strokeWidth={1.3} />
            <span className="tabular-nums">{bagCount}</span>
          </div>
        </div>
      </header>

      {/* Full-Bleed Chiaroscuro Cinema Hero */}
      <section className="cinema-hero relative h-screen min-h-[680px] w-full overflow-hidden">
        <img
          src="/studio/hero-obsidian-cinema.jpg"
          alt="Aura Elite monochrome autumn winter campaign"
          className="cinema-hero-img absolute inset-0 h-full w-full object-cover object-center"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-r from-[#080809]/85 via-[#080809]/35 to-transparent"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-t from-[#080809] via-transparent to-[#080809]/35"
        />

        <div className="relative z-10 mx-auto flex h-full max-w-[1480px] flex-col justify-end px-5 pb-16 sm:px-8 lg:px-14 lg:pb-24">
          <p className="text-[11px] tracking-[0.22em] text-[#b69a68] uppercase">
            Autumn / Winter Campaign
          </p>
          <h1 className="font-bodoni mt-4 max-w-[11ch] text-6xl leading-[0.94] tracking-[-0.02em] sm:text-7xl lg:text-[7.5rem]">
            Shadow
            <br />
            <span className="italic font-normal">&amp; Form.</span>
          </h1>
          <div className="mt-9 flex flex-wrap items-center gap-5">
            <a
              href="#rack"
              className="inline-flex min-h-12 items-center bg-[#f0ece4] px-8 text-[11px] font-medium tracking-[0.16em] text-[#080809] uppercase transition-colors hover:bg-white"
            >
              Enter the Rail
            </a>
            <a
              href="#campaign"
              className="inline-flex min-h-12 items-center border-b border-white/40 px-1 text-[11px] tracking-[0.16em] text-white/80 uppercase hover:border-white hover:text-white"
            >
              Watch Chapter
            </a>
          </div>
        </div>
      </section>

      {/* Dramatic Spotlighted Interactive Clothing Rack */}
      <div id="rack">
        <PhotographicRack
          garments={STUDIO_GARMENTS}
          theme="cinema"
          subtitle="Private Viewing Rail"
          title="Nocturne Tailoring"
          onAddToBag={handleAdd}
        />
      </div>

      {/* Widescreen Editorial Diptych */}
      <section id="campaign" className="mx-auto max-w-[1480px] px-5 py-24 sm:px-8 lg:px-14">
        <div className="grid gap-10 lg:grid-cols-12 lg:items-center">
          <div className="lg:col-span-5">
            <p className="text-[11px] tracking-[0.2em] text-[#b69a68] uppercase">Film Still 02</p>
            <h2 className="font-bodoni mt-4 text-4xl leading-[1.06] sm:text-5xl">
              Severe line.
              <br />
              Silent weight.
            </h2>
            <p className="mt-5 max-w-[44ch] text-sm leading-relaxed text-white/65">
              Heavyweight wool overcoats sculpted to hold their silhouette through cavernous
              concrete halls and late monsoon nights alike.
            </p>
            <div className="mt-8 grid grid-cols-2 gap-6 border-t border-white/12 pt-6 text-xs">
              <div>
                <p className="text-white/45">Signature Piece</p>
                <p className="mt-1">Double-Breasted Overcoat</p>
              </div>
              <div>
                <p className="text-white/45">From</p>
                <p className="tabular-nums mt-1">{formatStudioInr(3290000)}</p>
              </div>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4 lg:col-span-7">
            <div className="aspect-[3/4] overflow-hidden bg-[#141416]">
              <img
                src="/studio/garment-coat-black.jpg"
                alt="Double-Breasted Overcoat"
                className="h-full w-full object-cover brightness-[0.88]"
              />
            </div>
            <div className="aspect-[3/4] overflow-hidden bg-[#141416] lg:mt-12">
              <img
                src="/studio/garment-dress-champagne.jpg"
                alt="Bias-Cut Silk Dress"
                className="h-full w-full object-cover brightness-[0.88]"
              />
            </div>
          </div>
        </div>
      </section>

      {/* Dark Macro Material Craft */}
      <section id="atelier" className="relative h-[68vh] min-h-[480px] overflow-hidden">
        <img
          src="/studio/fabric-macro-linen.jpg"
          alt="Macro woven textile texture"
          className="h-full w-full object-cover brightness-[0.52] contrast-110"
        />
        <div className="absolute inset-0 flex items-end bg-gradient-to-t from-[#080809] via-[#080809]/30 to-transparent">
          <div className="mx-auto w-full max-w-[1480px] px-5 pb-16 sm:px-8 lg:px-14">
            <p className="text-[11px] tracking-[0.2em] text-[#b69a68] uppercase">Material Study</p>
            <h2 className="font-bodoni mt-2 max-w-[16ch] text-4xl sm:text-6xl">
              Woven to age in darkness and light.
            </h2>
          </div>
        </div>
      </section>

      <footer className="border-t border-white/10 py-14">
        <div className="mx-auto flex max-w-[1480px] flex-wrap items-center justify-between gap-6 px-5 text-xs text-white/55 sm:px-8 lg:px-14">
          <span className="font-bodoni text-xl text-[#f0ece4]">AURA ELITE</span>
          <span>Temporary concept photography · Placeholder direction preview</span>
          <Link href="/creative-studio" className="underline underline-offset-4 hover:text-white">
            Switch Concept
          </Link>
        </div>
      </footer>

      <AnimatePresence>
        {toast && (
          <motion.div
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 14 }}
            className="fixed right-6 bottom-6 z-50 flex items-center gap-2 border border-white/20 bg-[#141416] px-5 py-3 text-xs text-[#f0ece4]"
          >
            <Check className="h-3.5 w-3.5 text-[#b69a68]" />
            Added: {toast}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

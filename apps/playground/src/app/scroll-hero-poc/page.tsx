"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useGSAP } from "@gsap/react";
import Lenis from "lenis";
import { SiteHeader } from "@/components/site-header";
import { PLAYGROUND_GARMENTS } from "@/data/catalog";
import { formatInrFromPaise } from "@/lib/format-price";

gsap.registerPlugin(ScrollTrigger, useGSAP);

export default function ScrollHeroPocPage() {
  const scopeRef = useRef<HTMLDivElement>(null);
  const [lenisEnabled, setLenisEnabled] = useState(true);
  const [reducedSim, setReducedSim] = useState(false);

  // Desktop-only Lenis synced cleanly to GSAP ticker (ADR-014)
  useEffect(() => {
    const prefersReduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const isCoarse = window.matchMedia("(pointer: coarse)").matches;
    if (!lenisEnabled || reducedSim || prefersReduced || isCoarse) return;

    const lenis = new Lenis({
      duration: 1.05,
      easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
      smoothWheel: true,
    });

    const onScroll = () => ScrollTrigger.update();
    lenis.on("scroll", onScroll);
    const raf = (time: number) => lenis.raf(time * 1000);
    gsap.ticker.add(raf);
    gsap.ticker.lagSmoothing(0);

    return () => {
      lenis.off("scroll", onScroll);
      gsap.ticker.remove(raf);
      lenis.destroy();
    };
  }, [lenisEnabled, reducedSim]);

  // Automatic gsap.Context cleanup on unmount or reduced-motion toggle
  useGSAP(
    () => {
      const prefersReduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      if (reducedSim || prefersReduced) {
        gsap.set(".hero-parallax, .chapter-plate, .reveal-line, .hero-rule", {
          clearProps: "all",
        });
        return;
      }

      gsap.from(".hero-rule", {
        scaleX: 0,
        transformOrigin: "left center",
        duration: 0.9,
        ease: "power3.out",
      });

      gsap.to(".hero-parallax", {
        yPercent: 12,
        scale: 1.05,
        ease: "none",
        scrollTrigger: {
          trigger: ".hero-stage",
          start: "top top",
          end: "bottom top",
          scrub: 0.6,
        },
      });

      gsap.utils.toArray<HTMLElement>(".chapter-plate").forEach((el) => {
        gsap.from(el, {
          y: 28,
          opacity: 0.85,
          duration: 0.75,
          ease: "power3.out",
          scrollTrigger: {
            trigger: el,
            start: "top 86%",
            end: "top 40%",
            scrub: 0.4,
          },
        });
      });
    },
    { scope: scopeRef, dependencies: [reducedSim], revertOnUpdate: true },
  );

  return (
    <div ref={scopeRef} className="min-h-screen bg-ivory text-obsidian">
      <SiteHeader />

      {/* Minimal QA toggle strip */}
      <div className="border-b border-hairline bg-pure-white">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-3 px-4 py-2.5 text-xs sm:px-6 lg:px-12">
          <span className="text-neutral-gray">
            ADR-014 Motion Stack: CSS + GSAP ScrollTrigger + desktop-only Lenis
          </span>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setLenisEnabled((v) => !v)}
              className={`cursor-pointer border px-3 py-1 transition-colors ${
                lenisEnabled && !reducedSim
                  ? "border-obsidian bg-obsidian text-ivory"
                  : "border-hairline text-obsidian"
              }`}
            >
              Lenis: {lenisEnabled && !reducedSim ? "On (Desktop)" : "Native Scroll"}
            </button>
            <button
              type="button"
              onClick={() => setReducedSim((v) => !v)}
              className={`cursor-pointer border px-3 py-1 transition-colors ${
                reducedSim
                  ? "border-obsidian bg-obsidian text-ivory"
                  : "border-hairline text-obsidian"
              }`}
            >
              Reduced Motion: {reducedSim ? "Simulated" : "Off"}
            </button>
          </div>
        </div>
      </div>

      {/* Chapter 0: SSR-first Cinematic Hero (Readable immediately on frame 1 — zero opacity:0 trap) */}
      <section className="hero-stage relative overflow-hidden border-b border-hairline bg-[#e9e4db]">
        <div className="mx-auto grid min-h-[78vh] max-w-[1440px] items-center gap-10 px-4 py-14 sm:px-6 lg:grid-cols-12 lg:px-12">
          <div className="z-10 lg:col-span-6">
            <p className="text-[11px] tracking-[0.1em] text-neutral-gray uppercase">
              Autumn / Winter Study — Concept 1 + Concept 2
            </p>
            <h1 className="font-editorial reveal-line mt-4 text-5xl leading-[1.01] tracking-tight sm:text-6xl lg:text-7xl">
              Architecture
              <br />
              in quiet drape.
            </h1>
            <div className="hero-rule my-6 h-px w-28 bg-muted-gold" />
            <p className="max-w-[46ch] text-sm leading-relaxed text-charcoal/85 sm:text-base">
              Super 120s Merino wool, enzyme-washed flax linen, and bias-cut mulberry silk tailored
              between Bengaluru and Jaipur.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link
                href="/rack-poc"
                className="inline-flex min-h-12 items-center bg-obsidian px-7 text-xs tracking-[0.08em] text-ivory uppercase transition-colors hover:bg-charcoal"
              >
                Explore the Atelier Rail
              </Link>
              <Link
                href="/viewer-360-poc"
                className="inline-flex min-h-12 items-center border border-obsidian px-6 text-xs tracking-[0.08em] uppercase transition-colors hover:bg-obsidian hover:text-ivory"
              >
                Inspect 3D Pieces
              </Link>
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="aspect-[3/4] max-h-[640px] w-full overflow-hidden bg-[#bbb7b0]">
              <img
                src="/posters/blazer.png"
                alt="Deconstructed Shawl Blazer hero editorial plate"
                className="hero-parallax h-full w-full object-cover"
              />
            </div>
          </div>
        </div>
      </section>

      {/* Chapter 1: Material Story Band (Concept 5 teaser) */}
      <section className="mx-auto max-w-[1440px] px-4 py-20 sm:px-6 lg:px-12 lg:py-28">
        <div className="grid gap-12 lg:grid-cols-12 lg:items-center">
          <div className="chapter-plate lg:col-span-5">
            <p className="text-[11px] tracking-[0.1em] text-neutral-gray uppercase">
              Tailor&apos;s Note
            </p>
            <h2 className="font-editorial mt-3 text-4xl leading-tight sm:text-5xl">
              Weight you feel before you see the seam.
            </h2>
            <p className="mt-4 max-w-[44ch] text-sm leading-relaxed text-neutral-gray">
              Every hero garment is mapped with authentic GSM weight, weave sheen, and drape physics
              — remaining browsable as static photography on every device.
            </p>
            <dl className="mt-8 grid grid-cols-3 gap-6 border-t border-hairline pt-6 text-xs">
              <div>
                <dt className="text-neutral-gray">Wool Twill</dt>
                <dd className="tabular-nums mt-1 text-base font-medium">295 GSM</dd>
              </div>
              <div>
                <dt className="text-neutral-gray">Flax Linen</dt>
                <dd className="tabular-nums mt-1 text-base font-medium">240 GSM</dd>
              </div>
              <div>
                <dt className="text-neutral-gray">Silk Charmeuse</dt>
                <dd className="tabular-nums mt-1 text-base font-medium">95 GSM</dd>
              </div>
            </dl>
          </div>

          <div className="grid grid-cols-2 gap-4 lg:col-span-7 lg:gap-6">
            {PLAYGROUND_GARMENTS.slice(1, 3).map((g) => (
              <div key={g.id} className="chapter-plate">
                <div className="aspect-[3/4] overflow-hidden bg-stone">
                  <img src={g.posterUrl} alt={g.title} className="h-full w-full object-cover" />
                </div>
                <div className="mt-3 flex items-baseline justify-between text-xs">
                  <span className="text-obsidian">{g.title}</span>
                  <span className="tabular-nums text-neutral-gray">
                    {formatInrFromPaise(g.pricePaise)}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Chapter 2: Dark Editorial Hand-off to Interactive Rack */}
      <section className="dark-surface bg-espresso py-20 text-ivory lg:py-24">
        <div className="mx-auto grid max-w-[1440px] gap-10 px-4 sm:px-6 lg:grid-cols-12 lg:items-center lg:px-12">
          <div className="chapter-plate lg:col-span-7">
            <p className="text-[11px] tracking-[0.1em] text-muted-gold uppercase">Next Chapter</p>
            <h2 className="font-editorial mt-3 text-4xl leading-tight sm:text-5xl">
              Step up to the Atelier Rail.
            </h2>
            <p className="mt-4 max-w-[50ch] text-sm leading-relaxed text-ivory/70">
              In production, scrolling past this opening chapter smoothly hands off into the
              lazy-mounted WebGL rail — keeping initial LCP crisp and CLS strictly zero.
            </p>
            <Link
              href="/rack-poc"
              className="mt-8 inline-flex min-h-12 items-center border border-ivory px-7 text-xs tracking-[0.08em] text-ivory uppercase transition-colors hover:bg-ivory hover:text-obsidian"
            >
              Launch Interactive Rail
            </Link>
          </div>
          <div className="chapter-plate lg:col-span-5">
            <div className="aspect-[3/4] max-h-[500px] overflow-hidden bg-charcoal">
              <img
                src="/posters/dress.png"
                alt="Bias-Cut Silk Column Dress"
                className="h-full w-full object-cover"
              />
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}

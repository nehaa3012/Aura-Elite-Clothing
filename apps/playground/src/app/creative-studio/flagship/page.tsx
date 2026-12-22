"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useGSAP } from "@gsap/react";
import Lenis from "lenis";
import { AnimatePresence, motion } from "motion/react";
import { Check, Minus, Plus, ShieldCheck, ShoppingBag, Trash2, X } from "lucide-react";
import { AuraRail } from "@/components/studio/aura-rail";
import { TiltEditorialCard } from "@/components/studio/tilt-editorial-card";
import { WebGLBoundary } from "@/components/webgl-boundary";
import { STUDIO_GARMENTS, formatStudioInr, type StudioGarment } from "@/data/studio-catalog";

gsap.registerPlugin(ScrollTrigger, useGSAP);

const AuraAtmosphereWebGL = dynamic(() => import("@/components/studio/aura-atmosphere-webgl"), {
  ssr: false,
});

interface BagLine {
  key: string;
  garment: StudioGarment;
  color: string;
  size: string;
  qty: number;
}

const FREE_SHIP_PAISE = 199900;

const CAMPAIGN_HOTSPOTS = [
  {
    id: "hs-coat",
    label: "Look 01 — Outerwear",
    garment: STUDIO_GARMENTS[0]!,
    left: "77%",
    top: "52%",
  },
  {
    id: "hs-trouser",
    label: "Look 04 — Wide Trouser",
    garment: STUDIO_GARMENTS[3]!,
    left: "76%",
    top: "78%",
  },
];

/**
 * AURA ELITE CLOTHING — V4 MONOCHROME ATELIER Flagship Prototype.
 * Strictly aligned to official AE monogram & wordmark artwork.
 * Palette: #000000, #FFFFFF, #111111, #F5F5F2, #D4D4D0, #777777 (zero gold / zero beige).
 */
export default function MonochromeAtelierFlagshipPage() {
  const scopeRef = useRef<HTMLDivElement>(null);
  const flyOverlayRef = useRef<HTMLDivElement>(null);
  const lenisRef = useRef<Lenis | null>(null);

  const [scrolled, setScrolled] = useState(false);
  const [bag, setBag] = useState<BagLine[]>([]);
  const [bagOpen, setBagOpen] = useState(false);
  const [lookDrawerOpen, setLookDrawerOpen] = useState(false);
  const [craftZoom, setCraftZoom] = useState({ active: false, x: 50, y: 50 });
  const [promoInput, setPromoInput] = useState("");
  const [promoApplied, setPromoApplied] = useState<string | null>(null);
  const [checkoutPreview, setCheckoutPreview] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const bagCount = bag.reduce((s, l) => s + l.qty, 0);
  const subtotalPaise = bag.reduce((s, l) => s + l.garment.pricePaise * l.qty, 0);
  const discountPaise = promoApplied === "AURA10" ? Math.round((subtotalPaise * 1000) / 10000) : 0;
  const shippingPaise = subtotalPaise === 0 || subtotalPaise >= FREE_SHIP_PAISE ? 0 : 9900;
  const totalPaise = subtotalPaise - discountPaise + shippingPaise;
  const shipRemaining = Math.max(0, FREE_SHIP_PAISE - subtotalPaise);
  const shipPct = Math.min(100, Math.round((subtotalPaise / FREE_SHIP_PAISE) * 100));

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 56);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  // Desktop-only Lenis synced to GSAP ticker (paused cleanly when overlays open)
  useEffect(() => {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const coarse = window.matchMedia("(pointer: coarse)").matches;
    if (reduced || coarse) return;

    const lenis = new Lenis({
      duration: 1.08,
      easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
      smoothWheel: true,
    });
    lenisRef.current = lenis;

    const sync = () => ScrollTrigger.update();
    lenis.on("scroll", sync);
    const raf = (time: number) => lenis.raf(time * 1000);
    gsap.ticker.add(raf);
    gsap.ticker.lagSmoothing(0);

    return () => {
      lenis.off("scroll", sync);
      gsap.ticker.remove(raf);
      lenis.destroy();
      lenisRef.current = null;
    };
  }, []);

  useEffect(() => {
    const lenis = lenisRef.current;
    if (!lenis) return;
    if (bagOpen || lookDrawerOpen || checkoutPreview) lenis.stop();
    else lenis.start();
  }, [bagOpen, lookDrawerOpen, checkoutPreview]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setBagOpen(false);
        setLookDrawerOpen(false);
        setCheckoutPreview(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useGSAP(
    () => {
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

      // Monogram crisp architectural clip reveal on load (frame 1 never stuck blank)
      gsap.from(".ae-hero-mark", {
        clipPath: "inset(0 100% 0 0)",
        duration: 0.9,
        ease: "power3.inOut",
      });

      gsap.to(".ae-hero-img", {
        yPercent: 9,
        scale: 1.06,
        ease: "none",
        scrollTrigger: {
          trigger: ".ae-hero-section",
          start: "top top",
          end: "bottom top",
          scrub: 0.65,
        },
      });

      gsap.to(".ae-campaign-img", {
        scale: 1.05,
        yPercent: 5,
        ease: "none",
        scrollTrigger: {
          trigger: ".ae-campaign-section",
          start: "top bottom",
          end: "bottom top",
          scrub: 0.6,
        },
      });

      gsap.utils.toArray<HTMLElement>(".ae-reveal").forEach((el) => {
        gsap.from(el, {
          y: 24,
          opacity: 0.85,
          duration: 0.65,
          ease: "power3.out",
          scrollTrigger: {
            trigger: el,
            start: "top 88%",
            end: "top 48%",
            scrub: 0.35,
          },
        });
      });
    },
    { scope: scopeRef },
  );

  // Signature GSAP curved fly-to-bag choreography
  const addWithFly = useCallback(
    (garment: StudioGarment, color: string, size: string, sourceEl?: HTMLElement | null) => {
      const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      const targetEl = document.getElementById("aura-bag-target");

      const commit = () => {
        const key = `${garment.id}-${color}-${size}`;
        setBag((prev) => {
          const hit = prev.find((l) => l.key === key);
          if (hit) return prev.map((l) => (l.key === key ? { ...l, qty: l.qty + 1 } : l));
          return [...prev, { key, garment, color, size, qty: 1 }];
        });
        setToast(`${garment.title} — ${color}, ${size}`);
        window.setTimeout(() => setToast(null), 2400);
      };

      if (reduced || !sourceEl || !targetEl || !flyOverlayRef.current) {
        commit();
        return;
      }

      const s = sourceEl.getBoundingClientRect();
      const t = targetEl.getBoundingClientRect();

      const ghost = document.createElement("img");
      ghost.src = garment.image;
      ghost.alt = "";
      ghost.style.position = "fixed";
      ghost.style.left = `${s.left + s.width / 2 - 26}px`;
      ghost.style.top = `${s.top - 18}px`;
      ghost.style.width = "52px";
      ghost.style.height = "68px";
      ghost.style.objectFit = "cover";
      ghost.style.border = "1px solid #000000";
      ghost.style.pointerEvents = "none";
      ghost.style.zIndex = "70";
      flyOverlayRef.current.appendChild(ghost);

      const dx = t.left + t.width / 2 - (s.left + s.width / 2);
      const dy = t.top + t.height / 2 - (s.top - 18);

      gsap
        .timeline({
          onComplete: () => {
            ghost.remove();
            commit();
            gsap.fromTo(
              targetEl,
              { scale: 1 },
              { scale: 1.24, duration: 0.14, yoyo: true, repeat: 1, ease: "power2.out" },
            );
          },
        })
        .to(ghost, {
          x: dx * 0.52,
          y: dy * 0.25 - 64,
          scale: 0.85,
          rotation: -5,
          duration: 0.28,
          ease: "power2.out",
        })
        .to(ghost, {
          x: dx,
          y: dy,
          scale: 0.2,
          opacity: 0.3,
          rotation: 7,
          duration: 0.32,
          ease: "power3.in",
        });
    },
    [],
  );

  const adjustQty = (key: string, delta: number) => {
    setBag((prev) =>
      prev
        .map((l) => (l.key === key ? { ...l, qty: Math.max(0, l.qty + delta) } : l))
        .filter((l) => l.qty > 0),
    );
  };

  const applyPromo = (e: React.FormEvent) => {
    e.preventDefault();
    if (promoInput.trim().toUpperCase() === "AURA10") {
      setPromoApplied("AURA10");
      setPromoInput("");
    }
  };

  return (
    <div ref={scopeRef} className="min-h-screen bg-[#ffffff] text-[#111111]">
      <div ref={flyOverlayRef} className="pointer-events-none fixed inset-0 z-70" />

      {/* =================================================================
          ADAPTIVE MONOCHROME NAVIGATION (Official AE Monogram + Wordmark)
         ================================================================= */}
      <header
        className={`fixed top-0 right-0 left-0 z-40 transition-all duration-300 ${
          scrolled
            ? "border-b border-[#111111]/12 bg-[#ffffff]/94 text-[#000000] backdrop-blur-md"
            : "border-b border-white/10 bg-[#000000]/35 text-[#ffffff] backdrop-blur-sm"
        }`}
      >
        <div className="mx-auto flex h-16 max-w-[1520px] items-center justify-between px-5 sm:px-8 lg:px-14">
          <Link
            href="/creative-studio/flagship"
            aria-label="Aura Elite Clothing home"
            className="flex items-center gap-3"
          >
            <img
              src={scrolled ? "/brand/ae-monogram-black.png" : "/brand/ae-monogram-white.png"}
              alt="AE monogram"
              className="h-7 w-auto"
            />
            <img
              src={
                scrolled
                  ? "/brand/aura-elite-wordmark-black.png"
                  : "/brand/aura-elite-wordmark-white.png"
              }
              alt="Aura Elite Clothing"
              className="hidden h-5 w-auto sm:block"
            />
          </Link>

          <nav
            aria-label="Primary navigation"
            className="hidden items-center gap-8 text-[11px] font-medium tracking-[0.14em] uppercase md:flex"
          >
            <a href="#aura-rail" className="opacity-80 transition-opacity hover:opacity-100">
              The Rail
            </a>
            <a href="#expressions" className="opacity-80 transition-opacity hover:opacity-100">
              Expressions
            </a>
            <a href="#campaign" className="opacity-80 transition-opacity hover:opacity-100">
              Campaign
            </a>
            <a href="#craftsmanship" className="opacity-80 transition-opacity hover:opacity-100">
              Craft
            </a>
            <a href="#manifesto" className="opacity-80 transition-opacity hover:opacity-100">
              House
            </a>
          </nav>

          <button
            id="aura-bag-target"
            type="button"
            onClick={() => setBagOpen(true)}
            aria-label={`Open shopping bag (${bagCount} items)`}
            className="flex min-h-11 min-w-11 cursor-pointer items-center justify-center gap-2 text-xs"
          >
            <ShoppingBag className="h-4 w-4" strokeWidth={1.5} />
            <span className="font-inter tabular-nums font-medium">{bagCount}</span>
          </button>
        </div>
      </header>

      {/* =================================================================
          SECTION 01 — CINEMATIC BRAND OPENING (Official AE + WEAR YOUR AURA.)
         ================================================================= */}
      <section className="ae-hero-section relative h-screen min-h-[680px] w-full overflow-hidden bg-[#000000] text-[#ffffff]">
        <img
          src="/studio/hero-obsidian-cinema.jpg"
          alt="Aura Elite Clothing monochrome campaign"
          className="ae-hero-img absolute inset-0 h-full w-full object-cover object-[76%_15%] grayscale contrast-[1.06] lg:object-center"
        />

        {/* Subtle monochrome WebGL skylight beam + drifting silver dust */}
        <WebGLBoundary fallback={null}>
          <AuraAtmosphereWebGL />
        </WebGLBoundary>

        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#000000]/86 via-[#000000]/36 to-transparent"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#000000]/88 via-transparent to-[#000000]/35"
        />

        <div className="relative z-10 mx-auto flex h-full max-w-[1520px] flex-col justify-end px-5 pb-16 sm:px-8 lg:px-14 lg:pb-20">
          {/* Official AE Monogram (Exact Artwork — Zero Font Recreation) */}
          <img
            src="/brand/ae-monogram-white.png"
            alt="Aura Elite official AE monogram"
            className="ae-hero-mark mb-6 h-16 w-auto sm:h-20 lg:h-24"
            style={{ alignSelf: "flex-start" }}
          />
          <h1 className="font-inter-tight max-w-[12ch] text-5xl leading-[0.94] font-semibold tracking-[-0.03em] uppercase sm:text-7xl lg:text-[6.25rem]">
            Wear Your
            <br />
            <span className="font-bodoni font-normal italic lowercase tracking-normal">aura.</span>
          </h1>
          <div className="mt-8 flex flex-wrap items-center gap-4">
            <a
              href="#aura-rail"
              className="font-inter-tight inline-flex min-h-12 items-center bg-[#ffffff] px-8 text-[11px] font-semibold tracking-[0.16em] text-[#000000] uppercase transition-colors hover:bg-[#f5f5f2]"
            >
              Enter The Aura Rail
            </a>
            <a
              href="#expressions"
              className="font-inter-tight inline-flex min-h-12 items-center border border-white/50 px-7 text-[11px] font-medium tracking-[0.16em] text-[#ffffff] uppercase transition-colors hover:border-white hover:bg-white/10"
            >
              Essential Expressions
            </a>
          </div>
        </div>
      </section>

      {/* =================================================================
          SECTION 02 — THE AURA RAIL (Monochrome Concrete & Blackened Steel)
         ================================================================= */}
      <AuraRail
        garments={STUDIO_GARMENTS}
        onAddToBag={(g, color, size, el) => addWithFly(g, color, size, el)}
      />

      {/* =================================================================
          SECTION 03 — ESSENTIAL EXPRESSIONS (Asymmetric Editorial Grid)
         ================================================================= */}
      <section id="expressions" className="scroll-mt-16 bg-[#f5f5f2] py-20 text-[#111111] lg:py-28">
        <div className="mx-auto max-w-[1520px] px-5 sm:px-8 lg:px-14">
          <div className="mb-14 flex flex-wrap items-end justify-between gap-4 border-b border-[#111111]/15 pb-6">
            <div>
              <p className="font-inter-tight text-[11px] font-medium tracking-[0.2em] text-[#777777] uppercase">
                New Arrivals
              </p>
              <h2 className="font-bodoni mt-2 text-4xl sm:text-5xl lg:text-6xl">
                Essential Expressions
              </h2>
            </div>
            <p className="max-w-[38ch] text-xs leading-relaxed text-[#777777]">
              Clean editorial silhouettes photographed against neutral light. Select any piece for
              detail views and sizing.
            </p>
          </div>

          <div className="grid gap-10 md:grid-cols-12">
            {STUDIO_GARMENTS.slice(0, 4).map((g, i) => {
              const span =
                i === 0
                  ? "md:col-span-7"
                  : i === 1
                    ? "md:col-span-5 md:mt-16"
                    : i === 2
                      ? "md:col-span-5"
                      : "md:col-span-7 md:-mt-10";
              const aspect = i === 0 || i === 3 ? "aspect-[4/3]" : "aspect-[3/4]";

              return (
                <div key={g.id} className={span}>
                  <TiltEditorialCard intensity={3.5}>
                    <article className="group">
                      <Link
                        href={`/creative-studio/product/${g.id}`}
                        className="relative block overflow-hidden bg-[#eaeae6]"
                      >
                        <div className={`${aspect} overflow-hidden`}>
                          <img
                            src={g.image}
                            alt={g.title}
                            className="h-full w-full object-cover transition-all duration-700 group-hover:scale-[1.03] group-hover:grayscale"
                          />
                        </div>
                      </Link>
                      <div className="mt-4 flex flex-wrap items-baseline justify-between gap-3">
                        <div>
                          <Link
                            href={`/creative-studio/product/${g.id}`}
                            className="font-bodoni text-2xl hover:underline underline-offset-4 sm:text-3xl"
                          >
                            {g.title}
                          </Link>
                          <p className="font-inter mt-0.5 text-xs text-[#777777]">{g.subtitle}</p>
                        </div>
                        <div className="flex items-center gap-4">
                          <span className="font-inter tabular-nums text-sm font-medium text-[#000000]">
                            {formatStudioInr(g.pricePaise)}
                          </span>
                          <button
                            type="button"
                            onClick={(e) =>
                              addWithFly(
                                g,
                                g.colors[0]!.name,
                                g.sizes[1] ?? g.sizes[0]!,
                                e.currentTarget,
                              )
                            }
                            className="font-inter-tight cursor-pointer border-b border-[#000000] pb-0.5 text-[11px] font-medium tracking-[0.12em] uppercase hover:opacity-65"
                          >
                            Quick Add
                          </button>
                        </div>
                      </div>
                    </article>
                  </TiltEditorialCard>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* =================================================================
          SECTION 04 — SHOP THE CAMPAIGN (Full-Width Hotspots + Look Drawer)
         ================================================================= */}
      <section
        id="campaign"
        className="ae-campaign-section relative h-[78vh] min-h-[540px] w-full scroll-mt-16 overflow-hidden bg-[#111111] text-[#ffffff]"
      >
        <img
          src="/studio/hero-urban-archive.jpg"
          alt="Aura Elite monochrome architectural campaign"
          className="ae-campaign-img absolute inset-0 h-full w-full object-cover object-right grayscale contrast-[1.1]"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#000000]/72 via-[#000000]/18 to-transparent"
        />

        {/* Interactive Outfit Hotspots */}
        {CAMPAIGN_HOTSPOTS.map((hs) => (
          <button
            key={hs.id}
            type="button"
            onClick={() => setLookDrawerOpen(true)}
            aria-label={`Shop ${hs.label}`}
            style={{ left: hs.left, top: hs.top }}
            className="group absolute z-20 flex -translate-x-1/2 -translate-y-1/2 cursor-pointer items-center gap-2"
          >
            <span className="flex h-7 w-7 items-center justify-center rounded-full border border-white bg-black/55 transition-transform group-hover:scale-115">
              <span className="h-2 w-2 rounded-full bg-white" />
            </span>
            <span className="hidden bg-black/80 px-2.5 py-1 text-[10px] tracking-[0.12em] text-white uppercase backdrop-blur-sm sm:inline-block">
              {hs.label}
            </span>
          </button>
        ))}

        <div className="relative z-10 mx-auto flex h-full max-w-[1520px] flex-col justify-end px-5 pb-16 sm:px-8 lg:px-14">
          <p className="font-inter-tight text-[11px] tracking-[0.2em] text-white/70 uppercase">
            Shop The Campaign
          </p>
          <h2 className="font-bodoni mt-2 max-w-[12ch] text-4xl leading-[1.02] sm:text-6xl">
            Architecture in Motion
          </h2>
          <button
            type="button"
            onClick={() => setLookDrawerOpen(true)}
            className="font-inter-tight mt-7 inline-flex min-h-12 w-fit cursor-pointer items-center bg-[#ffffff] px-7 text-[11px] font-semibold tracking-[0.14em] text-[#000000] uppercase hover:bg-[#f5f5f2]"
          >
            Shop This Look
          </button>
        </div>
      </section>

      {/* =================================================================
          SECTION 05 — CRAFTSMANSHIP (Monochrome Macro Texture Inspection)
         ================================================================= */}
      <section id="craftsmanship" className="scroll-mt-16 bg-[#000000] text-[#ffffff]">
        <div className="grid lg:grid-cols-12">
          <div
            onPointerMove={(e) => {
              const r = e.currentTarget.getBoundingClientRect();
              setCraftZoom({
                active: true,
                x: ((e.clientX - r.left) / r.width) * 100,
                y: ((e.clientY - r.top) / r.height) * 100,
              });
            }}
            onPointerLeave={() => setCraftZoom((z) => ({ ...z, active: false }))}
            className="relative h-[52vh] min-h-[380px] cursor-crosshair overflow-hidden lg:col-span-7 lg:h-[74vh]"
          >
            <img
              src="/studio/fabric-macro-linen.jpg"
              alt="Monochrome macro woven textile detail (concept placeholder)"
              style={{
                transformOrigin: `${craftZoom.x}% ${craftZoom.y}%`,
                transform: craftZoom.active ? "scale(1.65)" : "scale(1)",
              }}
              className="h-full w-full object-cover grayscale contrast-[1.16] transition-transform duration-300 ease-out"
            />
            <span className="pointer-events-none absolute right-5 bottom-5 bg-black/75 px-3 py-1.5 text-[10px] tracking-[0.14em] text-white/80 uppercase">
              Move cursor to inspect weave
            </span>
          </div>

          <div className="flex flex-col justify-center p-7 sm:p-12 lg:col-span-5 lg:p-16">
            <p className="font-inter-tight text-[11px] tracking-[0.22em] text-[#777777] uppercase">
              Craftsmanship
            </p>
            <h2 className="font-bodoni mt-4 text-4xl leading-[1.06] sm:text-5xl">
              Discipline in every thread.
            </h2>
            <p className="mt-5 text-sm leading-relaxed text-white/70">
              Precision seamwork, balanced collar structure, and considered fabric drape designed to
              hold form season after season.
            </p>
            <p className="mt-6 border-t border-white/15 pt-5 text-[11px] leading-relaxed text-white/45">
              Concept placeholder imagery — final fabric composition, GSM, origin, and Legal
              Metrology specifications will bind directly from the Phase 3 product catalog.
            </p>
          </div>
        </div>
      </section>

      {/* =================================================================
          SECTION 06 — BRAND MANIFESTO (Official AE Monogram + WEAR YOUR AURA.)
         ================================================================= */}
      <section
        id="manifesto"
        className="flex min-h-[70vh] scroll-mt-16 flex-col items-center justify-center bg-[#ffffff] px-5 py-28 text-center text-[#000000] sm:px-8"
      >
        <img
          src="/brand/ae-monogram-black.png"
          alt="Official Aura Elite AE monogram"
          className="ae-reveal h-20 w-auto sm:h-24 lg:h-28"
        />
        <p className="ae-reveal font-inter-tight mt-10 text-xs font-medium tracking-[0.28em] text-[#777777] uppercase">
          Aura Elite Clothing
        </p>
        <h2 className="ae-reveal font-bodoni mt-4 text-5xl leading-[0.98] tracking-tight sm:text-7xl lg:text-8xl">
          WEAR YOUR <span className="italic font-normal">AURA.</span>
        </h2>
        <p className="ae-reveal mt-7 max-w-[54ch] text-sm leading-relaxed text-[#555555]">
          Presence without excess. Tailoring stripped to line, proportion, shadow, and quiet
          permanence.
        </p>
      </section>

      {/* =================================================================
          SECTION 07 — PURE BLACK FOOTER (Official Complete Brand Lockup)
         ================================================================= */}
      <footer className="bg-[#000000] py-20 text-[#ffffff]">
        <div className="mx-auto grid max-w-[1520px] gap-12 px-5 sm:px-8 lg:grid-cols-12 lg:px-14">
          <div className="lg:col-span-5">
            <img
              src="/brand/aura-elite-lockup-white.png"
              alt="Aura Elite Clothing complete official lockup"
              className="h-28 w-auto sm:h-32"
            />
            <p className="font-inter-tight mt-6 text-[11px] tracking-[0.22em] text-white/60 uppercase">
              Wear Your Aura.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-8 text-xs text-white/70 sm:grid-cols-3 lg:col-span-7">
            <div className="space-y-3">
              <p className="text-[10px] tracking-[0.16em] text-white/40 uppercase">Shop</p>
              <a href="#aura-rail" className="block hover:text-white">
                The Aura Rail
              </a>
              <a href="#expressions" className="block hover:text-white">
                Essential Expressions
              </a>
              <a href="#campaign" className="block hover:text-white">
                Shop Campaign
              </a>
            </div>
            <div className="space-y-3">
              <p className="text-[10px] tracking-[0.16em] text-white/40 uppercase">Support</p>
              <p>Contact Client Care</p>
              <p>Shipping &amp; Returns</p>
              <p>Size Guide</p>
            </div>
            <div className="space-y-3">
              <p className="text-[10px] tracking-[0.16em] text-white/40 uppercase">
                Legal &amp; Social
              </p>
              <p>Privacy Policy</p>
              <p>Terms of Service</p>
              <p>Instagram (Placeholder)</p>
            </div>
          </div>
        </div>

        <div className="mx-auto mt-16 flex max-w-[1520px] flex-wrap justify-between gap-4 border-t border-white/12 px-5 pt-6 text-[11px] text-white/45 sm:px-8 lg:px-14">
          <span>© Aura Elite Clothing</span>
          <Link href="/creative-studio" className="hover:text-white">
            Creative Studio Index
          </Link>
        </div>
      </footer>

      {/* SHOP THE LOOK DRAWER */}
      <AnimatePresence>
        {lookDrawerOpen && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setLookDrawerOpen(false)}
              className="fixed inset-0 z-50 bg-black/55"
            />
            <motion.aside
              role="dialog"
              aria-modal="true"
              aria-label="Shop the campaign look"
              initial={{ x: "100%" }}
              animate={{ x: 0 }}
              exit={{ x: "100%" }}
              transition={{ duration: 0.34, ease: [0.16, 1, 0.3, 1] }}
              className="fixed top-0 right-0 z-50 flex h-full w-full max-w-md flex-col bg-[#ffffff] text-[#111111]"
            >
              <div className="flex items-center justify-between border-b border-[#d4d4d0] px-6 py-5">
                <h3 className="font-bodoni text-2xl">Shop The Campaign</h3>
                <button
                  type="button"
                  onClick={() => setLookDrawerOpen(false)}
                  className="cursor-pointer p-2"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="flex-1 space-y-6 overflow-y-auto p-6">
                {[STUDIO_GARMENTS[0]!, STUDIO_GARMENTS[3]!].map((g) => (
                  <div key={g.id} className="flex gap-4 border-b border-[#d4d4d0]/70 pb-6">
                    <img src={g.image} alt={g.title} className="h-28 w-20 object-cover" />
                    <div className="flex flex-1 flex-col justify-between">
                      <div>
                        <p className="font-bodoni text-xl">{g.title}</p>
                        <p className="font-inter tabular-nums text-xs text-[#777777]">
                          {formatStudioInr(g.pricePaise)}
                        </p>
                      </div>
                      <div className="flex items-center gap-3">
                        <button
                          type="button"
                          onClick={(e) => {
                            addWithFly(
                              g,
                              g.colors[0]!.name,
                              g.sizes[1] ?? g.sizes[0]!,
                              e.currentTarget,
                            );
                            setLookDrawerOpen(false);
                          }}
                          className="cursor-pointer bg-[#000000] px-4 py-2 text-[10px] font-medium tracking-[0.12em] text-[#ffffff] uppercase"
                        >
                          Add to Bag
                        </button>
                        <Link
                          href={`/creative-studio/product/${g.id}`}
                          className="text-xs text-[#777777] underline underline-offset-4 hover:text-[#000000]"
                        >
                          Details
                        </Link>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </motion.aside>
          </>
        )}
      </AnimatePresence>

      {/* MONOCHROME SLIDE-OVER BAG DRAWER */}
      <AnimatePresence>
        {bagOpen && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setBagOpen(false)}
              className="fixed inset-0 z-50 bg-black/55"
            />
            <motion.aside
              role="dialog"
              aria-modal="true"
              aria-label="Shopping bag"
              initial={{ x: "100%" }}
              animate={{ x: 0 }}
              exit={{ x: "100%" }}
              transition={{ duration: 0.36, ease: [0.16, 1, 0.3, 1] }}
              className="fixed top-0 right-0 z-50 flex h-full w-full max-w-md flex-col bg-[#ffffff] text-[#111111]"
            >
              <div className="flex items-center justify-between border-b border-[#d4d4d0] px-6 py-5">
                <div className="flex items-center gap-3">
                  <img src="/brand/ae-monogram-black.png" alt="AE" className="h-5 w-auto" />
                  <h2 className="font-bodoni text-2xl">
                    Bag{" "}
                    <span className="font-inter tabular-nums text-sm text-[#777777]">
                      ({bagCount})
                    </span>
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setBagOpen(false)}
                  aria-label="Close bag"
                  className="cursor-pointer p-2"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="border-b border-[#d4d4d0] bg-[#f5f5f2] px-6 py-3">
                <p className="text-xs text-[#111111]">
                  {shipRemaining === 0
                    ? "Complimentary shipping unlocked."
                    : `${formatStudioInr(shipRemaining)} away from complimentary shipping.`}
                </p>
                <div className="mt-2 h-0.5 w-full bg-[#d4d4d0]">
                  <motion.div
                    className="h-full bg-[#000000]"
                    initial={false}
                    animate={{ width: `${shipPct}%` }}
                  />
                </div>
              </div>

              <div className="flex-1 overflow-y-auto px-6 py-4">
                {bag.length === 0 ? (
                  <p className="py-16 text-center text-sm text-[#777777]">Your bag is empty.</p>
                ) : (
                  <ul className="divide-y divide-[#d4d4d0]/70">
                    {bag.map((line) => (
                      <li key={line.key} className="flex gap-4 py-4">
                        <img
                          src={line.garment.image}
                          alt={line.garment.title}
                          className="h-24 w-18 object-cover"
                        />
                        <div className="flex flex-1 flex-col justify-between">
                          <div className="flex justify-between gap-2">
                            <div>
                              <p className="text-sm font-medium">{line.garment.title}</p>
                              <p className="text-xs text-[#777777]">
                                {line.color} · Size {line.size}
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={() => adjustQty(line.key, -line.qty)}
                              className="cursor-pointer p-1 text-[#777777] hover:text-[#000000]"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                          <div className="flex items-center justify-between">
                            <div className="flex items-center border border-[#d4d4d0]">
                              <button
                                type="button"
                                onClick={() => adjustQty(line.key, -1)}
                                className="flex h-7 w-7 cursor-pointer items-center justify-center"
                              >
                                <Minus className="h-3 w-3" />
                              </button>
                              <span className="font-inter tabular-nums w-6 text-center text-xs">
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
                            <span className="font-inter tabular-nums text-xs font-medium">
                              {formatStudioInr(line.garment.pricePaise * line.qty)}
                            </span>
                          </div>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="border-t border-[#d4d4d0] bg-[#f5f5f2] p-6">
                <form onSubmit={applyPromo} className="mb-4 flex gap-2">
                  <input
                    value={promoInput}
                    onChange={(e) => setPromoInput(e.target.value)}
                    placeholder="Promo code (try AURA10)"
                    className="h-10 flex-1 border border-[#d4d4d0] bg-[#ffffff] px-3 text-xs outline-none focus:border-[#000000]"
                  />
                  <button
                    type="submit"
                    className="h-10 cursor-pointer border border-[#000000] px-4 text-[11px] font-medium tracking-[0.1em] uppercase hover:bg-[#000000] hover:text-[#ffffff]"
                  >
                    Apply
                  </button>
                </form>
                <dl className="font-inter space-y-1.5 text-xs">
                  <div className="flex justify-between">
                    <dt className="text-[#777777]">Subtotal</dt>
                    <dd className="tabular-nums">{formatStudioInr(subtotalPaise)}</dd>
                  </div>
                  {discountPaise > 0 && (
                    <div className="flex justify-between text-[#000000]">
                      <dt>Promo ({promoApplied})</dt>
                      <dd className="tabular-nums">-{formatStudioInr(discountPaise)}</dd>
                    </div>
                  )}
                  <div className="flex justify-between">
                    <dt className="text-[#777777]">Shipping</dt>
                    <dd className="tabular-nums">
                      {shippingPaise === 0 ? "Free" : formatStudioInr(shippingPaise)}
                    </dd>
                  </div>
                  <div className="flex justify-between border-t border-[#d4d4d0] pt-2 text-sm font-medium">
                    <dt>Total</dt>
                    <dd className="tabular-nums">{formatStudioInr(totalPaise)}</dd>
                  </div>
                </dl>
                <button
                  type="button"
                  disabled={bag.length === 0}
                  onClick={() => {
                    setBagOpen(false);
                    setCheckoutPreview(true);
                  }}
                  className="font-inter-tight mt-5 min-h-12 w-full cursor-pointer bg-[#000000] text-xs font-medium tracking-[0.14em] text-[#ffffff] uppercase disabled:opacity-40"
                >
                  Continue to Checkout
                </button>
              </div>
            </motion.aside>
          </>
        )}
      </AnimatePresence>

      {/* CALM CHECKOUT MODAL */}
      <AnimatePresence>
        {checkoutPreview && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setCheckoutPreview(false)}
            className="fixed inset-0 z-60 flex items-center justify-center bg-black/60 p-4"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md border border-[#d4d4d0] bg-[#ffffff] p-8 text-[#111111]"
            >
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-5 w-5" strokeWidth={1.5} />
                <span className="text-[11px] font-medium tracking-[0.12em] uppercase">
                  Calm Mode Checkout
                </span>
              </div>
              <h3 className="font-bodoni mt-3 text-3xl">Quiet, fast, distraction-free.</h3>
              <p className="mt-3 text-sm leading-relaxed text-[#555555]">
                In production checkout, all decorative motion and 3D effects are excluded so UPI,
                Card, and COD payments complete smoothly and securely.
              </p>
              <button
                type="button"
                onClick={() => setCheckoutPreview(false)}
                className="mt-6 min-h-11 w-full cursor-pointer bg-[#000000] text-xs font-medium tracking-[0.12em] text-[#ffffff] uppercase"
              >
                Return to Aura Elite
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Toast */}
      <AnimatePresence>
        {toast && (
          <motion.div
            role="status"
            aria-live="polite"
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 12 }}
            className="fixed right-6 bottom-6 z-80 flex items-center gap-2 bg-[#000000] px-5 py-3 text-xs text-[#ffffff]"
          >
            <Check className="h-3.5 w-3.5" />
            Added: {toast}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ChevronLeft, ChevronRight, ShoppingBag } from "lucide-react";
import { formatStudioInr, type StudioGarment } from "@/data/studio-catalog";

interface AuraRailProps {
  garments: StudioGarment[];
  onAddToBag: (
    garment: StudioGarment,
    colorName: string,
    size: string,
    sourceEl?: HTMLElement | null,
  ) => void;
}

/**
 * THE AURA RAIL — Monochrome Atelier architectural clothing rack.
 * Blackened steel rail, cool concrete/off-white gallery wall, etched AE monogram,
 * accurate true-colour garment photography, damped pendulum hook physics,
 * neighbor parting, pull-forward inspection, keyboard & mobile swipe support.
 */
export function AuraRail({ garments, onAddToBag }: AuraRailProps) {
  const [activeIndex, setActiveIndex] = useState(1);
  const [colorMap, setColorMap] = useState<Record<string, number>>({});
  const [selectedSize, setSelectedSize] = useState<Record<string, string>>({});
  const [reduced, setReduced] = useState(false);

  const itemRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const shadowRefs = useRef<(HTMLDivElement | null)[]>([]);
  const dragStartX = useRef<number | null>(null);
  const prevActive = useRef(1);
  const swingAngle = useRef<number[]>(garments.map(() => 0));
  const swingVel = useRef<number[]>(garments.map(() => 0));

  useEffect(() => {
    setReduced(window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  }, []);

  // Velocity impulse whenever active garment shifts
  useEffect(() => {
    if (reduced) return;
    const dir = activeIndex - prevActive.current;
    prevActive.current = activeIndex;
    if (dir === 0) return;

    swingVel.current = swingVel.current.map((v, i) => {
      const dist = Math.abs(i - activeIndex);
      return v + -dir * (11 / (1 + dist * 0.45));
    });
  }, [activeIndex, reduced]);

  // Spring-damped pendulum loop anchored right at the blackened-steel rail bar
  useEffect(() => {
    if (reduced) return;
    let rafId = 0;
    let lastTime = performance.now();

    const step = (now: number) => {
      const dt = Math.min((now - lastTime) / 1000, 0.04);
      lastTime = now;

      for (let i = 0; i < garments.length; i++) {
        const el = itemRefs.current[i];
        const sh = shadowRefs.current[i];
        const ambient = Math.sin(now * 0.00095 + i * 1.55) * 0.32;
        const acc = -24 * (swingAngle.current[i]! - ambient) - 3.3 * swingVel.current[i]!;
        swingVel.current[i] = (swingVel.current[i] ?? 0) + acc * dt;
        swingAngle.current[i] = Math.max(
          -7.5,
          Math.min(7.5, (swingAngle.current[i] ?? 0) + (swingVel.current[i] ?? 0) * dt),
        );
        if (el) {
          el.style.transform = `rotate(${swingAngle.current[i]!.toFixed(2)}deg)`;
        }
        if (sh) {
          sh.style.transform = `translateX(calc(-50% + ${(swingAngle.current[i]! * 1.6).toFixed(1)}px))`;
        }
      }

      rafId = requestAnimationFrame(step);
    };

    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [garments.length, reduced]);

  const goPrev = useCallback(() => setActiveIndex((i) => Math.max(0, i - 1)), []);
  const goNext = useCallback(
    () => setActiveIndex((i) => Math.min(garments.length - 1, i + 1)),
    [garments.length],
  );

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    dragStartX.current = e.clientX;
  };
  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragStartX.current === null || reduced) return;
    const dx = e.movementX;
    for (let i = 0; i < garments.length; i++) {
      swingVel.current[i] = Math.max(-28, Math.min(28, (swingVel.current[i] ?? 0) - dx * 0.52));
    }
  };
  const onPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragStartX.current === null) return;
    const delta = e.clientX - dragStartX.current;
    dragStartX.current = null;
    if (delta < -40) goNext();
    else if (delta > 40) goPrev();
  };

  const active = garments[activeIndex] ?? garments[0]!;
  const activeColorIdx = colorMap[active.id] ?? 0;
  const activeColor = active.colors[activeColorIdx] ?? active.colors[0]!;
  const activeSize = selectedSize[active.id] ?? active.sizes[1] ?? active.sizes[0]!;

  return (
    <section
      id="aura-rail"
      aria-label="The Aura Rail — interactive clothing showroom"
      onKeyDown={(e) => {
        if (e.key === "ArrowLeft") goPrev();
        if (e.key === "ArrowRight") goNext();
      }}
      className="relative w-full scroll-mt-16 overflow-hidden border-b border-[#111111]/12 bg-[#ebebea] text-[#111111]"
    >
      {/* Concrete / off-white architectural wall (strictly monochrome — zero warm tint) */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-cover bg-bottom grayscale contrast-[1.06] brightness-[1.02]"
        style={{ backgroundImage: "url(/studio/atelier-showroom-bg.jpg)" }}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-gradient-to-b from-[#f5f5f2]/65 via-transparent to-[#d4d4d0]/40"
      />

      {/* Subtle architectural AE monogram watermark etched onto gallery wall */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute top-[18%] left-1/2 -translate-x-1/2 select-none"
      >
        <img
          src="/brand/ae-monogram-black.png"
          alt=""
          className="h-auto w-[280px] opacity-[0.045] sm:w-[390px] lg:w-[460px]"
        />
      </div>

      {/* Section Heading */}
      <div className="relative z-10 mx-auto flex max-w-[1520px] flex-wrap items-end justify-between gap-4 px-5 pt-14 pb-5 sm:px-8 lg:px-14">
        <div>
          <p className="font-inter-tight text-[11px] font-medium tracking-[0.2em] text-[#777777] uppercase">
            Showroom Installation
          </p>
          <h2 className="font-bodoni mt-1 text-4xl leading-[1.02] tracking-tight sm:text-5xl lg:text-6xl">
            The Aura Rail
          </h2>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={goPrev}
            disabled={activeIndex === 0}
            aria-label="Previous piece on rail"
            className="flex h-11 w-11 cursor-pointer items-center justify-center border border-[#111111]/25 bg-[#ffffff]/80 text-[#111111] transition-colors hover:border-[#000000] hover:bg-[#000000] hover:text-[#ffffff] disabled:opacity-30"
          >
            <ChevronLeft className="h-4 w-4" strokeWidth={1.5} />
          </button>
          <button
            type="button"
            onClick={goNext}
            disabled={activeIndex === garments.length - 1}
            aria-label="Next piece on rail"
            className="flex h-11 w-11 cursor-pointer items-center justify-center border border-[#111111]/25 bg-[#ffffff]/80 text-[#111111] transition-colors hover:border-[#000000] hover:bg-[#000000] hover:text-[#ffffff] disabled:opacity-30"
          >
            <ChevronRight className="h-4 w-4" strokeWidth={1.5} />
          </button>
        </div>
      </div>

      {/* Spatial Rail Stage */}
      <div
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        className="relative z-10 mx-auto h-[370px] w-full max-w-[1640px] cursor-grab select-none active:cursor-grabbing sm:h-[520px] lg:h-[600px]"
      >
        {/* Blackened Steel Rail Bar */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute top-[62px] right-0 left-0 z-10 h-[8px] shadow-[0_8px_18px_rgba(0,0,0,0.28)] sm:top-[64px] sm:h-[10px]"
          style={{
            background: "linear-gradient(180deg, #4d4d4d 0%, #0d0d0d 45%, #2b2b2b 100%)",
          }}
        />
        {/* Brushed-steel ceiling drop brackets */}
        {["9%", "91%"].map((leftPos) => (
          <div
            key={leftPos}
            aria-hidden="true"
            className="pointer-events-none absolute top-0 z-0 h-[66px] w-[3px] bg-[#111111]/80 sm:h-[68px]"
            style={{ left: leftPos }}
          />
        ))}

        {/* Hanging Garments (true-colour merchandise, crisp monochrome environment) */}
        <div className="relative h-full w-full">
          {garments.map((g, idx) => {
            const offset = idx - activeIndex;
            const isActive = offset === 0;
            const absOff = Math.abs(offset);
            const cIdx = colorMap[g.id] ?? 0;
            const swatch = g.colors[cIdx] ?? g.colors[0]!;

            const spacingPct = 21;
            const partBoost = offset === 0 ? 0 : Math.sign(offset) * 5.8;
            const leftPct = 50 + offset * spacingPct + partBoost;
            const scale = isActive ? 1.07 : Math.max(0.79, 0.94 - absOff * 0.06);
            const zIndex = 20 - absOff;
            const opacity = isActive ? 1 : Math.max(0.45, 0.85 - absOff * 0.16);

            return (
              <div
                key={g.id}
                style={{
                  left: `${leftPct}%`,
                  top: "56px",
                  zIndex,
                  opacity,
                  transform: `translateX(-50%) scale(${scale})`,
                  transition: reduced
                    ? "opacity 180ms ease"
                    : "left 540ms cubic-bezier(0.22,1,0.36,1), transform 540ms cubic-bezier(0.22,1,0.36,1), opacity 420ms ease",
                }}
                className="pointer-events-auto absolute flex flex-col items-center sm:top-[64px]"
              >
                <button
                  ref={(el) => {
                    itemRefs.current[idx] = el;
                  }}
                  type="button"
                  onClick={() => setActiveIndex(idx)}
                  aria-label={`Inspect ${g.title} — ${formatStudioInr(g.pricePaise)}`}
                  aria-pressed={isActive}
                  style={{
                    transformOrigin: "50% 8px",
                    width: `clamp(190px, ${25 * g.widthScale}vw, ${340 * g.widthScale}px)`,
                  }}
                  className="group relative cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#000000]"
                >
                  {(g.id === "bias-silk-column-dress" || g.id === "ribbed-merino-knit") && (
                    <svg
                      aria-hidden="true"
                      viewBox="0 0 40 58"
                      className="pointer-events-none mx-auto -mb-[24%] block h-auto w-[14%]"
                    >
                      <path
                        d="M11 16 C11 5, 29 5, 29 15 C29 22, 20 25, 20 35 L20 56"
                        fill="none"
                        stroke="#222222"
                        strokeWidth="2.8"
                        strokeLinecap="round"
                      />
                    </svg>
                  )}
                  <img
                    src={g.cutout}
                    alt={`${g.title} hanging on dark wood hanger`}
                    draggable={false}
                    style={{
                      marginTop: `${g.hookTopPct}%`,
                      filter: [
                        swatch.filter ?? "",
                        isActive
                          ? "drop-shadow(0 28px 26px rgba(0,0,0,0.32))"
                          : "drop-shadow(0 14px 16px rgba(0,0,0,0.18))",
                      ]
                        .filter(Boolean)
                        .join(" "),
                    }}
                    className="h-auto w-full object-contain transition-[filter] duration-500"
                  />
                </button>

                {/* Directional concrete floor contact shadow */}
                <div
                  ref={(el) => {
                    shadowRefs.current[idx] = el;
                  }}
                  aria-hidden="true"
                  className="pointer-events-none absolute -bottom-5 left-1/2 h-4 w-[62%] rounded-full bg-black/26 blur-lg"
                />
              </div>
            );
          })}
        </div>
      </div>

      {/* Active Garment Editorial Inspection Strip */}
      <div className="relative z-20 border-t border-[#111111]/12 bg-[#ffffff]">
        <AnimatePresence mode="wait">
          <motion.div
            key={active.id}
            initial={reduced ? { opacity: 1 } : { opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduced ? { opacity: 0 } : { opacity: 0, y: -8 }}
            transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
            className="mx-auto grid max-w-[1520px] gap-6 px-5 py-7 sm:px-8 lg:grid-cols-12 lg:items-center lg:px-14"
          >
            <div className="lg:col-span-5">
              <p className="font-inter text-[11px] tracking-[0.14em] text-[#777777] uppercase">
                Look {active.look} — {active.category}
              </p>
              <h3 className="font-bodoni mt-1 text-3xl sm:text-4xl">{active.title}</h3>
              <p className="mt-1.5 max-w-[50ch] text-sm leading-relaxed text-[#555555]">
                {active.note}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-6 lg:col-span-4">
              <div>
                <p className="font-inter mb-2 text-[11px] tracking-[0.08em] text-[#777777] uppercase">
                  {activeColor.name}
                </p>
                <div className="flex items-center gap-2.5">
                  {active.colors.map((c, ci) => (
                    <button
                      key={c.name}
                      type="button"
                      aria-label={`Colour ${c.name}`}
                      aria-pressed={ci === activeColorIdx}
                      onClick={() => setColorMap((m) => ({ ...m, [active.id]: ci }))}
                      className={`flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border transition-transform ${
                        ci === activeColorIdx
                          ? "scale-105 border-[#000000]"
                          : "border-transparent opacity-80 hover:opacity-100"
                      }`}
                    >
                      <span
                        className="h-5 w-5 rounded-full border border-black/15"
                        style={{ backgroundColor: c.hex }}
                      />
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <p className="font-inter mb-2 text-[11px] tracking-[0.08em] text-[#777777] uppercase">
                  Size
                </p>
                <div className="flex gap-1.5">
                  {active.sizes.map((sz) => (
                    <button
                      key={sz}
                      type="button"
                      onClick={() => setSelectedSize((s) => ({ ...s, [active.id]: sz }))}
                      className={`font-inter min-h-8 min-w-8 cursor-pointer border px-2 text-[11px] transition-colors ${
                        sz === activeSize
                          ? "border-[#000000] bg-[#000000] text-[#ffffff]"
                          : "border-[#d4d4d0] text-[#111111] hover:border-[#000000]"
                      }`}
                    >
                      {sz}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 lg:col-span-3 lg:justify-end">
              <div className="lg:text-right">
                <p className="font-inter tabular-nums text-xl font-medium text-[#000000]">
                  {formatStudioInr(active.pricePaise)}
                </p>
                <Link
                  href={`/creative-studio/product/${active.id}`}
                  className="text-[11px] text-[#777777] underline underline-offset-4 hover:text-[#000000]"
                >
                  View Piece Details
                </Link>
              </div>
              <button
                type="button"
                onClick={(e) => onAddToBag(active, activeColor.name, activeSize, e.currentTarget)}
                className="font-inter-tight inline-flex min-h-12 cursor-pointer items-center gap-2 bg-[#000000] px-6 text-xs font-medium tracking-[0.12em] text-[#ffffff] uppercase transition-colors hover:bg-[#222222]"
              >
                <ShoppingBag className="h-3.5 w-3.5" strokeWidth={1.5} />
                Add to Bag
              </button>
            </div>
          </motion.div>
        </AnimatePresence>
      </div>
    </section>
  );
}

"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ChevronLeft, ChevronRight, ShoppingBag } from "lucide-react";
import { formatStudioInr, type StudioGarment } from "@/data/studio-catalog";

export type RackTheme = "atelier" | "cinema" | "archive";

interface PhotographicRackProps {
  garments: StudioGarment[];
  theme: RackTheme;
  onAddToBag?: (
    garment: StudioGarment,
    colorName: string,
    size: string,
    sourceEl?: HTMLElement | null,
  ) => void;
  title?: string;
  subtitle?: string;
}

/**
 * Photographic 2.5D Clothing Rack:
 * Real hanging garment photography (Vision-lifted transparent PNGs) anchored at the brass hook
 * with velocity-coupled damped pendulum physics, neighbor parting, directional shadows,
 * colour selection, keyboard navigation, and reduced-motion parity.
 */
export function PhotographicRack({
  garments,
  theme,
  onAddToBag,
  title,
  subtitle,
}: PhotographicRackProps) {
  const [activeIndex, setActiveIndex] = useState(1);
  const [colorMap, setColorMap] = useState<Record<string, number>>({});
  const [selectedSize, setSelectedSize] = useState<Record<string, string>>({});
  const [reduced, setReduced] = useState(false);

  // Imperative spring swing state driven by requestAnimationFrame (zero React jitter)
  const itemRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const shadowRefs = useRef<(HTMLDivElement | null)[]>([]);
  const dragStartX = useRef<number | null>(null);
  const railVel = useRef(0);
  const prevActive = useRef(1);
  const swingAngle = useRef<number[]>(garments.map(() => 0));
  const swingVel = useRef<number[]>(garments.map(() => 0));

  useEffect(() => {
    setReduced(window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  }, []);

  // Trigger realistic pendulum impulse whenever active hanger shifts
  useEffect(() => {
    if (reduced) return;
    const dir = activeIndex - prevActive.current;
    prevActive.current = activeIndex;
    if (dir === 0) return;

    railVel.current = -dir * 16;
    swingVel.current = swingVel.current.map((v, i) => {
      const dist = Math.abs(i - activeIndex);
      return v + -dir * (10 / (1 + dist * 0.45));
    });
  }, [activeIndex, reduced]);

  // Physics loop (runs strictly on GPU transform)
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
        const stiffness = 24;
        const damping = 3.2;
        const ambient = Math.sin(now * 0.001 + i * 1.45) * 0.35;
        const acc =
          -stiffness * (swingAngle.current[i]! - ambient) - damping * swingVel.current[i]!;
        swingVel.current[i] = (swingVel.current[i] ?? 0) + acc * dt;
        swingAngle.current[i] = Math.max(
          -7.5,
          Math.min(7.5, (swingAngle.current[i] ?? 0) + (swingVel.current[i] ?? 0) * dt),
        );
        if (el) {
          el.style.transform = `rotate(${swingAngle.current[i]!.toFixed(2)}deg)`;
        }
        if (sh) {
          const shift = swingAngle.current[i]! * 1.8;
          sh.style.transform = `translateX(calc(-50% + ${shift.toFixed(1)}px))`;
        }
      }

      railVel.current *= 0.88;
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
      swingVel.current[i] = Math.max(-28, Math.min(28, (swingVel.current[i] ?? 0) - dx * 0.48));
    }
  };
  const onPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragStartX.current === null) return;
    const delta = e.clientX - dragStartX.current;
    dragStartX.current = null;
    if (delta < -42) goNext();
    else if (delta > 42) goPrev();
  };

  const active = garments[activeIndex] ?? garments[0]!;
  const activeColorIdx = colorMap[active.id] ?? 0;
  const activeColor = active.colors[activeColorIdx] ?? active.colors[0]!;
  const activeSize = selectedSize[active.id] ?? active.sizes[1] ?? active.sizes[0]!;

  const isCinema = theme === "cinema";
  const isArchive = theme === "archive";

  const surfaceClass = isCinema
    ? "bg-[#0c0c0d] text-[#f0ece4]"
    : isArchive
      ? "bg-[#e7e6e1] text-[#111112]"
      : "bg-[#ede8df] text-[#181614]";

  const railColor = isCinema
    ? "linear-gradient(180deg, #625a4d 0%, #24221e 48%, #474137 100%)"
    : isArchive
      ? "linear-gradient(180deg, #d7d9dc 0%, #7d8086 55%, #b5b8bd 100%)"
      : "linear-gradient(180deg, #d6be91 0%, #8f7446 52%, #c9af7d 100%)";

  const displayFont = isCinema ? "font-bodoni" : isArchive ? "font-syne" : "font-editorial";

  return (
    <section
      aria-label="Interactive clothing collection rack"
      onKeyDown={(e) => {
        if (e.key === "ArrowLeft") goPrev();
        if (e.key === "ArrowRight") goNext();
      }}
      className={`relative w-full overflow-hidden ${surfaceClass}`}
    >
      {/* Subtle architectural background wall */}
      {theme === "atelier" && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-cover bg-bottom opacity-95"
          style={{ backgroundImage: "url(/studio/atelier-showroom-bg.jpg)" }}
        />
      )}
      {isCinema && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              "radial-gradient(ellipse 68% 58% at 50% 34%, rgba(255,244,225,0.11) 0%, rgba(12,12,13,0.92) 72%, #080809 100%)",
          }}
        />
      )}
      {isArchive && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              "linear-gradient(180deg, #e1e0db 0%, #e7e6e1 72%, #d4d3cd 72.3%, #deddd8 100%)",
          }}
        />
      )}

      {/* Optional subtle editorial header */}
      {(title || subtitle) && (
        <div className="relative z-10 mx-auto flex max-w-[1480px] flex-wrap items-end justify-between gap-4 px-5 pt-14 pb-6 sm:px-8 lg:px-14">
          <div>
            {subtitle && (
              <p
                className={`text-[11px] tracking-[0.12em] uppercase ${
                  isCinema ? "text-[#b69a68]" : "text-[#635d54]"
                }`}
              >
                {subtitle}
              </p>
            )}
            {title && (
              <h2
                className={`${displayFont} mt-1 text-4xl leading-[1.04] tracking-tight sm:text-5xl`}
              >
                {title}
              </h2>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={goPrev}
              disabled={activeIndex === 0}
              aria-label="Previous piece on rack"
              className={`flex h-11 w-11 cursor-pointer items-center justify-center border transition-colors disabled:opacity-30 ${
                isCinema
                  ? "border-white/20 text-[#f0ece4] hover:border-white/60"
                  : "border-[#181614]/20 bg-white/60 text-[#181614] hover:border-[#181614]"
              }`}
            >
              <ChevronLeft className="h-4 w-4" strokeWidth={1.5} />
            </button>
            <button
              type="button"
              onClick={goNext}
              disabled={activeIndex === garments.length - 1}
              aria-label="Next piece on rack"
              className={`flex h-11 w-11 cursor-pointer items-center justify-center border transition-colors disabled:opacity-30 ${
                isCinema
                  ? "border-white/20 text-[#f0ece4] hover:border-white/60"
                  : "border-[#181614]/20 bg-white/60 text-[#181614] hover:border-[#181614]"
              }`}
            >
              <ChevronRight className="h-4 w-4" strokeWidth={1.5} />
            </button>
          </div>
        </div>
      )}

      {/* Interactive Showroom Rail Stage */}
      <div
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        className="relative z-10 mx-auto h-[355px] w-full max-w-[1600px] cursor-grab select-none active:cursor-grabbing sm:h-[520px] lg:h-[600px]"
      >
        {/* Physical horizontal clothing rail bar */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute top-[62px] right-0 left-0 z-10 h-[8px] shadow-[0_6px_14px_rgba(0,0,0,0.22)] sm:top-[64px] sm:h-[10px]"
          style={{ background: railColor }}
        />

        {/* Minimal wall mounting brackets */}
        {["10%", "90%"].map((leftPos) => (
          <div
            key={leftPos}
            aria-hidden="true"
            className={`pointer-events-none absolute top-0 z-0 h-[66px] w-[3px] sm:h-[68px] ${
              isCinema ? "bg-white/20" : isArchive ? "bg-[#505359]/70" : "bg-[#8f7446]/65"
            }`}
            style={{ left: leftPos }}
          />
        ))}

        {/* Garment hangers arranged cleanly along the rail with neighbor parting */}
        <div className="relative h-full w-full">
          {garments.map((g, idx) => {
            const offset = idx - activeIndex;
            const isActive = offset === 0;
            const absOff = Math.abs(offset);
            const cIdx = colorMap[g.id] ?? 0;
            const swatch = g.colors[cIdx] ?? g.colors[0]!;

            // Natural horizontal spacing with clean breathing gap around active inspected piece
            const spacingPct = isArchive ? 22 : 21;
            const partBoost = offset === 0 ? 0 : Math.sign(offset) * 5.5;
            const leftPct = 50 + offset * spacingPct + partBoost;
            const scale = isActive ? 1.07 : Math.max(0.79, 0.94 - absOff * 0.06);
            const archiveStagger = isArchive ? (idx % 2 === 0 ? 0 : 18) : 0;
            const zIndex = 20 - absOff;
            const opacity = isActive ? 1 : Math.max(0.45, 0.86 - absOff * 0.16);

            return (
              <div
                key={g.id}
                style={{
                  left: `${leftPct}%`,
                  top: `${56 + archiveStagger}px`,
                  zIndex,
                  opacity,
                  transform: `translateX(-50%) scale(${scale})`,
                  transition: reduced
                    ? "opacity 180ms ease"
                    : "left 520ms cubic-bezier(0.22,1,0.36,1), transform 520ms cubic-bezier(0.22,1,0.36,1), opacity 420ms ease",
                }}
                className="pointer-events-auto absolute flex flex-col items-center sm:top-[64px]"
              >
                {/* Hook-anchored pendulum container */}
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
                    marginTop: `${g.rackYOffset ?? 0}px`,
                  }}
                  className="group relative cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-4"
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
                        stroke={isArchive ? "#8d9096" : "#a98c57"}
                        strokeWidth="2.8"
                        strokeLinecap="round"
                      />
                    </svg>
                  )}
                  <img
                    src={g.cutout}
                    alt={`${g.title} on walnut hanger`}
                    draggable={false}
                    style={{
                      marginTop: `${g.hookTopPct}%`,
                      filter: [
                        swatch.filter ?? "",
                        isActive
                          ? isCinema
                            ? "drop-shadow(0 28px 34px rgba(0,0,0,0.85)) brightness(1.06)"
                            : "drop-shadow(0 26px 26px rgba(24,22,20,0.28))"
                          : isCinema
                            ? "drop-shadow(0 16px 22px rgba(0,0,0,0.75)) brightness(0.76)"
                            : "drop-shadow(0 14px 16px rgba(24,22,20,0.18))",
                      ]
                        .filter(Boolean)
                        .join(" "),
                    }}
                    className="h-auto w-full object-contain transition-[filter] duration-500"
                  />
                </button>

                {/* Floor contact shadow drifting subtly with pendulum swing */}
                <div
                  ref={(el) => {
                    shadowRefs.current[idx] = el;
                  }}
                  aria-hidden="true"
                  className="pointer-events-none absolute -bottom-5 left-1/2 h-4 w-[62%] rounded-full blur-lg"
                  style={{
                    background: isCinema ? "rgba(0,0,0,0.65)" : "rgba(35,30,24,0.24)",
                  }}
                />
              </div>
            );
          })}
        </div>
      </div>

      {/* Selected Garment Editorial Detail Strip (Clean, Zero Engineering Clutter) */}
      <div
        className={`relative z-20 border-t ${
          isCinema
            ? "border-white/12 bg-[#0c0c0d]/92"
            : isArchive
              ? "border-[#111112]/15 bg-[#e7e6e1]/92"
              : "border-[#181614]/12 bg-[#f7f5f0]/95"
        }`}
      >
        <AnimatePresence mode="wait">
          <motion.div
            key={active.id}
            initial={reduced ? { opacity: 1 } : { opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduced ? { opacity: 0 } : { opacity: 0, y: -8 }}
            transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
            className="mx-auto grid max-w-[1480px] gap-6 px-5 py-7 sm:px-8 lg:grid-cols-12 lg:items-center lg:px-14"
          >
            <div className="lg:col-span-5">
              <p
                className={`text-[11px] tracking-[0.12em] uppercase ${
                  isCinema ? "text-[#b69a68]" : "text-[#6c655c]"
                }`}
              >
                Look {active.look} — {active.category}
              </p>
              <h3 className={`${displayFont} mt-1 text-3xl sm:text-4xl`}>{active.title}</h3>
              <p
                className={`mt-1.5 max-w-[50ch] text-sm leading-relaxed ${
                  isCinema ? "text-white/68" : "text-[#57524b]"
                }`}
              >
                {active.note}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-6 lg:col-span-4">
              <div>
                <p
                  className={`mb-2 text-[11px] tracking-[0.08em] uppercase ${
                    isCinema ? "text-white/55" : "text-[#6c655c]"
                  }`}
                >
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
                          ? isCinema
                            ? "scale-105 border-[#f0ece4]"
                            : "scale-105 border-[#181614]"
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
                <p
                  className={`mb-2 text-[11px] tracking-[0.08em] uppercase ${
                    isCinema ? "text-white/55" : "text-[#6c655c]"
                  }`}
                >
                  Size
                </p>
                <div className="flex gap-1.5">
                  {active.sizes.map((sz) => (
                    <button
                      key={sz}
                      type="button"
                      onClick={() => setSelectedSize((s) => ({ ...s, [active.id]: sz }))}
                      className={`min-h-8 min-w-8 cursor-pointer border px-2 text-[11px] transition-colors ${
                        sz === activeSize
                          ? isCinema
                            ? "border-[#f0ece4] bg-[#f0ece4] text-[#0c0c0d]"
                            : "border-[#181614] bg-[#181614] text-[#f7f5f0]"
                          : isCinema
                            ? "border-white/20 text-white/75 hover:border-white/50"
                            : "border-[#181614]/20 text-[#181614] hover:border-[#181614]"
                      }`}
                    >
                      {sz}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="flex items-center justify-between gap-4 lg:col-span-3 lg:justify-end">
              <div className="lg:text-right">
                <p className="tabular-nums text-xl font-medium">
                  {formatStudioInr(active.pricePaise)}
                </p>
                <p className={`text-[11px] ${isCinema ? "text-white/50" : "text-[#6c655c]"}`}>
                  Incl. taxes
                </p>
              </div>
              <button
                type="button"
                onClick={(e) => onAddToBag?.(active, activeColor.name, activeSize, e.currentTarget)}
                className={`inline-flex min-h-12 cursor-pointer items-center gap-2 px-6 text-xs tracking-[0.09em] uppercase transition-colors ${
                  isCinema
                    ? "bg-[#f0ece4] text-[#0c0c0d] hover:bg-white"
                    : "bg-[#141312] text-[#f7f5f0] hover:bg-[#2c2a27]"
                }`}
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

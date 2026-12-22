"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import gsap from "gsap";
import { Check, Minus, Plus, ShieldCheck, Trash2, X } from "lucide-react";
import { SiteHeader } from "@/components/site-header";
import {
  FREE_SHIPPING_THRESHOLD_PAISE,
  PLAYGROUND_GARMENTS,
  type PlaygroundGarment,
} from "@/data/catalog";
import { formatInrFromPaise } from "@/lib/format-price";

interface CartLine {
  id: string;
  garment: PlaygroundGarment;
  size: string;
  swatchLabel: string;
  qty: number;
}

export default function FlyToCartPocPage() {
  const [items, setItems] = useState<CartLine[]>([
    {
      id: `${PLAYGROUND_GARMENTS[1]!.id}-M`,
      garment: PLAYGROUND_GARMENTS[1]!,
      size: "M",
      swatchLabel: PLAYGROUND_GARMENTS[1]!.swatches[0]!.label,
      qty: 1,
    },
  ]);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [couponInput, setCouponInput] = useState("");
  const [couponApplied, setCouponApplied] = useState<string | null>(null);
  const [calmCheckout, setCalmCheckout] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const overlayRef = useRef<HTMLDivElement>(null);

  const bagCount = items.reduce((sum, l) => sum + l.qty, 0);
  const subtotalPaise = items.reduce((sum, l) => sum + l.garment.pricePaise * l.qty, 0);
  // Pure integer discount math (10% off when AURA10 applied — never floats in totals!)
  const discountPaise = couponApplied === "AURA10" ? Math.round((subtotalPaise * 1000) / 10000) : 0;
  const shippingPaise =
    subtotalPaise >= FREE_SHIPPING_THRESHOLD_PAISE || subtotalPaise === 0 ? 0 : 9900;
  const totalPaise = subtotalPaise - discountPaise + shippingPaise;
  const shippingRemaining = Math.max(0, FREE_SHIPPING_THRESHOLD_PAISE - subtotalPaise);
  const shippingPct = Math.min(
    100,
    Math.round((subtotalPaise / FREE_SHIPPING_THRESHOLD_PAISE) * 100),
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setDrawerOpen(false);
        setCalmCheckout(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const flyAndAdd = useCallback(
    (garment: PlaygroundGarment, e: React.MouseEvent<HTMLButtonElement>) => {
      const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      const sourceRect = e.currentTarget.getBoundingClientRect();
      const targetEl = document.getElementById("playground-bag-target");
      const targetRect = targetEl?.getBoundingClientRect();

      const addItem = () => {
        setItems((prev) => {
          const lineId = `${garment.id}-M`;
          const exists = prev.find((l) => l.id === lineId);
          if (exists) {
            return prev.map((l) => (l.id === lineId ? { ...l, qty: l.qty + 1 } : l));
          }
          return [
            ...prev,
            {
              id: lineId,
              garment,
              size: "M",
              swatchLabel: garment.swatches[0]!.label,
              qty: 1,
            },
          ];
        });
        setToast(`Added ${garment.title} to bag`);
        window.setTimeout(() => setToast(null), 2200);
      };

      if (reduced || !targetRect || !overlayRef.current) {
        addItem();
        return;
      }

      // Ephemeral GSAP curved fly-to-cart thumbnail ghost
      const ghost = document.createElement("img");
      ghost.src = garment.posterUrl;
      ghost.alt = "";
      ghost.style.position = "fixed";
      ghost.style.left = `${sourceRect.left + sourceRect.width / 2 - 26}px`;
      ghost.style.top = `${sourceRect.top - 24}px`;
      ghost.style.width = "52px";
      ghost.style.height = "68px";
      ghost.style.objectFit = "cover";
      ghost.style.border = "1px solid #111111";
      ghost.style.pointerEvents = "none";
      ghost.style.zIndex = "70";
      overlayRef.current.appendChild(ghost);

      const dx = targetRect.left + targetRect.width / 2 - (sourceRect.left + sourceRect.width / 2);
      const dy = targetRect.top + targetRect.height / 2 - (sourceRect.top - 24);

      const tl = gsap.timeline({
        onComplete: () => {
          ghost.remove();
          addItem();
          if (targetEl) {
            gsap.fromTo(
              targetEl,
              { scale: 1 },
              { scale: 1.2, duration: 0.14, yoyo: true, repeat: 1, ease: "power2.out" },
            );
          }
        },
      });

      tl.to(ghost, {
        x: dx * 0.55,
        y: dy * 0.25 - 65,
        scale: 0.85,
        rotation: -6,
        duration: 0.28,
        ease: "power2.out",
      }).to(ghost, {
        x: dx,
        y: dy,
        scale: 0.24,
        opacity: 0.35,
        rotation: 8,
        duration: 0.32,
        ease: "power3.in",
      });
    },
    [],
  );

  const updateQty = (lineId: string, delta: number) => {
    setItems((prev) =>
      prev
        .map((l) => (l.id === lineId ? { ...l, qty: Math.max(0, l.qty + delta) } : l))
        .filter((l) => l.qty > 0),
    );
  };

  const applyCoupon = (e: React.FormEvent) => {
    e.preventDefault();
    if (couponInput.trim().toUpperCase() === "AURA10") {
      setCouponApplied("AURA10");
      setCouponInput("");
    }
  };

  return (
    <div className="min-h-screen bg-ivory text-obsidian">
      <div ref={overlayRef} className="pointer-events-none fixed inset-0 z-70" />
      <SiteHeader bagCount={bagCount} onBagClick={() => setDrawerOpen(true)} />

      <main className="mx-auto max-w-[1440px] px-4 py-10 sm:px-6 lg:px-12 lg:py-14">
        <div className="mb-10 flex flex-wrap items-end justify-between gap-4 border-b border-hairline pb-6">
          <div>
            <p className="text-[11px] tracking-[0.08em] text-neutral-gray uppercase">
              Commerce Choreography PoC
            </p>
            <h1 className="font-editorial mt-1 text-4xl sm:text-5xl">
              Fly-to-Bag &amp; Cart Drawer
            </h1>
            <p className="mt-2 max-w-[56ch] text-sm text-neutral-gray">
              Add any piece below to test the curved GSAP arc into the header bag icon. Open the bag
              drawer to preview Motion slide-over physics and Calm Mode checkout.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setDrawerOpen(true)}
            className="min-h-11 cursor-pointer border border-obsidian px-5 text-xs tracking-[0.08em] uppercase transition-colors hover:bg-obsidian hover:text-ivory"
          >
            Open Bag ({bagCount})
          </button>
        </div>

        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4 lg:gap-6">
          {PLAYGROUND_GARMENTS.map((g) => (
            <article key={g.id} className="flex flex-col border border-hairline bg-pure-white">
              <div className="aspect-[3/4] overflow-hidden bg-stone">
                <img src={g.posterUrl} alt={g.title} className="h-full w-full object-cover" />
              </div>
              <div className="flex flex-1 flex-col justify-between p-4">
                <div>
                  <p className="text-[11px] text-neutral-gray">{g.category}</p>
                  <h2 className="mt-0.5 text-sm font-medium text-obsidian">{g.title}</h2>
                  <p className="tabular-nums mt-1 text-xs text-neutral-gray">
                    {formatInrFromPaise(g.pricePaise)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={(e) => flyAndAdd(g, e)}
                  className="mt-4 min-h-10 w-full cursor-pointer bg-obsidian text-[11px] tracking-[0.08em] text-ivory uppercase transition-colors hover:bg-charcoal"
                >
                  Add to Bag
                </button>
              </div>
            </article>
          ))}
        </div>
      </main>

      {/* Non-blocking status toast */}
      <AnimatePresence>
        {toast && (
          <motion.div
            role="status"
            aria-live="polite"
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 12 }}
            className="fixed bottom-6 left-1/2 z-80 flex -translate-x-1/2 items-center gap-2 border border-hairline bg-obsidian px-5 py-3 text-xs text-ivory"
          >
            <Check className="h-3.5 w-3.5 text-muted-gold" />
            {toast}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Premium Slide-Over Cart Drawer (Motion owns mount/unmount & exit) */}
      <AnimatePresence>
        {drawerOpen && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.25 }}
              onClick={() => setDrawerOpen(false)}
              className="fixed inset-0 z-40 bg-obsidian/45"
            />
            <motion.aside
              role="dialog"
              aria-modal="true"
              aria-label="Shopping bag"
              initial={{ x: "100%" }}
              animate={{ x: 0 }}
              exit={{ x: "100%" }}
              transition={{ duration: 0.38, ease: [0.16, 1, 0.3, 1] }}
              className="fixed top-0 right-0 z-50 flex h-full w-full max-w-md flex-col border-l border-hairline bg-pure-white"
            >
              <div className="flex items-center justify-between border-b border-hairline px-6 py-5">
                <h2 className="font-editorial text-2xl">
                  Your Bag{" "}
                  <span className="tabular-nums text-base text-neutral-gray">({bagCount})</span>
                </h2>
                <button
                  type="button"
                  onClick={() => setDrawerOpen(false)}
                  aria-label="Close bag"
                  className="flex h-10 w-10 cursor-pointer items-center justify-center hover:bg-ivory"
                >
                  <X className="h-4 w-4" strokeWidth={1.5} />
                </button>
              </div>

              {/* Free shipping progress hairline */}
              <div className="border-b border-hairline bg-ivory px-6 py-3">
                <p className="text-xs text-charcoal">
                  {shippingRemaining === 0
                    ? "Complimentary insured express shipping unlocked."
                    : `${formatInrFromPaise(shippingRemaining)} away from complimentary shipping.`}
                </p>
                <div className="mt-2 h-0.5 w-full bg-hairline">
                  <motion.div
                    className="h-full bg-obsidian"
                    initial={false}
                    animate={{ width: `${shippingPct}%` }}
                    transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
                  />
                </div>
              </div>

              {/* Bag lines */}
              <div className="flex-1 overflow-y-auto px-6 py-4">
                {items.length === 0 ? (
                  <p className="py-16 text-center text-sm text-neutral-gray">
                    Your bag is currently empty.
                  </p>
                ) : (
                  <ul className="divide-y divide-hairline">
                    {items.map((line) => (
                      <li key={line.id} className="flex gap-4 py-4">
                        <div className="h-24 w-18 shrink-0 overflow-hidden bg-stone">
                          <img
                            src={line.garment.posterUrl}
                            alt={line.garment.title}
                            className="h-full w-full object-cover"
                          />
                        </div>
                        <div className="flex flex-1 flex-col justify-between">
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <p className="text-sm font-medium">{line.garment.title}</p>
                              <p className="text-xs text-neutral-gray">
                                {line.swatchLabel} · Size {line.size}
                              </p>
                            </div>
                            <button
                              type="button"
                              aria-label={`Remove ${line.garment.title}`}
                              onClick={() => updateQty(line.id, -line.qty)}
                              className="cursor-pointer p-1 text-neutral-gray hover:text-danger"
                            >
                              <Trash2 className="h-3.5 w-3.5" strokeWidth={1.5} />
                            </button>
                          </div>

                          <div className="flex items-center justify-between">
                            <div className="flex items-center border border-hairline">
                              <button
                                type="button"
                                aria-label="Decrease quantity"
                                onClick={() => updateQty(line.id, -1)}
                                className="flex h-8 w-8 cursor-pointer items-center justify-center hover:bg-ivory"
                              >
                                <Minus className="h-3 w-3" />
                              </button>
                              <span className="tabular-nums w-8 text-center text-xs">
                                {line.qty}
                              </span>
                              <button
                                type="button"
                                aria-label="Increase quantity"
                                onClick={() => updateQty(line.id, 1)}
                                className="flex h-8 w-8 cursor-pointer items-center justify-center hover:bg-ivory"
                              >
                                <Plus className="h-3 w-3" />
                              </button>
                            </div>
                            <span className="tabular-nums text-xs font-medium">
                              {formatInrFromPaise(line.garment.pricePaise * line.qty)}
                            </span>
                          </div>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              {/* Coupon + totals */}
              <div className="border-t border-hairline bg-ivory p-6">
                <form onSubmit={applyCoupon} className="mb-4 flex gap-2">
                  <input
                    value={couponInput}
                    onChange={(e) => setCouponInput(e.target.value)}
                    placeholder="Coupon (try AURA10)"
                    className="h-10 flex-1 border border-hairline bg-pure-white px-3 text-xs outline-none focus:border-obsidian"
                  />
                  <button
                    type="submit"
                    className="h-10 cursor-pointer border border-obsidian px-4 text-[11px] tracking-[0.06em] uppercase hover:bg-obsidian hover:text-ivory"
                  >
                    Apply
                  </button>
                </form>

                <dl className="space-y-1.5 text-xs">
                  <div className="flex justify-between">
                    <dt className="text-neutral-gray">Subtotal</dt>
                    <dd className="tabular-nums">{formatInrFromPaise(subtotalPaise)}</dd>
                  </div>
                  {discountPaise > 0 && (
                    <div className="flex justify-between text-success">
                      <dt>Discount ({couponApplied})</dt>
                      <dd className="tabular-nums">-{formatInrFromPaise(discountPaise)}</dd>
                    </div>
                  )}
                  <div className="flex justify-between">
                    <dt className="text-neutral-gray">Shipping</dt>
                    <dd className="tabular-nums">
                      {shippingPaise === 0 ? "Free" : formatInrFromPaise(shippingPaise)}
                    </dd>
                  </div>
                  <div className="flex justify-between border-t border-hairline pt-2 text-sm font-medium">
                    <dt>Estimated Total</dt>
                    <dd className="tabular-nums">{formatInrFromPaise(totalPaise)}</dd>
                  </div>
                </dl>

                <button
                  type="button"
                  disabled={items.length === 0}
                  onClick={() => {
                    setDrawerOpen(false);
                    setCalmCheckout(true);
                  }}
                  className="mt-5 min-h-12 w-full cursor-pointer bg-obsidian text-xs tracking-[0.08em] text-ivory uppercase transition-colors hover:bg-charcoal disabled:cursor-not-allowed disabled:opacity-40"
                >
                  Proceed to Calm Checkout
                </button>
              </div>
            </motion.aside>
          </>
        )}
      </AnimatePresence>

      {/* Calm Mode Checkout Concept Teaser (Zero 3D / Zero ScrollTrigger) */}
      <AnimatePresence>
        {calmCheckout && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-60 flex items-center justify-center bg-obsidian/60 p-4"
          >
            <div className="w-full max-w-lg border border-hairline bg-pure-white p-8">
              <div className="flex items-center gap-2 text-success">
                <ShieldCheck className="h-5 w-5" strokeWidth={1.5} />
                <span className="text-xs font-medium tracking-[0.06em] uppercase">
                  Calm Mode Checkout Guarantee
                </span>
              </div>
              <h3 className="font-editorial mt-3 text-3xl">Zero distraction. Zero 3D overhead.</h3>
              <p className="mt-3 text-sm leading-relaxed text-neutral-gray">
                In production `/checkout`, Three.js, GSAP ScrollTrigger, and Lenis are completely
                excluded (`0 KB`). Authoritative pricing, GST split, inventory reservation, and
                Razorpay/COD verification happen strictly on the Phase 5–6 backend.
              </p>
              <div className="mt-6 flex justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setCalmCheckout(false)}
                  className="min-h-10 cursor-pointer bg-obsidian px-5 text-xs tracking-[0.06em] text-ivory uppercase"
                >
                  Back to Lab
                </button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import gsap from "gsap";
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  Check,
  Loader2,
  Minus,
  Plus,
  ShoppingBag,
  Sparkles,
  Trash2,
  X,
  ZoomIn,
} from "lucide-react";
import { formatStudioInr, type StudioGarment } from "@/data/studio-catalog";

interface HookCalibration {
  /** Fraction of 3:4 image width where hook stem meets rail */
  hookX: number;
  /** Fraction of 3:4 image height where inner hook arch kisses the rail bar */
  apexY: number;
  /** Whether Vision cutout trimmed the hook and needs a matched SVG hook */
  needsSvgHook: boolean;
  /** Y% inside 3:4 box where SVG hook bottom stem tucks behind wooden hanger */
  svgHookTopPct?: number;
  svgHookHeightPct?: number;
  /** Split headline for refined serif + italic accent rhythm */
  titlePrimary: string;
  titleAccent: string;
  /** Honest cut descriptor for studio card (marked placeholder in storyboard) */
  cutLabel: string;
  /** Default zoom focus % for Detail weave inspection */
  detailOrigin: string;
  /** Relative width factor on stage so silhouette proportions feel authentic */
  stageWidthFactor: number;
}

const HOOK_CALIBRATION: Record<string, HookCalibration> = {
  "double-breasted-overcoat": {
    hookX: 0.517,
    apexY: 0.124,
    needsSvgHook: false,
    titlePrimary: "Overcoat",
    titleAccent: "in Obsidian",
    cutLabel: "Full-canvas peak lapel",
    detailOrigin: "50% 34%",
    stageWidthFactor: 1.06,
  },
  "unlined-linen-blazer": {
    hookX: 0.495,
    apexY: 0.139,
    needsSvgHook: false,
    titlePrimary: "Linen Blazer",
    titleAccent: "in Raw Ivory",
    cutLabel: "Unstructured single-breasted",
    detailOrigin: "48% 39%",
    stageWidthFactor: 1.03,
  },
  "ribbed-merino-knit": {
    hookX: 0.5,
    apexY: 0.121,
    needsSvgHook: true,
    svgHookTopPct: 10.6,
    svgHookHeightPct: 12.2,
    titlePrimary: "Merino Knit",
    titleAccent: "in Espresso",
    cutLabel: "Heavy vertical rib mock-neck",
    detailOrigin: "50% 36%",
    stageWidthFactor: 0.99,
  },
  "pleated-wool-trouser": {
    hookX: 0.497,
    apexY: 0.112,
    needsSvgHook: false,
    titlePrimary: "Pleated Trouser",
    titleAccent: "in Charcoal",
    cutLabel: "Double forward pleat wide leg",
    detailOrigin: "50% 28%",
    stageWidthFactor: 0.92,
  },
  "bias-silk-column-dress": {
    hookX: 0.5,
    apexY: 0.055,
    needsSvgHook: true,
    svgHookTopPct: 3.9,
    svgHookHeightPct: 11.4,
    titlePrimary: "Silk Column",
    titleAccent: "in Champagne",
    cutLabel: "Bias-cut cowl drape",
    detailOrigin: "50% 31%",
    stageWidthFactor: 0.88,
  },
};

const DEFAULT_CAL: HookCalibration = {
  hookX: 0.5,
  apexY: 0.12,
  needsSvgHook: false,
  titlePrimary: "Garment",
  titleAccent: "Studio Piece",
  cutLabel: "Atelier cut",
  detailOrigin: "50% 35%",
  stageWidthFactor: 1,
};

type InspectionView = "front" | "detail" | "side" | "back";

interface BagLine {
  key: string;
  garmentId: string;
  title: string;
  colorName: string;
  colorHex: string;
  size: string;
  unitPricePaise: number;
  qty: number;
  cutout: string;
}

type CartMutationState =
  | { status: "idle" }
  | { status: "pending"; key: string }
  | { status: "success"; key: string; message: string }
  | { status: "error"; key: string; message: string };

/**
 * Typed mock server-like reserve request.
 * Bag state only commits after this resolves `ok: true` — animation completion never fakes success.
 */
function mockReserveCartItem(shouldFail: boolean): Promise<{ ok: boolean; error?: string }> {
  return new Promise((resolve) => {
    window.setTimeout(() => {
      if (shouldFail) {
        resolve({
          ok: false,
          error: "Could not reserve piece (simulated failure). Bag unchanged.",
        });
      } else {
        resolve({ ok: true });
      }
    }, 420);
  });
}

function formatIndex(n: number): string {
  return String(n).padStart(2, "0");
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

interface StageMetrics {
  width: number;
  height: number;
  isMobile: boolean;
  isTablet: boolean;
}

const DEFAULT_METRICS: StageMetrics = {
  width: 1440,
  height: 900,
  isMobile: false,
  isTablet: false,
};

export function DiagonalAuraRail({ garments }: { garments: StudioGarment[] }) {
  const [activeIndex, setActiveIndex] = useState(0);
  const [inspecting, setInspecting] = useState(false);
  const [angleView, setAngleView] = useState<InspectionView>("front");
  const [detailOrigin, setDetailOrigin] = useState<{ x: number; y: number } | null>(null);
  const [colorMap, setColorMap] = useState<Record<string, number>>({});
  const [sizeMap, setSizeMap] = useState<Record<string, string>>({});
  const [reducedMotion, setReducedMotion] = useState(false);
  const [calmMode, setCalmMode] = useState(false);
  const [bagOpen, setBagOpen] = useState(false);
  const [bagLines, setBagLines] = useState<BagLine[]>([]);
  const [simulateFailure, setSimulateFailure] = useState(false);
  const [cartMutation, setCartMutation] = useState<CartMutationState>({ status: "idle" });
  const [announcement, setAnnouncement] = useState("");
  const [metrics, setMetrics] = useState<StageMetrics>(DEFAULT_METRICS);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const railBarRef = useRef<HTMLDivElement | null>(null);
  const railShadowRef = useRef<HTMLDivElement | null>(null);
  const garmentNodeRefs = useRef<(HTMLDivElement | null)[]>([]);
  const swingNodeRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const bagBtnRef = useRef<HTMLButtonElement | null>(null);
  const railInfoRef = useRef<HTMLDivElement | null>(null);
  const inspectInfoRef = useRef<HTMLDivElement | null>(null);
  const backPillRef = useRef<HTMLButtonElement | null>(null);
  const inspectToolbarRef = useRef<HTMLDivElement | null>(null);
  const flyLayerRef = useRef<HTMLDivElement | null>(null);

  // Single mutable animation state object — zero React re-renders per frame, zero animation stacking
  const animRef = useRef({
    slotPos: 0, // continuous active index
    inspectT: 0, // 0 = diagonal rail, 1 = flattened inspection stage
    dragShift: 0, // gentle drag preview displacement
  });
  const activeTweenRef = useRef<gsap.core.Tween | null>(null);
  const inspectTweenRef = useRef<gsap.core.Tween | null>(null);
  const swingAngleRef = useRef<number[]>(garments.map(() => 0));
  const swingVelRef = useRef<number[]>(garments.map(() => 0));
  const prevIndexRef = useRef(0);
  const wheelLockRef = useRef(0);
  const dragStateRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    lastX: number;
    moved: boolean;
  } | null>(null);
  const inspectTiltRef = useRef<{ targetX: number; currentX: number }>({
    targetX: 0,
    currentX: 0,
  });

  const activeGarment = garments[activeIndex] ?? garments[0]!;
  const activeCal = HOOK_CALIBRATION[activeGarment.id] ?? DEFAULT_CAL;
  const activeColorIdx = colorMap[activeGarment.id] ?? 0;
  const activeColor = activeGarment.colors[activeColorIdx] ?? activeGarment.colors[0]!;
  const activeSize = sizeMap[activeGarment.id] ?? activeGarment.sizes[1] ?? activeGarment.sizes[0]!;

  const bagCount = useMemo(() => bagLines.reduce((sum, l) => sum + l.qty, 0), [bagLines]);
  const bagSubtotalPaise = useMemo(
    () => bagLines.reduce((sum, l) => sum + l.unitPricePaise * l.qty, 0),
    [bagLines],
  );

  const motionDisabled = reducedMotion || calmMode;
  const motionDisabledRef = useRef(motionDisabled);
  motionDisabledRef.current = motionDisabled;
  const metricsRef = useRef(metrics);
  metricsRef.current = metrics;
  const activeIndexRef = useRef(activeIndex);
  activeIndexRef.current = activeIndex;
  const inspectingRef = useRef(inspecting);
  inspectingRef.current = inspecting;

  // Detect OS reduced motion & viewport dimensions
  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const syncMotion = () => setReducedMotion(mq.matches);
    syncMotion();
    mq.addEventListener("change", syncMotion);

    const measure = () => {
      const el = stageRef.current;
      const w = el?.clientWidth || window.innerWidth;
      const h = el?.clientHeight || window.innerHeight;
      setMetrics({
        width: w,
        height: h,
        isMobile: w < 768,
        isTablet: w >= 768 && w < 1024,
      });
    };
    measure();
    window.addEventListener("resize", measure);

    return () => {
      mq.removeEventListener("change", syncMotion);
      window.removeEventListener("resize", measure);
    };
  }, []);

  // Core spatial layout renderer — maps (slotPos, inspectT, dragShift, swingAngles) directly to DOM transforms
  const applyLayout = useCallback(
    (nowMs?: number) => {
      const { width: W, height: H, isMobile, isTablet } = metricsRef.current;
      const { slotPos, inspectT, dragShift } = animRef.current;

      // Diagonal rail geometry (0 = diagonal showroom, 1 = flattened inspection bar)
      const diagSlopeDeg = isMobile ? 6.8 : isTablet ? 6.4 : 6.2;
      const slopeDeg = lerp(diagSlopeDeg, 0, inspectT);
      const slopeRad = (slopeDeg * Math.PI) / 180;
      const tanSlope = Math.tan(slopeRad);

      // Anchor point where active front-most hanger sits along the rail
      const anchorX = isMobile
        ? lerp(W * 0.35, W * 0.5, inspectT)
        : isTablet
          ? lerp(W * 0.33, W * 0.34, inspectT)
          : lerp(W * 0.315, W * 0.285, inspectT);
      const anchorY = isMobile
        ? lerp(H * 0.225, H * 0.19, inspectT)
        : isTablet
          ? lerp(H * 0.255, H * 0.19, inspectT)
          : lerp(H * 0.215, H * 0.165, inspectT);

      // Exact linear rail height at any X coordinate
      const railYAt = (x: number) => anchorY + (x - anchorX) * tanSlope;

      // Position the physical blackened-steel rail bar
      if (railBarRef.current) {
        const diagLeft = isMobile ? W * 0.08 : isTablet ? W * 0.08 : W * 0.155;
        const diagRight = isMobile ? W * 0.96 : isTablet ? W * 0.72 : W * 0.575;
        const barLeft = lerp(diagLeft, 0, inspectT);
        const barRight = lerp(diagRight, W, inspectT);
        const barWidth = Math.max(200, barRight - barLeft);
        const midX = barLeft + barWidth * 0.5;
        const midY = railYAt(midX);
        const hyp = barWidth / Math.max(0.92, Math.cos(slopeRad));

        railBarRef.current.style.width = `${hyp.toFixed(1)}px`;
        railBarRef.current.style.transform = `translate3d(${(midX - hyp / 2).toFixed(1)}px, ${(midY - 1.5).toFixed(1)}px, 0) rotate(${slopeDeg.toFixed(3)}deg)`;
        railBarRef.current.style.opacity = "1";
      }

      if (railShadowRef.current) {
        const diagLeft = isMobile ? W * 0.08 : W * 0.155;
        const diagRight = isMobile ? W * 0.96 : W * 0.575;
        const barLeft = lerp(diagLeft, 0, inspectT);
        const barRight = lerp(diagRight, W, inspectT);
        const barWidth = Math.max(200, barRight - barLeft);
        const midX = barLeft + barWidth * 0.5;
        const midY = railYAt(midX) + 5;
        railShadowRef.current.style.width = `${(barWidth * 0.98).toFixed(1)}px`;
        railShadowRef.current.style.transform = `translate3d(${(midX - barWidth * 0.49).toFixed(1)}px, ${midY.toFixed(1)}px, 0) rotate(${slopeDeg.toFixed(3)}deg)`;
        railShadowRef.current.style.opacity = `${lerp(0.28, 0.16, inspectT).toFixed(2)}`;
      }

      // Base garment box width scaled cleanly to stage viewport
      const baseGarmentWidth = isMobile
        ? clamp(W * 0.64, 210, 295)
        : isTablet
          ? clamp(W * 0.42, 280, 360)
          : clamp(Math.min(W * 0.275, H * 0.44), 270, 420);

      // Update every garment slot along the exact rail line
      for (let i = 0; i < garments.length; i++) {
        const node = garmentNodeRefs.current[i];
        const swingNode = swingNodeRefs.current[i];
        const g = garments[i]!;
        const cal = HOOK_CALIBRATION[g.id] ?? DEFAULT_CAL;
        if (!node) continue;

        const d = i - slotPos + dragShift * 0.0022;
        const absD = Math.abs(d);
        const isFocusSlot = i === activeIndexRef.current;

        // Horizontal distribution: tight overlapping cluster behind front-left anchor
        let offsetX = 0;
        if (d >= 0) {
          // Foreshortened tight step spacing along diagonal rail
          const step1 = isMobile ? W * 0.155 : isTablet ? W * 0.092 : W * 0.068;
          const decay = 0.85;
          // Geometric sum for crisp, non-linear receding perspective
          const steps = d;
          const full = Math.floor(steps);
          const frac = steps - full;
          let sum = 0;
          for (let s = 0; s < full; s++) {
            sum += step1 * Math.pow(decay, s);
          }
          sum += step1 * Math.pow(decay, full) * frac;
          offsetX = sum;
        } else {
          // Passed garments slide clearly off to the left
          offsetX = d * (isMobile ? W * 0.62 : W * 0.24);
        }

        const xRail = anchorX + offsetX;
        const yRail = railYAt(xRail);

        // Scale along depth vector + smooth enlargement when taken off rail
        const diagScale =
          d >= 0 ? Math.pow(0.895, Math.min(d, 5)) : lerp(1, 1.07, Math.min(absD, 1));
        const inspectTargetScale = isMobile ? 0.82 : isTablet ? 1.08 : 1.24;
        const scale = isFocusSlot
          ? lerp(diagScale, inspectTargetScale, inspectT)
          : lerp(diagScale, diagScale * 0.92, inspectT);

        // Slide non-active siblings cleanly right/back during inspection
        const x = isFocusSlot ? xRail : xRail + lerp(0, isMobile ? 70 : 62, inspectT);
        const y = isFocusSlot ? yRail : yRail + lerp(0, 12, inspectT);

        // Opacity & soft depth blur
        let baseOpacity = 1;
        if (d < -0.05) {
          baseOpacity = clamp(1 + d * 1.38, 0, 1);
        } else if (d > 0) {
          baseOpacity = clamp(1 - d * 0.055, 0.72, 1);
        }
        const opacity = isFocusSlot ? 1 : lerp(baseOpacity, 0, clamp(inspectT * 1.25, 0, 1));
        const blurPx = isFocusSlot ? 0 : lerp(Math.max(0, (d - 1) * 0.25), 3.5, inspectT);

        // Front-most garment sits cleanly in front; trailing garments overlap sequentially behind
        const zIndex = isFocusSlot
          ? 50
          : d >= 0
            ? Math.max(10, 45 - Math.round(d * 5))
            : Math.max(5, 45 + Math.round(d * 5));

        const gWidth = baseGarmentWidth * cal.stageWidthFactor;
        const gHeight = gWidth * (4 / 3);
        const hookOffsetX = gWidth * cal.hookX;
        const hookOffsetY = gHeight * cal.apexY;

        // Slight oblique angle on trailing rack pieces so overlap reads spatially
        const rotY = isFocusSlot
          ? lerp(0, inspectTiltRef.current.currentX, inspectT)
          : d > 0
            ? -clamp(d * 4.2, 0, 14)
            : 4;

        node.style.width = `${gWidth.toFixed(1)}px`;
        node.style.height = `${gHeight.toFixed(1)}px`;
        node.style.transformOrigin = `${hookOffsetX.toFixed(1)}px ${hookOffsetY.toFixed(1)}px`;
        node.style.transform = `translate3d(${(x - hookOffsetX).toFixed(1)}px, ${(y - hookOffsetY).toFixed(1)}px, 0) perspective(1100px) rotateY(${rotY.toFixed(2)}deg) scale(${scale.toFixed(4)})`;
        node.style.zIndex = String(zIndex);
        node.style.opacity = opacity.toFixed(3);
        node.style.filter = blurPx > 0.1 ? `blur(${blurPx.toFixed(2)}px)` : "none";
        node.style.pointerEvents =
          opacity > 0.18 && (!inspectingRef.current || isFocusSlot) ? "auto" : "none";

        // Spring-damped pendulum rotation anchored precisely at the hook point
        if (swingNode) {
          const swingDeg = motionDisabledRef.current
            ? 0
            : (swingAngleRef.current[i] ?? 0) * (isFocusSlot ? lerp(1, 0.32, inspectT) : 1);
          swingNode.style.transformOrigin = `${(cal.hookX * 100).toFixed(2)}% ${(cal.apexY * 100).toFixed(2)}%`;
          swingNode.style.transform = `rotate(${swingDeg.toFixed(2)}deg)`;
        }
      }

      // Crossfade rail metadata <-> full inspection panel cleanly on right side
      if (railInfoRef.current) {
        const op = clamp(1 - inspectT * 2.1, 0, 1);
        railInfoRef.current.style.opacity = op.toFixed(3);
        railInfoRef.current.style.transform = `translate3d(0, ${(-inspectT * 18).toFixed(1)}px, 0)`;
        railInfoRef.current.style.pointerEvents = op > 0.2 ? "auto" : "none";
      }
      if (inspectInfoRef.current) {
        const op = clamp((inspectT - 0.36) * 1.9, 0, 1);
        inspectInfoRef.current.style.opacity = op.toFixed(3);
        inspectInfoRef.current.style.transform = `translate3d(0, ${(18 * (1 - op)).toFixed(1)}px, 0)`;
        inspectInfoRef.current.style.pointerEvents = op > 0.35 ? "auto" : "none";
      }
      if (backPillRef.current) {
        const op = clamp((inspectT - 0.45) * 2.2, 0, 1);
        backPillRef.current.style.opacity = op.toFixed(3);
        backPillRef.current.style.transform = `translate3d(0, ${(8 * (1 - op)).toFixed(1)}px, 0)`;
        backPillRef.current.style.pointerEvents = op > 0.4 ? "auto" : "none";
      }
      if (inspectToolbarRef.current) {
        const op = clamp((inspectT - 0.45) * 2.2, 0, 1);
        inspectToolbarRef.current.style.opacity = op.toFixed(3);
        inspectToolbarRef.current.style.transform = `translate3d(0, ${(10 * (1 - op)).toFixed(1)}px, 0)`;
        inspectToolbarRef.current.style.pointerEvents = op > 0.4 ? "auto" : "none";
      }

      void nowMs;
    },
    [garments],
  );

  // Trigger layout on mount / resize / state sync
  useEffect(() => {
    applyLayout();
  }, [applyLayout, metrics, activeIndex, inspecting]);

  // Animate continuous slot position whenever activeIndex changes
  useEffect(() => {
    const dir = activeIndex - prevIndexRef.current;
    prevIndexRef.current = activeIndex;

    if (dir !== 0 && !motionDisabledRef.current) {
      swingVelRef.current = swingVelRef.current.map((v, i) => {
        const dist = Math.abs(i - activeIndex);
        return clamp(v + -dir * (10.5 / (1 + dist * 0.42)), -26, 26);
      });
    }

    activeTweenRef.current?.kill();
    if (motionDisabledRef.current) {
      animRef.current.slotPos = activeIndex;
      animRef.current.dragShift = 0;
      applyLayout();
    } else {
      activeTweenRef.current = gsap.to(animRef.current, {
        slotPos: activeIndex,
        dragShift: 0,
        duration: 0.72,
        ease: "power3.out",
        onUpdate: () => applyLayout(),
      });
    }

    // Reset angle & mutation message when stepping to another piece
    setAngleView("front");
    setDetailOrigin(null);
    setCartMutation((prev) => (prev.status === "pending" ? prev : { status: "idle" }));
    setAnnouncement(
      `${garments[activeIndex]?.title ?? ""} — ${formatStudioInr(garments[activeIndex]?.pricePaise ?? 0)}`,
    );
  }, [activeIndex, applyLayout, garments]);

  // Animate continuous "Take off the rack" inspection state (fully reversible mid-flight)
  useEffect(() => {
    inspectTweenRef.current?.kill();
    if (!inspecting) {
      setAngleView("front");
      setDetailOrigin(null);
      inspectTiltRef.current.targetX = 0;
    }

    if (motionDisabledRef.current) {
      animRef.current.inspectT = inspecting ? 1 : 0;
      applyLayout();
    } else {
      inspectTweenRef.current = gsap.to(animRef.current, {
        inspectT: inspecting ? 1 : 0,
        duration: inspecting ? 0.78 : 0.68,
        ease: "power3.inOut",
        onUpdate: () => applyLayout(),
      });
    }
  }, [inspecting, applyLayout]);

  // Gentle spring-damped pendulum loop anchored right at each hanger hook
  useEffect(() => {
    if (motionDisabled) {
      swingAngleRef.current = garments.map(() => 0);
      swingVelRef.current = garments.map(() => 0);
      applyLayout();
      return;
    }

    let rafId = 0;
    let last = performance.now();

    const tick = (now: number) => {
      const dt = Math.min((now - last) / 1000, 0.04);
      last = now;

      let dirty = false;
      for (let i = 0; i < garments.length; i++) {
        const ambient = Math.sin(now * 0.0009 + i * 1.45) * 0.28;
        const angle = swingAngleRef.current[i] ?? 0;
        const vel = swingVelRef.current[i] ?? 0;
        const acc = -24 * (angle - ambient) - 3.6 * vel;
        const nextVel = vel + acc * dt;
        const nextAngle = clamp(angle + nextVel * dt, -7.2, 7.2);
        swingVelRef.current[i] = nextVel;
        swingAngleRef.current[i] = nextAngle;
        if (Math.abs(nextAngle) > 0.01 || Math.abs(nextVel) > 0.01) dirty = true;
      }

      // Smooth inspection micro-tilt easing
      const tiltDiff = inspectTiltRef.current.targetX - inspectTiltRef.current.currentX;
      if (Math.abs(tiltDiff) > 0.02) {
        inspectTiltRef.current.currentX += tiltDiff * Math.min(1, dt * 8);
        dirty = true;
      }

      if (dirty) applyLayout(now);
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [applyLayout, garments, motionDisabled]);

  const goPrev = useCallback(() => {
    setActiveIndex((i) => Math.max(0, i - 1));
  }, []);

  const goNext = useCallback(() => {
    setActiveIndex((i) => Math.min(garments.length - 1, i + 1));
  }, [garments.length]);

  const openInspection = useCallback((idx?: number) => {
    if (typeof idx === "number" && idx !== activeIndexRef.current) {
      setActiveIndex(idx);
    }
    setInspecting(true);
  }, []);

  const closeInspection = useCallback(() => {
    setInspecting(false);
  }, []);

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName)) return;

      if (e.key === "Escape") {
        if (bagOpen) setBagOpen(false);
        else if (inspectingRef.current) closeInspection();
        return;
      }
      if (bagOpen) return;
      if (e.key === "ArrowLeft") {
        e.preventDefault();
        goPrev();
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        goNext();
      } else if (e.key === "Enter" && !inspectingRef.current && target === document.body) {
        e.preventDefault();
        openInspection();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [bagOpen, closeInspection, goNext, goPrev, openInspection]);

  // Pointer drag / swipe / wheel handlers
  const handleStagePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || inspecting) return;
    if ((e.target as HTMLElement).closest("button, a")) return;
    dragStateRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      lastX: e.clientX,
      moved: false,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handleStagePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (inspecting) {
      if (!motionDisabled && stageRef.current && angleView === "front") {
        const rect = stageRef.current.getBoundingClientRect();
        const relX = (e.clientX - rect.left) / Math.max(1, rect.width);
        inspectTiltRef.current.targetX = clamp((relX - 0.3) * 14, -5.5, 5.5);
      }
      return;
    }

    const drag = dragStateRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    const dx = e.clientX - drag.lastX;
    drag.lastX = e.clientX;
    if (Math.abs(e.clientX - drag.startX) > 6) drag.moved = true;

    animRef.current.dragShift = clamp(e.clientX - drag.startX, -180, 180) * -1;
    if (!motionDisabled) {
      swingVelRef.current = swingVelRef.current.map((v) => clamp(v - dx * 0.48, -28, 28));
    }
    applyLayout();
  };

  const handleStagePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragStateRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    dragStateRef.current = null;
    const delta = e.clientX - drag.startX;

    if (delta < -46) {
      goNext();
    } else if (delta > 46) {
      goPrev();
    } else {
      gsap.to(animRef.current, {
        dragShift: 0,
        duration: 0.35,
        ease: "power2.out",
        onUpdate: () => applyLayout(),
      });
    }
  };

  const handleStageWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (inspecting || bagOpen) return;
    const now = performance.now();
    if (now - wheelLockRef.current < 360) return;
    const dominant = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
    if (Math.abs(dominant) < 24) return;
    wheelLockRef.current = now;
    if (dominant > 0) goNext();
    else goPrev();
  };

  const handleGarmentClick = (idx: number) => {
    if (inspecting) {
      if (idx === activeIndex) {
        if (angleView === "front") {
          setAngleView("detail");
        } else {
          setAngleView("front");
          setDetailOrigin(null);
        }
      }
      return;
    }
    if (idx === activeIndex) {
      openInspection(idx);
    } else {
      setActiveIndex(idx);
    }
  };

  const handleDetailPointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (angleView !== "detail") return;
    const rect = e.currentTarget.getBoundingClientRect();
    const x = clamp(((e.clientX - rect.left) / rect.width) * 100, 12, 88);
    const y = clamp(((e.clientY - rect.top) / rect.height) * 100, 14, 88);
    setDetailOrigin({ x, y });
  };

  // GSAP Fly-to-Bag visual arc (purely decorative; NEVER confirms cart state)
  const launchFlyToBag = (sourceEl: HTMLElement | null, cutoutSrc: string, filter?: string) => {
    if (motionDisabled || !sourceEl || !bagBtnRef.current || !flyLayerRef.current) return;
    const srcRect = sourceEl.getBoundingClientRect();
    const dstRect = bagBtnRef.current.getBoundingClientRect();

    const flyer = document.createElement("img");
    flyer.src = cutoutSrc;
    flyer.alt = "";
    flyer.style.position = "fixed";
    flyer.style.left = `${srcRect.left + srcRect.width * 0.5 - 42}px`;
    flyer.style.top = `${srcRect.top + srcRect.height * 0.4 - 56}px`;
    flyer.style.width = "84px";
    flyer.style.height = "112px";
    flyer.style.objectFit = "contain";
    flyer.style.pointerEvents = "none";
    flyer.style.zIndex = "90";
    if (filter) flyer.style.filter = filter;
    flyLayerRef.current.appendChild(flyer);

    const dx = dstRect.left + dstRect.width / 2 - (srcRect.left + srcRect.width * 0.5);
    const dy = dstRect.top + dstRect.height / 2 - (srcRect.top + srcRect.height * 0.4);

    const tl = gsap.timeline({
      onComplete: () => flyer.remove(),
    });
    tl.to(flyer, {
      x: dx * 0.55,
      y: dy * 0.25 - 64,
      scale: 0.72,
      rotation: 8,
      duration: 0.28,
      ease: "power2.out",
    }).to(flyer, {
      x: dx,
      y: dy,
      scale: 0.2,
      opacity: 0.15,
      rotation: 16,
      duration: 0.34,
      ease: "power2.in",
    });
  };

  // Authoritative typed mock Add-to-Bag mutation (pending -> success | error/rollback)
  const handleAddToBag = async (sourceEl: HTMLElement | null) => {
    const key = `${activeGarment.id}__${activeColor.name}__${activeSize}`;
    if (cartMutation.status === "pending") return;

    setCartMutation({ status: "pending", key });
    setAnnouncement(`Reserving ${activeGarment.title}, size ${activeSize}`);

    const garmentEl = garmentNodeRefs.current[activeIndex];
    launchFlyToBag(garmentEl ?? sourceEl, activeGarment.cutout, activeColor.filter);

    const result = await mockReserveCartItem(simulateFailure);
    if (!result.ok) {
      setCartMutation({
        status: "error",
        key,
        message: result.error ?? "Reservation failed — bag unchanged.",
      });
      setAnnouncement("Could not add item to bag. No changes were made.");
      return;
    }

    // Commit bag state strictly AFTER confirmation resolves
    setBagLines((prev) => {
      const existing = prev.find((l) => l.key === key);
      if (existing) {
        return prev.map((l) => (l.key === key ? { ...l, qty: l.qty + 1 } : l));
      }
      return [
        ...prev,
        {
          key,
          garmentId: activeGarment.id,
          title: activeGarment.title,
          colorName: activeColor.name,
          colorHex: activeColor.hex,
          size: activeSize,
          unitPricePaise: activeGarment.pricePaise,
          qty: 1,
          cutout: activeGarment.cutout,
        },
      ];
    });

    if (!motionDisabled && bagBtnRef.current) {
      gsap.fromTo(
        bagBtnRef.current,
        { scale: 1 },
        { scale: 1.12, duration: 0.16, yoyo: true, repeat: 1, ease: "power2.out" },
      );
    }

    setCartMutation({
      status: "success",
      key,
      message: "Added to bag",
    });
    setAnnouncement(`${activeGarment.title} added to bag.`);
    window.setTimeout(() => {
      setCartMutation((curr) =>
        curr.status === "success" && curr.key === key ? { status: "idle" } : curr,
      );
      setBagOpen(true);
    }, 340);
  };

  const updateBagQty = (key: string, delta: number) => {
    setBagLines((prev) =>
      prev
        .map((l) => (l.key === key ? { ...l, qty: Math.max(0, l.qty + delta) } : l))
        .filter((l) => l.qty > 0),
    );
  };

  const activeKey = `${activeGarment.id}__${activeColor.name}__${activeSize}`;
  const isAddingThis = cartMutation.status === "pending" && cartMutation.key === activeKey;
  const isAddedThis = cartMutation.status === "success" && cartMutation.key === activeKey;
  const hasErrorThis = cartMutation.status === "error" && cartMutation.key === activeKey;

  return (
    <main
      aria-label="Aura Elite Clothing — Interactive Diagonal Rail"
      className="relative h-[100svh] min-h-[560px] w-full overflow-hidden bg-[#f2f2ef] text-[#111111] selection:bg-[#000000] selection:text-[#ffffff]"
      style={{
        background:
          "radial-gradient(ellipse 80% 72% at 44% 38%, #fbfbfa 0%, #f1f1ed 64%, #e8e8e4 100%)",
      }}
    >
      {/* Screen-reader live region */}
      <div aria-live="polite" className="sr-only">
        {announcement}
      </div>

      {/* Decorative fly-to-bag layer */}
      <div
        ref={flyLayerRef}
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-50"
      />

      {/* Minimal Monochrome Atelier Navigation */}
      <header className="absolute top-0 right-0 left-0 z-40 flex h-16 items-center justify-between px-5 sm:px-8 lg:px-12">
        <Link
          href="/creative-studio/flagship"
          className="inline-flex items-center gap-2.5 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#000000]"
          aria-label="Aura Elite Clothing — Flagship"
        >
          <img
            src="/brand/ae-monogram-black.png"
            alt=""
            className="h-5 w-auto object-contain sm:h-[22px]"
          />
          <img
            src="/brand/aura-elite-wordmark-black.png"
            alt="Aura Elite Clothing"
            className="hidden h-[19px] w-auto object-contain sm:block"
          />
        </Link>

        <nav aria-label="Primary studio navigation" className="hidden items-center gap-7 md:flex">
          <Link
            href="/creative-studio/rail"
            className="font-inter text-[11px] font-medium tracking-[0.14em] text-[#000000] uppercase underline decoration-[#000000] underline-offset-[6px]"
          >
            Rail
          </Link>
          <Link
            href="/creative-studio/flagship#expressions"
            className="font-inter text-[11px] tracking-[0.14em] text-[#777777] uppercase transition-colors hover:text-[#000000]"
          >
            Shop All
          </Link>
          <Link
            href="/creative-studio"
            className="font-inter text-[11px] tracking-[0.14em] text-[#777777] uppercase transition-colors hover:text-[#000000]"
          >
            Studio
          </Link>
        </nav>

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setCalmMode((c) => !c)}
            aria-pressed={calmMode}
            title={calmMode ? "Enable studio motion" : "Switch to calm static mode"}
            className="hidden cursor-pointer items-center gap-1.5 border border-transparent px-2 py-1 text-[10px] tracking-[0.12em] text-[#777777] uppercase transition-colors hover:border-[#d4d4d0] hover:text-[#000000] sm:inline-flex"
          >
            <Sparkles className="h-3 w-3" strokeWidth={1.5} />
            {calmMode ? "Calm" : "Motion"}
          </button>

          <button
            ref={bagBtnRef}
            type="button"
            onClick={() => setBagOpen(true)}
            aria-label={`Open shopping bag, ${bagCount} items`}
            className="font-inter inline-flex cursor-pointer items-center gap-2 text-[11px] font-medium tracking-[0.1em] text-[#111111] uppercase transition-opacity hover:opacity-70"
          >
            <span className="hidden sm:inline">Bag</span>
            <span className="flex h-6 min-w-6 items-center justify-center rounded-full border border-[#111111]/25 bg-[#ffffff]/80 px-1.5 tabular-nums text-[10px] font-semibold">
              {bagCount}
            </span>
          </button>
        </div>
      </header>

      {/* Subtle Back-to-Rail Pill (visible only while inspecting) */}
      <button
        ref={backPillRef}
        type="button"
        onClick={closeInspection}
        style={{ opacity: 0, pointerEvents: "none" }}
        className="font-inter absolute top-16 right-5 z-40 inline-flex cursor-pointer items-center gap-2 rounded-full border border-[#111111]/18 bg-[#ffffff]/92 px-3.5 py-1.5 text-[11px] font-medium tracking-[0.06em] text-[#111111] shadow-[0_6px_20px_rgba(0,0,0,0.06)] backdrop-blur-sm transition-colors hover:border-[#000000] hover:bg-[#000000] hover:text-[#ffffff] sm:top-20 sm:right-8 sm:px-4 sm:py-2 lg:right-12"
      >
        Back to the rail
        <X className="h-3.5 w-3.5" strokeWidth={1.6} />
      </button>

      {/* Far-Left Vertical Index Track (desktop rail mode) */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute top-1/2 left-5 z-20 hidden -translate-y-1/2 flex-col items-center gap-2 lg:left-7 lg:flex"
      >
        <span className="font-inter tabular-nums text-[9px] tracking-[0.1em] text-[#777777]">
          {formatIndex(activeIndex + 1)}
        </span>
        <div className="relative h-24 w-px bg-[#111111]/14">
          <div
            className="absolute left-0 w-px bg-[#111111] transition-all duration-500 ease-out"
            style={{
              height: `${100 / garments.length}%`,
              top: `${(activeIndex / garments.length) * 100}%`,
            }}
          />
        </div>
        <span className="font-inter tabular-nums text-[9px] tracking-[0.1em] text-[#999999]">
          {formatIndex(garments.length)}
        </span>
      </div>

      {/* Main Interactive Spatial Stage */}
      <div
        ref={stageRef}
        onPointerDown={handleStagePointerDown}
        onPointerMove={handleStagePointerMove}
        onPointerUp={handleStagePointerUp}
        onPointerCancel={handleStagePointerUp}
        onWheel={handleStageWheel}
        className={`relative h-full w-full touch-pan-y select-none ${
          inspecting ? "cursor-default" : "cursor-grab active:cursor-grabbing"
        }`}
      >
        {/* Subtle wall shadow cast below the blackened steel rail */}
        <div
          ref={railShadowRef}
          aria-hidden="true"
          className="pointer-events-none absolute top-0 left-0 z-10 h-[3px] origin-center rounded-full bg-black/35 blur-[3px]"
        />

        {/* Continuous Blackened-Steel Diagonal Rail (flattens smoothly to 0° during inspection) */}
        <div
          ref={railBarRef}
          aria-hidden="true"
          className="pointer-events-none absolute top-0 left-0 z-15 h-[2.5px] origin-center rounded-full sm:h-[3px]"
          style={{
            background: "linear-gradient(180deg, #4b4b4b 0%, #0a0a0a 52%, #2c2c2c 100%)",
          }}
        />

        {/* Hanging Garments (strictly anchored at measured hanger hook apexes) */}
        <div aria-label="Garments on the rail" className="absolute inset-0 z-20">
          {garments.map((g, idx) => {
            const cal = HOOK_CALIBRATION[g.id] ?? DEFAULT_CAL;
            const isActive = idx === activeIndex;
            const cIdx = colorMap[g.id] ?? 0;
            const swatch = g.colors[cIdx] ?? g.colors[0]!;
            const isDetailActive = inspecting && isActive && angleView === "detail";
            const isPendingView =
              inspecting && isActive && (angleView === "side" || angleView === "back");

            const originStr = detailOrigin
              ? `${detailOrigin.x.toFixed(1)}% ${detailOrigin.y.toFixed(1)}%`
              : cal.detailOrigin;

            return (
              <div
                key={g.id}
                ref={(el) => {
                  garmentNodeRefs.current[idx] = el;
                }}
                className="will-change-transform absolute top-0 left-0"
              >
                <button
                  ref={(el) => {
                    swingNodeRefs.current[idx] = el;
                  }}
                  type="button"
                  onClick={() => handleGarmentClick(idx)}
                  onPointerMove={isActive ? handleDetailPointerMove : undefined}
                  aria-label={
                    isActive
                      ? inspecting
                        ? `${g.title} — ${angleView} view`
                        : `Take ${g.title} off the rail to inspect`
                      : `Select ${g.title}`
                  }
                  aria-pressed={isActive}
                  className={`group relative block h-full w-full cursor-pointer overflow-visible focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#000000] ${
                    isDetailActive ? "cursor-zoom-out" : ""
                  }`}
                >
                  {/* Matched brushed-steel hook ONLY for cutouts trimmed by Vision (knit, dress) */}
                  {cal.needsSvgHook && (
                    <svg
                      aria-hidden="true"
                      viewBox="0 0 60 72"
                      className="pointer-events-none absolute left-1/2 z-0 -translate-x-1/2"
                      style={{
                        top: `${cal.svgHookTopPct ?? 10}%`,
                        height: `${cal.svgHookHeightPct ?? 12}%`,
                        width: "auto",
                      }}
                    >
                      <path
                        d="M17 18 C16 4, 42 4, 42 18 C42 29, 30 33, 30 46 L30 70"
                        fill="none"
                        stroke="#6c6050"
                        strokeWidth="1.9"
                        strokeLinecap="round"
                      />
                      <path
                        d="M19 16 C19 7, 39 7, 39 17"
                        fill="none"
                        stroke="#b5a68e"
                        strokeWidth="0.85"
                        strokeLinecap="round"
                        opacity="0.75"
                      />
                    </svg>
                  )}

                  {/* Garment Cutout Image */}
                  <div
                    className={`relative z-10 h-full w-full transition-[transform,clip-path] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                      isDetailActive ? "overflow-hidden" : ""
                    }`}
                    style={
                      isDetailActive
                        ? { clipPath: `inset(${(cal.apexY * 100 + 2.5).toFixed(1)}% 6% 4% 6%)` }
                        : undefined
                    }
                  >
                    <img
                      src={g.cutout}
                      alt={`${g.title} in ${swatch.name} on wooden hanger`}
                      draggable={false}
                      style={{
                        transformOrigin: originStr,
                        transform: isDetailActive ? "scale(2.15)" : "scale(1)",
                        opacity: isPendingView ? 0.18 : 1,
                        filter: [
                          swatch.filter ?? "",
                          isActive
                            ? inspecting
                              ? "drop-shadow(0 30px 34px rgba(0,0,0,0.22))"
                              : "drop-shadow(0 24px 26px rgba(0,0,0,0.24))"
                            : "drop-shadow(0 12px 16px rgba(0,0,0,0.16)) brightness(0.95)",
                        ]
                          .filter(Boolean)
                          .join(" "),
                      }}
                      className="h-full w-full object-contain transition-[transform,filter,opacity] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)]"
                    />
                  </div>

                  {/* Honest pending-shoot notice when Side or Back is clicked (never mirrored fake!) */}
                  {isPendingView && (
                    <div
                      onClick={(e) => {
                        e.stopPropagation();
                        setAngleView("front");
                      }}
                      className="absolute inset-x-[12%] top-[34%] z-20 border border-[#111111]/15 bg-[#ffffff]/94 px-4 py-4 text-left shadow-[0_12px_32px_rgba(0,0,0,0.08)]"
                    >
                      <p className="font-inter text-[10px] font-medium tracking-[0.14em] text-[#777777] uppercase">
                        {angleView === "side" ? "Side Profile" : "Back View"} — Pending Shoot
                      </p>
                      <p className="font-bodoni mt-1 text-lg leading-snug text-[#111111]">
                        Real studio photography only.
                      </p>
                      <p className="mt-1.5 text-[11px] leading-relaxed text-[#555555]">
                        We never mirror a front photo to fake a 360° turn. This slot awaits the true{" "}
                        {angleView} studio plate for {g.title}.
                      </p>
                      <span className="font-inter mt-3 inline-block text-[10px] font-medium tracking-[0.1em] text-[#000000] uppercase underline underline-offset-4">
                        Return to Front View
                      </span>
                    </div>
                  )}
                </button>
              </div>
            );
          })}
        </div>

        {/* Right Editorial Column — Quiet Rail Metadata (fades out cleanly on inspection) */}
        <aside
          ref={railInfoRef}
          aria-label="Active garment summary"
          className="absolute right-5 bottom-16 left-5 z-30 md:left-auto md:w-[300px] lg:top-1/2 lg:right-[8%] lg:bottom-auto lg:w-[350px] lg:-translate-y-1/2 xl:right-[11%] xl:w-[380px]"
        >
          <p className="font-inter tabular-nums text-[10px] tracking-[0.18em] text-[#777777] uppercase">
            {formatIndex(activeIndex + 1)} / {formatIndex(garments.length)} ·{" "}
            {activeGarment.category}
          </p>

          <h1 className="font-bodoni mt-2 text-[clamp(2rem,3.6vw,3.35rem)] leading-[0.98] tracking-[-0.015em] text-[#111111]">
            {activeCal.titlePrimary}
            <span className="block font-normal text-[#555555] italic">{activeCal.titleAccent}</span>
          </h1>

          <div className="my-4 hidden h-px w-12 bg-[#111111]/25 lg:block" />

          <p className="hidden text-[13px] leading-[1.6] text-[#555555] lg:block">
            {activeGarment.note}
          </p>

          <dl className="mt-5 hidden space-y-2 border-t border-[#111111]/10 pt-4 text-[11px] lg:block">
            <div className="flex items-baseline justify-between gap-4">
              <dt className="tracking-[0.14em] text-[#888888] uppercase">Fabric</dt>
              <dd className="text-right text-[#111111]">{activeGarment.subtitle}</dd>
            </div>
            <div className="flex items-baseline justify-between gap-4">
              <dt className="tracking-[0.14em] text-[#888888] uppercase">Cut</dt>
              <dd className="text-right text-[#111111]">{activeCal.cutLabel}</dd>
            </div>
            <div className="flex items-baseline justify-between gap-4">
              <dt className="tracking-[0.14em] text-[#888888] uppercase">Size</dt>
              <dd className="text-right tabular-nums text-[#111111]">
                {activeGarment.sizes.join(" / ")}
              </dd>
            </div>
          </dl>

          <div className="mt-4 flex flex-wrap items-center gap-4 lg:mt-6">
            <span className="font-inter tabular-nums text-[15px] font-medium text-[#000000]">
              {formatStudioInr(activeGarment.pricePaise)}
            </span>
            <button
              type="button"
              onClick={() => openInspection(activeIndex)}
              className="font-inter inline-flex cursor-pointer items-center gap-1 border-b border-[#000000] pb-0.5 text-[11px] font-medium tracking-[0.06em] text-[#000000] transition-opacity hover:opacity-65"
            >
              Take off rail
              <ArrowUpRight className="h-3 w-3" strokeWidth={1.6} />
            </button>
            <Link
              href={`/creative-studio/product/${activeGarment.id}`}
              className="font-inter hidden text-[11px] text-[#777777] underline decoration-[#d4d4d0] underline-offset-4 transition-colors hover:text-[#000000] sm:inline"
            >
              Full page
            </Link>
          </div>
        </aside>

        {/* Right Inspection Panel — Expands smoothly when garment comes off the rack */}
        <aside
          ref={inspectInfoRef}
          aria-label="Inspect and shop garment"
          style={{ opacity: 0, pointerEvents: "none" }}
          className="absolute right-0 bottom-0 left-0 z-30 max-h-[50svh] overflow-y-auto border-t border-[#111111]/12 bg-[#ffffff]/96 px-5 pt-5 pb-6 backdrop-blur-md lg:top-1/2 lg:right-[6%] lg:bottom-auto lg:left-auto lg:max-h-none lg:w-[400px] lg:-translate-y-1/2 lg:overflow-visible lg:border-t-0 lg:bg-transparent lg:p-0 lg:backdrop-blur-none xl:right-[9%] xl:w-[430px]"
        >
          <p className="font-inter tabular-nums text-[10px] tracking-[0.18em] text-[#777777] uppercase">
            {formatIndex(activeIndex + 1)} / {formatIndex(garments.length)} ·{" "}
            {activeGarment.category}
          </p>

          <h2 className="font-bodoni mt-1.5 text-[clamp(1.85rem,3.4vw,3.15rem)] leading-[0.98] tracking-[-0.015em] text-[#111111]">
            {activeCal.titlePrimary}
            <span className="ml-2 font-normal text-[#555555] italic lg:ml-0 lg:block">
              {activeCal.titleAccent}
            </span>
          </h2>

          <p className="font-inter tabular-nums mt-2 text-lg font-medium text-[#000000]">
            {formatStudioInr(activeGarment.pricePaise)}
          </p>

          <p className="mt-2.5 max-w-[44ch] text-[12.5px] leading-[1.6] text-[#555555]">
            {activeGarment.note}
          </p>

          {/* Colourway selector */}
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="font-inter mb-1.5 text-[10px] tracking-[0.14em] text-[#777777] uppercase">
                Colour — <span className="text-[#111111]">{activeColor.name}</span>
              </p>
              <div className="flex items-center gap-2">
                {activeGarment.colors.map((c, ci) => (
                  <button
                    key={c.name}
                    type="button"
                    aria-label={`Select colour ${c.name}`}
                    aria-pressed={ci === activeColorIdx}
                    onClick={() => setColorMap((m) => ({ ...m, [activeGarment.id]: ci }))}
                    className={`flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border transition-all ${
                      ci === activeColorIdx
                        ? "border-[#000000] scale-105"
                        : "border-transparent opacity-75 hover:opacity-100"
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
            <span className="font-inter text-[10px] text-[#888888]">
              {activeColorIdx === 0 ? "Original studio shade" : "Tinted concept preview"}
            </span>
          </div>

          {/* Size grid */}
          <div className="mt-4">
            <div className="mb-1.5 flex items-center justify-between">
              <p className="font-inter text-[10px] tracking-[0.14em] text-[#777777] uppercase">
                Size
              </p>
              <span className="font-inter text-[10px] text-[#888888]">Fits true to size</span>
            </div>
            <div className="grid grid-cols-5 gap-1.5">
              {activeGarment.sizes.map((sz) => (
                <button
                  key={sz}
                  type="button"
                  onClick={() => setSizeMap((s) => ({ ...s, [activeGarment.id]: sz }))}
                  aria-pressed={sz === activeSize}
                  className={`font-inter h-10 cursor-pointer border text-[11px] font-medium transition-colors ${
                    sz === activeSize
                      ? "border-[#000000] bg-[#000000] text-[#ffffff]"
                      : "border-[#d4d4d0] bg-[#ffffff] text-[#111111] hover:border-[#000000]"
                  }`}
                >
                  {sz}
                </button>
              ))}
            </div>
          </div>

          {/* Authoritative Add-to-Bag CTA */}
          <button
            type="button"
            disabled={isAddingThis}
            onClick={(e) => void handleAddToBag(e.currentTarget)}
            className={`font-inter-tight mt-4 flex h-12 w-full cursor-pointer items-center justify-between px-5 text-[12px] font-medium tracking-[0.06em] transition-colors disabled:cursor-wait ${
              isAddedThis
                ? "bg-[#1c3d2e] text-[#ffffff]"
                : "bg-[#000000] text-[#ffffff] hover:bg-[#222222]"
            }`}
          >
            <span className="inline-flex items-center gap-2">
              {isAddingThis ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Reserving piece…
                </>
              ) : isAddedThis ? (
                <>
                  <Check className="h-3.5 w-3.5" strokeWidth={2} />
                  Added to bag
                </>
              ) : (
                "Add to bag"
              )}
            </span>
            <span className="tabular-nums">{formatStudioInr(activeGarment.pricePaise)}</span>
          </button>

          {hasErrorThis && (
            <p
              role="alert"
              className="mt-2 border border-[#7f1d1d]/30 bg-[#fef2f2] px-3 py-2 text-[11px] text-[#7f1d1d]"
            >
              {cartMutation.message}
            </p>
          )}

          <p className="mt-2 text-[10.5px] text-[#777777]">
            Complimentary shipping across India · Concept preview only
          </p>

          {/* Hairline specs */}
          <dl className="mt-4 hidden space-y-2 border-t border-[#111111]/12 pt-3 text-[11px] lg:block">
            <div className="flex items-baseline justify-between gap-4">
              <dt className="tracking-[0.12em] text-[#888888] uppercase">Fabric</dt>
              <dd className="text-[#111111]">{activeGarment.fabric}</dd>
            </div>
            <div className="flex items-baseline justify-between gap-4">
              <dt className="tracking-[0.12em] text-[#888888] uppercase">Origin</dt>
              <dd className="text-[#111111]">{activeGarment.origin}</dd>
            </div>
            <div className="flex items-baseline justify-between gap-4">
              <dt className="tracking-[0.12em] text-[#888888] uppercase">Details</dt>
              <dd>
                <Link
                  href={`/creative-studio/product/${activeGarment.id}`}
                  className="text-[#000000] underline decoration-[#111111]/35 underline-offset-4 hover:decoration-[#000000]"
                >
                  Open full product page ↗
                </Link>
              </dd>
            </div>
          </dl>
        </aside>

        {/* Bottom Inspection Controls (matches v1_07.5.jpg: arrows + honest view selector) */}
        <div
          ref={inspectToolbarRef}
          style={{ opacity: 0, pointerEvents: "none" }}
          className="absolute bottom-6 left-5 z-35 hidden items-center gap-4 lg:left-12 lg:flex"
        >
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={goPrev}
              disabled={activeIndex === 0}
              aria-label="Previous inspected piece"
              className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full border border-[#111111]/18 bg-[#ffffff]/88 text-[#111111] transition-colors hover:border-[#000000] disabled:opacity-30"
            >
              <ArrowLeft className="h-3.5 w-3.5" strokeWidth={1.5} />
            </button>
            <button
              type="button"
              onClick={goNext}
              disabled={activeIndex === garments.length - 1}
              aria-label="Next inspected piece"
              className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full border border-[#111111]/18 bg-[#ffffff]/88 text-[#111111] transition-colors hover:border-[#000000] disabled:opacity-30"
            >
              <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.5} />
            </button>
          </div>

          <div
            role="tablist"
            aria-label="Garment angle view"
            className="inline-flex items-center gap-0.5 rounded-full border border-[#111111]/15 bg-[#ffffff]/90 p-1 shadow-[0_6px_18px_rgba(0,0,0,0.05)]"
          >
            {(
              [
                { id: "front", label: "Front" },
                { id: "detail", label: "Detail" },
                { id: "side", label: "Side*" },
                { id: "back", label: "Back*" },
              ] as { id: InspectionView; label: string }[]
            ).map((tab) => {
              const selected = angleView === tab.id;
              const isPendingSlot = tab.id === "side" || tab.id === "back";
              return (
                <button
                  key={tab.id}
                  role="tab"
                  type="button"
                  aria-selected={selected}
                  onClick={() => {
                    setAngleView(tab.id);
                    if (tab.id !== "detail") setDetailOrigin(null);
                  }}
                  className={`font-inter inline-flex cursor-pointer items-center gap-1 rounded-full px-3.5 py-1.5 text-[10.5px] font-medium transition-colors ${
                    selected
                      ? "bg-[#000000] text-[#ffffff]"
                      : isPendingSlot
                        ? "text-[#999999] hover:text-[#333333]"
                        : "text-[#333333] hover:text-[#000000]"
                  }`}
                >
                  {tab.id === "detail" && <ZoomIn className="h-3 w-3" strokeWidth={1.6} />}
                  {tab.label}
                </button>
              );
            })}
          </div>

          <span className="font-inter text-[9.5px] tracking-[0.14em] text-[#888888] uppercase">
            {angleView === "detail"
              ? "Move pointer over weave to inspect"
              : angleView === "front"
                ? "Click garment to zoom · *True side/back pending shoot"
                : "No mirrored fake — awaiting studio shoot"}
          </span>
        </div>

        {/* Mobile Inspection View Pills (sits compactly above bottom sheet when inspecting) */}
        {inspecting && (
          <div className="absolute right-5 bottom-[50.5svh] left-5 z-35 flex items-center justify-center lg:hidden">
            <div className="inline-flex items-center gap-0.5 rounded-full border border-[#111111]/15 bg-[#ffffff]/92 p-1 shadow-sm">
              {(["front", "detail", "side", "back"] as InspectionView[]).map((id) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setAngleView(id)}
                  className={`font-inter cursor-pointer rounded-full px-3 py-1 text-[10px] font-medium capitalize transition-colors ${
                    angleView === id ? "bg-[#000000] text-[#ffffff]" : "text-[#666666]"
                  }`}
                >
                  {id === "side" || id === "back" ? `${id}*` : id}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Bottom Rail Status & Navigation Footer (visible in rail mode) */}
      <footer
        className={`absolute right-0 bottom-0 left-0 z-30 flex h-12 items-center justify-between px-5 transition-opacity duration-300 sm:px-8 lg:px-12 ${
          inspecting ? "pointer-events-none opacity-0" : "opacity-100"
        }`}
      >
        <p className="font-inter hidden text-[9.5px] tracking-[0.18em] text-[#888888] uppercase md:block">
          Wear Your Aura · Monochrome Rail · Drag · Select · Inspect
        </p>

        <div className="flex w-full items-center justify-between gap-4 md:w-auto">
          <button
            type="button"
            onClick={goPrev}
            disabled={activeIndex === 0}
            aria-label="Previous garment"
            className="flex h-8 w-8 cursor-pointer items-center justify-center text-[#111111] transition-opacity hover:opacity-60 disabled:opacity-25"
          >
            <ArrowLeft className="h-3.5 w-3.5" strokeWidth={1.5} />
          </button>

          <span className="font-inter tabular-nums text-[10px] tracking-[0.14em] text-[#555555]">
            {formatIndex(activeIndex + 1)} / {formatIndex(garments.length)}
          </span>

          <button
            type="button"
            onClick={goNext}
            disabled={activeIndex === garments.length - 1}
            aria-label="Next garment"
            className="flex h-8 w-8 cursor-pointer items-center justify-center text-[#111111] transition-opacity hover:opacity-60 disabled:opacity-25"
          >
            <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.5} />
          </button>
        </div>
      </footer>

      {/* Minimal Monochrome Shopping Bag Drawer */}
      {bagOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Shopping bag"
          className="fixed inset-0 z-50 flex justify-end"
        >
          <div
            onClick={() => setBagOpen(false)}
            className="absolute inset-0 bg-[#000000]/30 backdrop-blur-[2px]"
          />
          <div className="relative flex h-full w-full max-w-[420px] flex-col bg-[#ffffff] text-[#111111] shadow-2xl">
            <div className="flex h-16 items-center justify-between border-b border-[#111111]/12 px-6">
              <div className="flex items-center gap-2.5">
                <ShoppingBag className="h-4 w-4" strokeWidth={1.5} />
                <span className="font-inter text-[11px] font-medium tracking-[0.16em] uppercase">
                  Your Bag ({bagCount})
                </span>
              </div>
              <button
                type="button"
                onClick={() => setBagOpen(false)}
                aria-label="Close bag"
                className="flex h-9 w-9 cursor-pointer items-center justify-center text-[#111111] hover:opacity-60"
              >
                <X className="h-4 w-4" strokeWidth={1.5} />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-6 py-5">
              {bagLines.length === 0 ? (
                <div className="flex h-full flex-col items-center justify-center text-center">
                  <img
                    src="/brand/ae-monogram-black.png"
                    alt=""
                    className="mb-4 h-8 w-auto opacity-20"
                  />
                  <p className="font-bodoni text-2xl">Your bag is empty.</p>
                  <p className="mt-1.5 text-xs text-[#777777]">
                    Take a piece off the rail to inspect and add.
                  </p>
                </div>
              ) : (
                <ul className="divide-y divide-[#111111]/10">
                  {bagLines.map((line) => (
                    <li key={line.key} className="flex gap-4 py-4">
                      <div className="flex h-24 w-20 shrink-0 items-center justify-center bg-[#f5f5f2]">
                        <img
                          src={line.cutout}
                          alt={line.title}
                          className="h-20 w-auto object-contain"
                        />
                      </div>
                      <div className="flex min-w-0 flex-1 flex-col justify-between">
                        <div>
                          <div className="flex items-start justify-between gap-2">
                            <p className="font-bodoni text-base leading-tight">{line.title}</p>
                            <button
                              type="button"
                              onClick={() => updateBagQty(line.key, -line.qty)}
                              aria-label={`Remove ${line.title}`}
                              className="cursor-pointer text-[#999999] hover:text-[#000000]"
                            >
                              <Trash2 className="h-3.5 w-3.5" strokeWidth={1.5} />
                            </button>
                          </div>
                          <p className="mt-1 flex items-center gap-1.5 text-[11px] text-[#777777]">
                            <span
                              className="inline-block h-2.5 w-2.5 rounded-full border border-black/15"
                              style={{ backgroundColor: line.colorHex }}
                            />
                            {line.colorName} · Size {line.size}
                          </p>
                        </div>

                        <div className="mt-2 flex items-center justify-between">
                          <div className="inline-flex items-center border border-[#d4d4d0]">
                            <button
                              type="button"
                              onClick={() => updateBagQty(line.key, -1)}
                              aria-label="Decrease quantity"
                              className="flex h-7 w-7 cursor-pointer items-center justify-center hover:bg-[#f5f5f2]"
                            >
                              <Minus className="h-3 w-3" strokeWidth={1.5} />
                            </button>
                            <span className="w-7 text-center tabular-nums text-[11px]">
                              {line.qty}
                            </span>
                            <button
                              type="button"
                              onClick={() => updateBagQty(line.key, 1)}
                              aria-label="Increase quantity"
                              className="flex h-7 w-7 cursor-pointer items-center justify-center hover:bg-[#f5f5f2]"
                            >
                              <Plus className="h-3 w-3" strokeWidth={1.5} />
                            </button>
                          </div>
                          <span className="font-inter tabular-nums text-xs font-medium">
                            {formatStudioInr(line.unitPricePaise * line.qty)}
                          </span>
                        </div>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="border-t border-[#111111]/12 px-6 py-5">
              <div className="mb-3 flex items-baseline justify-between">
                <span className="font-inter text-[11px] tracking-[0.12em] text-[#777777] uppercase">
                  Subtotal
                </span>
                <span className="font-inter tabular-nums text-lg font-medium">
                  {formatStudioInr(bagSubtotalPaise)}
                </span>
              </div>
              <p className="mb-4 text-[10.5px] text-[#777777]">
                Complimentary shipping across India · Taxes calculated at checkout.
              </p>

              <button
                type="button"
                disabled={bagLines.length === 0}
                onClick={() => setBagOpen(false)}
                className="font-inter-tight h-12 w-full cursor-pointer bg-[#000000] text-[12px] font-medium tracking-[0.12em] text-[#ffffff] uppercase transition-colors hover:bg-[#222222] disabled:cursor-not-allowed disabled:opacity-35"
              >
                Continue Exploring
              </button>

              <label className="mt-4 flex cursor-pointer items-center gap-2 border-t border-[#111111]/8 pt-3 text-[10px] text-[#777777]">
                <input
                  type="checkbox"
                  checked={simulateFailure}
                  onChange={(e) => setSimulateFailure(e.target.checked)}
                  className="accent-[#000000]"
                />
                Preview option: simulate add-to-bag failure
              </label>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}

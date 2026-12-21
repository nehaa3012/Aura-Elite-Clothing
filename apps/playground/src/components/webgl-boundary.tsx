"use client";

import { Component, type ErrorInfo, type ReactNode, useEffect, useState } from "react";

interface BoundaryProps {
  fallback: ReactNode;
  children: ReactNode;
}

interface BoundaryState {
  hasError: boolean;
}

/**
 * Isolates every WebGL <Canvas> so GPU errors or context loss never crash product browsing.
 */
export class WebGLBoundary extends Component<BoundaryProps, BoundaryState> {
  override state: BoundaryState = { hasError: false };

  static getDerivedStateFromError(): BoundaryState {
    return { hasError: true };
  }

  override componentDidCatch(error: Error, info: ErrorInfo): void {
    console.warn(
      "[WebGLBoundary] Falling back to static experience:",
      error.message,
      info.componentStack,
    );
  }

  override render() {
    if (this.state.hasError) {
      return this.props.fallback;
    }
    return this.props.children;
  }
}

export type CapabilityTier = "HIGH" | "MEDIUM" | "LOW" | "REDUCED_MOTION";

export function useCapabilityTier(): CapabilityTier {
  const [tier, setTier] = useState<CapabilityTier>("MEDIUM");

  useEffect(() => {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced) {
      setTier("REDUCED_MOTION");
      return;
    }

    const nav = navigator as Navigator & {
      deviceMemory?: number;
      connection?: { saveData?: boolean };
    };
    if (nav.connection?.saveData) {
      setTier("LOW");
      return;
    }

    let hasWebGL2 = false;
    try {
      const canvas = document.createElement("canvas");
      const gl = canvas.getContext("webgl2");
      hasWebGL2 = Boolean(gl);
    } catch {
      hasWebGL2 = false;
    }

    if (!hasWebGL2) {
      setTier("LOW");
      return;
    }

    const mem = nav.deviceMemory ?? 8;
    setTier(mem <= 2 ? "LOW" : mem <= 4 ? "MEDIUM" : "HIGH");
  }, []);

  return tier;
}

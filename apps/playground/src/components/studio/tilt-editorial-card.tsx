"use client";

import { useRef, type ReactNode } from "react";

interface TiltEditorialCardProps {
  children: ReactNode;
  className?: string;
  intensity?: number;
}

/**
 * Restrained 3D perspective micro-tilt for desktop editorial plates.
 * Zero bounce, smooth CSS spring settle, completely inert on touch/reduced motion.
 */
export function TiltEditorialCard({
  children,
  className = "",
  intensity = 4.5,
}: TiltEditorialCardProps) {
  const ref = useRef<HTMLDivElement>(null);

  const handleMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== "mouse") return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const el = ref.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const nx = (e.clientX - rect.left) / rect.width - 0.5;
    const ny = (e.clientY - rect.top) / rect.height - 0.5;
    el.style.transform = `perspective(1100px) rotateY(${(nx * intensity).toFixed(2)}deg) rotateX(${(-ny * intensity).toFixed(2)}deg) scale3d(1.01,1.01,1.01)`;
  };

  const handleLeave = () => {
    const el = ref.current;
    if (!el) return;
    el.style.transform = "perspective(1100px) rotateY(0deg) rotateX(0deg) scale3d(1,1,1)";
  };

  return (
    <div
      ref={ref}
      onPointerMove={handleMove}
      onPointerLeave={handleLeave}
      style={{
        transition: "transform 420ms cubic-bezier(0.22, 1, 0.36, 1)",
        transformStyle: "preserve-3d",
      }}
      className={className}
    >
      {children}
    </div>
  );
}

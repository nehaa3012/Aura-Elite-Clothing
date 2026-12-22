"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { MoveHorizontal } from "lucide-react";

interface Turntable360Props {
  frames: string[];
  alt: string;
}

/**
 * Tier 2 fallback: zero-WebGL scrubbable 360° studio image sequence (304 KB total for 24 frames).
 */
export function Turntable360({ frames, alt }: Turntable360Props) {
  const [index, setIndex] = useState(0);
  const draggingRef = useRef(false);
  const startXRef = useRef(0);
  const startIdxRef = useRef(0);

  // Preload adjacent frames once mounted so scrubbing feels instant
  useEffect(() => {
    for (const src of frames) {
      const img = new window.Image();
      img.src = src;
    }
  }, [frames]);

  const onPointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      draggingRef.current = true;
      startXRef.current = e.clientX;
      startIdxRef.current = index;
      e.currentTarget.setPointerCapture(e.pointerId);
    },
    [index],
  );

  const onPointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (!draggingRef.current) return;
      const dx = e.clientX - startXRef.current;
      const step = Math.round(dx / 16);
      const next = (startIdxRef.current - step + frames.length * 10) % frames.length;
      setIndex(next);
    },
    [frames.length],
  );

  const onPointerUp = useCallback(() => {
    draggingRef.current = false;
  }, []);

  const onKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLDivElement>) => {
      if (e.key === "ArrowRight") {
        e.preventDefault();
        setIndex((i) => (i + 1) % frames.length);
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        setIndex((i) => (i - 1 + frames.length) % frames.length);
      }
    },
    [frames.length],
  );

  const degrees = Math.round((index / frames.length) * 360);

  return (
    <div
      role="slider"
      tabIndex={0}
      aria-label={`${alt} — 360 degree turntable view`}
      aria-valuemin={0}
      aria-valuemax={360}
      aria-valuenow={degrees}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onKeyDown={onKeyDown}
      className="relative flex h-full w-full cursor-ew-resize select-none items-center justify-center bg-[#b8b5b0] touch-none"
    >
      <img
        src={frames[index]}
        alt={`${alt} at ${degrees} degrees`}
        draggable={false}
        className="h-full w-full object-cover"
      />
      <div className="pointer-events-none absolute right-4 bottom-4 left-4 flex items-center justify-between border border-obsidian/15 bg-ivory/90 px-3 py-2 text-[11px] text-obsidian">
        <span className="flex items-center gap-1.5">
          <MoveHorizontal className="h-3.5 w-3.5" strokeWidth={1.5} />
          Drag to spin ({frames.length}-frame sequence)
        </span>
        <span className="tabular-nums text-neutral-gray">{degrees}°</span>
      </div>
    </div>
  );
}

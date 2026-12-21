"use client";

import Link from "next/link";
import { PhotographicRack } from "@/components/studio/photographic-rack";
import { STUDIO_GARMENTS } from "@/data/studio-catalog";

export default function RackLabComparisonPage() {
  return (
    <main className="min-h-screen bg-[#f5f2ec] text-[#181614]">
      <header className="border-b border-[#181614]/12 bg-[#f5f2ec]">
        <div className="mx-auto flex h-16 max-w-[1480px] items-center justify-between px-5 sm:px-8 lg:px-14">
          <Link href="/creative-studio" className="font-editorial text-2xl">
            Aura Elite
          </Link>
          <div className="flex items-center gap-6 text-xs">
            <Link href="/creative-studio" className="underline underline-offset-4">
              All 3 Concepts
            </Link>
            <Link href="/rack-poc" className="text-[#6c655c] hover:text-[#181614]">
              Open Live Old 3D Rack
            </Link>
          </div>
        </div>
      </header>

      <section className="mx-auto max-w-[1480px] px-5 py-12 sm:px-8 lg:px-14">
        <p className="text-[11px] tracking-[0.14em] text-[#6c655c] uppercase">
          Garment Asset Strategy Comparison
        </p>
        <h1 className="font-editorial mt-2 text-4xl sm:text-5xl">
          Photographic 2.5D vs. Procedural 3D
        </h1>
        <p className="mt-3 max-w-[60ch] text-sm leading-relaxed text-[#555049]">
          Real garment photography lifted via Vision Subject Lift onto a sunlit limewash showroom
          wall delivers authentic wool twill, horn buttons, silk sheen, and gravity drape — far
          outperforming low-poly procedural meshes in perceived luxury.
        </p>
      </section>

      {/* Winner: Photographic 2.5D Showroom Rack */}
      <PhotographicRack
        garments={STUDIO_GARMENTS}
        theme="atelier"
        subtitle="Recommended Flagship Approach"
        title="Photographic 2.5D Showroom Rack"
      />

      {/* Side-by-side static visual proof against previous E1 procedural renders */}
      <section className="mx-auto max-w-[1480px] px-5 py-16 sm:px-8 lg:px-14">
        <h2 className="font-editorial mb-6 text-3xl">Direct Garment Realism Comparison</h2>
        <div className="grid gap-6 md:grid-cols-2">
          <div className="border border-[#181614]/15 bg-white p-6">
            <p className="mb-3 text-[11px] font-medium tracking-[0.1em] text-[#1f5e3b] uppercase">
              New Direction — Photographic Studio Plate (Temporary Concept)
            </p>
            <div className="grid grid-cols-2 gap-3">
              <img
                src="/studio/garment-coat-black.jpg"
                alt="Photographic wool overcoat"
                className="aspect-[3/4] w-full object-cover"
              />
              <img
                src="/studio/garment-dress-champagne.jpg"
                alt="Photographic silk dress"
                className="aspect-[3/4] w-full object-cover"
              />
            </div>
            <p className="mt-4 text-xs leading-relaxed text-[#555049]">
              Crisp twill weave, horn button reflections, stitched peak lapels, liquid bias silk
              sheen, real walnut hangers &amp; brushed-brass hooks.
            </p>
          </div>

          <div className="border border-[#181614]/15 bg-white p-6">
            <p className="mb-3 text-[11px] font-medium tracking-[0.1em] text-[#991b1b] uppercase">
              Previous E1 — Procedural Low-Poly Mesh (Retired for Hero)
            </p>
            <div className="grid grid-cols-2 gap-3">
              <img
                src="/posters/blazer.png"
                alt="Previous procedural blazer"
                className="aspect-[3/4] w-full object-cover opacity-85"
              />
              <img
                src="/posters/dress.png"
                alt="Previous procedural dress"
                className="aspect-[3/4] w-full object-cover opacity-85"
              />
            </div>
            <p className="mt-4 text-xs leading-relaxed text-[#555049]">
              Good for testing GLB loading &amp; hanger pivot math, but visibly synthetic. Keep
              real-time R3F strictly for true CLO 3D / Marvelous Designer assets later.
            </p>
          </div>
        </div>
      </section>
    </main>
  );
}

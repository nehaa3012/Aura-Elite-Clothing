import Link from "next/link";
import { STUDIO_GARMENTS, formatStudioInr } from "@/data/studio-catalog";

const CONCEPTS = [
  {
    href: "/creative-studio/obsidian-cinema",
    label: "Concept A",
    title: "Obsidian Cinema",
    palette: ["#0A0A0B", "#F0ECE4", "#B69A68"],
    type: "Bodoni Moda · Inter Tight",
    summary:
      "Monochrome chiaroscuro campaign direction, cavernous concrete skylight, monumental high-contrast typography, and dark spotlighted clothing rack.",
    hero: "/studio/hero-obsidian-cinema.jpg",
  },
  {
    href: "/creative-studio/architectural-atelier",
    label: "Concept B",
    title: "Architectural Atelier",
    palette: ["#ECE7DE", "#181614", "#B69A68"],
    type: "Cormorant Garamond · Manrope",
    summary:
      "Sun-drenched travertine & limewash flagship gallery, brushed-brass photographic clothing rack with morning leaf shadows, and tactile linen craft storytelling.",
    hero: "/studio/hero-architectural-atelier.jpg",
  },
  {
    href: "/creative-studio/urban-archive",
    label: "Concept C",
    title: "Urban Archive",
    palette: ["#E7E6E1", "#111112", "#64676C"],
    type: "Syne · Inter Tight",
    summary:
      "Contemporary luxury streetwear framed against raw brushed steel and concrete, kinetic marquee typography, and an offset staggered archive clothing rail.",
    hero: "/studio/hero-urban-archive.jpg",
  },
];

export default function CreativeStudioIndexPage() {
  return (
    <main className="min-h-screen bg-[#f5f2ec] text-[#141312]">
      <header className="border-b border-[#141312]/10">
        <div className="mx-auto flex h-16 max-w-[1480px] items-center justify-between px-5 sm:px-8 lg:px-14">
          <span className="font-editorial text-2xl tracking-tight">Aura Elite</span>
          <div className="flex items-center gap-6 text-xs tracking-[0.06em]">
            <Link href="/creative-studio/rack-lab" className="underline underline-offset-4">
              2.5D vs 3D Rack Lab
            </Link>
            <Link href="/" className="text-[#6c655c] hover:text-[#141312]">
              Previous Sandbox
            </Link>
          </div>
        </div>
      </header>

      <section className="mx-auto max-w-[1480px] px-5 pt-14 pb-12 sm:px-8 lg:px-14 lg:pt-20">
        <p className="text-[11px] tracking-[0.14em] text-[#6c655c] uppercase">
          Creative Direction Reset — Concept Review
        </p>
        <h1 className="font-editorial mt-3 max-w-[18ch] text-5xl leading-[1.01] tracking-tight sm:text-6xl lg:text-7xl">
          Three visual worlds for Aura Elite.
        </h1>
        <p className="mt-4 max-w-[58ch] text-sm leading-relaxed text-[#555049]">
          Each direction features distinct composition, typography, art direction, and rack
          interaction — free of technical chrome. All imagery below is clearly marked temporary
          concept photography generated at zero external paid credit cost.
        </p>
        <div className="mt-8 flex flex-wrap gap-3">
          <Link
            href="/creative-studio/flagship"
            className="inline-flex min-h-12 items-center bg-[#141312] px-8 text-xs tracking-[0.1em] text-[#f7f5f0] uppercase transition-colors hover:bg-[#312e2a]"
          >
            Open Hybrid Flagship (B + A + C + WebGL)
          </Link>
          <Link
            href="/creative-studio/rack-lab"
            className="inline-flex min-h-12 items-center border border-[#141312] px-7 text-xs tracking-[0.1em] uppercase transition-colors hover:bg-[#141312] hover:text-[#f7f5f0]"
          >
            2.5D Showroom Rack Lab
          </Link>
        </div>
      </section>

      <section className="mx-auto grid max-w-[1480px] gap-8 px-5 pb-20 sm:px-8 lg:grid-cols-3 lg:px-14">
        {CONCEPTS.map((c) => (
          <Link
            key={c.href}
            href={c.href}
            className="group flex flex-col border border-[#141312]/12 bg-[#faf8f4] transition-colors hover:border-[#141312]"
          >
            <div className="aspect-[16/10] overflow-hidden bg-[#dedad2]">
              <img
                src={c.hero}
                alt={`${c.title} campaign hero preview`}
                className="h-full w-full object-cover transition-transform duration-700 group-hover:scale-[1.03]"
              />
            </div>
            <div className="flex flex-1 flex-col justify-between p-6 sm:p-7">
              <div>
                <div className="flex items-center justify-between">
                  <span className="text-[11px] tracking-[0.12em] text-[#6c655c] uppercase">
                    {c.label}
                  </span>
                  <div className="flex gap-1.5">
                    {c.palette.map((hex) => (
                      <span
                        key={hex}
                        className="h-3.5 w-3.5 rounded-full border border-black/15"
                        style={{ backgroundColor: hex }}
                      />
                    ))}
                  </div>
                </div>
                <h2 className="font-editorial mt-3 text-3xl">{c.title}</h2>
                <p className="mt-1 text-[11px] tracking-[0.06em] text-[#6c655c]">{c.type}</p>
                <p className="mt-3 text-sm leading-relaxed text-[#4f4a43]">{c.summary}</p>
              </div>
              <div className="mt-7 flex items-center justify-between border-t border-[#141312]/10 pt-4 text-xs font-medium tracking-[0.06em] uppercase">
                <span>View Full Concept</span>
                <span className="transition-transform group-hover:translate-x-1">Open</span>
              </div>
            </div>
          </Link>
        ))}
      </section>

      {/* Studio Garment Lineup Preview */}
      <section className="border-t border-[#141312]/10 bg-[#ece7de] py-16">
        <div className="mx-auto max-w-[1480px] px-5 sm:px-8 lg:px-14">
          <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-[11px] tracking-[0.12em] text-[#6c655c] uppercase">
                Temporary Concept Garment Plates
              </p>
              <h2 className="font-editorial mt-1 text-3xl sm:text-4xl">
                Photographic 2.5D Capsule
              </h2>
            </div>
            <Link
              href="/creative-studio/rack-lab"
              className="inline-flex min-h-11 items-center border border-[#141312] px-6 text-xs tracking-[0.08em] uppercase hover:bg-[#141312] hover:text-[#f7f5f0]"
            >
              Compare vs Old 3D Rack
            </Link>
          </div>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
            {STUDIO_GARMENTS.map((g) => (
              <div key={g.id}>
                <div className="aspect-[3/4] overflow-hidden bg-[#e3dfd6]">
                  <img
                    src={g.image}
                    alt={`${g.title} concept studio photograph`}
                    className="h-full w-full object-cover"
                  />
                </div>
                <p className="mt-2.5 text-xs font-medium">{g.title}</p>
                <p className="tabular-nums text-[11px] text-[#6c655c]">
                  {formatStudioInr(g.pricePaise)}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>
    </main>
  );
}

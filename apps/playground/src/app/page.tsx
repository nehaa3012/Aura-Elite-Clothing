import Link from "next/link";
import { SiteHeader } from "@/components/site-header";
import { PLAYGROUND_GARMENTS } from "@/data/catalog";
import { formatInrFromPaise } from "@/lib/format-price";

const EXPERIMENTS = [
  {
    href: "/rack-poc",
    tag: "Concept 1 — Flagship Centerpiece",
    title: "The Atelier Rail",
    desc: "Interactive brushed-brass clothing rack with spring-damped hanger sway, drag/wheel/keyboard scrub, pull-forward inspection, live PBR colourway swap, and static rail fallback.",
    tech: "R3F v9 + Drei + Blender GLB",
  },
  {
    href: "/viewer-360-poc",
    tag: "PDP 3-Tier Progressive Viewer",
    title: "360° Garment Viewer",
    desc: "Real-time GLB OrbitControls in demand-mode, seamless fallback to a 304 KB Blender 24-frame turntable sequence, and static editorial poster with fabric detail hotspots.",
    tech: "frameloop='demand' + JPEG sequence",
  },
  {
    href: "/scroll-hero-poc",
    tag: "Motion Architecture (ADR-014)",
    title: "Cinematic Scroll Hero",
    desc: "SSR-visible editorial campaign opening enhanced by GSAP ScrollTrigger masked reveals, desktop-only Lenis smooth scrolling, and instant reduced-motion parity.",
    tech: "GSAP + @gsap/react + Lenis",
  },
  {
    href: "/fly-to-cart-poc",
    tag: "Commerce Choreography",
    title: "Fly-to-Cart & Calm Checkout",
    desc: "Curved fly-to-bag arc into the header icon, Motion slide-over bag drawer with free-shipping hairline bar, mock coupon AURA10, and zero-3D checkout preview.",
    tech: "Motion + GSAP arc + tabular-nums",
  },
  {
    href: "/concepts-preview",
    tag: "Full-Site Multi-Concept Map",
    title: "Split Index, Craft & Runway",
    desc: "Live preview of Concepts 4 (Split Editorial Index), 5 (Tailor's Cutting Table), and 6 (Runway Sequence with Shop-the-Look drawer) placed across the wider site.",
    tech: "CSS + Motion + editorial grid",
  },
];

export default function PlaygroundHomePage() {
  return (
    <div className="min-h-screen bg-ivory text-obsidian">
      <SiteHeader />

      <main className="mx-auto max-w-[1440px] px-4 py-14 sm:px-6 lg:px-12 lg:py-20">
        <div className="grid gap-10 border-b border-hairline pb-14 lg:grid-cols-12 lg:items-end">
          <div className="lg:col-span-8">
            <p className="mb-3 text-xs tracking-[0.08em] text-neutral-gray uppercase">
              Phase E1 Isolated Sandbox
            </p>
            <h1 className="font-editorial text-5xl leading-[1.02] tracking-tight sm:text-6xl lg:text-7xl">
              Aura Elite Experience Lab
            </h1>
            <p className="mt-5 max-w-[58ch] text-sm leading-relaxed text-charcoal/80 sm:text-base">
              Validating React Three Fiber v9, Blender 5.3.1 garment assets, GSAP ScrollTrigger,
              desktop-only Lenis, and Motion choreography in complete isolation before integrating
              into production storefront routes.
            </p>
          </div>
          <div className="flex flex-wrap gap-3 lg:col-span-4 lg:justify-end">
            <Link
              href="/rack-poc"
              className="inline-flex min-h-11 items-center justify-center bg-obsidian px-6 text-xs tracking-[0.08em] text-ivory uppercase transition-colors hover:bg-charcoal"
            >
              Open Atelier Rail
            </Link>
            <Link
              href="/viewer-360-poc"
              className="inline-flex min-h-11 items-center justify-center border border-obsidian px-6 text-xs tracking-[0.08em] text-obsidian uppercase transition-colors hover:bg-obsidian hover:text-ivory"
            >
              Inspect 360° Viewer
            </Link>
          </div>
        </div>

        {/* Experiment directory */}
        <section className="grid gap-px bg-hairline md:grid-cols-2 lg:grid-cols-3">
          {EXPERIMENTS.map((exp) => (
            <Link
              key={exp.href}
              href={exp.href}
              className="group flex flex-col justify-between bg-ivory p-7 transition-colors hover:bg-pure-white sm:p-8"
            >
              <div>
                <p className="text-[11px] tracking-[0.08em] text-neutral-gray uppercase">
                  {exp.tag}
                </p>
                <h2 className="font-editorial mt-3 text-3xl leading-tight group-hover:underline group-hover:underline-offset-4">
                  {exp.title}
                </h2>
                <p className="mt-3 text-sm leading-relaxed text-neutral-gray">{exp.desc}</p>
              </div>
              <div className="mt-8 flex items-center justify-between border-t border-hairline pt-4 text-xs text-charcoal">
                <span>{exp.tech}</span>
                <span className="transition-transform group-hover:translate-x-1">Open</span>
              </div>
            </Link>
          ))}

          {/* Architecture guardrails card */}
          <div className="flex flex-col justify-between bg-espresso p-7 text-ivory sm:p-8">
            <div>
              <p className="text-[11px] tracking-[0.08em] text-muted-gold uppercase">
                Verified Isolation
              </p>
              <h2 className="font-editorial mt-3 text-3xl leading-tight">Zero Production Impact</h2>
              <p className="mt-3 text-sm leading-relaxed text-ivory/75">
                All experimental packages (three, @react-three/fiber, drei, gsap, lenis, motion)
                live strictly in apps/playground. Storefront, Admin, API, and packages/ui remain
                untouched.
              </p>
            </div>
            <dl className="mt-8 grid grid-cols-2 gap-4 border-t border-hairline-dark pt-4 text-xs">
              <div>
                <dt className="text-ivory/55">Assets</dt>
                <dd className="mt-0.5 tabular-nums">4 GLBs (283 KB total)</dd>
              </div>
              <div>
                <dt className="text-ivory/55">Turntable</dt>
                <dd className="mt-0.5 tabular-nums">24 frames (304 KB)</dd>
              </div>
            </dl>
          </div>
        </section>

        {/* Preview strip of the 4 Blender-rendered garments */}
        <section className="mt-16">
          <div className="mb-6 flex items-end justify-between border-b border-hairline pb-4">
            <h2 className="font-editorial text-2xl sm:text-3xl">Blender 5.3.1 Asset Capsule</h2>
            <p className="text-xs text-neutral-gray">
              Hanger-hook pivot (0, 0, 0) · ₹0 credit cost
            </p>
          </div>
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4 lg:gap-6">
            {PLAYGROUND_GARMENTS.map((g) => (
              <Link key={g.id} href={`/viewer-360-poc?item=${g.slug}`} className="group block">
                <div className="aspect-[3/4] overflow-hidden bg-stone">
                  <img
                    src={g.posterUrl}
                    alt={`${g.title} studio poster render`}
                    className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
                  />
                </div>
                <div className="mt-3 flex items-baseline justify-between gap-2">
                  <p className="text-sm text-obsidian">{g.title}</p>
                  <p className="tabular-nums text-xs text-neutral-gray">
                    {formatInrFromPaise(g.pricePaise)}
                  </p>
                </div>
                <p className="text-xs text-neutral-gray">{g.subtitle}</p>
              </Link>
            ))}
          </div>
        </section>
      </main>
    </div>
  );
}

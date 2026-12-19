import { Button } from "@aura/ui";

export default function HomePage() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-ivory px-6 py-24 text-center">
      <p className="mb-4 text-xs font-medium tracking-[0.24em] text-neutral-gray uppercase">
        Aura Elite Clothing
      </p>
      <h1 className="max-w-2xl font-serif text-5xl leading-[1.08] font-medium tracking-[-0.02em] text-obsidian md:text-6xl">
        Modern Form. Quiet Precision.
      </h1>
      <p className="mt-6 max-w-md text-sm leading-relaxed text-neutral-gray">
        Phase 1 foundation is online. The editorial catalog, dynamic filters, and checkout
        experience arrive in Phases 3–5.
      </p>
      <div className="mt-10 flex items-center gap-4 border-t border-hairline pt-8">
        <Button variant="primary" size="md">
          Storefront Shell
        </Button>
        <span className="h-2 w-2 rounded-full bg-muted-gold" aria-hidden="true" />
        <span className="text-xs tracking-[0.14em] text-neutral-gray uppercase">INR · India</span>
      </div>
    </main>
  );
}

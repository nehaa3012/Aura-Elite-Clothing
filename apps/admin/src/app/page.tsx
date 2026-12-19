export default function AdminHomePage() {
  return (
    <main className="mx-auto flex min-h-screen max-w-4xl flex-col justify-center px-6 py-16">
      <div className="border border-hairline bg-pure-white p-10">
        <p className="text-xs font-medium tracking-[0.18em] text-neutral-gray uppercase">
          Aura Elite Operations
        </p>
        <h1 className="mt-3 text-2xl font-semibold text-obsidian">Admin Dashboard Shell</h1>
        <p className="mt-2 max-w-xl text-sm text-neutral-gray">
          Phase 1 foundation ready. Role-based authentication and MFA arrive in Phase 2; catalog,
          inventory, and order operations arrive in Phases 3–8.
        </p>
        <div className="mt-8 grid grid-cols-1 gap-4 border-t border-hairline pt-6 sm:grid-cols-3">
          <div className="border border-hairline p-4">
            <p className="text-xs text-neutral-gray uppercase">API</p>
            <p className="mt-1 font-mono text-sm text-obsidian">:4000 /api/v1</p>
          </div>
          <div className="border border-hairline p-4">
            <p className="text-xs text-neutral-gray uppercase">Storefront</p>
            <p className="mt-1 font-mono text-sm text-obsidian">:3000</p>
          </div>
          <div className="border border-hairline p-4">
            <p className="text-xs text-neutral-gray uppercase">Indexing</p>
            <p className="mt-1 font-mono text-sm text-success">noindex / no-store</p>
          </div>
        </div>
      </div>
    </main>
  );
}

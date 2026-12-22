import type { ReactNode } from "react";

export default function AdminAuthLayout({ children }: { children: ReactNode }) {
  return (
    <main className="flex min-h-screen items-center justify-center bg-ivory px-6 py-12">
      <div className="w-full max-w-md border border-hairline bg-pure-white p-8 sm:p-10">
        <p className="mb-6 border-b border-hairline pb-4 text-xs font-medium tracking-[0.18em] text-neutral-gray uppercase">
          Aura Elite Operations
        </p>
        {children}
      </div>
    </main>
  );
}

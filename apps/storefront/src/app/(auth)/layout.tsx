import Link from "next/link";
import type { ReactNode } from "react";

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <main className="flex min-h-screen flex-col bg-ivory">
      <header className="border-b border-hairline bg-pure-white px-6 py-5">
        <div className="mx-auto flex max-w-5xl items-center justify-between">
          <Link href="/" className="font-serif text-xl tracking-[0.14em] text-obsidian uppercase">
            Aura Elite
          </Link>
          <Link
            href="/account"
            className="text-xs tracking-[0.12em] text-neutral-gray uppercase hover:text-obsidian"
          >
            Account
          </Link>
        </div>
      </header>
      <div className="flex flex-1 items-center justify-center px-6 py-12">
        <div className="w-full max-w-md border border-hairline bg-pure-white p-8 sm:p-10">
          {children}
        </div>
      </div>
    </main>
  );
}

"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { createApiClient } from "@aura/api-client";
import type { MeResponse } from "@aura/contracts";
import { Button } from "@aura/ui";
import { API_BASE_URL, authClient } from "@/lib/auth-client";

const apiClient = createApiClient({ baseUrl: API_BASE_URL });

export default function AccountPage() {
  const router = useRouter();
  const [profile, setProfile] = useState<MeResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [signingOut, setSigningOut] = useState(false);

  useEffect(() => {
    let active = true;
    apiClient
      .request<MeResponse>("/me", { cache: "no-store" })
      .then((data) => {
        if (active) {
          setProfile(data);
          setLoading(false);
        }
      })
      .catch(() => {
        if (active) {
          router.replace("/login?next=/account");
        }
      });
    return () => {
      active = false;
    };
  }, [router]);

  async function handleSignOut() {
    setSigningOut(true);
    try {
      await authClient.signOut();
    } finally {
      router.replace("/login");
    }
  }

  if (loading || !profile) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-ivory px-6">
        <p className="text-sm text-neutral-gray">Loading account…</p>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-ivory">
      <header className="border-b border-hairline bg-pure-white px-6 py-5">
        <div className="mx-auto flex max-w-5xl items-center justify-between">
          <Link href="/" className="font-serif text-xl tracking-[0.14em] text-obsidian uppercase">
            Aura Elite
          </Link>
          <Button variant="ghost" size="sm" onClick={handleSignOut} disabled={signingOut}>
            {signingOut ? "Signing out…" : "Sign out"}
          </Button>
        </div>
      </header>

      <section className="mx-auto max-w-3xl px-6 py-16">
        <div className="border border-hairline bg-pure-white p-10">
          <p className="text-xs tracking-[0.18em] text-neutral-gray uppercase">Your Account</p>
          <h1 className="mt-2 font-serif text-3xl text-obsidian">{profile.name}</h1>
          <dl className="mt-8 grid gap-4 border-t border-hairline pt-6 sm:grid-cols-2">
            <div>
              <dt className="text-xs tracking-[0.12em] text-neutral-gray uppercase">Email</dt>
              <dd className="mt-1 text-sm text-obsidian">{profile.email}</dd>
            </div>
            <div>
              <dt className="text-xs tracking-[0.12em] text-neutral-gray uppercase">Member ID</dt>
              <dd className="mt-1 font-mono text-xs text-neutral-gray">{profile.id}</dd>
            </div>
          </dl>
        </div>
      </section>
    </main>
  );
}

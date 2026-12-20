"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@aura/ui";
import { StaffGuard, useCurrentStaff } from "@/components/staff-guard";
import { adminAuthClient } from "@/lib/auth-client";

function AdminDashboardContent() {
  const router = useRouter();
  const staff = useCurrentStaff();
  const [signingOut, setSigningOut] = useState(false);

  async function handleSignOut() {
    setSigningOut(true);
    try {
      await adminAuthClient.signOut();
    } finally {
      router.replace("/login");
    }
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-4xl flex-col justify-center px-6 py-16">
      <div className="border border-hairline bg-pure-white p-10">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-xs font-medium tracking-[0.18em] text-neutral-gray uppercase">
              Aura Elite Operations
            </p>
            <h1 className="mt-2 text-2xl font-semibold text-obsidian">{staff.name}</h1>
            <p className="mt-1 text-sm text-neutral-gray">{staff.email}</p>
          </div>
          <Button variant="secondary" size="sm" onClick={handleSignOut} disabled={signingOut}>
            {signingOut ? "Signing out…" : "Sign out"}
          </Button>
        </div>

        <div className="mt-8 grid grid-cols-1 gap-4 border-t border-hairline pt-6 sm:grid-cols-3">
          <div className="border border-hairline p-4">
            <p className="text-xs text-neutral-gray uppercase">Access</p>
            <p className="mt-1 text-sm font-medium text-obsidian">Admin (MFA Verified)</p>
          </div>
          <div className="border border-hairline p-4">
            <p className="text-xs text-neutral-gray uppercase">Session</p>
            <p className="mt-1 font-mono text-sm text-obsidian">12h max / Strict</p>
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

export default function AdminHomePage() {
  return (
    <StaffGuard>
      <AdminDashboardContent />
    </StaffGuard>
  );
}

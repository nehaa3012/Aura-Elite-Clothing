"use client";

import { useRouter } from "next/navigation";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { ApiClientError, createApiClient } from "@aura/api-client";
import type { AdminMeResponse } from "@aura/contracts";
import { API_BASE_URL } from "@/lib/auth-client";

const apiClient = createApiClient({ baseUrl: API_BASE_URL });
const StaffContext = createContext<AdminMeResponse | null>(null);

export function useCurrentStaff(): AdminMeResponse {
  const staff = useContext(StaffContext);
  if (!staff) {
    throw new Error("useCurrentStaff must be used inside StaffGuard");
  }
  return staff;
}

export function StaffGuard({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [staff, setStaff] = useState<AdminMeResponse | null>(null);

  useEffect(() => {
    let active = true;
    apiClient
      .request<AdminMeResponse>("/admin/me", { cache: "no-store" })
      .then((data) => {
        if (active) setStaff(data);
      })
      .catch((err: unknown) => {
        if (!active) return;
        if (err instanceof ApiClientError && err.code === "MFA_ENROLMENT_REQUIRED") {
          router.replace("/mfa-setup");
          return;
        }
        router.replace("/login");
      });
    return () => {
      active = false;
    };
  }, [router]);

  if (!staff) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-ivory px-6">
        <p className="text-sm text-neutral-gray">Verifying admin session…</p>
      </main>
    );
  }

  return <StaffContext.Provider value={staff}>{children}</StaffContext.Provider>;
}

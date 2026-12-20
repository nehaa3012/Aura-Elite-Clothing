import { createAuthClient } from "better-auth/react";

export const API_BASE_URL = process.env["NEXT_PUBLIC_API_URL"] ?? "http://localhost:4000/api/v1";

export const authClient = createAuthClient({
  baseURL: `${API_BASE_URL.replace(/\/+$/, "")}/auth`,
  fetchOptions: {
    credentials: "include",
  },
});

export function safeReturnPath(raw: string | null | undefined): string {
  if (!raw || !raw.startsWith("/") || raw.startsWith("//") || raw.includes("\\")) {
    return "/account";
  }
  return raw;
}

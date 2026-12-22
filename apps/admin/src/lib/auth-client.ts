import { twoFactorClient } from "better-auth/client/plugins";
import { createAuthClient } from "better-auth/react";

export const API_BASE_URL = process.env["NEXT_PUBLIC_API_URL"] ?? "http://localhost:4000/api/v1";

export const adminAuthClient = createAuthClient({
  baseURL: `${API_BASE_URL.replace(/\/+$/, "")}/admin/auth`,
  fetchOptions: {
    credentials: "include",
  },
  plugins: [twoFactorClient()],
});

"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { readAuthError } from "@aura/api-client";
import { Button, FormMessage, TextField } from "@aura/ui";
import { adminAuthClient } from "@/lib/auth-client";

export default function AdminLoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const { data, error: authError } = await adminAuthClient.signIn.email({
        email: email.trim(),
        password,
      });
      if (authError) {
        setError(readAuthError(authError).message);
        return;
      }
      if (data && "twoFactorRedirect" in data && data.twoFactorRedirect) {
        router.replace("/mfa");
        return;
      }
      router.replace("/");
    } catch (err) {
      setError(readAuthError(err).message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold text-obsidian">Admin sign in</h1>
      {error ? <FormMessage tone="error">{error}</FormMessage> : null}
      <form onSubmit={handleSubmit} className="space-y-5">
        <TextField
          label="Email"
          type="email"
          autoComplete="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
        <TextField
          label="Password"
          type="password"
          autoComplete="current-password"
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
        <div className="flex justify-end">
          <Link
            href="/forgot-password"
            className="text-xs text-neutral-gray underline underline-offset-4 hover:text-obsidian"
          >
            Forgot password?
          </Link>
        </div>
        <Button type="submit" disabled={submitting} className="w-full">
          {submitting ? "Signing in…" : "Continue"}
        </Button>
      </form>
    </div>
  );
}

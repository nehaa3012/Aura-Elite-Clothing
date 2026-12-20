"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { readAuthError } from "@aura/api-client";
import { Button, FormMessage, TextField } from "@aura/ui";
import { adminAuthClient } from "@/lib/auth-client";

export default function AdminResetPasswordPage() {
  const [token, setToken] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [newPassword, setNewPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const urlToken = params.get("token");
    if (urlToken) {
      setToken(urlToken);
      window.history.replaceState({}, "", window.location.pathname);
    }
    setReady(true);
  }, []);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!token) return;
    setError(null);
    setSubmitting(true);
    try {
      const { error: authError } = await adminAuthClient.resetPassword({
        newPassword,
        token,
      });
      if (authError) {
        setError(readAuthError(authError).message);
        return;
      }
      setToken(null);
      setDone(true);
    } catch (err) {
      setError(readAuthError(err).message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold text-obsidian">Set admin password</h1>
      {!ready ? (
        <p className="text-sm text-neutral-gray">Loading…</p>
      ) : done ? (
        <div className="space-y-5">
          <FormMessage tone="success">
            Your password has been saved. Sign in to continue and complete authenticator setup if
            needed.
          </FormMessage>
          <Link href="/login" className="block">
            <Button className="w-full">Go to sign in</Button>
          </Link>
        </div>
      ) : !token ? (
        <div className="space-y-5">
          <FormMessage tone="error">
            Invite or reset link is missing or expired. Request a new link via Forgot password.
          </FormMessage>
          <Link href="/forgot-password" className="block">
            <Button variant="secondary" className="w-full">
              Forgot password
            </Button>
          </Link>
        </div>
      ) : (
        <>
          {error ? <FormMessage tone="error">{error}</FormMessage> : null}
          <form onSubmit={handleSubmit} className="space-y-5">
            <TextField
              label="New password"
              type="password"
              autoComplete="new-password"
              minLength={10}
              maxLength={128}
              hint="Use at least 10 characters."
              required
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
            />
            <Button type="submit" disabled={submitting} className="w-full">
              {submitting ? "Saving…" : "Save password"}
            </Button>
          </form>
        </>
      )}
    </div>
  );
}

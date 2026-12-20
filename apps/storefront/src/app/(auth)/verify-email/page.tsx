"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { readAuthError } from "@aura/api-client";
import { Button, FormMessage } from "@aura/ui";
import { authClient } from "@/lib/auth-client";

export default function VerifyEmailPage() {
  const [token, setToken] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [verified, setVerified] = useState(false);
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

  async function handleConfirm() {
    if (!token) return;
    setSubmitting(true);
    setError(null);
    try {
      const { error: authError } = await authClient.verifyEmail({
        query: { token },
      });
      if (authError) {
        setError(readAuthError(authError).message);
        return;
      }
      setVerified(true);
      setToken(null);
    } catch (err) {
      setError(readAuthError(err).message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs tracking-[0.18em] text-neutral-gray uppercase">Email Verification</p>
        <h1 className="mt-2 font-serif text-3xl text-obsidian">Confirm your email</h1>
      </div>

      {!ready ? (
        <p className="text-sm text-neutral-gray">Loading…</p>
      ) : verified ? (
        <div className="space-y-5">
          <FormMessage tone="success">
            Your email has been verified. You can now sign in.
          </FormMessage>
          <Link href="/login" className="block">
            <Button className="w-full">Go to sign in</Button>
          </Link>
        </div>
      ) : !token ? (
        <div className="space-y-5">
          <FormMessage tone="error">
            Verification token is missing or has expired. Request a new link from the sign-in page.
          </FormMessage>
          <Link href="/login" className="block">
            <Button variant="secondary" className="w-full">
              Go to sign in
            </Button>
          </Link>
        </div>
      ) : (
        <div className="space-y-5">
          {error ? <FormMessage tone="error">{error}</FormMessage> : null}
          <p className="text-sm text-neutral-gray">
            Click below to confirm your email address and activate your account.
          </p>
          <Button onClick={handleConfirm} disabled={submitting} className="w-full">
            {submitting ? "Verifying…" : "Verify email address"}
          </Button>
        </div>
      )}
    </div>
  );
}

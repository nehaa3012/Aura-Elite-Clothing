"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { readAuthError } from "@aura/api-client";
import { Button, FormMessage, TextField } from "@aura/ui";
import { authClient } from "@/lib/auth-client";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const { error: authError } = await authClient.requestPasswordReset({
        email: email.trim(),
      });
      if (authError) {
        setError(readAuthError(authError).message);
        return;
      }
      setSubmitted(true);
    } catch (err) {
      setError(readAuthError(err).message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs tracking-[0.18em] text-neutral-gray uppercase">Account Recovery</p>
        <h1 className="mt-2 font-serif text-3xl text-obsidian">Forgot password</h1>
      </div>

      {submitted ? (
        <div className="space-y-5">
          <FormMessage tone="success">
            Check your email. If an account exists for that address, a reset link is on its way.
          </FormMessage>
          <Link href="/login" className="block">
            <Button variant="secondary" className="w-full">
              Return to sign in
            </Button>
          </Link>
        </div>
      ) : (
        <>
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
            <Button type="submit" disabled={submitting} className="w-full">
              {submitting ? "Sending link…" : "Send reset link"}
            </Button>
          </form>
        </>
      )}

      <p className="border-t border-hairline pt-5 text-center text-xs text-neutral-gray">
        <Link href="/login" className="font-medium text-obsidian underline underline-offset-4">
          Back to sign in
        </Link>
      </p>
    </div>
  );
}

"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { readAuthError } from "@aura/api-client";
import { Button, FormMessage, TextField } from "@aura/ui";
import { adminAuthClient } from "@/lib/auth-client";

export default function AdminForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const { error: authError } = await adminAuthClient.requestPasswordReset({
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
      <h1 className="text-2xl font-semibold text-obsidian">Reset admin password</h1>
      {submitted ? (
        <FormMessage tone="success">
          Check your email. If an admin account exists for that address, a reset link has been sent.
        </FormMessage>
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
      <p className="border-t border-hairline pt-4 text-center text-xs text-neutral-gray">
        <Link href="/login" className="underline underline-offset-4 hover:text-obsidian">
          Back to sign in
        </Link>
      </p>
    </div>
  );
}

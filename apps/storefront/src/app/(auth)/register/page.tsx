"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { readAuthError } from "@aura/api-client";
import { Button, FormMessage, TextField } from "@aura/ui";
import { authClient } from "@/lib/auth-client";

export default function RegisterPage() {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const { error: authError } = await authClient.signUp.email({
        name: name.trim(),
        email: email.trim(),
        password,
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
        <p className="text-xs tracking-[0.18em] text-neutral-gray uppercase">Join Aura Elite</p>
        <h1 className="mt-2 font-serif text-3xl text-obsidian">Create account</h1>
      </div>

      {submitted ? (
        <div className="space-y-5">
          <FormMessage tone="success">
            Check your email. If this address is eligible, we have sent a verification link.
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
              label="Full name"
              type="text"
              autoComplete="name"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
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
              autoComplete="new-password"
              minLength={10}
              maxLength={128}
              hint="Use at least 10 characters."
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
            <Button type="submit" disabled={submitting} className="w-full">
              {submitting ? "Creating account…" : "Create account"}
            </Button>
          </form>
        </>
      )}

      <p className="border-t border-hairline pt-5 text-center text-xs text-neutral-gray">
        Already have an account?{" "}
        <Link href="/login" className="font-medium text-obsidian underline underline-offset-4">
          Sign in
        </Link>
      </p>
    </div>
  );
}

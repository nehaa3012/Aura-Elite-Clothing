"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState, type FormEvent } from "react";
import { readAuthError } from "@aura/api-client";
import { Button, FormMessage, TextField } from "@aura/ui";
import { authClient, safeReturnPath } from "@/lib/auth-client";

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextPath = safeReturnPath(searchParams.get("next"));

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [resending, setResending] = useState(false);
  const [error, setError] = useState<{ code: string; message: string } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setNotice(null);
    setSubmitting(true);
    try {
      const { error: authError } = await authClient.signIn.email({
        email: email.trim(),
        password,
      });
      if (authError) {
        setError(readAuthError(authError));
        return;
      }
      router.replace(nextPath);
    } catch (err) {
      setError(readAuthError(err));
    } finally {
      setSubmitting(false);
    }
  }

  async function handleResend() {
    setResending(true);
    setNotice(null);
    setError(null);
    try {
      const { error: resendError } = await authClient.sendVerificationEmail({
        email: email.trim(),
      });
      if (resendError) {
        setError(readAuthError(resendError));
        return;
      }
      setNotice("If an account exists for that email, a new verification link has been sent.");
    } catch (err) {
      setError(readAuthError(err));
    } finally {
      setResending(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs tracking-[0.18em] text-neutral-gray uppercase">Member Access</p>
        <h1 className="mt-2 font-serif text-3xl text-obsidian">Sign in</h1>
      </div>

      {error ? (
        <FormMessage tone="error">
          <p>{error.message}</p>
          {error.code === "EMAIL_NOT_VERIFIED" ? (
            <button
              type="button"
              onClick={handleResend}
              disabled={resending || !email.trim()}
              className="mt-2 text-xs font-medium tracking-[0.08em] underline underline-offset-4 disabled:opacity-50"
            >
              {resending ? "Sending…" : "Resend verification email"}
            </button>
          ) : null}
        </FormMessage>
      ) : null}

      {notice ? <FormMessage tone="success">{notice}</FormMessage> : null}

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
          {submitting ? "Signing in…" : "Sign in"}
        </Button>
      </form>

      <p className="border-t border-hairline pt-5 text-center text-xs text-neutral-gray">
        New to Aura Elite?{" "}
        <Link href="/register" className="font-medium text-obsidian underline underline-offset-4">
          Create an account
        </Link>
      </p>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<p className="text-sm text-neutral-gray">Loading…</p>}>
      <LoginForm />
    </Suspense>
  );
}

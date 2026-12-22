"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { ApiClientError, readAuthError } from "@aura/api-client";
import { Button, FormMessage, TextField } from "@aura/ui";
import { adminAuthClient } from "@/lib/auth-client";

interface PendingRequest {
  resolve: (verified: boolean) => void;
}

export function useStepUp(): {
  run: <T>(action: () => Promise<T>) => Promise<T>;
  dialog: ReactNode;
} {
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const pendingRef = useRef<PendingRequest | null>(null);

  const requestStepUp = useCallback((): Promise<boolean> => {
    pendingRef.current?.resolve(false);
    setCode("");
    setError(null);
    setOpen(true);
    return new Promise((resolve) => {
      pendingRef.current = { resolve };
    });
  }, []);

  const close = useCallback((verified: boolean) => {
    setOpen(false);
    setCode("");
    setError(null);
    const pending = pendingRef.current;
    pendingRef.current = null;
    pending?.resolve(verified);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") close(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, close]);

  const handleSubmit = useCallback(
    async (event: FormEvent) => {
      event.preventDefault();
      setSubmitting(true);
      setError(null);
      try {
        const { error: authError } = await adminAuthClient.twoFactor.verifyTotp({
          code: code.trim(),
        });
        if (authError) {
          const parsed = readAuthError(authError);
          setError(
            parsed.code === "MFA_CODE_REUSED"
              ? "That code was already used. Wait for the next one."
              : parsed.message,
          );
          return;
        }
        close(true);
      } catch (err) {
        setError(readAuthError(err).message);
      } finally {
        setSubmitting(false);
      }
    },
    [code, close],
  );

  const run = useCallback(
    async <T,>(action: () => Promise<T>): Promise<T> => {
      try {
        return await action();
      } catch (err) {
        if (err instanceof ApiClientError && err.code === "MFA_STEP_UP_REQUIRED") {
          const verified = await requestStepUp();
          if (verified) {
            return await action();
          }
        }
        throw err;
      }
    },
    [requestStepUp],
  );

  const dialog = open ? (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="step-up-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-obsidian/50 px-6"
    >
      <div className="w-full max-w-sm border border-hairline bg-pure-white p-8">
        <h2 id="step-up-title" className="text-lg font-semibold text-obsidian">
          Confirm with authenticator code
        </h2>
        <p className="mt-1.5 text-sm text-neutral-gray">
          This action requires a fresh verification code from the last 15 minutes.
        </p>
        {error ? (
          <FormMessage tone="error" className="mt-4">
            {error}
          </FormMessage>
        ) : null}
        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <TextField
            label="6-digit code"
            inputMode="numeric"
            autoComplete="one-time-code"
            required
            value={code}
            onChange={(e) => setCode(e.target.value)}
          />
          <div className="flex gap-3">
            <Button
              type="button"
              variant="secondary"
              className="flex-1"
              onClick={() => close(false)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={submitting} className="flex-1">
              {submitting ? "Verifying…" : "Verify"}
            </Button>
          </div>
        </form>
      </div>
    </div>
  ) : null;

  return { run, dialog };
}

"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { readAuthError } from "@aura/api-client";
import { Button, FormMessage, TextField } from "@aura/ui";
import { adminAuthClient } from "@/lib/auth-client";

export default function AdminMfaPage() {
  const router = useRouter();
  const [useBackup, setUseBackup] = useState(false);
  const [code, setCode] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const result = useBackup
        ? await adminAuthClient.twoFactor.verifyBackupCode({ code: code.trim() })
        : await adminAuthClient.twoFactor.verifyTotp({ code: code.trim() });

      if (result.error) {
        const parsed = readAuthError(result.error);
        setError(
          parsed.code === "MFA_CODE_REUSED"
            ? "That code was already used. Wait for the next one."
            : parsed.message,
        );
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
      <div>
        <h1 className="text-2xl font-semibold text-obsidian">Two-factor verification</h1>
        <p className="mt-1.5 text-sm text-neutral-gray">
          {useBackup
            ? "Enter one of your single-use backup codes."
            : "Enter the 6-digit code from your authenticator app."}
        </p>
      </div>

      {error ? <FormMessage tone="error">{error}</FormMessage> : null}

      <form onSubmit={handleSubmit} className="space-y-5">
        <TextField
          label={useBackup ? "Backup code" : "6-digit code"}
          inputMode={useBackup ? "text" : "numeric"}
          autoComplete="one-time-code"
          required
          value={code}
          onChange={(e) => setCode(e.target.value)}
        />
        <Button type="submit" disabled={submitting} className="w-full">
          {submitting ? "Verifying…" : "Verify and sign in"}
        </Button>
      </form>

      <div className="border-t border-hairline pt-4 text-center">
        <button
          type="button"
          onClick={() => {
            setUseBackup((prev) => !prev);
            setCode("");
            setError(null);
          }}
          className="text-xs text-neutral-gray underline underline-offset-4 hover:text-obsidian"
        >
          {useBackup ? "Use authenticator app code" : "Use a backup code"}
        </button>
      </div>
    </div>
  );
}

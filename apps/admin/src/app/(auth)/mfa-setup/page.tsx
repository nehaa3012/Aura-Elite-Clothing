"use client";

import { useRouter } from "next/navigation";
import QRCode from "qrcode";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { readAuthError } from "@aura/api-client";
import { Button, FormMessage, TextField } from "@aura/ui";
import { adminAuthClient } from "@/lib/auth-client";

type Step = "password" | "verify" | "backup";

function extractSecretFromUri(uri: string): string {
  try {
    return new URL(uri).searchParams.get("secret") ?? "";
  } catch {
    return "";
  }
}

export default function AdminMfaSetupPage() {
  const router = useRouter();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const [step, setStep] = useState<Step>("password");
  const [password, setPassword] = useState("");
  const [totpURI, setTotpURI] = useState("");
  const [backupCodes, setBackupCodes] = useState<string[]>([]);
  const [code, setCode] = useState("");
  const [savedChecked, setSavedChecked] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (step !== "verify" || !totpURI || !canvasRef.current) return;
    QRCode.toCanvas(canvasRef.current, totpURI, { width: 200, margin: 1 }).catch(() => {
      setError("Could not render QR code. Use the setup key below instead.");
    });
  }, [step, totpURI]);

  async function handleStart(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const { data, error: authError } = await adminAuthClient.twoFactor.enable({ password });
      if (authError || !data || !("totpURI" in data)) {
        setError(readAuthError(authError).message);
        return;
      }
      setTotpURI(data.totpURI);
      setBackupCodes(data.backupCodes);
      setPassword("");
      setStep("verify");
    } catch (err) {
      setError(readAuthError(err).message);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleVerify(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setSubmitting(true);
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
      setStep("backup");
    } catch (err) {
      setError(readAuthError(err).message);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(backupCodes.join("\n"));
      setCopied(true);
    } catch {
      setError("Unable to copy automatically. Please download or write down your codes.");
    }
  }

  function handleDownload() {
    const blob = new Blob(
      [`Aura Elite Clothing Admin Backup Codes\n\n${backupCodes.join("\n")}\n`],
      {
        type: "text/plain;charset=utf-8",
      },
    );
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "aura-elite-admin-backup-codes.txt";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  const secretKey = extractSecretFromUri(totpURI);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-obsidian">Set up authenticator app</h1>
        <p className="mt-1.5 text-sm text-neutral-gray">
          Two-factor authentication is required for every admin account.
        </p>
      </div>

      {error ? <FormMessage tone="error">{error}</FormMessage> : null}

      {step === "password" ? (
        <form onSubmit={handleStart} className="space-y-5">
          <TextField
            label="Confirm password"
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
          <Button type="submit" disabled={submitting} className="w-full">
            {submitting ? "Generating secret…" : "Start setup"}
          </Button>
        </form>
      ) : null}

      {step === "verify" ? (
        <div className="space-y-5">
          <div className="flex flex-col items-center border border-hairline bg-ivory p-5">
            <canvas ref={canvasRef} aria-label="Authenticator QR code" />
            {secretKey ? (
              <p className="mt-3 break-all text-center font-mono text-xs text-obsidian">
                Key: {secretKey}
              </p>
            ) : null}
          </div>
          <form onSubmit={handleVerify} className="space-y-4">
            <TextField
              label="Enter 6-digit code to confirm"
              inputMode="numeric"
              autoComplete="one-time-code"
              required
              value={code}
              onChange={(e) => setCode(e.target.value)}
            />
            <Button type="submit" disabled={submitting} className="w-full">
              {submitting ? "Confirming…" : "Confirm setup"}
            </Button>
          </form>
        </div>
      ) : null}

      {step === "backup" ? (
        <div className="space-y-5">
          <FormMessage tone="info">
            Save these single-use backup codes in a secure place. They will not be shown again.
          </FormMessage>
          <ul className="grid grid-cols-2 gap-2 border border-hairline bg-ivory p-4 font-mono text-xs text-obsidian">
            {backupCodes.map((entry) => (
              <li key={entry}>{entry}</li>
            ))}
          </ul>
          <div className="flex gap-3">
            <Button type="button" variant="secondary" className="flex-1" onClick={handleCopy}>
              {copied ? "Copied" : "Copy codes"}
            </Button>
            <Button type="button" variant="secondary" className="flex-1" onClick={handleDownload}>
              Download .txt
            </Button>
          </div>
          <label className="flex items-start gap-2.5 text-sm text-obsidian">
            <input
              type="checkbox"
              checked={savedChecked}
              onChange={(e) => setSavedChecked(e.target.checked)}
              className="mt-1 h-4 w-4 accent-obsidian"
            />
            <span>I have saved these backup codes securely.</span>
          </label>
          <Button
            type="button"
            disabled={!savedChecked}
            onClick={() => router.replace("/")}
            className="w-full"
          >
            Continue to dashboard
          </Button>
        </div>
      ) : null}
    </div>
  );
}

import * as React from "react";
import { cn } from "./cn.js";

export type FormMessageTone = "error" | "success" | "info";

export interface FormMessageProps {
  tone: FormMessageTone;
  children: React.ReactNode;
  className?: string;
}

const toneClasses: Record<FormMessageTone, string> = {
  error: "border-red-700/40 bg-red-50 text-red-800",
  success: "border-emerald-800/30 bg-emerald-50 text-emerald-900",
  info: "border-hairline bg-ivory text-obsidian",
};

export function FormMessage({ tone, children, className }: FormMessageProps) {
  return (
    <div
      role={tone === "error" ? "alert" : "status"}
      aria-live={tone === "error" ? "assertive" : "polite"}
      className={cn("border px-4 py-3 text-sm leading-relaxed", toneClasses[tone], className)}
    >
      {children}
    </div>
  );
}

import * as React from "react";
import { cn } from "./cn.js";

export type BadgeTone = "neutral" | "success" | "warning" | "danger" | "gold";

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  tone?: BadgeTone;
}

const toneClasses: Record<BadgeTone, string> = {
  neutral: "border-hairline bg-ivory text-charcoal",
  success: "border-success/30 bg-emerald-50 text-success",
  warning: "border-warning/30 bg-amber-50 text-warning",
  danger: "border-danger/30 bg-red-50 text-danger",
  gold: "border-muted-gold/50 bg-[#faf6ee] text-[#6d5832]",
};

export function Badge({ tone = "neutral", className, children, ...props }: BadgeProps) {
  return (
    <span
      className={cn(
        "inline-flex items-center whitespace-nowrap rounded-none border px-2 py-0.5 text-[11px] font-medium tracking-[0.08em] uppercase",
        toneClasses[tone],
        className,
      )}
      {...props}
    >
      {children}
    </span>
  );
}

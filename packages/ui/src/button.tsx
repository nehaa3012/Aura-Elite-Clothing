import * as React from "react";
import { cn } from "./cn.js";

export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger";
export type ButtonSize = "sm" | "md" | "lg";

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
}

const variantClasses: Record<ButtonVariant, string> = {
  primary:
    "bg-obsidian text-pure-white hover:bg-charcoal border border-obsidian focus-visible:outline-obsidian",
  secondary:
    "bg-transparent text-obsidian hover:bg-obsidian hover:text-pure-white border border-obsidian focus-visible:outline-obsidian",
  ghost:
    "bg-transparent text-obsidian hover:bg-ivory border border-transparent focus-visible:outline-obsidian",
  danger:
    "bg-danger text-pure-white hover:bg-red-900 border border-danger focus-visible:outline-danger",
};

const sizeClasses: Record<ButtonSize, string> = {
  sm: "h-9 px-4 text-xs tracking-[0.1em] uppercase",
  md: "h-11 px-6 text-xs tracking-[0.12em] uppercase",
  lg: "h-12 px-8 text-xs tracking-[0.14em] uppercase",
};

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { className, variant = "primary", size = "md", type = "button", ...props },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      className={cn(
        "inline-flex cursor-pointer items-center justify-center gap-2 rounded-none font-medium transition-colors duration-200 focus-visible:outline-2 focus-visible:outline-offset-2 disabled:pointer-events-none disabled:opacity-50",
        variantClasses[variant],
        sizeClasses[size],
        className,
      )}
      {...props}
    />
  );
});

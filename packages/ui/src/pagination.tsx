import { Button } from "./button.js";
import { cn } from "./cn.js";

export interface PaginationProps {
  hasPrev: boolean;
  hasNext: boolean;
  onPrev: () => void;
  onNext: () => void;
  label?: string;
  disabled?: boolean;
  className?: string;
}

export function Pagination({
  hasPrev,
  hasNext,
  onPrev,
  onNext,
  label,
  disabled = false,
  className,
}: PaginationProps) {
  return (
    <nav
      aria-label="Pagination"
      className={cn("flex items-center justify-between gap-4 pt-4", className)}
    >
      <p className="text-xs text-neutral-gray tabular-nums">{label ?? ""}</p>
      <div className="flex items-center gap-2">
        <Button variant="secondary" size="sm" disabled={disabled || !hasPrev} onClick={onPrev}>
          Previous
        </Button>
        <Button variant="secondary" size="sm" disabled={disabled || !hasNext} onClick={onNext}>
          Next
        </Button>
      </div>
    </nav>
  );
}

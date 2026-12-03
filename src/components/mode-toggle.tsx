"use client";

import { cn } from "@/lib/utils";
import { setSizerMode, useSizerMode, type SizerMode } from "@/lib/sizer-mode";

const OPTIONS: [SizerMode, string][] = [
  ["guided", "Guided page"],
  ["wizard", "Step by step"],
];

/** Guided page / Step by step switch; sits at the top of the sizer form. */
export function ModeToggle({ className }: { className?: string }) {
  const mode = useSizerMode();

  return (
    <div className={cn("inline-flex w-fit gap-0.5 rounded-[9px] bg-muted p-[3px]", className)} role="tablist" aria-label="Sizer layout">
      {OPTIONS.map(([value, label]) => (
        <button
          key={value}
          type="button"
          role="tab"
          aria-selected={mode === value}
          onClick={() => {
            setSizerMode(value);
            window.scrollTo(0, 0);
          }}
          className={cn(
            "h-7 whitespace-nowrap rounded-[7px] px-3 text-[13px] font-semibold transition-colors",
            mode === value
              ? "bg-card text-foreground shadow-[0_1px_2px_rgb(0_0_0/0.08)]"
              : "text-muted-foreground hover:text-foreground"
          )}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

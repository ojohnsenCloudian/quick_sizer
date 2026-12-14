"use client";

import { MonitorIcon, MoonIcon, SunIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { setTheme, useThemeChoice, type ThemeChoice } from "@/lib/theme";

const OPTIONS: { value: ThemeChoice; label: string; Icon: React.ElementType }[] = [
  { value: "light", label: "Light theme", Icon: SunIcon },
  { value: "dark", label: "Dark theme", Icon: MoonIcon },
  { value: "system", label: "Match system theme", Icon: MonitorIcon },
];

/** Light / dark / system switch for the site header. */
export function ThemeToggle({ size = "md", className }: { size?: "sm" | "md"; className?: string }) {
  const choice = useThemeChoice();
  return (
    <div role="radiogroup" aria-label="Colour theme" className={cn("inline-flex shrink-0 gap-0.5 rounded-[9px] bg-muted p-[3px]", className)}>
      {OPTIONS.map(({ value, label, Icon }) => {
        const on = choice === value;
        return (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={on}
            aria-label={label}
            title={label}
            onClick={() => setTheme(value)}
            className={cn(
              "inline-flex items-center justify-center rounded-[7px] transition-colors focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-brand/40",
              size === "sm" ? "size-6" : "size-[26px]",
              on ? "bg-card text-foreground shadow-[0_1px_2px_rgb(0_0_0/0.12)]" : "text-muted-foreground hover:text-foreground"
            )}
          >
            <Icon className={size === "sm" ? "size-3.5" : "size-[15px]"} strokeWidth={2} />
          </button>
        );
      })}
    </div>
  );
}

const NEXT: Record<ThemeChoice, ThemeChoice> = { light: "dark", dark: "system", system: "light" };

/** One button that steps light → dark → system; for narrow headers where the three-way switch won't fit. */
export function ThemeCycleButton({ className }: { className?: string }) {
  const choice = useThemeChoice();
  const current = OPTIONS.find((o) => o.value === choice) ?? OPTIONS[2];
  const next = OPTIONS.find((o) => o.value === NEXT[choice])!;
  const Icon = current.Icon;
  return (
    <button
      type="button"
      onClick={() => setTheme(next.value)}
      aria-label={`Colour theme: ${current.label.replace(" theme", "").toLowerCase()}. Switch to ${next.label.toLowerCase()}`}
      title={`${current.label} · tap for ${next.label.toLowerCase()}`}
      className={cn(
        "inline-flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted text-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-brand/40",
        className
      )}
    >
      <Icon className="size-[15px]" strokeWidth={2} />
    </button>
  );
}

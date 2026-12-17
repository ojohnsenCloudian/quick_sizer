import { cn } from "@/lib/utils";

/** Small "BETA" pill for tools that are new and still being validated. */
export function BetaBadge({ className, tone = "light" }: { className?: string; tone?: "light" | "dark" }) {
  return (
    <span
      title="Beta: new and still being validated. Check results before relying on them."
      className={cn(
        "inline-flex shrink-0 items-center rounded-full px-1.5 py-px align-middle text-[10px] font-bold uppercase leading-[14px] tracking-[0.08em]",
        tone === "dark"
          ? "bg-[oklch(0.82_0.14_75)] text-[oklch(0.25_0.05_60)]"
          : "bg-[oklch(0.93_0.08_80)] text-[oklch(0.4_0.1_60)] dark:bg-[oklch(0.82_0.14_75)] dark:text-[oklch(0.25_0.05_60)]",
        className
      )}
    >
      Beta
    </span>
  );
}

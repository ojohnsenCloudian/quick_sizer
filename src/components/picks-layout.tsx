"use client";

import { useState } from "react";
import { ChevronDownIcon, StarIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { PlainSummary } from "@/components/sizer-ui";

/**
 * One recommended option first, with why it was picked and what it means in plain words;
 * the other picks below it. The full list sits behind "Compare all" (see CompareAll).
 */
export function PicksLayout<T, K>({
  picks,
  card,
  why,
  summary,
}: {
  picks: { option: T; keys: K[] }[];
  card: (o: T, keys: K[]) => React.ReactNode;
  /** Why the first pick is recommended, as a sentence. */
  why: string;
  /** The first pick in plain words. */
  summary: string;
}) {
  if (picks.length === 0) return null;
  const [first, ...rest] = picks;
  return (
    <div className="flex flex-col gap-6">
      <section aria-label="Our recommendation" className="flex flex-col gap-2.5">
        <h2 className="flex items-center gap-1.5 text-[15px] font-semibold">
          <StarIcon className="size-4 fill-brand text-brand-ink" aria-hidden />
          Our recommendation
        </h2>
        <div className="grid grid-cols-1 items-start gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          {card(first.option, first.keys)}
          <div className="flex flex-col gap-3">
            <div className="rounded-xl border border-brand/50 bg-brand/[0.1] px-4 py-3.5">
              <div className="text-[13px] font-semibold">Why this one</div>
              <p className="mt-1 text-pretty text-[13px] leading-[19px] text-ink-soft">{why}</p>
            </div>
            <PlainSummary text={summary} />
          </div>
        </div>
      </section>
      {rest.length > 0 && (
        <section aria-label="Other good options" className="flex flex-col gap-2.5">
          <h2 className="text-[15px] font-semibold">
            Other good options <span className="font-normal text-muted-foreground">· each best at something else</span>
          </h2>
          <div className={cn("grid grid-cols-1 gap-3", rest.length > 1 && "md:grid-cols-2")}>{rest.map((p) => card(p.option, p.keys))}</div>
        </section>
      )}
    </div>
  );
}

/** "Compare all N options": the full table, folded away until asked for. */
export function CompareAll({ count, children }: { count: number; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="flex flex-col gap-3">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="inline-flex h-10 w-fit items-center gap-2 rounded-[10px] border border-border bg-card px-4 text-sm font-semibold transition-colors hover:border-primary"
      >
        {open ? "Hide the full list" : `Compare all ${count} options`}
        <ChevronDownIcon className={cn("size-4 transition-transform", open && "rotate-180")} />
      </button>
      {open && children}
    </div>
  );
}

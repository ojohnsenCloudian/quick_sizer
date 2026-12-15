"use client";

import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/utils";
import { GLOSSARY, type GlossaryKey } from "@/lib/glossary";

/**
 * A plain-language explanation of a storage term. With children, the text itself is the trigger
 * (dotted underline); without, a small "?" sits next to the label. Opens on click, tap, focus or hover.
 */
export function Term({
  k,
  children,
  tone = "light",
  className,
}: {
  k: GlossaryKey;
  children?: React.ReactNode;
  tone?: "light" | "dark";
  className?: string;
}) {
  const entry = GLOSSARY[k];
  const id = useId();
  const btn = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [pinned, setPinned] = useState(false);
  const [pos, setPos] = useState<{ top: number; left: number; above: boolean } | null>(null);

  useEffect(() => {
    if (!open) return;
    const place = () => {
      const r = btn.current?.getBoundingClientRect();
      if (!r) return;
      const width = Math.min(300, window.innerWidth - 24);
      const left = Math.min(Math.max(12, r.left + r.width / 2 - width / 2), window.innerWidth - width - 12);
      const above = r.bottom + 180 > window.innerHeight && r.top > 200;
      setPos({ top: above ? r.top - 8 : r.bottom + 8, left, above });
    };
    place();
    const close = () => {
      setOpen(false);
      setPinned(false);
    };
    const onDown = (e: PointerEvent) => {
      if (!btn.current?.contains(e.target as Node)) close();
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", place);
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("resize", place);
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const dark = tone === "dark";
  return (
    <>
      <button
        ref={btn}
        type="button"
        aria-label={children ? undefined : `What is ${entry.term}?`}
        aria-describedby={open ? id : undefined}
        aria-expanded={open}
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setPinned(!pinned);
          setOpen(!pinned);
        }}
        onMouseEnter={() => setOpen(true)}
        onMouseLeave={() => !pinned && setOpen(false)}
        onFocus={() => setOpen(true)}
        onBlur={() => !pinned && setOpen(false)}
        className={cn(
          children
            ? cn("cursor-help underline decoration-dotted underline-offset-[3px]", dark ? "decoration-white/40" : "decoration-muted-foreground/60")
            : cn(
                "inline-flex size-4 shrink-0 items-center justify-center rounded-full p-0 align-[-2px] text-[10px] font-bold leading-none transition-colors",
                dark ? "bg-white/15 text-white/75 hover:bg-white/25 hover:text-white" : "bg-muted text-muted-foreground hover:bg-primary hover:text-primary-foreground"
              ),
          className
        )}
      >
        {children ?? "?"}
      </button>
      {open &&
        pos &&
        createPortal(
          <div
            id={id}
            role="tooltip"
            style={{ top: pos.top, left: pos.left, width: Math.min(300, window.innerWidth - 24) }}
            className={cn(
              "fixed z-[120] rounded-xl border border-border bg-popover px-3.5 py-3 text-left text-[13px] font-normal normal-case leading-[18px] tracking-normal text-popover-foreground shadow-[0_8px_24px_rgb(0_0_0/0.14)] animate-in fade-in-0 duration-150",
              pos.above && "-translate-y-full"
            )}
          >
            <div className="mb-1 font-semibold">{entry.term}</div>
            <div className="text-muted-foreground">{entry.text}</div>
          </div>,
          document.body
        )}
    </>
  );
}

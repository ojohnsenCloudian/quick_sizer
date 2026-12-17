"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { findConfigByCode } from "@/app/actions";
import { cn } from "@/lib/utils";
import { useUnderline } from "@/components/use-underline";
import { useFeatures, useIsBeta } from "@/components/feature-flags";
import { isPathEnabled } from "@/lib/feature-list";
import { cleanCode, codeKind, formatCode } from "@/lib/code-format";
import { handOffCode } from "@/lib/open-saved";
import { ThemeCycleButton, ThemeToggle } from "@/components/theme-toggle";
import { ChevronDownIcon } from "lucide-react";
import { BetaBadge } from "@/components/beta-badge";

/** The Cloudian wordmark, with light lettering in dark mode. */
function Logo({ className, priority }: { className: string; priority?: boolean }) {
  return (
    <>
      <Image src="/cloudian-logo-nav.png" alt="Cloudian" width={502} height={95} className={cn(className, "dark:hidden")} priority={priority} />
      <Image src="/cloudian-logo-nav-dark.png" alt="Cloudian" width={502} height={95} className={cn(className, "hidden dark:block")} priority={priority} />
    </>
  );
}

const ALL_TOOLS = [
  {
    label: "Size",
    href: "/new",
    desc: "Net usable capacity for a new HyperStore cluster. Results update as you go.",
  },
  {
    label: "Smart Sizer",
    href: "/smart",
    desc: "Describe what you need in plain English and get the sizing.",
  },
  {
    label: "Expand",
    href: "/expansion",
    desc: "Add nodes to a cluster you already run and see exactly what you gain.",
  },
  {
    label: "Throughput",
    href: "/throughput",
    desc: "Size a cluster for a read and write GB/s target, from estimated figures, with or without a capacity floor.",
  },
  {
    label: "Hardware",
    long: "Hardware guide",
    href: "/hardwarespec",
    desc: "Reference specs for HDD and all-flash nodes, ready to send into the sizer.",
  },
  {
    label: "Deletion",
    long: "Deletion rate",
    href: "/deletion",
    desc: "How much a cluster can delete per day, or how many servers a delete workload needs. Estimates.",
  },
  {
    label: "KV cache",
    long: "KV-cache explorer",
    href: "/kvcache",
    desc: "The S3 load a GPU inference deployment with KV-cache offload puts on HyperStore.",
  },
  {
    label: "MCP",
    long: "Use from your AI assistant (MCP)",
    href: "/mcp",
    desc: "Connect Claude, ChatGPT or Claude Code and size clusters from inside the conversation.",
  },
];

/** On the big headline tabs the badge sits above the label's end, so it adds no width and never wraps the row. */
const HEADLINE_BADGE = "absolute -top-3.5 right-0 tracking-[0.08em]";

const NO_TOOL_DESC = "Pick a tool, or read on below.";
const MORE_DESC = "More tools: the hardware guide, deletion rates and more.";

const HELP = { label: "Help", href: "/help" };

type Tool = { label: string; long?: string; href: string; desc: string };

/** The tools that always get a tab; the rest sit under "More" unless one of them is open. */
const PRIMARY = new Set(["/new", "/smart", "/expansion", "/throughput"]);

/** Which tool is active, and whether this page is headed by the big headline nav. */
function routeInfo(pathname: string, tools: readonly Tool[]): { active: number; headline: boolean } {
  const i = tools.findIndex((t) => pathname.startsWith(t.href));
  if (i >= 0) return { active: i, headline: true };
  // Help is headed by the headline too, with no tool selected.
  if (pathname.startsWith("/help")) return { active: -1, headline: true };
  // A saved sizing is still the sizer, just without the big headline.
  if (pathname.startsWith("/c/")) return { active: tools.findIndex((t) => t.href === "/new"), headline: false };
  return { active: -1, headline: false };
}

/**
 * Site navigation. Size, Expand and Hardware get a large headline nav that replaces the page
 * title; once it scrolls away a compact 48px bar slides in. Every other page gets the compact
 * bar as a sticky header.
 */
export function SiteNav() {
  const pathname = usePathname();
  const flags = useFeatures();
  const all: Tool[] = ALL_TOOLS.filter((t) => isPathEnabled(flags, t.href));
  const { active: activeAll, headline } = routeInfo(pathname, all);
  const tools = all.filter((t) => PRIMARY.has(t.href));
  const more = all.filter((t) => !PRIMARY.has(t.href));
  // A tool from "More" that is open takes the More button's place, labelled with its own name.
  const current = activeAll >= 0 && !PRIMARY.has(all[activeAll].href) ? all[activeAll] : undefined;
  const active = current ? tools.length : activeAll >= 0 ? tools.indexOf(all[activeAll]) : -1;
  const sentinel = useRef<HTMLDivElement>(null);
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const el = sentinel.current;
    if (!headline || !el) return;
    const io = new IntersectionObserver(([entry]) => {
      setScrolled(!entry.isIntersecting && entry.boundingClientRect.bottom <= 0);
    });
    io.observe(el);
    return () => io.disconnect();
  }, [headline]);

  // The landing page's hero is its own headline nav, so it only gets the quiet top row.
  if (pathname === "/") {
    return (
      <header className="mx-auto w-full max-w-[1120px] px-4 pt-[18px] text-sm sm:px-6">
        <TopRow openSaved={false} pathname={pathname} />
      </header>
    );
  }

  if (!headline) {
    return <CompactBar tools={tools} more={more} current={current} active={active} pathname={pathname} className="sticky top-0" />;
  }

  return (
    <>
      <header className="mx-auto w-full max-w-[1120px] px-4 pt-[18px] text-sm sm:px-6">
        <TopRow openSaved pathname={pathname} />
        <Headline tools={tools} more={more} current={current} active={active} sentinel={sentinel} />
      </header>
      <CompactBar
        tools={tools}
        more={more}
        current={current}
        active={active}
        pathname={pathname}
        hidden={!scrolled}
        className={cn(
          "fixed inset-x-0 top-0 transition-[transform,opacity] duration-[250ms,200ms] ease-[cubic-bezier(.2,.8,.2,1)] motion-reduce:transition-none",
          scrolled ? "translate-y-0 opacity-100" : "pointer-events-none -translate-y-14 opacity-0"
        )}
      />
    </>
  );
}

function TopRow({ openSaved, pathname }: { openSaved: boolean; pathname: string }) {
  const helpActive = pathname.startsWith(HELP.href);
  return (
    <div className="flex items-center justify-between gap-3 sm:gap-4">
      <Link href="/" className="flex shrink-0 items-center">
        <Logo className="h-[19px] w-auto sm:h-[22px]" priority />
      </Link>
      <div className="flex items-center gap-1 text-[13px] font-medium sm:gap-1.5">
        {openSaved && <OpenSaved variant="pill" />}
        <Link
          href={HELP.href}
          aria-current={helpActive ? "page" : undefined}
          className={cn(
            "inline-flex h-8 items-center rounded-lg px-2.5 transition-colors hover:bg-muted hover:text-foreground",
            helpActive ? "bg-muted text-foreground" : "text-muted-foreground"
          )}
        >
          {HELP.label}
        </Link>
        <ThemeToggle className="ml-1 hidden sm:inline-flex" />
        <ThemeCycleButton className="sm:hidden" />
      </div>
    </div>
  );
}

// ── headline ─────────────────────────────────────────────────────────────────

function Headline({
  tools,
  more,
  current,
  active,
  sentinel,
}: {
  tools: readonly Tool[];
  more: readonly Tool[];
  current?: Tool;
  active: number;
  sentinel: React.RefObject<HTMLDivElement | null>;
}) {
  const { pos, linkRef } = useUnderline();
  const isBeta = useIsBeta();
  const [hover, setHover] = useState<number | null>(null);
  const idx = hover ?? active;
  const underline = idx >= 0 ? pos?.[idx] : undefined;

  return (
    <>
      <div ref={sentinel} className="relative mt-[22px]" onMouseLeave={() => setHover(null)}>
        <nav aria-label="Tools" className="relative flex flex-wrap items-baseline gap-x-3.5 sm:gap-x-7 md:gap-x-9">
          {tools.map((t, i) => (
            <Link
              key={t.href}
              href={t.href}
              ref={linkRef(i)}
              aria-current={i === active ? "page" : undefined}
              onMouseEnter={() => setHover(i)}
              onFocus={() => setHover(i)}
              onBlur={() => setHover(null)}
              className={cn(
                "relative block whitespace-nowrap pb-3.5 text-[22px] font-semibold leading-none tracking-[-0.035em] outline-none transition-colors duration-[250ms] sm:text-[36px] md:text-[44px]",
                idx === i ? "text-foreground" : "text-headline-idle"
              )}
            >
              {t.label}
              {isBeta(t.href) && <BetaBadge className={HEADLINE_BADGE} />}
            </Link>
          ))}
          <MoreMenu
            tools={more}
            current={current}
            variant="headline"
            buttonRef={linkRef(tools.length)}
            highlighted={idx === tools.length}
            onHover={(on) => setHover(on ? tools.length : null)}
          />
          {underline && (
            <span
              aria-hidden
              className="absolute z-10 h-1 rounded-sm bg-brand transition-[left,width,top] duration-[350ms] ease-[cubic-bezier(.2,.8,.2,1)] motion-reduce:transition-none"
              style={{ left: underline.left, width: underline.width, top: underline.top + underline.height - 4 }}
            />
          )}
        </nav>
        <div className="absolute inset-x-0 bottom-0 h-px bg-border" />
      </div>
      <p className="mt-3.5 min-h-5 max-w-[620px] text-muted-foreground">
        {idx === tools.length ? (current?.desc ?? MORE_DESC) : (tools[idx]?.desc ?? NO_TOOL_DESC)}
      </p>
    </>
  );
}

// ── compact bar ──────────────────────────────────────────────────────────────

function CompactBar({
  tools,
  more,
  current,
  active,
  pathname,
  hidden,
  className,
}: {
  tools: readonly Tool[];
  more: readonly Tool[];
  current?: Tool;
  active: number;
  pathname: string;
  hidden?: boolean;
  className?: string;
}) {
  const isBeta = useIsBeta();
  return (
    <div
      inert={hidden}
      aria-hidden={hidden || undefined}
      className={cn("z-40 border-b border-border bg-background/90 backdrop-blur-[10px]", className)}
    >
      <div className="mx-auto flex h-12 w-full max-w-[1120px] items-center gap-5 px-4 text-sm sm:px-6">
        <Link href="/" className="hidden shrink-0 sm:block">
          <Logo className="h-[18px] w-auto" />
        </Link>
        <nav aria-label="Tools" className="flex h-full min-w-0 items-center gap-3.5 overflow-x-auto [scrollbar-width:none] sm:gap-[18px]">
          {tools.map((t, i) => (
            <Link
              key={t.href}
              href={t.href}
              aria-current={i === active ? "page" : undefined}
              className={cn(
                "inline-flex h-12 items-center whitespace-nowrap font-semibold transition-colors hover:text-foreground",
                i === active ? "text-foreground shadow-[inset_0_-2px_0_var(--brand)]" : "text-muted-foreground"
              )}
            >
              {t.label}
              {isBeta(t.href) && <BetaBadge className="ml-1" />}
            </Link>
          ))}
        </nav>
        <MoreMenu tools={more} current={current} variant="compact" highlighted={!!current} />
        <div className="ml-auto flex items-center gap-1.5 text-[13px] font-medium">
          <OpenSaved variant="compact" />
          <Link
            href={HELP.href}
            aria-current={pathname.startsWith(HELP.href) ? "page" : undefined}
            className={cn(
              "hidden px-2 transition-colors hover:text-foreground sm:inline",
              pathname.startsWith(HELP.href) ? "text-foreground" : "text-muted-foreground"
            )}
          >
            {HELP.label}
          </Link>
          <ThemeToggle size="sm" className="ml-1" />
        </div>
      </div>
    </div>
  );
}

// ── more ─────────────────────────────────────────────────────────────────────

/** "More ▾": the less-used tools, each with a line on what it does. */
function MoreMenu({
  tools,
  current,
  variant,
  buttonRef,
  highlighted,
  onHover,
}: {
  tools: readonly Tool[];
  current?: Tool;
  variant: "headline" | "compact";
  buttonRef?: (el: HTMLElement | null) => void;
  highlighted?: boolean;
  onHover?: (on: boolean) => void;
}) {
  const root = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const isBeta = useIsBeta();

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  if (tools.length === 0) return null;
  return (
    <div
      ref={(el) => {
        root.current = el;
        buttonRef?.(el); // measured against the nav row for the sliding underline
      }}
      className="relative"
    >
      <button
        type="button"
        aria-expanded={open}
        aria-haspopup="menu"
        aria-current={current ? "page" : undefined}
        aria-label={current ? `${current.label}, more tools` : undefined}
        onClick={() => setOpen((o) => !o)}
        onMouseEnter={() => onHover?.(true)}
        onFocus={() => onHover?.(true)}
        onBlur={() => onHover?.(false)}
        className={cn(
          "flex items-center gap-1 whitespace-nowrap font-semibold outline-none transition-colors duration-[250ms] hover:text-foreground focus-visible:text-foreground",
          variant === "headline"
            ? "pb-3.5 text-[22px] leading-none tracking-[-0.035em] sm:text-[36px] md:text-[44px]"
            : "h-12 shrink-0 text-sm",
          open || highlighted ? "text-foreground" : variant === "headline" ? "text-headline-idle" : "text-muted-foreground",
          variant === "compact" && current && "shadow-[inset_0_-2px_0_var(--brand)]"
        )}
      >
        {current ? current.label : "More"}
        {current && isBeta(current.href) && <BetaBadge className={variant === "headline" ? HEADLINE_BADGE : "ml-1"} />}
        <ChevronDownIcon className={cn("transition-transform", variant === "headline" ? "size-[0.6em]" : "size-4", open && "rotate-180")} />
      </button>
      {open && (
        <div
          role="menu"
          aria-label="More tools"
          className="absolute right-0 top-full z-50 mt-1 flex w-[300px] max-w-[calc(100vw-32px)] flex-col gap-0.5 rounded-xl border border-border bg-card p-1.5 text-sm font-normal tracking-normal shadow-[0_8px_24px_rgb(0_0_0/0.1)] animate-in fade-in-0 slide-in-from-top-1 sm:left-0 sm:right-auto"
        >
          {tools.map((t) => (
            <Link
              key={t.href}
              role="menuitem"
              href={t.href}
              aria-current={t === current ? "page" : undefined}
              onClick={() => setOpen(false)}
              className={cn("flex flex-col gap-0.5 rounded-lg px-3 py-2 transition-colors hover:bg-muted", t === current && "bg-muted")}
            >
              <span className="flex items-center gap-1.5 font-semibold text-foreground">
                {t.long ?? t.label}
                {isBeta(t.href) && <BetaBadge />}
              </span>
              <span className="text-xs leading-4 text-muted-foreground">{t.desc}</span>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}

// ── open saved ───────────────────────────────────────────────────────────────

/** "Open saved" pill with a small popover that takes a share code (6 digits) or an edit code (K7MQ-4QXZ). */
function OpenSaved({ variant }: { variant: "pill" | "compact" }) {
  const router = useRouter();
  const root = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const complete = codeKind(code) !== null;
  function submit() {
    if (!complete) return;
    setError(null);
    startTransition(async () => {
      const res = await findConfigByCode(code);
      if (!res.ok) {
        setError(res.error);
        return;
      }
      setOpen(false);
      setCode("");
      handOffCode(res.token, code);
      router.push(`/c/${res.token}`);
    });
  }

  return (
    <div ref={root} className="relative">
      <button
        type="button"
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={() => setOpen((o) => !o)}
        className={cn(
          "inline-flex items-center whitespace-nowrap rounded-full border border-border bg-card text-foreground transition-colors hover:border-primary",
          variant === "pill" ? "h-8 gap-2 pl-3 pr-1.5" : "h-[30px] px-3",
          open && "border-primary"
        )}
      >
        Open saved
        {variant === "pill" && (
          <span className="hidden rounded-full bg-muted px-2 py-0.5 font-mono text-[11px] tracking-[.15em] text-muted-foreground sm:inline">
            ••••••
          </span>
        )}
      </button>
      {open && (
        <form
          role="dialog"
          aria-label="Open a saved sizing"
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
          className="absolute right-0 top-full z-50 mt-2 flex w-[260px] flex-col gap-2.5 rounded-xl border border-border bg-card p-3 text-sm font-normal shadow-[0_8px_24px_rgb(0_0_0/0.08)] animate-in fade-in-0 slide-in-from-top-1"
        >
          <span className="font-semibold">Open a saved sizing</span>
          <div className="flex gap-2">
            <input
              autoFocus
              autoCapitalize="characters"
              autoComplete="off"
              spellCheck={false}
              maxLength={9}
              placeholder="••••••"
              value={formatCode(code)}
              onChange={(e) => {
                setCode(cleanCode(e.target.value));
                setError(null);
              }}
              aria-label="Share code or edit code"
              className="h-9 min-w-0 flex-1 rounded-lg border border-border bg-background px-2 text-center font-mono text-[15px] tracking-[0.2em] outline-none focus:border-brand focus:ring-[3px] focus:ring-brand/30"
            />
            <button
              type="submit"
              disabled={!complete || pending}
              className="h-9 rounded-lg bg-primary px-3.5 text-[13px] font-medium text-primary-foreground transition-colors hover:bg-primary/85 disabled:opacity-50"
            >
              {pending ? "…" : "Open"}
            </button>
          </div>
          <span className={cn("text-xs", error ? "text-destructive" : "text-muted-foreground")}>
            {error ?? "Share code to view, edit code to make changes."}
          </span>
        </form>
      )}
    </div>
  );
}

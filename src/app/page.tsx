"use client";

import { useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRightIcon, ArrowUpRightIcon, DatabaseIcon, GaugeIcon, InfoIcon, NetworkIcon, ServerIcon, SparklesIcon, TrendingUpIcon } from "lucide-react";
import { findConfigByCode } from "@/app/actions";
import { cleanCode, codeKind, codeRemaining, formatCode } from "@/lib/code-format";
import { handOffCode } from "@/lib/open-saved";
import { LicenseBadge, ThroughputBadge } from "@/components/sizer-ui";
import { estimateForLayout } from "@/lib/performance";
import { calculate, EC_PRESETS, formatBytes, POLICY_MIN_NODES } from "@/lib/calculator";
import { cn } from "@/lib/utils";
import { BetaBadge } from "@/components/beta-badge";
import { useFeatures, useIsBeta, usePerfMode } from "@/components/feature-flags";
import { isPathEnabled } from "@/lib/feature-list";

const GOALS = [
  {
    href: "/new?start=target",
    path: "/new",
    icon: DatabaseIcon,
    title: "Plan a new cluster",
    text: "Say how much data you need to store. We recommend the servers and explain why.",
  },
  {
    href: "/expansion",
    path: "/expansion",
    icon: TrendingUpIcon,
    title: "Grow a cluster",
    text: "Add servers to what you run today and see exactly what you gain.",
  },
  {
    href: "/throughput",
    path: "/throughput",
    icon: GaugeIcon,
    title: "Hit a speed target",
    text: "Start from how fast data must be written or read, for backups, restores or AI.",
  },
  {
    href: "/new",
    path: "/new",
    icon: ServerIcon,
    title: "Start from hardware",
    text: "Already picked the servers? See the usable space they give you, live.",
  },
];

const ASK_EXAMPLES: [string, string][] = [
  ["1 PB across 2 sites", "1 PB across 2 sites"],
  ["500 TB on all-flash", "500 TB on all-flash"],
  ["20 GB/s read, 10 GB/s write", "20 GB/s read and 10 GB/s write"],
  ["Add 3 nodes to a 6-node cluster", "We have 6 nodes with 12x16TB on EC 4+2, add 3 nodes with 20TB drives"],
];

const MORE_TOOLS = [
  { href: "/hardwarespec", label: "Hardware guide" },
  { href: "/deletion", label: "Deletion rate" },
  { href: "/kvcache", label: "KV-cache explorer" },
  { href: "/mcp", label: "Use from your AI assistant" },
];

const STEPS = [
  ["Say what you need", "Space, speed or growth, in everyday terms. Examples and helpers fill in what you don't know yet."],
  ["Get a recommendation", "We try every server, drive and protection option, recommend one and explain it in plain words."],
  ["Share or present it", "Get a link and a 6-digit code to share, or show it full screen in a meeting."],
];

export default function LandingPage() {
  const flags = useFeatures();
  return (
    <main className="mx-auto flex w-full max-w-[1200px] flex-1 flex-col gap-10 px-4 pb-[72px] pt-6 text-sm sm:px-6 sm:pt-8">
      <Hero />

      <section className="grid grid-cols-1 items-stretch gap-4 lg:grid-cols-[minmax(0,1fr)_400px]">
        <HowItWorks />
        <OpenSavedCard />
      </section>

      <QuickEstimate />

      {/* Help and MCP */}
      <section className={cn("grid gap-3", flags.mcp && "md:grid-cols-2")}>
        <InfoCard
          href="/help"
          icon={<InfoIcon className="size-[18px] text-muted-foreground" />}
          title="How the sizer calculates"
          text="Replication vs erasure coding, TB vs TiB, the 90% stop-write threshold, and the node-count rules behind every warning."
        />
        {flags.mcp && (
        <InfoCard
          href="/mcp"
          icon={<NetworkIcon className="size-[18px] text-muted-foreground" />}
          title="Size from your AI assistant (MCP)"
          text="Connect Claude or another MCP client and ask for capacity in plain language. Same engine, same numbers."
        />
        )}
      </section>
    </main>
  );
}

// ── hero: headline, ask box, and the four ways in ────────────────────────────

function Hero() {
  const router = useRouter();
  const flags = useFeatures();
  const [ask, setAsk] = useState("");
  const isBeta = useIsBeta();
  const canAsk = isPathEnabled(flags, "/smart");
  const goals = GOALS.filter((g) => isPathEnabled(flags, g.path));
  const more = MORE_TOOLS.filter((t) => isPathEnabled(flags, t.href));
  const go = (q: string) => q.trim() && router.push(`/smart?q=${encodeURIComponent(q.trim())}`);

  return (
    <section className="relative isolate overflow-hidden rounded-[28px] bg-hero px-5 pb-6 pt-10 text-white sm:px-10 sm:pb-10 sm:pt-14">
      {/* light: two soft glows over a faint grid that fades out from the top */}
      <div aria-hidden className="pointer-events-none absolute -right-32 -top-40 -z-10 size-[560px] rounded-full bg-brand/[0.22] blur-[90px]" />
      <div aria-hidden className="pointer-events-none absolute -bottom-48 -left-40 -z-10 size-[520px] rounded-full bg-[oklch(0.6_0.14_240)]/[0.25] blur-[100px]" />
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 -z-10 bg-[linear-gradient(to_right,rgb(255_255_255/0.06)_1px,transparent_1px),linear-gradient(to_bottom,rgb(255_255_255/0.06)_1px,transparent_1px)] bg-[size:48px_48px] [mask-image:radial-gradient(ellipse_80%_70%_at_50%_0%,black,transparent)]"
      />

      <div className="flex flex-col items-start gap-6 animate-in fade-in slide-in-from-bottom-2 duration-500">
        <span className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/[0.06] px-3 py-1 text-xs font-medium text-white/80 backdrop-blur">
          <span className="relative flex size-2">
            <span className="absolute inline-flex size-full animate-ping rounded-full bg-brand/70 motion-reduce:hidden" />
            <span className="relative inline-flex size-2 rounded-full bg-brand" />
          </span>
          Cloudian Sizing Tools · for HyperStore
        </span>

        <h1 className="max-w-[900px] text-[42px] font-semibold leading-[1.02] tracking-[-0.045em] text-balance sm:text-[64px] lg:text-[76px]">
          Size your storage.{" "}
          <span className="bg-gradient-to-r from-brand via-[oklch(0.9_0.15_140)] to-[oklch(0.85_0.12_190)] bg-clip-text text-transparent">
            Skip the jargon.
          </span>
        </h1>
        <p className="max-w-[580px] text-base leading-relaxed text-pretty text-white/70 sm:text-lg">
          Tell us what you need in everyday terms. We work out the servers, drives and protection, recommend one, and
          explain it in plain words.
        </p>

        {canAsk && (
          <div className="flex w-full max-w-[760px] flex-col gap-3">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                go(ask);
              }}
              className="flex items-center gap-2 rounded-2xl border border-white/15 bg-white/[0.08] p-2 pl-4 shadow-[0_10px_40px_-10px_rgb(0_0_0/0.5)] backdrop-blur-md transition-[border-color,box-shadow] focus-within:border-brand/70 focus-within:ring-4 focus-within:ring-brand/20"
            >
              <SparklesIcon className="size-5 shrink-0 text-brand" aria-hidden />
              {isBeta("/smart") && <BetaBadge tone="dark" />}
              <input
                value={ask}
                onChange={(e) => setAsk(e.target.value)}
                aria-label="Describe what you need"
                placeholder="e.g. 2 PB across 2 sites"
                className="h-11 min-w-0 flex-1 bg-transparent text-base text-white outline-none placeholder:text-white/40 sm:text-lg"
              />
              <button
                type="submit"
                disabled={!ask.trim()}
                className="inline-flex h-11 shrink-0 items-center gap-2 rounded-xl bg-brand px-4 text-[15px] font-semibold text-brand-foreground transition-[background-color,opacity] hover:bg-brand/85 disabled:opacity-60"
              >
                <span className="hidden sm:inline">Size it</span>
                <ArrowRightIcon className="size-4" />
              </button>
            </form>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="text-white/50">Try</span>
              {ASK_EXAMPLES.map(([label, q]) => (
                <button
                  key={label}
                  type="button"
                  onClick={() => go(q)}
                  className="h-7 whitespace-nowrap rounded-full border border-white/15 bg-white/[0.04] px-3 font-medium text-white/75 transition-colors hover:border-brand/70 hover:text-white"
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      <div className="mt-10 flex flex-col gap-3 sm:mt-12">
        <div className="text-xs font-semibold uppercase tracking-[0.1em] text-white/50">{canAsk ? "Or pick a starting point" : "Pick a starting point"}</div>
        <nav aria-label="Start" className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {goals.map(({ href, path, icon: Icon, title, text }, i) => (
            <Link
              key={href}
              href={href}
              style={{ animationDelay: `${120 + i * 70}ms` }}
              className="group relative flex items-start gap-3.5 overflow-hidden rounded-2xl border border-white/10 bg-white/[0.05] p-4 sm:flex-col sm:gap-3 sm:p-5 backdrop-blur-sm transition-[transform,border-color,background-color] duration-200 animate-in fade-in slide-in-from-bottom-2 fill-mode-both hover:-translate-y-0.5 hover:border-brand/60 hover:bg-white/[0.08] motion-reduce:hover:translate-y-0"
            >
              <span aria-hidden className="pointer-events-none absolute -right-10 -top-10 size-28 rounded-full bg-brand/0 blur-2xl transition-colors duration-300 group-hover:bg-brand/20" />
              <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-xl bg-brand/15 text-brand ring-1 ring-inset ring-brand/30">
                <Icon className="size-5" />
              </span>
              <span className="flex min-w-0 flex-1 flex-col gap-1">
                <span className="flex items-center gap-2 text-[16px] font-semibold tracking-[-0.01em] sm:text-[17px]">
                  {title}
                  {isBeta(path) && <BetaBadge tone="dark" />}
                </span>
                <span className="text-[13px] leading-[19px] text-pretty text-white/60">{text}</span>
              </span>
              <span className="mt-auto hidden items-center gap-1.5 text-[13px] font-semibold text-brand sm:inline-flex">
                Start
                <ArrowRightIcon className="size-3.5 transition-transform group-hover:translate-x-1" />
              </span>
              <ArrowRightIcon className="mt-2.5 size-4 shrink-0 text-brand sm:hidden" aria-hidden />
            </Link>
          ))}
        </nav>
        {more.length > 0 && (
          <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[13px]">
            <span className="text-white/50">More tools</span>
            {more.map((t) => (
              <Link key={t.href} href={t.href} className="inline-flex items-center gap-1 font-medium text-white/80 transition-colors hover:text-white">
                {t.label}
                {isBeta(t.href) && <BetaBadge tone="dark" />}
                <ArrowUpRightIcon className="size-3.5 text-white/40" />
              </Link>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}

// ── how it works ─────────────────────────────────────────────────────────────

function HowItWorks() {
  return (
    <section className="flex flex-col gap-5 rounded-[22px] border border-border/80 bg-card px-6 py-6 shadow-[0_1px_2px_rgb(0_0_0/0.04)] sm:px-7">
      <h2 className="text-[15px] font-semibold">How it works</h2>
      <ol className="grid grid-cols-1 gap-5 md:grid-cols-3 md:gap-6">
        {STEPS.map(([title, text], i) => (
          <li key={title} className="relative flex flex-col gap-2">
            <span className="bg-gradient-to-br from-foreground to-foreground/30 bg-clip-text text-[40px] font-semibold leading-none tracking-[-0.05em] text-transparent tabular-nums">
              0{i + 1}
            </span>
            <span className="text-[15px] font-semibold">{title}</span>
            <span className="text-[13px] leading-[19px] text-pretty text-muted-foreground">{text}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}

// ── open saved: six digit boxes ──────────────────────────────────────────────

function OpenSavedCard() {
  const router = useRouter();
  const boxes = useRef<(HTMLInputElement | null)[]>([]);
  const editField = useRef<HTMLInputElement | null>(null);
  const [digits, setDigits] = useState<string[]>(["", "", "", "", "", ""]);
  // An edit code (K7MQ-4QXZ) goes in one field instead of the six digit boxes.
  const [editCode, setEditCode] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const code = editCode ?? digits.join("");
  const complete = codeKind(code) !== null;

  function showEditField(value: string) {
    setEditCode(value);
    setError(null);
    requestAnimationFrame(() => editField.current?.focus());
  }

  function setDigit(i: number, raw: string) {
    // A letter means an edit code: move it to the edit-code field.
    if (/[a-z]/i.test(raw)) {
      showEditField(cleanCode(raw));
      return;
    }
    const d = raw.replace(/\D/g, "");
    const next = [...digits];
    setError(null);
    if (d.length > 1) {
      // Pasted (or autofilled) several digits: spread them from this box onwards.
      for (let k = 0; k < d.length && i + k < 6; k++) next[i + k] = d[k];
      setDigits(next);
      boxes.current[Math.min(5, i + d.length)]?.focus();
      return;
    }
    next[i] = d;
    setDigits(next);
    if (d && i < 5) boxes.current[i + 1]?.focus();
  }

  function onKeyDown(i: number, e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Backspace" && !digits[i] && i > 0) {
      e.preventDefault();
      const next = [...digits];
      next[i - 1] = "";
      setDigits(next);
      boxes.current[i - 1]?.focus();
    } else if (e.key === "ArrowLeft" && i > 0) {
      boxes.current[i - 1]?.focus();
    } else if (e.key === "ArrowRight" && i < 5) {
      boxes.current[i + 1]?.focus();
    } else if (e.key === "Enter") {
      open();
    }
  }

  function open() {
    if (!complete || pending) return;
    setError(null);
    startTransition(async () => {
      const res = await findConfigByCode(code);
      if (!res.ok) {
        setError(
          res.error === "No configuration found with that code."
            ? "No sizing found for that code. Check it and try again."
            : res.error
        );
        return;
      }
      handOffCode(res.token, code);
      router.push(`/c/${res.token}`);
    });
  }

  const remaining = codeRemaining(code);
  const unit = editCode !== null ? "character" : "digit";

  return (
    <div
      id="open-saved"
      className="flex h-full scroll-mt-6 flex-col justify-center gap-3.5 rounded-[22px] border border-border/80 bg-card px-6 py-[22px] shadow-[0_1px_2px_rgb(0_0_0/0.04)]"
    >
      <div>
        <h2 className="text-[15px] font-semibold">Open a saved sizing</h2>
        <p className="text-[13px] text-muted-foreground">Enter the share code or edit code you were given.</p>
      </div>
      {editCode === null ? (
        <div className="flex gap-2">
          {digits.map((d, i) => (
            <input
              key={i}
              ref={(el) => {
                boxes.current[i] = el;
              }}
              inputMode="numeric"
              size={1}
              autoComplete={i === 0 ? "one-time-code" : "off"}
              value={d}
              onChange={(e) => setDigit(i, e.target.value)}
              onKeyDown={(e) => onKeyDown(i, e)}
              onFocus={(e) => e.target.select()}
              aria-label={`Code digit ${i + 1}`}
              className={cn(
                "h-14 w-0 min-w-0 flex-1 rounded-xl border-[1.5px] text-center font-mono text-2xl font-medium outline-none transition-colors focus:border-brand focus:ring-[3px] focus:ring-brand/30",
                d ? "border-primary bg-primary/[0.04]" : "border-border bg-card"
              )}
            />
          ))}
        </div>
      ) : (
        <input
          ref={editField}
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          maxLength={9}
          placeholder="K7MQ-4QXZ"
          value={formatCode(editCode)}
          onChange={(e) => {
            const next = cleanCode(e.target.value);
            setError(null);
            // Typed digits from the start: back to the six boxes.
            if (/^\d/.test(next)) {
              setEditCode(null);
              setDigits([...next.padEnd(6, " ")].map((c) => c.trim()).slice(0, 6));
              requestAnimationFrame(() => boxes.current[Math.min(5, next.length)]?.focus());
              return;
            }
            setEditCode(next);
          }}
          onKeyDown={(e) => e.key === "Enter" && open()}
          aria-label="Edit code"
          className={cn(
            "h-14 w-full rounded-xl border-[1.5px] text-center font-mono text-2xl font-medium tracking-[0.2em] outline-none transition-colors placeholder:text-border focus:border-brand focus:ring-[3px] focus:ring-brand/30",
            editCode ? "border-primary bg-primary/[0.04]" : "border-border bg-card"
          )}
        />
      )}
      {error && <p className="text-[13px] text-destructive animate-in fade-in-0 slide-in-from-bottom-1">{error}</p>}
      <button
        type="button"
        onClick={open}
        disabled={!complete || pending}
        className={cn(
          "inline-flex h-11 items-center justify-center gap-2 rounded-[10px] border border-border text-[15px] font-semibold transition-all",
          complete ? "bg-primary text-primary-foreground hover:bg-primary/85" : "bg-card text-muted-foreground opacity-70"
        )}
      >
        {pending ? "Looking up…" : complete ? "Open sizing" : `Enter ${remaining} more ${unit}${remaining === 1 ? "" : "s"}`}
      </button>
      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-muted-foreground">
        <span className="inline-flex items-center gap-[5px]">
          <span className="size-[7px] rounded-full bg-brand" />
          Share code · view
        </span>
        <span className="inline-flex items-center gap-[5px]">
          <span className="size-[7px] rounded-full bg-primary" />
          Edit code · change
        </span>
        <button
          type="button"
          onClick={() => {
            if (editCode === null) showEditField("");
            else {
              setEditCode(null);
              setError(null);
              requestAnimationFrame(() => boxes.current[0]?.focus());
            }
          }}
          className="ml-auto font-medium text-foreground underline-offset-2 hover:underline"
        >
          {editCode === null ? "Have an edit code?" : "Use a share code"}
        </button>
      </div>
    </div>
  );
}

// ── quick estimate ───────────────────────────────────────────────────────────

/** Single site: erasure coding with the most efficient scheme that leaves a spare node, else RF3. */
function quickEstimate(nodes: number, drives: number, size: number) {
  const scheme = [...EC_PRESETS]
    .filter((s) => s.k + s.m <= nodes - 1)
    .sort((a, b) => b.k / (b.k + b.m) - a.k / (a.k + a.m))[0];
  const ec = nodes >= 6 && !!scheme;
  const enough = nodes >= POLICY_MIN_NODES.RF_1DC && drives > 0 && size > 0;
  const result = enough
    ? calculate({
        nodes,
        drivesPerNode: drives,
        driveSize: size,
        driveSizeUnit: "TB",
        policyType: ec ? "EC_1DC" : "RF_1DC",
        rfCopies: 3,
        ecK: scheme?.k,
        ecM: scheme?.m,
      })
    : null;
  const schemeText = nodes < POLICY_MIN_NODES.RF_1DC
    ? "needs at least 3 nodes"
    : ec
      ? `erasure coding ${scheme.label}`
      : "replication RF3 (erasure coding needs 6+ nodes here)";
  const policy = { policyType: ec ? ("EC_1DC" as const) : ("RF_1DC" as const), rfCopies: 3, ecK: scheme?.k, ecM: scheme?.m };
  return { result, schemeText, ec, scheme, policy };
}

function QuickEstimate() {
  const [nodes, setNodes] = useState("9");
  const [drives, setDrives] = useState("12");
  const [size, setSize] = useState("16");
  const n = Math.floor(Number(nodes)) || 0;
  const d = Math.floor(Number(drives)) || 0;
  const s = Number(size) || 0;
  const { result, schemeText, policy } = quickEstimate(n, d, s);
  const perfMode = usePerfMode();
  const perf = result ? estimateForLayout({ nodes: n, drivesPerNode: d, driveSize: s }, policy, perfMode) : null;
  const eff = result?.efficiency ?? 0;
  const raw = n * d * s * 1e12;

  const fields: [string, string, (v: string) => void, string][] = [
    ["Nodes", nodes, setNodes, "w-24"],
    ["Drives / node", drives, setDrives, "w-24"],
    ["Drive size (TB)", size, setSize, "w-[110px]"],
  ];

  return (
    <section className="relative grid grid-cols-1 items-center gap-8 overflow-hidden rounded-[24px] bg-hero px-6 py-7 text-white sm:px-8 md:grid-cols-[minmax(0,1fr)_auto]">
      <div className="pointer-events-none absolute -right-20 -top-20 size-80 rounded-full bg-brand/15 blur-[40px]" />
      <div className="relative flex flex-col gap-[18px]">
        <div>
          <div className="text-xs font-semibold uppercase tracking-[.08em] text-brand">Quick estimate</div>
          <h2 className="mt-1 text-xl font-semibold tracking-[-0.01em]">Rough number in ten seconds</h2>
          <p className="text-[13px] text-white/65">
            Single site, {schemeText}. Open the sizer to tune policy, topology and scheme.
          </p>
        </div>
        <div className="flex flex-wrap items-end gap-3">
          {fields.map(([label, value, set, width], i) => (
            <div key={label} className="contents">
              {i > 0 && <span className="pb-2.5 text-lg text-white/40">×</span>}
              <label className="flex flex-col gap-1.5">
                <span className="text-xs text-white/65">{label}</span>
                <input
                  type="number"
                  min={1}
                  step={i === 2 ? 0.01 : 1}
                  inputMode={i === 2 ? "decimal" : "numeric"}
                  value={value}
                  onChange={(e) => set(e.target.value)}
                  className={cn(
                    "h-11 rounded-[10px] border border-white/15 bg-white/[0.08] px-3.5 text-lg font-semibold tabular-nums text-white outline-none focus:border-brand [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none",
                    width
                  )}
                />
              </label>
            </div>
          ))}
        </div>
      </div>
      <div className="relative flex flex-col gap-1.5 md:min-w-[260px] md:items-end md:text-right">
        <div className="text-xs text-white/65">Net usable, approx.</div>
        <div className="whitespace-nowrap text-[44px] font-semibold leading-[56px] tracking-[-0.035em] tabular-nums sm:text-[52px]">
          {result ? formatBytes(result.netUsableBytes, "TB") : "—"}
        </div>
        {result && (
          <div className="mb-1 flex flex-col gap-1.5 md:items-end">
            <LicenseBadge bytes={result.netUsableBytes} tone="dark" />
            <ThroughputBadge estimate={perf} tone="dark" />
          </div>
        )}
        <div className="flex h-2 w-60 overflow-hidden rounded-full bg-white/[0.12]">
          <div className="bg-brand transition-[width] duration-300" style={{ width: `${eff * 90}%` }} />
          <div className="bg-brand/40 transition-[width] duration-300" style={{ width: `${eff * 10}%` }} />
        </div>
        <div className="text-xs text-white/65">
          of {formatBytes(raw, "TB")} raw · {Math.round(eff * 100)}% efficiency · 90% stop-write
        </div>
        <Link
          href={result ? `/new?nodes=${n}&drives=${d}&size=${s}` : "/new"}
          className="mt-2 inline-flex h-10 w-fit items-center gap-2 whitespace-nowrap rounded-[10px] bg-brand px-4 font-semibold text-brand-foreground transition-colors hover:bg-[oklch(0.86_0.19_124)]"
        >
          Refine in the sizer
          <ArrowRightIcon className="size-4" />
        </Link>
      </div>
    </section>
  );
}

function InfoCard({ href, icon, title, text }: { href: string; icon: React.ReactNode; title: string; text: string }) {
  return (
    <Link
      href={href}
      className="flex items-start gap-3.5 rounded-[14px] border border-border/70 bg-card px-5 py-[18px] transition-colors hover:border-primary"
    >
      <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-[10px] bg-muted">{icon}</span>
      <span>
        <span className="block font-semibold">{title}</span>
        <span className="mt-0.5 block text-[13px] text-pretty text-muted-foreground">{text}</span>
      </span>
    </Link>
  );
}

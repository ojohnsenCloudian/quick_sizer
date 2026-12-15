"use client";

import { useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRightIcon, InfoIcon, NetworkIcon } from "lucide-react";
import { findConfigByCode } from "@/app/actions";
import { cleanCode, codeKind, codeRemaining, formatCode } from "@/lib/code-format";
import { handOffCode } from "@/lib/open-saved";
import { useUnderline } from "@/components/use-underline";
import { LicenseBadge, ThroughputBadge } from "@/components/sizer-ui";
import { estimateForLayout } from "@/lib/performance";
import { calculate, EC_PRESETS, formatBytes, POLICY_MIN_NODES } from "@/lib/calculator";
import { cn } from "@/lib/utils";
import { useFeatures, usePerfMode } from "@/components/feature-flags";
import { isPathEnabled } from "@/lib/feature-list";

const VERBS = [
  {
    label: "Size",
    href: "/new",
    desc: "a new HyperStore cluster. Enter nodes, drives and protection policy; the net usable capacity updates as you go.",
    cta: "Start a new sizing",
  },
  {
    label: "Describe",
    href: "/smart",
    desc: "what I need in plain English, like “1 PB with EC 4+2 in 1 DC”, and let the Smart Sizer work out the cluster.",
    cta: "Open the Smart Sizer",
  },
  {
    label: "Expand",
    href: "/expansion",
    desc: "a cluster I already run: describe what you have, add the nodes you plan to buy, and see exactly what you gain.",
    cta: "Plan an expansion",
  },
  {
    label: "Throughput",
    href: "/throughput",
    desc: "for a performance target: enter the read and write GB/s you need and see which clusters are estimated to meet it, HDD or flash.",
    cta: "Size for throughput",
  },
  {
    label: "Hardware",
    href: "/hardwarespec",
    desc: "for the next build: compare node specs. Reference specs for HDD and all-flash nodes, with a one-click handoff into the sizer.",
    cta: "Open the hardware guide",
  },
  {
    label: "KV cache",
    href: "/kvcache",
    desc: "for GPU inference: see the S3 load a deployment with KV-cache offload puts on HyperStore, in requests and GB/s.",
    cta: "Open the KV-cache explorer",
  },
  {
    label: "MCP",
    href: "/mcp",
    desc: "from my AI assistant. Connect Claude, ChatGPT or Claude Code once and size clusters in plain language.",
    cta: "Connect an assistant",
  },
];

const STEPS = [
  ["Hardware", "Nodes, drives per node and drive size. Pick a typical Cloudian node if you're unsure."],
  ["Protection", "One to four sites; replication or erasure coding. We recommend a scheme for your node count."],
  ["Share", "Get a link plus a 6-digit share code for viewers and a private edit code for yourself."],
];

export default function LandingPage() {
  const flags = useFeatures();
  return (
    <main className="mx-auto flex w-full max-w-[1120px] flex-1 flex-col gap-14 px-4 pb-[72px] pt-10 text-sm sm:px-6 sm:pt-14">
      <section className="grid grid-cols-1 items-end gap-12 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
        <Hero />
        <OpenSavedCard />
      </section>

      {/* How it works */}
      <section className="grid gap-3 md:grid-cols-3">
        {STEPS.map(([title, text], i) => (
          <div key={title} className="flex gap-3.5 rounded-[14px] border border-border/70 bg-card px-[18px] py-4">
            <span
              className={cn(
                "inline-flex size-7 shrink-0 items-center justify-center rounded-full text-xs font-bold",
                i === 0 ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground"
              )}
            >
              {i + 1}
            </span>
            <div>
              <div className="font-semibold">{title}</div>
              <div className="mt-0.5 text-[13px] text-pretty text-muted-foreground">{text}</div>
            </div>
          </div>
        ))}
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

// ── hero: the headline nav is the hero ───────────────────────────────────────

function Hero() {
  const flags = useFeatures();
  const verbs = VERBS.filter((v) => isPathEnabled(flags, v.href));
  const { pos, linkRef } = useUnderline();
  const [hover, setHover] = useState<number | null>(null);
  const idx = hover ?? 0;
  const verb = verbs[idx];
  const underline = pos?.[idx];

  return (
    <div onMouseLeave={() => setHover(null)}>
      <h1 className="text-[13px] font-semibold uppercase tracking-[.08em] text-muted-foreground">HyperStore Quick Sizer</h1>
      <div className="mt-3.5 text-[28px] font-semibold leading-[1.1] tracking-[-0.03em] text-muted-foreground sm:text-[40px]">
        I want to
      </div>
      <div className="relative mt-1">
        <nav aria-label="Tools" className="relative flex flex-wrap items-baseline gap-x-6 sm:gap-x-9">
          {verbs.map((v, i) => (
            <Link
              key={v.href}
              href={v.href}
              ref={linkRef(i)}
              onMouseEnter={() => setHover(i)}
              onFocus={() => setHover(i)}
              onBlur={() => setHover(null)}
              className={cn(
                "block whitespace-nowrap pb-4 text-[44px] font-semibold leading-none tracking-[-0.04em] outline-none transition-colors duration-[250ms] sm:text-[60px] xl:text-[72px]",
                idx === i ? "text-foreground" : "text-headline-idle"
              )}
            >
              {v.label}
            </Link>
          ))}
          {underline && (
            <span
              aria-hidden
              className="absolute z-10 h-[5px] rounded-[3px] bg-brand transition-[left,width,top] duration-[350ms] ease-[cubic-bezier(.2,.8,.2,1)] motion-reduce:transition-none"
              style={{ left: underline.left, width: underline.width, top: underline.top + underline.height - 5 }}
            />
          )}
        </nav>
        <div className="absolute inset-x-0 bottom-0 h-px bg-border" />
      </div>
      <div className="mt-[18px] flex min-h-11 flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
        <p className="max-w-[460px] text-base text-pretty text-muted-foreground">{verb.desc}</p>
        <Link
          href={verb.href}
          className="inline-flex h-11 shrink-0 items-center gap-2 whitespace-nowrap rounded-[10px] bg-primary px-[18px] text-[15px] font-semibold text-primary-foreground transition-colors hover:bg-primary/85"
        >
          {verb.cta}
          <ArrowRightIcon className="size-4" />
        </Link>
      </div>
    </div>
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
      className="flex scroll-mt-6 flex-col gap-3.5 rounded-[18px] border border-border/80 bg-card px-6 py-[22px] shadow-[0_1px_2px_rgb(0_0_0/0.04)]"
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
    <section className="relative grid grid-cols-1 items-center gap-8 overflow-hidden rounded-[18px] bg-hero px-6 py-7 text-white sm:px-8 md:grid-cols-[minmax(0,1fr)_auto]">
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

"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { CheckIcon, InfoIcon, Link2Icon, RotateCcwIcon, TriangleAlertIcon } from "lucide-react";

import { cn } from "@/lib/utils";
import { PresentButton } from "@/components/presentation-view";
import { Term } from "@/components/term";
import { expansionSummary, survivesWords } from "@/lib/plain-summary";
import { useFeatures, usePerfMode } from "@/components/feature-flags";
import { loadConfigByCode } from "@/app/actions";
import { cleanCode, codeKind, formatCode } from "@/lib/code-format";
import { LicenseBadge, NumberField, PlainSummary, ThroughputBadge, WarningBox } from "@/components/sizer-ui";
import { formatGBps, perfBasisNote, PERF_ESTIMATE_LABEL } from "@/lib/performance";
import { trackEvent, useTrackSizing } from "@/lib/track";
import { ExpansionCompareChart } from "@/components/charts/ExpansionCompareChart";
import { ExpansionSourceDonut } from "@/components/charts/ExpansionSourceDonut";
import {
  availableEcSchemes,
  availablePolicies,
  evenNodeOptions,
  formatBytes,
  formatLicenseTiB,
  isEcPolicy,
  DC_POLICIES,
  distributedPresets,
  isDistributedEc,
  EC_PRESETS,
  POLICY_DC_COUNT,
  POLICY_LABELS_SHORT,
  POLICY_MIN_NODES,
  type DriveSizeUnit,
  type PolicyType,
} from "@/lib/calculator";
import {
  computeExpansion,
  expansionPerformance,
  currentClusterIssue,
  evenAddOptions,
  planToSearch,
  policyName,
  EMPTY_PLAN,
  type Dc,
  type ExpansionPlan,
} from "@/lib/expansion";

const UNITS = ["TB", "TiB"] as const;
const DCS = [1, 2, 3, 4] as const;
const ADD_PRESETS = [
  { label: "HDD 1U · 12 × 24 TB", drives: 12, size: 24 },
  { label: "HDD 2U · 24 × 24 TB", drives: 24, size: 24 },
  { label: "HDD 4U · 45 × 24 TB", drives: 45, size: 24 },
];

const POLICY_DESCRIPTIONS: Record<PolicyType, string> = {
  RF_1DC: "Full copies within a single data center",
  RF_2DC: "Full copies split across two data centers",
  EC_1DC: "Data + parity fragments within a single data center",
  EC_REPLICATED_2DC: "Full EC stripe duplicated in each of two data centers",
  EC_DISTRIBUTED_3DC: "EC fragments spread across three data centers",
  EC_DISTRIBUTED_4DC: "EC fragments spread across four data centers",
};

const SELECTED = "border-primary bg-primary/[0.06]";
const UNSELECTED = "border-border bg-card hover:border-primary/40";
const PILL = "inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-full border-[1.5px] px-3 transition-colors";
const HERO_FIELD =
  "h-12 w-[76px] rounded-[11px] border-white/[0.18] bg-white/[0.08] px-2 text-center text-[24px] font-semibold tracking-[-0.02em] text-white shadow-none placeholder:text-white/30 focus:border-brand focus:ring-brand/30 sm:w-[88px]";
const HERO_CHIP = "inline-flex h-10 items-center whitespace-nowrap rounded-[10px] border px-3 text-base";

const efficiency = (s: { k: number; m: number }) => s.k / (s.k + s.m);

function Radio({ selected }: { selected: boolean }) {
  return (
    <span
      className={cn(
        "flex size-[18px] shrink-0 items-center justify-center rounded-full border-[1.5px] bg-card",
        selected ? "border-primary" : "border-control"
      )}
    >
      <span className={cn("size-2 rounded-full", selected && "bg-primary")} />
    </span>
  );
}

function Panel({
  id,
  title,
  summary,
  done,
  children,
}: {
  id?: string;
  title: string;
  summary: string;
  done?: boolean;
  children: React.ReactNode;
}) {
  return (
    <section
      id={id}
      className="flex scroll-mt-24 flex-col gap-[18px] rounded-2xl border border-border/80 bg-card px-5 pb-5 pt-4 shadow-[0_1px_2px_rgb(0_0_0/0.04)]"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="text-[15px] font-semibold">{title}</div>
          <div className="text-[13px] text-muted-foreground">{summary}</div>
        </div>
        {done && (
          <span className="mt-0.5 inline-flex size-[22px] shrink-0 items-center justify-center rounded-full bg-brand text-brand-foreground">
            <CheckIcon className="size-3.5" strokeWidth={3} />
          </span>
        )}
      </div>
      {children}
    </section>
  );
}

function SubLabel({ children }: { children: React.ReactNode }) {
  return <div className="text-[13px] font-medium">{children}</div>;
}

function SmallNumber({ value, onChange, min, className, label }: { value: number; onChange: (n: number) => void; min: number; className?: string; label?: string }) {
  return (
    <input
      type="number"
      min={min}
      aria-label={label}
      value={value || ""}
      onChange={(e) => onChange(Number(e.target.value) || 0)}
      className={cn(
        "rounded-md border border-border bg-card text-center text-[13px] font-semibold tabular-nums outline-none focus:border-brand focus:ring-2 focus:ring-brand/30 [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none",
        className
      )}
    />
  );
}

function FixButtons({ options, label, onPick }: { options: number[]; label: (n: number) => string; onPick: (n: number) => void }) {
  return (
    <span className="flex flex-wrap gap-1.5">
      {options.map((n) => (
        <button
          key={n}
          type="button"
          onClick={() => onPick(n)}
          className="h-7 whitespace-nowrap rounded-full border border-amber-500/50 bg-card px-3 text-xs font-medium text-foreground transition-colors hover:border-primary"
        >
          {label(n)}
        </button>
      ))}
    </span>
  );
}

function HeroUnitToggle({ value, onChange, size }: { value: DriveSizeUnit; onChange: (u: DriveSizeUnit) => void; size: "field" | "small" }) {
  return (
    <div className={cn("flex items-center gap-0.5", size === "field" ? "h-full border-l border-white/15 p-1" : "rounded-lg bg-white/10 p-0.5")}>
      {UNITS.map((u) => (
        <button
          key={u}
          type="button"
          aria-pressed={value === u}
          onClick={() => onChange(u)}
          className={cn(
            "font-bold tracking-normal transition-colors",
            size === "field" ? "h-9 rounded-lg px-2.5 text-[13px]" : "h-[22px] rounded-md px-2 text-[11px]",
            value === u ? "bg-brand text-brand-foreground" : "text-white/75 hover:text-white"
          )}
        >
          {u}
        </button>
      ))}
    </div>
  );
}

export function ExpansionForm({ initial }: { initial?: ExpansionPlan }) {
  const features = useFeatures();
  const [plan, setPlan] = useState<ExpansionPlan>(initial ?? EMPTY_PLAN);
  const [displayUnit, setDisplayUnit] = useState<DriveSizeUnit>(plan.unit);
  const [loadOpen, setLoadOpen] = useState(false);
  const [code, setCode] = useState("");
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isLoading, startLoad] = useTransition();
  const [shared, setShared] = useState(false);

  const x = computeExpansion(plan);
  const perfMode = usePerfMode();
  const perf = expansionPerformance(plan, x, perfMode);
  useTrackSizing("expansion", x.after ? planToSearch(plan) : null, { policy: plan.policy, nodes: plan.cNodes, added: plan.aNodes });
  const fmt = (b: number) => formatBytes(b, displayUnit);
  const set = (patch: Partial<ExpansionPlan>) => {
    setPlan((p) => ({ ...p, ...patch }));
    setShared(false);
  };

  // ── handlers ──────────────────────────────────────────────────────────────
  function firstScheme(policy: PolicyType, nodes: number) {
    const f = availableEcSchemes(policy, nodes)[0] ?? distributedPresets(policy)[0];
    return { ecK: f ? f.k : 4, ecM: f ? f.m : 2 };
  }

  function selectPolicy(policy: PolicyType) {
    set({ policy, ...firstScheme(policy, plan.cNodes), changeScheme: false, nEcK: null, nEcM: null });
  }

  function selectDc(dc: Dc) {
    if (dc === plan.dc) return;
    const av = availablePolicies(dc, plan.cNodes);
    const policy = av.find(isEcPolicy) ?? av[0] ?? DC_POLICIES[dc].find(isEcPolicy) ?? DC_POLICIES[dc][0];
    set({ dc, policy, ...firstScheme(policy, plan.cNodes), changeScheme: false, nEcK: null, nEcM: null });
  }

  function setUnit(unit: DriveSizeUnit) {
    set({ unit });
    setDisplayUnit(unit);
  }

  function toggleSchemeChange() {
    const on = !plan.changeScheme;
    set({
      changeScheme: on,
      nEcK: on && x.suggested ? x.suggested.k : plan.nEcK,
      nEcM: on && x.suggested ? x.suggested.m : plan.nEcM,
    });
  }

  function reset() {
    setPlan(EMPTY_PLAN);
    setDisplayUnit(EMPTY_PLAN.unit);
    setShared(false);
    window.history.replaceState(null, "", "/expansion");
  }

  function loadSaved() {
    setLoadError(null);
    startLoad(async () => {
      const res = await loadConfigByCode(code);
      if (!res.ok) {
        setLoadError(res.error);
        return;
      }
      const i = res.input;
      set({
        cNodes: i.nodes,
        cDrives: i.drivesPerNode,
        cSize: i.driveSize,
        unit: i.driveSizeUnit,
        dc: POLICY_DC_COUNT[i.policyType] as Dc,
        policy: i.policyType,
        ecK: i.ecK ?? 4,
        ecM: i.ecM ?? 2,
        rfCopies: i.rfCopies ?? 3,
        rfDc1: i.rfCopiesDc1 ?? 2,
        rfDc2: i.rfCopiesDc2 ?? 1,
        changeScheme: false,
        nEcK: null,
        nEcM: null,
      });
      setDisplayUnit(i.driveSizeUnit);
      setLoadOpen(false);
      setCode("");
      toast.success("Saved sizing loaded as the current cluster");
    });
  }

  async function sharePlan() {
    const search = planToSearch(plan);
    window.history.replaceState(null, "", `/expansion?${search}`);
    trackEvent("share", search, { kind: "expansion" });
    const url = `${window.location.origin}/expansion?${search}`;
    try {
      await navigator.clipboard.writeText(url);
      toast.success("Link to this expansion plan copied");
    } catch {
      toast.message("Plan saved in the address bar; copy the link from there");
    }
    setShared(true);
  }

  // ── derived view values ───────────────────────────────────────────────────
  const { isEc, before, after } = x;
  const curSchemes = !isEc
    ? []
    : plan.cNodes === 0
      ? isDistributedEc(plan.policy)
        ? distributedPresets(plan.policy)
        : EC_PRESETS
      : availableEcSchemes(plan.policy, plan.cNodes);
  const presetScheme = curSchemes.some((s) => s.k === plan.ecK && s.m === plan.ecM);
  const curIssue = currentClusterIssue(plan);
  const currentFixes = plan.cNodes > 0 && !x.currentSplitOk ? evenNodeOptions(plan.cNodes, plan.dc) : [];
  const addFixes = evenAddOptions(plan);
  const hwDone = plan.cNodes > 0 && plan.cDrives > 0 && plan.cSize > 0;
  const policyMeta = (p: PolicyType) => {
    const min = POLICY_MIN_NODES[p];
    if (plan.cNodes > 0 && plan.cNodes < min) return `needs ≥ ${min} nodes`;
    return isEcPolicy(p) ? "erasure coding" : "replication";
  };
  const perDc = (n: number) => (plan.dc > 1 && n > 0 && n % plan.dc === 0 ? ` · ${n / plan.dc} per DC` : "");
  const dcInline: Record<Dc, [string, string]> = {
    1: ["Single site", "all nodes in one DC"],
    2: ["Two sites", plan.cNodes > 0 ? `${plan.cNodes} nodes${perDc(plan.cNodes)}` : "mirrored or split copies"],
    3: ["Three sites", plan.cNodes > 0 ? `${plan.cNodes} nodes${perDc(plan.cNodes)}` : "survives a full DC loss"],
    4: ["Four sites", plan.cNodes > 0 ? `${plan.cNodes} nodes${perDc(plan.cNodes)}` : "lowest overhead per site"],
  };

  const schemeChangeLabel = `Scheme change to ${x.nK}+${x.nM}`;
  const notes = [...x.notes];
  if (after && x.useNew && x.schemeGain > 1) {
    notes.push({
      tone: "info",
      text: `Moving the whole cluster to ${x.nK}+${x.nM} adds ${fmt(x.schemeGain)} on top of the new hardware. Existing objects need re-protection (storage-policy migration) to realise this.`,
    });
  }
  if (after && x.useNew && x.schemeGain < -1) {
    notes.push({
      tone: "warn",
      text: `${x.nK}+${x.nM} is less efficient than the current ${plan.ecK}+${plan.ecM} and costs ${fmt(-x.schemeGain)} of writable capacity.`,
    });
  }

  const emptyHint = !x.curOk
    ? curIssue ?? "Fill in the cluster you run today; the result appears here as you type."
    : x.addOk && !x.totalSplitOk
      ? `Add nodes in multiples of ${plan.dc} so every data center keeps the same number of nodes.`
      : "Now add the nodes you plan to buy. The gain appears here as you type.";

  // Bar in the hero: today's writable share of the result, then what the expansion adds.
  const heroNet = after ? after.net : before?.netUsableBytes ?? 0;
  const todayPct = after && before && after.net > 0 ? Math.min(100, (before.netUsableBytes / after.net) * 100) : 100;
  const gainPct = after && before && after.net > 0 ? Math.max(0, 100 - todayPct) : 0;
  const gainRel = before && before.netUsableBytes > 0 ? Math.round((x.gain / before.netUsableBytes) * 100) : 0;

  // ── hero: both clusters as a sentence, live result on the right ───────────
  const hero = (
    <section className="relative grid items-center gap-6 overflow-hidden rounded-[18px] bg-hero px-5 py-[22px] text-white sm:px-[30px] lg:grid-cols-[minmax(0,1fr)_auto] lg:gap-8">
      <div aria-hidden className="pointer-events-none absolute -right-[60px] -top-[90px] size-80 rounded-full bg-brand/[0.14] blur-[40px]" />
      <div className="relative flex min-w-0 flex-col gap-4">
        <div className="flex flex-col gap-2.5">
          <div className="text-[13px] text-white/65">Today I run</div>
          <div className="flex flex-wrap items-center gap-2.5 text-xl font-semibold tracking-[-0.02em]">
            <NumberField min={1} placeholder="9" value={plan.cNodes} onChange={(n) => set({ cNodes: n })} className={HERO_FIELD} />
            <span>nodes</span>
            <span className="text-white/40">×</span>
            <NumberField min={1} placeholder="12" value={plan.cDrives} onChange={(n) => set({ cDrives: n })} className={HERO_FIELD} />
            <span>drives</span>
            <span className="text-white/40">×</span>
            <div className="flex h-12 items-center overflow-hidden rounded-[11px] border border-white/[0.18] bg-white/[0.08] transition-[border-color,box-shadow] focus-within:border-brand focus-within:ring-[3px] focus-within:ring-brand/30">
              <input
                type="number"
                min={0}
                step="0.01"
                placeholder="16"
                aria-label="Current drive size"
                value={plan.cSize || ""}
                onChange={(e) => set({ cSize: Number(e.target.value) || 0 })}
                className={cn(HERO_FIELD, "h-full rounded-none border-0 bg-transparent outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none")}
              />
              <HeroUnitToggle value={plan.unit} onChange={setUnit} size="field" />
            </div>
            <span className="text-white/40">on</span>
            <a
              href="#current-protection"
              className={cn(
                HERO_CHIP,
                "transition-colors",
                x.curOk ? "border-brand/50 bg-brand/[0.18] text-white hover:border-brand" : "border-white/15 bg-white/5 text-white/50 hover:text-white/80"
              )}
            >
              {x.curOk ? policyName(plan) : "a protection policy"}
            </a>
            <span className="text-white/40">across</span>
            <span className={cn(HERO_CHIP, "border-white/[0.18] bg-white/[0.08]")}>{plan.dc === 1 ? "1 site" : `${plan.dc} sites`}</span>
          </div>
        </div>

        <div className={cn("flex flex-col gap-2.5 transition-opacity", !x.curOk && "opacity-60")}>
          <div className="text-[13px] text-white/65">and I&apos;m adding</div>
          <div className="flex flex-wrap items-center gap-2.5 text-xl font-semibold tracking-[-0.02em]">
            <span className="inline-flex size-8 items-center justify-center rounded-full bg-brand text-lg font-bold text-brand-foreground">+</span>
            <NumberField
              min={1}
              placeholder={String(plan.dc === 1 ? 3 : plan.dc)}
              value={plan.aNodes}
              onChange={(n) => set({ aNodes: n })}
              className={HERO_FIELD}
            />
            <span>nodes</span>
            <span className="text-white/40">×</span>
            <NumberField min={1} placeholder={String(plan.cDrives || 12)} value={plan.aDrives} onChange={(n) => set({ aDrives: n })} className={HERO_FIELD} />
            <span>drives</span>
            <span className="text-white/40">×</span>
            <div className="flex h-12 items-center overflow-hidden rounded-[11px] border border-white/[0.18] bg-white/[0.08] transition-[border-color,box-shadow] focus-within:border-brand focus-within:ring-[3px] focus-within:ring-brand/30">
              <input
                type="number"
                min={0}
                step="0.01"
                placeholder={String(plan.cSize || 16)}
                aria-label={`New drive size (${plan.unit})`}
                value={plan.aSize || ""}
                onChange={(e) => set({ aSize: Number(e.target.value) || 0 })}
                className={cn(HERO_FIELD, "h-full rounded-none border-0 bg-transparent outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none")}
              />
              <span className="pr-3.5 text-[13px] font-bold tracking-normal text-white/60">{plan.unit}</span>
            </div>
            {x.useNew && (
              <span className="inline-flex items-center gap-2.5">
                <span className="text-white/40">then move to</span>
                <span className={cn(HERO_CHIP, "border-brand/50 bg-brand/[0.18] font-mono")}>
                  {x.nK}+{x.nM}
                </span>
              </span>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs text-white/55">
            <span className="whitespace-nowrap">Quick fill</span>
            <button
              type="button"
              onClick={() => set({ aDrives: plan.cDrives, aSize: plan.cSize })}
              disabled={!hwDone}
              className="h-7 whitespace-nowrap rounded-full border border-white/20 px-3 text-xs font-semibold text-white/80 transition-colors hover:border-brand hover:text-white disabled:pointer-events-none disabled:opacity-40"
            >
              Same as today&apos;s nodes
            </button>
            {ADD_PRESETS.map((p) => (
              <button
                key={p.label}
                type="button"
                onClick={() => set({ aDrives: p.drives, aSize: p.size })}
                className="h-7 whitespace-nowrap rounded-full border border-white/20 px-3 text-xs font-semibold text-white/80 transition-colors hover:border-brand hover:text-white"
              >
                {p.label}
              </button>
            ))}
            {features.hardware && (
              <span className="inline-flex items-center gap-2">
                <span className="text-white/30">·</span>
                <Link href="/hardwarespec" className="whitespace-nowrap font-medium text-white/70 underline underline-offset-2 hover:text-white">
                  Hardware guide
                </Link>
              </span>
            )}
          </div>
        </div>
      </div>

      <div className="relative flex min-w-0 flex-col gap-1 lg:min-w-[270px] lg:items-end lg:text-right">
        <div className="flex items-center gap-2.5">
          <span className="text-xs text-white/65">
            <Term k="usable" tone="dark">{after || !before ? "Net usable after expansion" : "Net usable today"}</Term>
          </span>
          <HeroUnitToggle value={displayUnit} onChange={setDisplayUnit} size="small" />
        </div>
        <div
          className={cn(
            "whitespace-nowrap text-[40px] font-semibold leading-[48px] tracking-[-0.035em] tabular-nums sm:text-[44px]",
            heroNet > 0 ? "text-white" : "text-white/30"
          )}
        >
          {heroNet > 0 ? fmt(heroNet) : `— ${displayUnit}`}
        </div>
        {after && before ? (
          <>
            <div
              className={cn(
                "inline-flex h-7 w-fit items-center gap-1.5 whitespace-nowrap rounded-full px-3 text-[13px] font-semibold tabular-nums",
                x.gain >= 0 ? "bg-brand text-brand-foreground" : "bg-amber-400 text-brand-foreground"
              )}
            >
              {x.gain >= 0 ? "+" : "−"}
              {fmt(Math.abs(x.gain))}
              <span className="font-medium opacity-70">
                {gainRel >= 0 ? `${gainRel}% more` : `${-gainRel}% less`}
              </span>
            </div>
            <div className="mt-1.5 flex flex-col gap-1.5 lg:items-end">
              <LicenseBadge bytes={after.net} tone="dark" extra={`${x.gain >= 0 ? "+" : "−"}${formatLicenseTiB(Math.abs(x.gain))}`} />
              <ThroughputBadge
                estimate={perf.after}
                tone="dark"
                extra={
                  perf.after && perf.before
                    ? `+${formatGBps(Math.max(0, perf.after.read - perf.before.read))} read`
                    : undefined
                }
              />
            </div>
            <div className="mt-2 flex h-2 w-60 max-w-full overflow-hidden rounded-full bg-white/[0.12]">
              <div className="bg-white/45 transition-[width] duration-300" style={{ width: `${todayPct}%` }} />
              <div className="bg-brand transition-[width] duration-300" style={{ width: `${gainPct}%` }} />
            </div>
            <div className="text-xs text-white/65">
              {fmt(before.netUsableBytes)} today · {x.totalNodes} nodes · {policyName(plan, x.nK, x.nM)}
            </div>
            <PresentButton what={{ kind: "expansion", plan }} unit={displayUnit} className="mt-3" />
          </>
        ) : before ? (
          <>
            <div className="mb-1 flex flex-col gap-1.5 lg:items-end">
              <LicenseBadge bytes={before.netUsableBytes} tone="dark" />
              <ThroughputBadge estimate={perf.before} tone="dark" />
            </div>
            <div className="text-xs text-white/65">
              of {fmt(before.rawBytes)} raw · {plan.cNodes} nodes · {policyName(plan)}
            </div>
            <div className="max-w-[270px] text-pretty text-xs text-white/55">{emptyHint}</div>
          </>
        ) : (
          <div className="max-w-[270px] text-pretty text-xs text-white/55">{emptyHint}</div>
        )}
      </div>
      {after && before && plan.aNodes > 0 && (
        <PlainSummary
          tone="dark"
          className="relative lg:col-span-2"
          text={expansionSummary({
            todayNodes: plan.cNodes,
            addNodes: plan.aNodes,
            addDrives: plan.aDrives,
            addSize: plan.aSize,
            driveUnit: plan.unit,
            unit: displayUnit,
            beforeNet: before.netUsableBytes,
            afterNet: after.net,
            gain: x.gain,
            newScheme: x.useNew ? `erasure coding ${x.nK}+${x.nM}` : undefined,
            schemeGain: x.useNew ? x.schemeGain : undefined,
            survives: survivesWords({
              nodes: x.totalNodes,
              drivesPerNode: 1,
              driveSize: 1,
              driveSizeUnit: plan.unit,
              policyType: plan.policy,
              ecK: x.nK,
              ecM: x.nM,
              rfCopies: plan.rfCopies,
              rfCopiesDc1: plan.rfDc1,
              rfCopiesDc2: plan.rfDc2,
            }),
            perfBefore: perf.before,
            perfAfter: perf.after,
          })}
        />
      )}
    </section>
  );

  // ── top row: load a saved sizing, start over ──────────────────────────────
  const topRow = (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
      {loadOpen ? (
        <form
          className="flex flex-col gap-1"
          onSubmit={(e) => {
            e.preventDefault();
            loadSaved();
          }}
        >
          <div className="flex items-center gap-2">
            <input
              autoFocus
              autoCapitalize="characters"
              autoComplete="off"
              spellCheck={false}
              maxLength={9}
              placeholder="Code"
              value={formatCode(code)}
              onChange={(e) => setCode(cleanCode(e.target.value))}
              aria-label="Share or edit code of a saved sizing"
              className="h-8 w-[140px] rounded-lg border border-border bg-card px-2 text-center font-mono text-[13px] tracking-[0.15em] outline-none focus:border-brand focus:ring-[3px] focus:ring-brand/30"
            />
            <button
              type="submit"
              disabled={!codeKind(code) || isLoading}
              className="h-8 rounded-lg bg-primary px-3 text-[13px] font-medium text-primary-foreground transition-colors hover:bg-primary/85 disabled:opacity-50"
            >
              {isLoading ? "Loading…" : "Load"}
            </button>
            <button
              type="button"
              onClick={() => {
                setLoadOpen(false);
                setLoadError(null);
              }}
              className="h-8 rounded-lg px-2 text-[13px] text-muted-foreground hover:text-foreground"
            >
              Cancel
            </button>
          </div>
          <span className={cn("text-xs", loadError ? "text-destructive" : "text-muted-foreground")}>
            {loadError ?? "Share code or edit code of a saved sizing"}
          </span>
        </form>
      ) : (
        <div className="flex items-center gap-2 whitespace-nowrap text-[13px] text-muted-foreground">
          Have a saved sizing?
          <button
            type="button"
            onClick={() => setLoadOpen(true)}
            className="h-8 whitespace-nowrap rounded-lg border border-border bg-card px-3 font-medium text-foreground transition-colors hover:border-primary"
          >
            Load as current cluster
          </button>
        </div>
      )}
      <button
        type="button"
        onClick={reset}
        className="inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-lg px-2 text-[13px] font-medium text-muted-foreground transition-colors hover:text-foreground"
      >
        <RotateCcwIcon className="size-3.5" />
        Start over
      </button>
    </div>
  );

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-4">
        {topRow}
        {hero}
      </div>

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_400px]">
        <div className="flex flex-col gap-3">
          {/* Current protection */}
          <Panel
            id="current-protection"
            title="Current protection"
            summary={
              x.curOk
                ? `${policyName(plan)} across ${plan.dc === 1 ? "1 data center" : `${plan.dc} data centers`}`
                : "Topology and policy the cluster runs today"
            }
            done={x.curOk}
          >
            <div className="flex flex-col gap-2">
              <SubLabel>
                Data centers <span className="font-normal text-muted-foreground">· same nodes per site</span>
              </SubLabel>
              <div className="flex flex-wrap items-center gap-3">
                <div className="grid grid-cols-[repeat(4,56px)] gap-1 sm:grid-cols-[repeat(4,64px)]">
                  {DCS.map((v) => (
                    <button
                      key={v}
                      type="button"
                      aria-pressed={plan.dc === v}
                      aria-label={dcInline[v][0]}
                      title={dcInline[v][0]}
                      onClick={() => selectDc(v)}
                      className={cn(
                        "h-9 rounded-[9px] border-[1.5px] font-semibold tabular-nums transition-colors",
                        plan.dc === v ? "border-primary bg-primary/[0.06] text-foreground" : "border-border bg-card text-muted-foreground hover:border-primary/40"
                      )}
                    >
                      {v}
                    </button>
                  ))}
                </div>
                <span className={cn("text-[13px]", currentFixes.length > 0 ? "text-amber-700 dark:text-amber-300" : "text-muted-foreground")}>
                  <strong className="text-foreground">{dcInline[plan.dc][0]}</strong> · {dcInline[plan.dc][1]}
                </span>
              </div>
              {currentFixes.length > 0 && (
                <WarningBox>
                  <span className="flex flex-col gap-2">
                    <span>
                      <strong>
                        {plan.cNodes} nodes can&apos;t be split evenly across {plan.dc} data centers.
                      </strong>{" "}
                      Every DC needs the same number of nodes.
                    </span>
                    <FixButtons options={currentFixes} label={(n) => `Use ${n} nodes · ${n / plan.dc} per DC`} onPick={(n) => set({ cNodes: n })} />
                  </span>
                </WarningBox>
              )}
            </div>

            <div className="flex flex-col gap-2">
              <SubLabel>Protection policy in use</SubLabel>
              {currentFixes.length === 0 && plan.cNodes > 0 && x.available.length === 0 && (
                <div className="rounded-[10px] border border-destructive/30 bg-destructive/5 px-3 py-2.5 text-[13px] text-destructive">
                  {plan.dc === 1
                    ? "Erasure coding needs at least 5 nodes and replication at least 3."
                    : plan.dc === 2
                      ? "EC Replicated needs at least 10 nodes and replication at least 3."
                      : "EC Distributed needs at least 6 nodes."}
                </div>
              )}
              <div className="flex flex-col gap-2">
                {DC_POLICIES[plan.dc].map((p) => {
                  const enabled = plan.cNodes === 0 || x.available.includes(p);
                  const sel = plan.policy === p;
                  return (
                    <button
                      key={p}
                      type="button"
                      onClick={() => selectPolicy(p)}
                      disabled={!enabled}
                      aria-pressed={sel}
                      className={cn(
                        "flex items-center gap-3 rounded-xl border-[1.5px] px-3.5 py-[11px] text-left transition-colors",
                        sel ? SELECTED : enabled ? UNSELECTED : "cursor-not-allowed border-border bg-card opacity-55"
                      )}
                    >
                      <Radio selected={sel} />
                      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                        <span className="whitespace-nowrap font-semibold">{POLICY_LABELS_SHORT[p]}</span>
                        <span className="text-[13px] text-muted-foreground">{POLICY_DESCRIPTIONS[p]}</span>
                      </span>
                      <span className="hidden shrink-0 whitespace-nowrap text-right text-xs text-muted-foreground sm:block">{policyMeta(p)}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {isEc && (
              <div className="flex flex-col gap-2">
                <SubLabel>
                  EC scheme in use <span className="font-normal text-muted-foreground">· k data + m parity</span>
                </SubLabel>
                <div className="flex flex-wrap gap-1.5">
                  {curSchemes.map((s) => (
                    <button
                      key={s.label}
                      type="button"
                      aria-pressed={s.k === plan.ecK && s.m === plan.ecM}
                      onClick={() => set({ ecK: s.k, ecM: s.m, changeScheme: false, nEcK: null, nEcM: null })}
                      className={cn(PILL, s.k === plan.ecK && s.m === plan.ecM ? SELECTED : UNSELECTED)}
                    >
                      <span className="font-mono text-[13px] font-semibold">{s.label}</span>
                      <span className="text-[11px] text-muted-foreground tabular-nums">{Math.round(efficiency(s) * 100)}%</span>
                    </button>
                  ))}
                  <div
                    className={cn(
                      "inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-full border-[1.5px] border-dashed pl-3 pr-1.5",
                      presetScheme ? "border-control" : SELECTED
                    )}
                  >
                    <span className="text-[13px] font-semibold">Other</span>
                    <SmallNumber label="k, data fragments" min={3} value={plan.ecK} onChange={(n) => set({ ecK: n })} className="h-6 w-[34px]" />
                    <span className="text-muted-foreground">+</span>
                    <SmallNumber label="m, parity fragments" min={2} value={plan.ecM} onChange={(n) => set({ ecM: n })} className="h-6 w-[34px]" />
                  </div>
                </div>
              </div>
            )}
            {plan.policy === "RF_1DC" && (
              <label className="flex items-center gap-3">
                <SubLabel>Replica count</SubLabel>
                <SmallNumber min={3} value={plan.rfCopies} onChange={(n) => set({ rfCopies: n })} className="h-9 w-20 text-[15px]" />
              </label>
            )}
            {plan.policy === "RF_2DC" && (
              <div className="flex flex-wrap items-center gap-4">
                <label className="flex items-center gap-2.5">
                  <SubLabel>Copies DC1</SubLabel>
                  <SmallNumber min={1} value={plan.rfDc1} onChange={(n) => set({ rfDc1: n })} className="h-9 w-[70px] text-[15px]" />
                </label>
                <label className="flex items-center gap-2.5">
                  <SubLabel>Copies DC2</SubLabel>
                  <SmallNumber min={1} value={plan.rfDc2} onChange={(n) => set({ rfDc2: n })} className="h-9 w-[70px] text-[15px]" />
                </label>
              </div>
            )}
          </Panel>

          {/* After expanding */}
          <Panel
            title="After expanding"
            summary={
              x.addOk
                ? `${plan.cNodes} + ${plan.aNodes} = ${x.totalNodes} nodes${perDc(x.totalNodes)} · ${formatBytes(x.rawAdd, plan.unit)} raw added`
                : x.curOk
                  ? "Enter the nodes you plan to add in the bar above"
                  : "Describe the current cluster first"
            }
            done={!!after}
          >
            {addFixes.length > 0 && (
              <WarningBox>
                <span className="flex flex-col gap-2">
                  <span>
                    <strong>
                      {x.totalNodes} nodes in total can&apos;t be split evenly across {plan.dc} data centers.
                    </strong>{" "}
                    Add the same number of nodes to every DC.
                  </span>
                  <FixButtons options={addFixes} label={(n) => `Add ${n} nodes · ${n / plan.dc} per DC`} onPick={(n) => set({ aNodes: n })} />
                </span>
              </WarningBox>
            )}

            {isEc ? (
              <div className="flex flex-col gap-3">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <SubLabel>Change the EC scheme too?</SubLabel>
                    <div className="text-xs text-muted-foreground">
                      {x.addOk ? `${x.totalNodes} nodes allow wider, more efficient schemes` : "Wider schemes become possible with more nodes"}
                    </div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={plan.changeScheme}
                    aria-label="Change the EC scheme after expanding"
                    onClick={toggleSchemeChange}
                    disabled={!x.curOk}
                    className={cn(
                      "relative h-6 w-10 shrink-0 rounded-full transition-colors disabled:opacity-50",
                      plan.changeScheme ? "bg-primary dark:bg-brand" : "bg-control-track"
                    )}
                  >
                    <span
                      className={cn(
                        "absolute top-[3px] size-[18px] rounded-full bg-white shadow-[0_1px_2px_rgb(0_0_0/0.2)] transition-[left]",
                        plan.changeScheme ? "left-[19px]" : "left-[3px]"
                      )}
                    />
                  </button>
                </div>
                {plan.changeScheme && (
                  <div className="flex flex-col gap-2.5 animate-in fade-in slide-in-from-top-1 duration-200">
                    <div className="flex flex-wrap gap-1.5">
                      {x.newSchemes.map((s) => {
                        const current = s.k === plan.ecK && s.m === plan.ecM;
                        return (
                          <button
                            key={s.label}
                            type="button"
                            aria-pressed={plan.nEcK === s.k && plan.nEcM === s.m}
                            onClick={() => set({ nEcK: s.k, nEcM: s.m })}
                            className={cn(PILL, plan.nEcK === s.k && plan.nEcM === s.m ? SELECTED : UNSELECTED)}
                          >
                            <span className="font-mono text-[13px] font-semibold">{s.label}</span>
                            <span className="text-[11px] text-muted-foreground tabular-nums">
                              {current ? "current" : `${Math.round(efficiency(s) * 100)}%`}
                            </span>
                            {x.suggested?.label === s.label && <span className="size-1.5 rounded-full bg-brand" />}
                          </button>
                        );
                      })}
                    </div>
                    {x.suggested && (
                      <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                        <span className="size-1.5 rounded-full bg-brand" />
                        Suggested for {x.totalNodes} nodes: {x.suggested.label}, {Math.round(efficiency(x.suggested) * 100)}% usable
                      </div>
                    )}
                    <p className="text-xs leading-4 text-muted-foreground">
                      Existing data stays on the old scheme until re-protected; new buckets or a storage-policy migration use
                      the new one. The result assumes the whole cluster on the new scheme.
                    </p>
                  </div>
                )}
              </div>
            ) : (
              <p className="text-[13px] text-muted-foreground">
                Replication keeps the same copy count, so every new node adds raw capacity at today&apos;s efficiency.
              </p>
            )}
          </Panel>

          {notes.length > 0 && (
            <div className="flex flex-col gap-2">
              {notes.map((n) => (
                <div
                  key={n.text}
                  className={cn(
                    "flex gap-2.5 rounded-xl border px-3.5 py-2.5 text-[13px] leading-[18px] text-ink-soft",
                    n.tone === "warn" ? "border-amber-500/40 bg-amber-500/[0.08]" : "border-brand/50 bg-brand/[0.08]"
                  )}
                >
                  {n.tone === "warn" ? (
                    <TriangleAlertIcon className="mt-0.5 size-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
                  ) : (
                    <InfoIcon className="mt-0.5 size-3.5 shrink-0 text-brand-ink" />
                  )}
                  <span>{n.text}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Result rail */}
        <aside className="flex flex-col gap-3 lg:sticky lg:top-[84px]">
          <section
            className={cn(
              "flex flex-col gap-[18px] rounded-2xl border bg-card px-5 pb-5 pt-4 shadow-[0_1px_2px_rgb(0_0_0/0.04)]",
              after ? "border-brand/60" : "border-border/80"
            )}
          >
            <div className="flex items-center justify-between gap-3">
              <div className="text-[15px] font-semibold">Before vs after</div>
              {after && before && (
                <span className="flex gap-3 text-[11px] text-muted-foreground">
                  <span className="flex items-center gap-[5px]">
                    <span className="size-2 rounded-[2px] bg-viz-grey" />
                    Today
                  </span>
                  <span className="flex items-center gap-[5px]">
                    <span className="size-2 rounded-[2px] bg-viz-lime" />
                    Added
                  </span>
                </span>
              )}
            </div>

            {!after || !before ? (
              <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-border px-4 py-8 text-center">
                <div className="text-[26px] font-semibold tracking-[-0.03em] text-border">+ — {displayUnit}</div>
                <p className="max-w-[300px] text-pretty text-[13px] text-muted-foreground">{emptyHint}</p>
              </div>
            ) : (
              <div className="flex flex-col gap-[18px] animate-in fade-in duration-200">
                <div className="grid grid-cols-2 gap-2">
                  <div className="rounded-xl bg-muted/60 px-3.5 py-3">
                    <div className="text-xs text-muted-foreground">Net usable today</div>
                    <div className="mt-0.5 whitespace-nowrap text-xl font-semibold tracking-[-0.02em] tabular-nums">{fmt(before.netUsableBytes)}</div>
                    <div className="truncate text-xs text-muted-foreground">
                      {plan.cNodes} nodes · {policyName(plan)}
                    </div>
                  </div>
                  <div className="rounded-xl border border-brand/50 bg-brand/[0.18] px-3.5 py-3">
                    <div className="text-xs font-semibold text-brand-ink-strong">Gain</div>
                    <div className="mt-0.5 whitespace-nowrap text-xl font-bold tracking-[-0.02em] tabular-nums">
                      {x.gain >= 0 ? "+" : "−"}
                      {fmt(Math.abs(x.gain))}
                    </div>
                    <div className="whitespace-nowrap text-xs text-brand-ink-strong">
                      {gainRel >= 0 ? `${gainRel}% more writable` : `${-gainRel}% less writable`}
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2 rounded-xl border border-brand/50 bg-brand/[0.08] px-3.5 py-3 text-xs">
                  <div className="col-span-3 text-[11px] font-semibold uppercase tracking-[0.05em] text-brand-ink-strong">
                    To license (TiB)
                  </div>
                  <div className="min-w-0">
                    <div className="text-muted-foreground">Today</div>
                    <div className="mt-0.5 truncate text-[13px] font-semibold tabular-nums">{formatLicenseTiB(before.netUsableBytes)}</div>
                  </div>
                  <div className="min-w-0">
                    <div className="text-muted-foreground">After</div>
                    <div className="mt-0.5 truncate text-[13px] font-semibold tabular-nums">{formatLicenseTiB(after.net)}</div>
                  </div>
                  <div className="min-w-0">
                    <div className="text-muted-foreground">{x.gain >= 0 ? "Additional" : "Less"}</div>
                    <div className="mt-0.5 truncate text-[13px] font-bold tabular-nums">
                      {x.gain >= 0 ? "+" : "−"}
                      {formatLicenseTiB(Math.abs(x.gain))}
                    </div>
                  </div>
                </div>

                {perf.before && perf.after && (
                  <div title={[perf.after, perf.after.alt].filter((e) => !!e).map((e) => perfBasisNote(e!)).join("\n\n")} className="flex flex-col gap-2.5 rounded-xl border border-border bg-muted/50 px-3.5 py-3 text-xs">
                    <div className="text-[11px] font-semibold uppercase tracking-[0.05em] text-muted-foreground">Est. throughput</div>
                    {(
                      [
                        ["S3 over TCP", perf.before, perf.after],
                        ["S3 over RDMA", perf.before.alt, perf.after.alt],
                      ] as const
                    ).map(([proto, b, a]) =>
                      b && a ? (
                        <div key={proto} className="grid grid-cols-[52px_repeat(3,minmax(0,1fr))] items-baseline gap-x-2 gap-y-0.5">
                          <div className="row-span-2 text-[11px] font-semibold text-muted-foreground">
                            {proto.replace("S3 over ", "")}
                            {a.derived && "*"}
                          </div>
                          <div className="text-muted-foreground">Today</div>
                          <div className="text-muted-foreground">After</div>
                          <div className="text-muted-foreground">Gain</div>
                          <div className="min-w-0 tabular-nums">
                            <div className="truncate text-[13px] font-semibold">R {formatGBps(b.read)}</div>
                            <div className="truncate text-[13px] font-semibold">W {formatGBps(b.write)}</div>
                          </div>
                          <div className="min-w-0 tabular-nums">
                            <div className="truncate text-[13px] font-semibold">R {formatGBps(a.read)}</div>
                            <div className="truncate text-[13px] font-semibold">W {formatGBps(a.write)}</div>
                          </div>
                          <div className="min-w-0 tabular-nums">
                            <div className="truncate text-[13px] font-bold">R +{formatGBps(Math.max(0, a.read - b.read))}</div>
                            <div className="truncate text-[13px] font-bold">
                              W {a.write >= b.write ? "+" : "−"}
                              {formatGBps(Math.abs(a.write - b.write))}
                            </div>
                          </div>
                        </div>
                      ) : null
                    )}
                    {perf.after.alt?.derived && <div className="text-[11px] text-muted-foreground">* HDD over RDMA is derived from the flash tests.</div>}
                    <div className="text-[11px] font-medium italic text-muted-foreground">{PERF_ESTIMATE_LABEL}. Actual throughput depends on workload, network and configuration.</div>
                  </div>
                )}

                <ExpansionCompareChart
                  formatValue={fmt}
                  data={[
                    { label: "Raw", Today: before.rawBytes, Added: after.raw - before.rawBytes },
                    { label: "After RF/EC", Today: before.policyUsableBytes, Added: Math.max(0, after.policy - before.policyUsableBytes) },
                    { label: "Net usable", Today: before.netUsableBytes, Added: Math.max(0, after.net - before.netUsableBytes) },
                  ]}
                />

                <div className="flex flex-col gap-2.5 border-t border-border pt-4">
                  <div className="text-xs font-semibold text-muted-foreground">Where the writable capacity comes from</div>
                  <ExpansionSourceDonut
                    formatValue={fmt}
                    style={{ "--gr-donut": "104px" } as React.CSSProperties}
                    data={[
                      { name: "Existing nodes", capacity: x.existingNet },
                      { name: "New nodes", capacity: x.addedNet },
                      ...(x.schemeGain > 1 ? [{ name: schemeChangeLabel, capacity: x.schemeGain }] : []),
                    ]}
                  />
                </div>

                <div className="grid grid-cols-2 gap-x-3 gap-y-2 rounded-xl bg-muted/60 px-3.5 py-3 text-xs text-muted-foreground">
                  <div>
                    <div>Cluster</div>
                    <div className="mt-0.5 text-[13px] font-semibold text-foreground">
                      {x.totalNodes} nodes{plan.dc > 1 ? ` · ${x.totalNodes / plan.dc}/DC` : ""}
                    </div>
                  </div>
                  <div>
                    <div>Policy</div>
                    <div className="mt-0.5 text-[13px] font-semibold text-foreground">{policyName(plan, x.nK, x.nM)}</div>
                  </div>
                  <div>
                    <div>Efficiency</div>
                    <div className="mt-0.5 text-[13px] font-semibold text-foreground">
                      {x.useNew
                        ? `${(before.efficiency * 100).toFixed(1)}% → ${(after.eff * 100).toFixed(1)}%`
                        : `${(after.eff * 100).toFixed(1)}%`}
                    </div>
                  </div>
                  <div>
                    <div>Raw total</div>
                    <div className="mt-0.5 text-[13px] font-semibold text-foreground">{fmt(after.raw)}</div>
                  </div>
                </div>
              </div>
            )}

            <div className="flex flex-col gap-1.5">
              <button
                type="button"
                onClick={sharePlan}
                disabled={!after}
                className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-[10px] bg-primary text-[15px] font-semibold text-primary-foreground transition-colors hover:bg-primary/85 disabled:pointer-events-none disabled:opacity-50"
              >
                {shared ? <CheckIcon className="size-4" /> : <Link2Icon className="size-4" />}
                {shared ? "Link copied" : "Save expansion plan & share"}
              </button>
              <p className="text-center text-xs text-muted-foreground">
                {shared
                  ? "Anyone with the link sees this plan. Change anything and share again to update it."
                  : "Creates a link that reopens this exact plan."}
              </p>
            </div>
          </section>
        </aside>
      </div>
    </div>
  );
}

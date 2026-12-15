"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ArrowLeftIcon, ArrowRightIcon, CheckIcon, LightbulbIcon, Link2Icon, SparkleIcon } from "lucide-react";

import { cn } from "@/lib/utils";
import { useFeatures, usePerfMode } from "@/components/feature-flags";
import { PresentButton } from "@/components/presentation-view";
import { Term } from "@/components/term";
import { fixesFor, type Fix } from "@/lib/fixes";
import { sizingSummary } from "@/lib/plain-summary";
import { ResultsPanel } from "@/components/results-panel";
import { CapacityBreakdown, CapacityStepsBar } from "@/components/capacity-charts";
import { InfoButton, LicenseBadge, NumberField, PlainSummary, Segmented, StepBadge, ThroughputBadge, TipBox, WarningBox, WarningsWithFixes } from "@/components/sizer-ui";
import { estimateForLayout, formatGBps } from "@/lib/performance";
import { SavedDialog, SavedInlineCard, type SavedInfo } from "@/components/saved-codes";
import { saveConfig, updateConfig } from "@/app/actions";
import { useSizerMode } from "@/lib/sizer-mode";
import { useTrackSizing } from "@/lib/track";
import { ModeToggle } from "@/components/mode-toggle";
import {
  calculate,
  formatBytes,
  formatLicenseTiB,
  availableEcSchemes,
  availablePolicies,
  evenNodeOptions,
  isEcPolicy,
  splitsEvenly,
  policyShortName,
  DC_POLICIES,
  EC_MIN_K,
  EC_MIN_M,
  EC_PRESETS,
  POLICY_LABELS_SHORT,
  POLICY_MIN_NODES,
  POLICY_DC_COUNT,
  rf2dcEfficiency,
  distributedPresets,
  isDistributedEc,
  type CalculatorInput,
  type DriveSizeUnit,
  type PolicyType,
} from "@/lib/calculator";

const STRUCT_DEFAULTS: Omit<CalculatorInput, "nodes" | "drivesPerNode" | "driveSize"> = {
  driveSizeUnit: "TB",
  policyType: "EC_1DC",
  rfCopies: 3,
  rfCopiesDc1: 2,
  rfCopiesDc2: 1,
  ecK: 4,
  ecM: 2,
};

const UNITS = ["TB", "TiB"] as const;
const DC_VALUES = [1, 2, 3, 4] as const;
type Dc = (typeof DC_VALUES)[number];
type Step = 1 | 2 | 3 | 4;
const WIZARD_LABELS = ["Hardware", "Topology", "Protection", "Review"] as const;

const NODE_PRESETS = [
  { label: "HDD 1U · 12 × 16 TB", drives: 12, size: 16 },
  { label: "HDD 2U · 24 × 20 TB", drives: 24, size: 20 },
  { label: "Flash 2U · 22 × 15.36 TB", drives: 22, size: 15.36 },
];

function recommendedPolicy(dc: Dc, nodes: number): PolicyType {
  if (dc === 1) return nodes >= 6 ? "EC_1DC" : "RF_1DC";
  if (dc === 2) return nodes >= 10 ? "EC_REPLICATED_2DC" : "RF_2DC";
  return dc === 3 ? "EC_DISTRIBUTED_3DC" : "EC_DISTRIBUTED_4DC";
}

const DC_CARDS: Record<Dc, { title: string; sub: string }> = {
  1: { title: "Single site", sub: "All nodes in one data center. Replication or erasure coding." },
  2: { title: "Two sites", sub: "Copies or a full EC stripe in each DC. Survives a site loss with 2× the overhead." },
  3: { title: "Three sites", sub: "EC fragments spread across DCs. Survives a full DC loss efficiently." },
  4: { title: "Four sites", sub: "EC fragments spread over four DCs. Survives a full DC loss with less overhead per site." },
};

export const POLICY_DESCRIPTIONS: Record<PolicyType, string> = {
  RF_1DC: "Full copies within a single data center",
  RF_2DC: "Full copies split across two data centers",
  EC_1DC: "Data + parity fragments within a single data center",
  EC_REPLICATED_2DC: "Full EC stripe duplicated in each of two data centers",
  EC_DISTRIBUTED_3DC: "EC fragments spread across three data centers — tolerates a full DC loss",
  EC_DISTRIBUTED_4DC: "EC fragments spread across four data centers — tolerates a full DC loss",
};

const SELECTED = "border-primary bg-primary/[0.06]";
const UNSELECTED = "border-border bg-card hover:border-primary/40";
const PRIMARY_BTN =
  "inline-flex h-11 items-center justify-center gap-2 whitespace-nowrap rounded-[10px] bg-primary text-[15px] font-semibold text-primary-foreground transition-colors hover:bg-primary/85 disabled:pointer-events-none disabled:opacity-50";
const TEXTAREA =
  "block min-h-14 w-full resize-y rounded-[10px] border border-border bg-card px-3.5 py-2.5 text-sm outline-none transition-[border-color,box-shadow] focus:border-brand focus:ring-[3px] focus:ring-brand/30";

function dcCountFromPolicy(policy: PolicyType): Dc {
  return POLICY_DC_COUNT[policy] as Dc;
}

const efficiency = (s: { k: number; m: number }) => s.k / (s.k + s.m);

export type Prefill = {
  nodes: number;
  drivesPerNode: number;
  driveSize: number;
  driveSizeUnit?: DriveSizeUnit;
  /** A full protection choice (from the capacity planner); the sizer then opens on the result. */
  policy?: Pick<CalculatorInput, "policyType" | "rfCopies" | "rfCopiesDc1" | "rfCopiesDc2" | "ecK" | "ecM">;
};

// Prefilled hardware (from the Hardware Guide) starts on a single-site policy that fits the node count.
function startingInput(prefill?: Prefill): CalculatorInput {
  const base: CalculatorInput = { ...STRUCT_DEFAULTS, nodes: 0, drivesPerNode: 0, driveSize: 0 };
  if (!prefill) return base;
  Object.assign(base, { nodes: prefill.nodes, drivesPerNode: prefill.drivesPerNode, driveSize: prefill.driveSize });
  if (prefill.driveSizeUnit) base.driveSizeUnit = prefill.driveSizeUnit;
  if (prefill.policy) return { ...base, ...prefill.policy };
  const policyType: PolicyType = availablePolicies(1, base.nodes).includes("EC_1DC") ? "EC_1DC" : "RF_1DC";
  const fits = availableEcSchemes(policyType, base.nodes);
  const keep = fits.some((s) => s.k === base.ecK && s.m === base.ecM);
  return { ...base, policyType, ecK: keep ? base.ecK : fits[0]?.k ?? base.ecK, ecM: keep ? base.ecM : fits[0]?.m ?? base.ecM };
}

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

function StepSection({
  n,
  title,
  summary,
  done,
  unlocked,
  action,
  className,
  children,
}: {
  n: number;
  title: string;
  summary: string;
  done: boolean;
  unlocked: boolean;
  action?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <section
      inert={!unlocked || undefined}
      className={cn(
        "rounded-2xl border bg-card shadow-[0_1px_2px_rgb(0_0_0/0.04)] transition-opacity duration-200",
        done ? "border-brand/60" : unlocked ? "border-border" : "border-border/70",
        !unlocked && "opacity-55"
      )}
    >
      <div className="flex items-center gap-3 px-5 pt-4">
        <StepBadge n={n} done={done} current={unlocked} className="size-7 text-xs" />
        <div className="min-w-0 flex-1">
          <div className="text-[15px] font-semibold">{title}</div>
          <div className="text-[13px] text-muted-foreground">{summary}</div>
        </div>
        {action}
      </div>
      <div className={cn("flex flex-col gap-4 px-5 pb-5 pt-4", className)}>{children}</div>
    </section>
  );
}

function WizardCard({
  label,
  title,
  intro,
  children,
}: {
  label: string;
  title: string;
  intro?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="flex flex-col gap-6 rounded-2xl border border-border/80 bg-card px-5 py-6 shadow-[0_1px_2px_rgb(0_0_0/0.04)] animate-in fade-in slide-in-from-right-2 duration-200 sm:px-7">
      <div>
        <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-muted-foreground">{label}</div>
        <h1 className="mt-1.5 text-2xl font-semibold leading-[30px] tracking-[-0.02em]">{title}</h1>
        {intro && <p className="mt-1.5 text-muted-foreground">{intro}</p>}
      </div>
      {children}
    </section>
  );
}

export function CalculatorForm({
  initial,
  initialNotes,
  editContext,
  prefill,
  startSwitch,
}: {
  initial?: CalculatorInput;
  initialNotes?: string;
  editContext?: { token: string; editCode: string };
  prefill?: Prefill;
  /** "Start from: Hardware | Capacity target" switch, shown beside the layout toggle on /new. */
  startSwitch?: React.ReactNode;
}) {
  const features = useFeatures();
  const router = useRouter();
  const mode = useSizerMode();

  const [input, setInput] = useState<CalculatorInput>(() => initial ?? startingInput(prefill));
  const [dcCount, setDcCount] = useState<Dc>(dcCountFromPolicy(input.policyType));
  const [ecCustom, setEcCustom] = useState(
    () => isEcPolicy(input.policyType) && !EC_PRESETS.some((p) => p.k === input.ecK && p.m === input.ecM)
  );
  const [notes, setNotes] = useState(initialNotes ?? "");
  const [displayUnit, setDisplayUnit] = useState<DriveSizeUnit>(input.driveSizeUnit);
  const [tip, setTip] = useState<"unit" | "policy" | null>(null);
  const [explain, setExplain] = useState(false);
  const firstStep: Step = initial || prefill?.policy ? 4 : prefill?.driveSize ? 2 : 1;
  const [step, setStep] = useState<Step>(firstStep);
  const [maxStep, setMaxStep] = useState<Step>(firstStep);
  const [savedInfo, setSavedInfo] = useState<SavedInfo | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [savedFresh, setSavedFresh] = useState(false);
  const [isPending, startTransition] = useTransition();

  // ── derived state ─────────────────────────────────────────────────────────
  const isEc = isEcPolicy(input.policyType);
  const available = availablePolicies(dcCount, input.nodes);
  const schemes = availableEcSchemes(input.policyType, input.nodes);
  const raw =
    input.nodes > 0 && input.drivesPerNode > 0 && input.driveSize > 0
      ? input.nodes * input.drivesPerNode * input.driveSize * (input.driveSizeUnit === "TB" ? 1e12 : 1024 ** 4)
      : 0;
  const rawPreview = raw > 0 ? formatBytes(raw, input.driveSizeUnit) : "—";
  const step1Done = raw > 0;
  const step2Done = step1Done && available.includes(input.policyType);
  const isCustom = isEc && (ecCustom || !schemes.some((s) => s.k === input.ecK && s.m === input.ecM));
  const step3Done =
    step2Done && (!isEc || ((input.ecK ?? 0) >= EC_MIN_K && (input.ecM ?? 0) >= EC_MIN_M));
  const result = step3Done ? calculate(input) : null;
  const perfMode = usePerfMode();
  const perf = result ? estimateForLayout(input, input, perfMode) : null;
  const fmt = (bytes: number) => formatBytes(bytes, displayUnit);

  // Usage analytics: each distinct, completed configuration counts once per visit.
  useTrackSizing(
    "sizing",
    result
      ? [input.nodes, input.drivesPerNode, input.driveSize, input.driveSizeUnit, input.policyType, input.ecK, input.ecM, input.rfCopies, input.rfCopiesDc1, input.rfCopiesDc2].join("|")
      : null,
    { policy: input.policyType, nodes: input.nodes, layout: mode }
  );

  // Simple heuristics: EC once there are enough nodes for a spare, and the most
  // efficient preset that still leaves one node free for rebuilds.
  const recPolicy = recommendedPolicy(dcCount, input.nodes);
  // Every DC must hold the same number of nodes; offer the nearest valid counts otherwise.
  const evenSplit = splitsEvenly(input.nodes, dcCount);
  const nodeFixes = step1Done ? evenNodeOptions(input.nodes, dcCount) : [];
  const fitLimit =
    input.policyType === "EC_1DC"
      ? input.nodes
      : input.policyType === "EC_REPLICATED_2DC"
        ? Math.floor(input.nodes / 2)
        : Math.floor(input.nodes / POLICY_DC_COUNT[input.policyType]);
  const distributed = isDistributedEc(input.policyType);
  const suggested =
    distributed
      ? schemes[0]
      : [...schemes].filter((s) => s.k + s.m <= fitLimit - 1).sort((a, b) => efficiency(b) - efficiency(a))[0];
  const suggestedNote = !suggested
    ? ""
    : distributed
      ? `${suggested.label} is the standard choice for ${POLICY_DC_COUNT[input.policyType]}-site EC.`
      : `${suggested.label} suggested: best efficiency that still leaves a spare node for rebuilds.`;
  const schemeFitNote =
    input.policyType === "EC_1DC"
      ? `k+m must be ≤ ${input.nodes} nodes`
      : input.policyType === "EC_REPLICATED_2DC"
        ? `k+m must fit in one DC (≤ ${fitLimit} nodes)`
        : `Only ${distributedPresets(input.policyType).map((x) => x.label).join(" and ")} are valid across ${POLICY_DC_COUNT[input.policyType]} DCs`;

  const policyName = policyShortName(input);
  const perDcLabel = (n: Dc) => {
    if (splitsEvenly(input.nodes, n)) return `${input.nodes / n} nodes per DC`;
    return `Uneven · use ${evenNodeOptions(input.nodes, n).join(" or ")} nodes`;
  };
  const policyMeta = (p: PolicyType) => {
    if (!evenSplit) return `Needs an even split across ${dcCount} DCs`;
    const min = POLICY_MIN_NODES[p];
    if (input.nodes < min) return `Needs ≥ ${min} nodes · you have ${input.nodes}`;
    if (p === "RF_1DC") return "33% usable at RF3";
    if (p === "RF_2DC") return "25% usable at 2+1 · 50% at 1+1";
    // Efficiency range across the preset schemes this policy offers.
    const presets = isDistributedEc(p) ? distributedPresets(p) : EC_PRESETS;
    const effs = presets.map((s) => (efficiency(s) * 100) / (p === "EC_REPLICATED_2DC" ? 2 : 1));
    const lo = Math.round(Math.min(...effs));
    const hi = Math.round(Math.max(...effs));
    return lo === hi ? `${lo}% usable` : `${lo}–${hi}% usable`;
  };
  const noPolicyMsg = !evenSplit
    ? `${input.nodes} nodes can't be split evenly across ${dcCount} data centers.`
    : dcCount === 1
      ? "Erasure coding needs at least 5 nodes and replication at least 3."
      : dcCount === 2
        ? "EC Replicated needs at least 10 nodes and replication at least 3."
        : "EC Distributed needs at least 6 nodes.";
  const ecK = input.ecK ?? 0;
  const ecM = input.ecM ?? 0;
  const ecSummary =
    ecK + ecM > 0
      ? `${ecK + ecM} fragments · ${Math.round((ecK / (ecK + ecM)) * 100)}% usable · tolerates ${ecM} failures`
      : "";

  // ── handlers ──────────────────────────────────────────────────────────────
  function change(patch: Partial<CalculatorInput>) {
    setInput((prev) => ({ ...prev, ...patch }));
    setSavedFresh(false);
  }

  // Typing only updates the count: intermediate values ("18" → "1" → "14")
  // must never flip the protection policy the user chose.
  function handleNodesChange(nodes: number) {
    change({ nodes });
  }

  // Once the user leaves the field, swap to a preset that fits if the current one no longer does.
  function handleNodesBlur() {
    if (ecCustom) return;
    setInput((prev) => {
      const fits = availableEcSchemes(prev.policyType, prev.nodes);
      if (fits.length === 0 || fits.some((s) => s.k === prev.ecK && s.m === prev.ecM)) return prev;
      return { ...prev, ecK: fits[0].k, ecM: fits[0].m };
    });
  }

  function applyNodeFix(nodes: number) {
    const fits = availablePolicies(dcCount, nodes);
    const rec = recommendedPolicy(dcCount, nodes);
    const policy = fits.includes(input.policyType) ? input.policyType : fits.includes(rec) ? rec : fits[0] ?? input.policyType;
    const patch: Partial<CalculatorInput> = { nodes, policyType: policy };
    const schemes = availableEcSchemes(policy, nodes);
    if (!ecCustom && schemes.length && !schemes.some((s) => s.k === input.ecK && s.m === input.ecM)) {
      patch.ecK = schemes[0].k;
      patch.ecM = schemes[0].m;
    }
    change(patch);
  }

  // A one-click fix for a warning: node counts go through applyNodeFix so the policy and scheme follow.
  function applyFix(f: Fix) {
    const keys = Object.keys(f.patch);
    if (keys.length === 1 && f.patch.nodes) applyNodeFix(f.patch.nodes);
    else change(f.patch);
  }
  const fixes = result ? fixesFor(input) : [];

  function handleDcChange(newDc: Dc) {
    if (newDc === dcCount) return;
    setDcCount(newDc);
    const policy = availablePolicies(newDc, input.nodes)[0] ?? recommendedPolicy(newDc, input.nodes);
    const first = availableEcSchemes(policy, input.nodes)[0];
    change({ policyType: policy, ecK: first?.k ?? input.ecK, ecM: first?.m ?? input.ecM });
    setEcCustom(false);
  }

  function handlePolicyChange(policy: PolicyType) {
    setEcCustom(false);
    const first = availableEcSchemes(policy, input.nodes)[0];
    const patch: Partial<CalculatorInput> = { policyType: policy };
    if (first) {
      patch.ecK = first.k;
      patch.ecM = first.m;
    } else if (isDistributedEc(policy)) {
      const preset = distributedPresets(policy)[0];
      patch.ecK = preset.k;
      patch.ecM = preset.m;
    }
    change(patch);
  }

  function setUnit(u: DriveSizeUnit) {
    change({ driveSizeUnit: u });
    setDisplayUnit(u);
  }

  function applyPreset(p: (typeof NODE_PRESETS)[number]) {
    change({ drivesPerNode: p.drives, driveSize: p.size, driveSizeUnit: "TB" });
    setDisplayUnit("TB");
  }

  function goTo(n: Step) {
    setStep(n);
    setMaxStep((m) => (n > m ? n : m));
    window.scrollTo(0, 0);
  }

  function openSaved(token: string) {
    setDialogOpen(false);
    router.push(`/c/${token}`);
  }

  function handleSave(target: "dialog" | "inline") {
    startTransition(async () => {
      try {
        if (editContext) {
          const res = await updateConfig(editContext.token, editContext.editCode, { ...input, notes });
          if (!res.ok) {
            toast.error("Could not save changes", { description: res.error });
            return;
          }
          toast.success("Changes saved");
        } else {
          const res = await saveConfig({ ...input, notes });
          setSavedInfo(res);
          if (target === "dialog") setDialogOpen(true);
        }
        setSavedFresh(true);
      } catch (err) {
        toast.error("Could not save config", {
          description: err instanceof Error ? err.message : "Unknown error",
        });
      }
    });
  }

  // ── shared render blocks ──────────────────────────────────────────────────
  function policyCards(large: boolean) {
    return (
      <div className={cn("flex flex-col", large ? "gap-2.5" : "gap-2")}>
        {DC_POLICIES[dcCount].map((p) => {
          const enabled = available.includes(p);
          const selected = enabled && input.policyType === p;
          const recommended = enabled && p === recPolicy && available.length > 1;
          return (
            <button
              key={p}
              type="button"
              disabled={!enabled}
              onClick={() => handlePolicyChange(p)}
              className={cn(
                "flex items-center border-[1.5px] text-left transition-colors",
                large ? "gap-4 rounded-[14px] px-[18px] py-4" : "gap-3 rounded-xl px-3.5 py-[11px]",
                selected ? SELECTED : enabled ? UNSELECTED : "cursor-not-allowed border-border bg-card opacity-55"
              )}
            >
              <Radio selected={selected} />
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="flex flex-wrap items-center gap-2 font-semibold">
                  <span className={cn("whitespace-nowrap", large && "text-[15px]")}>{POLICY_LABELS_SHORT[p]}</span>
                  {recommended && (
                    <span className="inline-flex h-5 items-center gap-1 whitespace-nowrap rounded-full bg-brand/25 px-2 text-[11px] font-semibold text-brand-ink-strong">
                      {!large && <SparkleIcon className="size-[11px]" strokeWidth={2.5} />}
                      {large ? `Recommended for ${input.nodes} nodes` : "Recommended"}
                    </span>
                  )}
                </span>
                <span className="text-[13px] font-normal text-muted-foreground">{POLICY_DESCRIPTIONS[p]}</span>
              </span>
              <span className="hidden shrink-0 whitespace-nowrap text-right text-xs text-muted-foreground sm:block">
                {policyMeta(p)}
              </span>
            </button>
          );
        })}
      </div>
    );
  }

  function protectionConfig(large: boolean) {
    const fieldSize = large ? "lg" : "md";
    return (
      <>
        {input.policyType === "RF_1DC" && (
          <div className="flex flex-wrap items-center gap-4">
            <label className="flex flex-col gap-1.5">
              <span className={cn("font-medium", !large && "text-[13px]")}>Replica count</span>
              <NumberField min={3} value={input.rfCopies} onChange={(n) => change({ rfCopies: n })} size={fieldSize} className="w-[120px]" />
            </label>
            <p className="max-w-[380px] text-[13px] text-muted-foreground">
              {large ? "" : `Full copies of every object across ${input.nodes} nodes. `}Minimum 3 (RF3). Each extra copy
              costs a full {rawPreview} of raw {large ? "capacity" : "space"}.
            </p>
          </div>
        )}
        {input.policyType === "RF_2DC" && (
          <div className="flex flex-wrap items-end gap-4">
            <label className="flex flex-col gap-1.5">
              <span className={cn("font-medium", !large && "text-[13px]")}>Copies in DC1</span>
              <NumberField min={1} value={input.rfCopiesDc1} onChange={(n) => change({ rfCopiesDc1: n })} size={fieldSize} className="w-[120px]" />
            </label>
            <label className="flex flex-col gap-1.5">
              <span className={cn("font-medium", !large && "text-[13px]")}>Copies in DC2</span>
              <NumberField min={1} value={input.rfCopiesDc2} onChange={(n) => change({ rfCopiesDc2: n })} size={fieldSize} className="w-[120px]" />
            </label>
            <p className="mb-3 text-[13px] text-muted-foreground">
              {(input.rfCopiesDc1 ?? 2) + (input.rfCopiesDc2 ?? 1)} copies in total
              {large
                ? ` · ${Math.round(100 * rf2dcEfficiency(input.rfCopiesDc1 ?? 2, input.rfCopiesDc2 ?? 1))}% usable`
                : ", split across 2 data centers."}
            </p>
          </div>
        )}
        {isEc && (
          <div className="flex flex-col gap-2.5">
            <div className="flex items-center justify-between gap-3">
              <span className={cn("whitespace-nowrap font-medium", !large && "text-[13px]")}>
                {large ? (
                  "Erasure coding scheme"
                ) : (
                  <>
                    EC scheme <span className="font-normal text-muted-foreground">· k data + m parity</span>
                  </>
                )}
              </span>
              <span className="text-right text-xs text-muted-foreground">{schemeFitNote}</span>
            </div>
            {schemes.length === 0 && (
              <div className="rounded-[10px] border border-dashed border-border p-3.5 text-[13px] text-muted-foreground">
                No preset scheme fits {input.nodes} nodes for this policy. Enter a custom k+m below, or add nodes.
              </div>
            )}
            <div className="flex flex-wrap gap-1.5">
              {schemes.map((s) => {
                const eff = Math.round(efficiency(s) * 100);
                const sel = !isCustom && s.k === input.ecK && s.m === input.ecM;
                return (
                  <button
                    key={s.label}
                    type="button"
                    onClick={() => {
                      setEcCustom(false);
                      change({ ecK: s.k, ecM: s.m });
                    }}
                    className={cn(
                      "inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-full border-[1.5px] px-3 transition-colors",
                      sel ? SELECTED : UNSELECTED
                    )}
                  >
                    <span className="font-mono text-[13px] font-semibold">{s.label}</span>
                    <span className="text-[11px] text-muted-foreground tabular-nums">{eff}%</span>
                    {suggested?.label === s.label && <span className="size-1.5 rounded-full bg-brand" />}
                  </button>
                );
              })}
              <button
                type="button"
                onClick={() => setEcCustom(true)}
                className={cn(
                  "inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-full border-[1.5px] border-dashed px-3 text-[13px] font-semibold transition-colors",
                  isCustom ? SELECTED : "border-control hover:border-primary/40"
                )}
              >
                Custom…
                <span className="text-[11px] font-normal text-muted-foreground">k ≥ 3, m ≥ 2</span>
              </button>
            </div>
            {suggested && (
              <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <span className="size-1.5 rounded-full bg-brand" />
                {suggestedNote}
              </div>
            )}
            {isCustom && (
              <div className="flex flex-wrap items-end gap-3 rounded-xl bg-muted/60 p-3.5 animate-in fade-in slide-in-from-bottom-1 duration-200">
                <label className="flex flex-col gap-1.5">
                  <span className="text-[13px] font-medium">{large ? "k — data" : "k — data fragments"}</span>
                  <NumberField min={3} value={input.ecK} onChange={(n) => { setEcCustom(true); change({ ecK: n }); }} size={fieldSize} className="w-[110px]" />
                </label>
                <span className="pb-2.5 text-xl text-muted-foreground">+</span>
                <label className="flex flex-col gap-1.5">
                  <span className="text-[13px] font-medium">{large ? "m — parity" : "m — parity fragments"}</span>
                  <NumberField min={2} value={input.ecM} onChange={(n) => { setEcCustom(true); change({ ecM: n }); }} size={fieldSize} className="w-[110px]" />
                </label>
                <span className="pb-3 text-[13px] text-muted-foreground">{ecSummary}</span>
              </div>
            )}
          </div>
        )}
      </>
    );
  }

  const saveDialog = <SavedDialog info={dialogOpen ? savedInfo : null} onClose={() => setDialogOpen(false)} onOpen={openSaved} />;

  const unevenWarning = nodeFixes.length > 0 && (
    <WarningBox>
      <span className="flex flex-col gap-2">
        <span>
          <strong>{input.nodes} nodes can&apos;t be split evenly across {dcCount} data centers.</strong> Every DC needs
          the same number of nodes. Pick a valid node count:
        </span>
        <span className="flex flex-wrap gap-1.5">
          {nodeFixes.map((n) => (
            <button
              key={n}
              type="button"
              onClick={() => applyNodeFix(n)}
              className="h-7 whitespace-nowrap rounded-full border border-amber-500/50 bg-card px-3 text-xs font-medium text-foreground transition-colors hover:border-primary"
            >
              Use {n} nodes · {n / dcCount} per DC
            </button>
          ))}
        </span>
      </span>
    </WarningBox>
  );

  // ── hero: hardware in, live result out (both layouts) ───────────────────
  const emptyHint = !step1Done
    ? "Enter nodes, drives and drive size; the result appears here as you type."
    : !evenSplit
      ? `${input.nodes} nodes don't split evenly across ${dcCount} data centers. Pick a valid node count.`
      : available.length === 0
        ? "No protection policy fits this node count yet. Add nodes or change the topology."
        : "Choose a protection policy to see the result.";
  const heroField =
    "h-12 w-[88px] rounded-[11px] border-white/[0.18] bg-white/[0.08] px-3 text-center text-[26px] font-semibold tracking-[-0.02em] text-white shadow-none placeholder:text-white/30 focus:border-brand focus:ring-brand/30 sm:w-24";
  const heroChip = "inline-flex h-10 items-center whitespace-nowrap rounded-[10px] border px-3 text-base";
  const netPct = result && result.rawBytes > 0 ? (result.netUsableBytes / result.rawBytes) * 100 : 0;
  const reservePct = result && result.rawBytes > 0 ? ((result.policyUsableBytes - result.netUsableBytes) / result.rawBytes) * 100 : 0;

  const hero = (
    <section className="relative grid items-center gap-6 overflow-hidden rounded-[18px] bg-hero px-5 py-[22px] text-white sm:px-[30px] lg:grid-cols-[minmax(0,1fr)_auto] lg:gap-8">
      <div aria-hidden className="pointer-events-none absolute -right-[60px] -top-[90px] size-80 rounded-full bg-brand/[0.14] blur-[40px]" />
      <div className="relative flex min-w-0 flex-col gap-2.5">
        <div className="text-[13px] text-white/65">I have</div>
        <div className="flex flex-wrap items-center gap-2.5 text-xl font-semibold tracking-[-0.02em]">
          <NumberField min={0} placeholder="9" value={input.nodes} onChange={handleNodesChange} onBlur={handleNodesBlur} className={heroField} />
          <span>nodes</span>
          <span className="text-white/40">×</span>
          <NumberField min={0} placeholder="12" value={input.drivesPerNode} onChange={(n) => change({ drivesPerNode: n })} className={heroField} />
          <span>drives</span>
          <span className="text-white/40">×</span>
          <div className="flex h-12 items-center overflow-hidden rounded-[11px] border border-white/[0.18] bg-white/[0.08] transition-[border-color,box-shadow] focus-within:border-brand focus-within:ring-[3px] focus-within:ring-brand/30">
            <NumberField
              id="driveSize"
              min={0}
              step="0.01"
              placeholder="16"
              value={input.driveSize}
              onChange={(n) => change({ driveSize: n })}
              className={cn(heroField, "h-full rounded-none border-0 bg-transparent focus:ring-0")}
            />
            <div className="flex h-full items-center gap-0.5 border-l border-white/15 p-1">
              {UNITS.map((u) => (
                <button
                  key={u}
                  type="button"
                  aria-pressed={input.driveSizeUnit === u}
                  onClick={() => setUnit(u)}
                  className={cn(
                    "h-9 rounded-lg px-2.5 text-[13px] font-bold tracking-normal transition-colors",
                    input.driveSizeUnit === u ? "bg-brand text-brand-foreground" : "text-white/75 hover:text-white"
                  )}
                >
                  {u}
                </button>
              ))}
            </div>
          </div>
          <span className="text-white/40">on</span>
          <span className={cn(heroChip, step2Done ? "border-brand/50 bg-brand/[0.18] text-white" : "border-white/15 bg-white/5 text-white/50")}>
            {step2Done ? policyName : "a protection policy"}
          </span>
          <Term k={isEc ? "ec" : "rf"} tone="dark" />
          <span className="text-white/40">across</span>
          <span className={cn(heroChip, "border-white/[0.18] bg-white/[0.08]")}>{dcCount === 1 ? "1 site" : `${dcCount} sites`}</span>
          <Term k="sites" tone="dark" />
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs text-white/55">
          <span className="whitespace-nowrap">Typical nodes</span>
          {NODE_PRESETS.map((p) => (
            <button
              key={p.label}
              type="button"
              onClick={() => applyPreset(p)}
              className="h-7 whitespace-nowrap rounded-full border border-white/20 px-3 text-xs font-semibold text-white/80 transition-colors hover:border-brand hover:text-white"
            >
              {p.label}
            </button>
          ))}
          <span className="text-white/30">·</span>
          <button
            type="button"
            onClick={() => setTip(tip === "unit" ? null : "unit")}
            className="whitespace-nowrap font-medium text-white/70 underline underline-offset-2 hover:text-white"
          >
            TB or TiB?
          </button>
          {features.hardware && (
            <Link href="/hardwarespec" className="whitespace-nowrap font-medium text-white/70 underline underline-offset-2 hover:text-white">
              Hardware guide
            </Link>
          )}
        </div>
        {tip === "unit" && (
          <div className="max-w-[620px] text-xs leading-[17px] text-white/75 animate-in fade-in slide-in-from-bottom-1 duration-200">
            <strong className="text-white">TB vs TiB.</strong> Drive vendors label capacity in decimal terabytes (10¹²
            bytes); operating systems and HyperStore often report binary tebibytes (2⁴⁰ bytes), about 9% smaller. Use the
            unit on your drive spec sheet; switch the display unit on the right any time.
          </div>
        )}
      </div>
      <div className="relative flex min-w-0 flex-col gap-1 lg:min-w-[260px] lg:items-end lg:text-right">
        <div className="flex items-center gap-2.5">
          <span className="text-xs text-white/65">
            <Term k="usable" tone="dark">Net usable, writable</Term>
          </span>
          <div className="flex gap-0.5 rounded-lg bg-white/10 p-0.5">
            {UNITS.map((u) => (
              <button
                key={u}
                type="button"
                aria-pressed={displayUnit === u}
                onClick={() => setDisplayUnit(u)}
                className={cn(
                  "h-[22px] rounded-md px-2 text-[11px] font-bold transition-colors",
                  displayUnit === u ? "bg-brand text-brand-foreground" : "text-white/75 hover:text-white"
                )}
              >
                {u}
              </button>
            ))}
          </div>
        </div>
        <div
          className={cn(
            "whitespace-nowrap text-[40px] font-semibold leading-[48px] tracking-[-0.035em] tabular-nums sm:text-[44px]",
            result ? "text-white" : "text-white/30"
          )}
        >
          {result ? fmt(result.netUsableBytes) : `— ${displayUnit}`}
        </div>
        {result ? (
          <>
            <div className="mb-1.5 flex flex-col gap-1.5 lg:items-end">
              <LicenseBadge bytes={result.netUsableBytes} tone="dark" />
              <ThroughputBadge estimate={perf} tone="dark" />
            </div>
            <div className="flex h-2 w-60 max-w-full overflow-hidden rounded-full bg-white/[0.12]">
              <div className="bg-brand transition-[width] duration-300" style={{ width: `${netPct}%` }} />
              <div className="bg-brand/40 transition-[width] duration-300" style={{ width: `${reservePct}%` }} />
            </div>
            <div className="text-xs text-white/65">
              of {fmt(result.rawBytes)} <Term k="raw" tone="dark">raw</Term> · {Math.round(result.efficiency * 1000) / 10}%{" "}
              <Term k="efficiency" tone="dark">efficiency</Term> · <Term k="stopwrite" tone="dark">90% stop-write</Term>
            </div>
            <PresentButton what={{ kind: "sizing", input }} unit={displayUnit} className="mt-3" />
          </>
        ) : (
          <div className="max-w-[260px] text-pretty text-xs text-white/55">{emptyHint}</div>
        )}
      </div>
      {result && <PlainSummary tone="dark" className="relative lg:col-span-2" text={sizingSummary(input, result, displayUnit, perf)} />}
    </section>
  );

  const chrome = (
    <div className="flex flex-col gap-4">
      {editContext && (
        <div>
          <h1 className="whitespace-nowrap text-[26px] font-semibold leading-8 tracking-[-0.02em]">Edit sizing</h1>
          <p className="mt-1 text-muted-foreground">Changes save in place to the same link.</p>
        </div>
      )}
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
        {startSwitch ?? <span />}
        <div className="flex items-center gap-2.5">
          <span className="whitespace-nowrap text-[13px] font-medium text-muted-foreground">Layout</span>
          <ModeToggle />
        </div>
      </div>
      {hero}
    </div>
  );

  // ── step-by-step (wizard) mode ────────────────────────────────────────────
  if (mode === "wizard") {
    const valid = [step1Done, step1Done && evenSplit, step3Done, true];
    const doneArr = [step1Done && maxStep > 1, step1Done && maxStep > 2, step3Done && maxStep > 3, savedFresh];
    const nextReason =
      step === 1
        ? step1Done ? "" : "Fill in the hardware above to continue"
        : step === 2
          ? evenSplit ? "" : "Pick a node count that splits evenly"
        : step === 3
          ? step3Done ? "" : available.length === 0 ? "No policy fits this node count" : "Pick a policy and scheme"
          : "";
    const summaryChips = [
      step1Done && { k: "Hardware", v: `${input.nodes} × ${input.drivesPerNode} × ${input.driveSize} ${input.driveSizeUnit}`, go: 1 as Step },
      step > 2 && { k: "Sites", v: String(dcCount), go: 2 as Step },
      step > 3 && { k: "Policy", v: policyName, go: 3 as Step },
    ].filter((c): c is { k: string; v: string; go: Step } => !!c);
    const reviewRows: { k: string; v: string; go: Step }[] = [
      { k: "Hardware", v: `${input.nodes} nodes · ${input.drivesPerNode} × ${input.driveSize} ${input.driveSizeUnit}`, go: 1 },
      { k: "Topology", v: `${dcCount} DC · ${evenSplit ? input.nodes / dcCount : "uneven"} nodes/DC`, go: 2 },
      { k: "Policy", v: policyName, go: 3 },
      { k: "Efficiency", v: result ? `${(result.efficiency * 100).toFixed(1)}%` : "—", go: 3 },
    ];
    const siteDots = (n: number) => {
      const per = Math.floor(input.nodes / n);
      const rem = input.nodes % n;
      return Array.from({ length: n }, (_, i) => Math.min(per + (i < rem ? 1 : 0), 24));
    };
    const nodeHint =
      input.nodes === 0
        ? "Minimum 3 for replication, 5 for erasure coding"
        : input.nodes < 3
          ? "Too few for any policy (min 3)"
          : input.nodes < 5
            ? "Enough for replication; EC needs 5+"
            : "Enough for replication and erasure coding";
    const hwChecks = [
      { label: "Total nodes", ok: input.nodes > 0, value: String(input.nodes), hint: nodeHint },
      { label: "Drives per node", ok: input.drivesPerNode > 0, value: String(input.drivesPerNode), hint: "12 in a 1U, 24 in a 2U, 30 or 45 in a 4U" },
      { label: "Drive size", ok: input.driveSize > 0, value: `${input.driveSize} ${input.driveSizeUnit}`, hint: "As printed on the drive" },
    ];

    return (
      <div className="flex flex-col gap-6">
        {chrome}
      <div className="mx-auto flex w-full max-w-[800px] flex-col gap-5">
        <ol className="grid grid-cols-4 gap-1.5">
          {WIZARD_LABELS.map((label, i) => {
            const n = (i + 1) as Step;
            const cur = step === n;
            const reach = n <= maxStep && (n === 1 || valid.slice(0, n - 1).every(Boolean));
            return (
              <li key={label}>
                <button
                  type="button"
                  disabled={!reach}
                  onClick={() => goTo(n)}
                  aria-current={cur ? "step" : undefined}
                  className={cn("flex w-full flex-col gap-2 text-left", reach ? "cursor-pointer" : "cursor-default")}
                >
                  <span className={cn("block h-1 rounded-sm", cur ? "bg-primary" : doneArr[i] ? "bg-brand" : "bg-border")} />
                  <span
                    className={cn(
                      "flex items-center gap-2 text-[13px]",
                      cur ? "font-semibold" : "font-medium",
                      !cur && !doneArr[i] && "text-muted-foreground"
                    )}
                  >
                    <StepBadge n={n} done={doneArr[i] && !cur} current={cur} className="size-5 text-[11px]" />
                    <span className="truncate">{label}</span>
                  </span>
                </button>
              </li>
            );
          })}
        </ol>

        {step > 1 && (
          <div className="flex flex-wrap items-center gap-2 text-[13px] text-muted-foreground">
            {summaryChips.map((c) => (
              <button
                key={c.k}
                type="button"
                onClick={() => goTo(c.go)}
                className="inline-flex h-7 items-center gap-1.5 whitespace-nowrap rounded-full border border-border bg-card px-2.5 transition-colors hover:border-primary"
              >
                <span>{c.k}</span>
                <span className="font-semibold text-foreground">{c.v}</span>
              </button>
            ))}
            {result && step < 4 && (
              <span className="ml-auto min-w-0 leading-5 sm:whitespace-nowrap">
                <span className="mr-1.5 inline-block size-2 rounded-full bg-brand align-middle" />
                Live estimate <strong className="text-foreground tabular-nums">{fmt(result.netUsableBytes)}</strong> usable ·{" "}
                <strong className="text-foreground tabular-nums">{formatLicenseTiB(result.netUsableBytes)}</strong> to license
                {perf && (
                  <>
                    {" "}
                    · est. <strong className="text-foreground tabular-nums">{formatGBps(perf.read)}</strong> read over TCP
                    {perf.alt && (
                      <>
                        , <strong className="text-foreground tabular-nums">{formatGBps(perf.alt.read)}</strong> over RDMA
                      </>
                    )}{" "}
                    <span className="italic">(not guaranteed)</span>
                  </>
                )}
              </span>
            )}
          </div>
        )}

        {step === 1 && (
          <WizardCard
            key="s1"
            label="Step 1 of 4"
            title="Confirm your hardware"
            intro="Total nodes across all sites, and the data drives in each node. Metadata and boot drives don't count."
          >
            <div className="flex flex-col gap-2.5">
              {hwChecks.map((c) => (
                <div
                  key={c.label}
                  className={cn(
                    "flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border px-3.5 py-3",
                    c.ok ? "border-brand/50 bg-brand/[0.06]" : "border-border bg-card"
                  )}
                >
                  <span
                    className={cn(
                      "inline-flex size-[22px] shrink-0 items-center justify-center rounded-full",
                      c.ok ? "bg-brand text-brand-foreground" : "bg-muted text-muted-foreground"
                    )}
                  >
                    {c.ok ? <CheckIcon className="size-3" strokeWidth={3.5} /> : <span className="size-1.5 rounded-full bg-current" />}
                  </span>
                  <span className="flex-1 font-medium">
                    {c.label}: {c.ok ? c.value : "enter above"}
                  </span>
                  <span className="text-[13px] text-muted-foreground">{c.hint}</span>
                </div>
              ))}
            </div>
            <p className="text-[13px] text-muted-foreground">
              Hardware is set in the bar above; change it there at any time. Not sure what a node holds? Pick a typical
              node
              {features.hardware ? (
                <>
                  , or open the{" "}
                  <Link href="/hardwarespec" className="font-medium text-primary underline underline-offset-2">
                    Hardware guide
                  </Link>
                </>
              ) : null}
              .
            </p>
            <div className="flex flex-wrap items-baseline gap-2 border-t border-border pt-5">
              <span className="text-muted-foreground">Raw capacity</span>
              <span className="text-[22px] font-semibold tracking-[-0.01em] tabular-nums">{rawPreview}</span>
              <span className="text-[13px] text-muted-foreground">before protection and the stop-write reserve</span>
            </div>
          </WizardCard>
        )}

        {step === 2 && (
          <WizardCard
            key="s2"
            label="Step 2 of 4"
            title={`How are the ${input.nodes} nodes spread across sites?`}
            intro="The topology decides which protection policies are available."
          >
            <div className="grid gap-3 sm:grid-cols-2 md:grid-cols-4">
              {DC_VALUES.map((v) => {
                const sel = dcCount === v;
                return (
                  <button
                    key={v}
                    type="button"
                    onClick={() => handleDcChange(v)}
                    className={cn(
                      "flex flex-col gap-3.5 rounded-[14px] border-[1.5px] p-[18px] text-left transition-colors",
                      sel ? "border-primary bg-primary/5" : UNSELECTED
                    )}
                  >
                    <span className="flex items-center justify-between">
                      <span className="text-base font-semibold">{DC_CARDS[v].title}</span>
                      <Radio selected={sel} />
                    </span>
                    <span className="flex gap-1.5" aria-hidden>
                      {siteDots(v).map((count, i) => (
                        <span key={i} className="flex min-h-10 flex-1 flex-wrap content-start gap-[3px] rounded-lg bg-muted p-1.5">
                          {Array.from({ length: count }, (_, j) => (
                            <span key={j} className="size-2 rounded-[2px] bg-primary" />
                          ))}
                        </span>
                      ))}
                    </span>
                    <span className="flex flex-col gap-0.5">
                      <span className="text-[13px] font-medium">
                        {v === 1 ? (
                          `${input.nodes} nodes`
                        ) : splitsEvenly(input.nodes, v) ? (
                          perDcLabel(v)
                        ) : (
                          <span className="text-amber-700 dark:text-amber-300">{perDcLabel(v)}</span>
                        )}
                      </span>
                      <span className="text-xs leading-4 text-muted-foreground">{DC_CARDS[v].sub}</span>
                    </span>
                  </button>
                );
              })}
            </div>
            {unevenWarning}
          </WizardCard>
        )}

        {step === 3 && (
          <WizardCard
            key="s3"
            label="Step 3 of 4"
            title="How should data be protected?"
            intro={
              <>
                {dcCount >= 3
                  ? `${dcCount === 3 ? "Three" : "Four"} sites use distributed erasure coding.`
                  : "Replication is simple; erasure coding gives you far more usable space."}{" "}
                <button
                  type="button"
                  onClick={() => setExplain((v) => !v)}
                  className="font-medium text-primary underline underline-offset-[3px]"
                >
                  {explain ? "Hide explanation" : "What's the difference?"}
                </button>
              </>
            }
          >
            {explain && (
              <div className="grid gap-2.5 text-[13px] leading-[18px] text-ink-soft sm:grid-cols-3">
                <div className="rounded-[10px] bg-muted px-3.5 py-3">
                  <strong>Replication (RF)</strong>
                  <br />N full copies of every object. RF3 = 33% usable. Easy to reason about; expensive at scale.
                </div>
                <div className="rounded-[10px] bg-muted px-3.5 py-3">
                  <strong>Erasure coding (k+m)</strong>
                  <br />Objects split into k data + m parity fragments on different nodes. Survives m failures with k/(k+m) usable.
                </div>
                <div className="rounded-[10px] bg-muted px-3.5 py-3">
                  <strong>Stop-write threshold</strong>
                  <br />HyperStore stops writes at 90% disk fill, so the final figure is 90% of the policy-usable capacity.
                </div>
              </div>
            )}
            {available.length === 0 && (
              <div className="rounded-xl border border-destructive/30 bg-destructive/5 px-4 py-3.5 text-destructive">
                {noPolicyMsg}{" "}
                <button type="button" onClick={() => goTo(1)} className="font-semibold underline">
                  Change hardware
                </button>
              </div>
            )}
            {policyCards(true)}
            {available.includes(input.policyType) && (
              <div className="flex flex-col gap-3 border-t border-border pt-[22px]">{protectionConfig(true)}</div>
            )}
          </WizardCard>
        )}

        {step === 4 && (
          <section key="s4" className="grid grid-cols-1 gap-4 animate-in fade-in slide-in-from-right-2 duration-200 md:grid-cols-[minmax(0,1fr)_300px]">
            <div className="flex min-w-0 flex-col gap-5 rounded-[18px] border border-brand/50 bg-card px-5 py-7 shadow-[0_1px_3px_rgb(0_0_0/0.05)] sm:px-8">
              <div className="flex flex-wrap-reverse items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-xs font-semibold uppercase tracking-[0.06em] text-muted-foreground">
                    Step 4 of 4 · Result
                  </div>
                  <div className="mt-3.5 text-[13px] text-muted-foreground">Net usable (writable) capacity</div>
                  <div className="whitespace-nowrap text-[40px] font-semibold leading-[48px] tracking-[-0.035em] tabular-nums sm:text-[52px] sm:leading-[56px]">
                    {result ? fmt(result.netUsableBytes) : "—"}
                  </div>
                  <div className="mt-1 text-[13px] text-muted-foreground">at the 90% stop-write threshold</div>
                  {result && (
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      <LicenseBadge bytes={result.netUsableBytes} />
                      <ThroughputBadge estimate={perf} />
                    </div>
                  )}
                </div>
                <Segmented options={UNITS} value={displayUnit} onChange={setDisplayUnit} buttonClassName="h-[26px]" />
              </div>
              {result ? (
                <>
                  <CapacityBreakdown result={result} unit={displayUnit} isEc={isEc} size={150} />
                  <CapacityStepsBar result={result} unit={displayUnit} height={130} />
                  <WarningsWithFixes warnings={result.warnings} fixes={fixes} onFix={applyFix} />
                </>
              ) : (
                <p className="text-[13px] text-muted-foreground">Complete the earlier steps to see a result.</p>
              )}
              <label className="flex flex-col gap-2 border-t border-border pt-[18px]">
                <span className="font-medium">
                  Notes <span className="font-normal text-muted-foreground">(optional, saved with the sizing)</span>
                </span>
                <textarea
                  rows={2}
                  placeholder="e.g. Production S3 cluster, planned expansion Q3 2027"
                  value={notes}
                  onChange={(e) => {
                    setNotes(e.target.value);
                    setSavedFresh(false);
                  }}
                  className={TEXTAREA}
                />
              </label>
            </div>
            <div className="flex flex-col gap-3">
              <div className="flex flex-col gap-3 rounded-2xl border border-border/70 bg-card px-5 py-[18px] text-[13px]">
                <div className="font-semibold">Configuration</div>
                {reviewRows.map((row) => (
                  <div key={row.k} className="flex items-start justify-between gap-2.5 border-t border-muted pt-2.5">
                    <span className="whitespace-nowrap text-muted-foreground">{row.k}</span>
                    <span className="flex items-center gap-2 text-right font-medium">
                      <span>{row.v}</span>
                      <button
                        type="button"
                        onClick={() => goTo(row.go)}
                        aria-label={`Edit ${row.k.toLowerCase()}`}
                        className="text-xs font-medium text-muted-foreground underline underline-offset-2 hover:text-foreground"
                      >
                        Edit
                      </button>
                    </span>
                  </div>
                ))}
              </div>
              {savedFresh ? (
                <SavedInlineCard info={editContext ? null : savedInfo} onOpen={openSaved} />
              ) : (
                <div className="flex flex-col gap-2.5 rounded-2xl border border-border/70 bg-card px-5 py-[18px]">
                  <button type="button" disabled={!result || isPending} onClick={() => handleSave("inline")} className={cn(PRIMARY_BTN, "w-full")}>
                    <Link2Icon className="size-4" />
                    {isPending ? "Saving…" : editContext ? "Save changes" : "Save & share"}
                  </button>
                  <p className="text-xs leading-4 text-muted-foreground">
                    {editContext
                      ? "Updates the existing link; your codes stay the same."
                      : "Creates a link, a 6-digit share code for viewers and a private edit code for you."}
                  </p>
                </div>
              )}
            </div>
          </section>
        )}

        {step < 4 && (
          <div className="flex items-center gap-3">
            {step > 1 && (
              <button
                type="button"
                onClick={() => goTo((step - 1) as Step)}
                className="inline-flex h-11 items-center gap-1.5 rounded-[10px] border border-border bg-card px-4 font-medium transition-colors hover:bg-muted"
              >
                <ArrowLeftIcon className="size-4" />
                Back
              </button>
            )}
            <span className="text-[13px] text-muted-foreground">{nextReason}</span>
            <button
              type="button"
              disabled={!valid[step - 1]}
              onClick={() => goTo((step + 1) as Step)}
              className={cn(PRIMARY_BTN, "ml-auto px-5")}
            >
              {step === 3 ? "See result" : "Continue"}
              <ArrowRightIcon className="size-4" />
            </button>
          </div>
        )}
        {saveDialog}
      </div>
      </div>
    );
  }

  // ── guided page mode ──────────────────────────────────────────────────────
  const doneFlags = [step1Done, step2Done, step3Done];
  const nextHint = !step1Done
    ? "fill in nodes, drives per node and drive size in the bar above. Not sure? Pick a typical node."
    : !step2Done
      ? !evenSplit
        ? `use ${nodeFixes.join(" or ")} nodes so every data center gets the same number.`
        : available.length === 0
        ? "this node count is too small for any policy here. Replication needs 3 nodes, erasure coding 5 (10 for two sites)."
        : "pick a protection policy. The recommended one balances efficiency and safety for your node count."
      : "confirm the scheme, then save to get a shareable link.";
  const dcInline: Record<Dc, [string, string]> = {
    1: ["Single site", "all nodes in one DC"],
    2: ["Two sites", step1Done ? perDcLabel(2) : "mirrored or split copies"],
    3: ["Three sites", step1Done ? perDcLabel(3) : "survives a full DC loss"],
    4: ["Four sites", step1Done ? perDcLabel(4) : "lowest overhead per site"],
  };

  return (
    <div className="flex flex-col gap-6">
      {chrome}
    <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_400px]">
      <div className="flex flex-col gap-3">
        <div className="flex items-center justify-between gap-2 px-0.5 text-xs text-muted-foreground">
          <span className="font-semibold text-foreground">Protection</span>
          <span className="flex items-center gap-2 whitespace-nowrap">
            {doneFlags.filter(Boolean).length} of 3 done
            <span className="flex gap-1">
              {doneFlags.map((d, i) => (
                <span key={i} className={cn("h-1 w-[22px] rounded-sm", d ? "bg-brand" : "bg-border")} />
              ))}
            </span>
          </span>
        </div>

        <StepSection
          n={2}
          title="Data protection"
          summary={
            step2Done
              ? `${POLICY_LABELS_SHORT[input.policyType]} across ${dcCount === 1 ? "1 data center" : `${dcCount} data centers`}`
              : step1Done
                ? "Choose topology and how data is protected"
                : "Unlocks after hardware"
          }
          done={step2Done}
          unlocked={step1Done}
          className="gap-[18px]"
        >
          <div className="flex flex-col gap-2">
            <div className="text-[13px] font-medium">
              Data centers <span className="font-normal text-muted-foreground">· same nodes per site</span>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <div className="grid grid-cols-[repeat(4,56px)] gap-1 sm:grid-cols-[repeat(4,64px)]">
                {DC_VALUES.map((v) => (
                  <button
                    key={v}
                    type="button"
                    aria-pressed={dcCount === v}
                    aria-label={dcInline[v][0]}
                    title={dcInline[v][0]}
                    onClick={() => handleDcChange(v)}
                    className={cn(
                      "h-9 rounded-[9px] border-[1.5px] font-semibold tabular-nums transition-colors",
                      dcCount === v ? "border-primary bg-primary/[0.06] text-foreground" : "border-border bg-card text-muted-foreground hover:border-primary/40"
                    )}
                  >
                    {v}
                  </button>
                ))}
              </div>
              <span className={cn("text-[13px]", step1Done && !evenSplit ? "text-amber-700 dark:text-amber-300" : "text-muted-foreground")}>
                <strong className="text-foreground">{dcInline[dcCount][0]}</strong> · {dcInline[dcCount][1]}
              </span>
            </div>
            {unevenWarning}
          </div>
          <div className="flex flex-col gap-2">
            <div className="flex items-center gap-1.5 text-[13px] font-medium">
              Protection policy
              <InfoButton label="About replication and erasure coding" onClick={() => setTip(tip === "policy" ? null : "policy")} />
            </div>
            {tip === "policy" && (
              <div className="grid gap-2.5 sm:grid-cols-2">
                <TipBox>
                  <strong>Replication (RF)</strong> stores N full copies of every object. Simple and fast to rebuild,
                  but RF3 uses 3× the raw capacity.
                </TipBox>
                <TipBox>
                  <strong>Erasure coding (k+m)</strong> splits each object into k data and m parity fragments across
                  nodes. Any m fragments can be lost. Far more efficient at scale.
                </TipBox>
              </div>
            )}
            {policyCards(false)}
          </div>
        </StepSection>

        <StepSection
          n={3}
          title={isEc ? "Erasure coding scheme" : "Replication factor"}
          summary={
            step3Done
              ? isEc
                ? `${ecK}+${ecM} · ${Math.round((ecK / (ecK + ecM)) * 100)}% usable`
                : input.policyType === "RF_1DC"
                  ? `RF${input.rfCopies ?? 3}`
                  : `${input.rfCopiesDc1 ?? 2}+${input.rfCopiesDc2 ?? 1} copies across 2 DCs`
              : step2Done
                ? "Tune the scheme for this policy"
                : "Unlocks after data protection"
          }
          done={step3Done}
          unlocked={step2Done}
        >
          {protectionConfig(false)}
        </StepSection>

        <section className="flex flex-col gap-2.5 rounded-2xl border border-border/70 bg-card px-[22px] py-[18px] shadow-[0_1px_2px_rgb(0_0_0/0.04)]">
          <div className="flex items-center justify-between">
            <label htmlFor="notes" className="text-[15px] font-semibold">Notes</label>
            <span className="text-xs text-muted-foreground">Optional · saved with the configuration</span>
          </div>
          <textarea
            id="notes"
            rows={2}
            placeholder="e.g. Production S3 cluster, planned expansion Q3 2027"
            value={notes}
            onChange={(e) => {
              setNotes(e.target.value);
              setSavedFresh(false);
            }}
            className={TEXTAREA}
          />
        </section>
      </div>

      <aside className="flex flex-col gap-3 lg:sticky lg:top-[84px]">
        <ResultsPanel
          result={result}
          input={input}
          displayUnit={displayUnit}
          onDisplayUnitChange={setDisplayUnit}
          emptyHint={emptyHint}
          fixes={fixes}
          onFix={applyFix}
          rail
          footer={
            <>
              <button type="button" onClick={() => handleSave("dialog")} disabled={isPending} className={cn(PRIMARY_BTN, "w-full")}>
                <Link2Icon className="size-4" />
                {isPending ? "Saving…" : editContext ? "Save changes" : "Save & get shareable link"}
              </button>
              <p className="text-center text-xs text-muted-foreground">
                {editContext
                  ? "Updates the existing link; your codes stay the same."
                  : "You'll get a link plus a share code and an edit code."}
              </p>
            </>
          }
        />
        {!result && (
          <div className="flex gap-2.5 rounded-xl border border-brand/40 bg-brand/[0.08] px-3.5 py-3 text-[13px] leading-[18px]">
            <LightbulbIcon className="mt-0.5 size-3.5 shrink-0 text-brand-ink" />
            <span>
              <strong>Next:</strong> {nextHint}
            </span>
          </div>
        )}
      </aside>
      {saveDialog}
    </div>
    </div>
  );
}

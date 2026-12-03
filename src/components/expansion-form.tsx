"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { CheckIcon, GaugeIcon, InfoIcon, Link2Icon, TriangleAlertIcon } from "lucide-react";

import { cn } from "@/lib/utils";
import { loadConfigByCode } from "@/app/actions";
import { NumberField, WarningBox } from "@/components/sizer-ui";
import { ExpansionCompareChart } from "@/components/charts/ExpansionCompareChart";
import { ExpansionSourceDonut } from "@/components/charts/ExpansionSourceDonut";
import {
  availableEcSchemes,
  availablePolicies,
  evenNodeOptions,
  formatBytes,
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
];

const SELECTED = "border-primary bg-primary/[0.06]";
const UNSELECTED = "border-border bg-card hover:border-primary/40";

function Card({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <section className={cn("flex flex-col rounded-2xl border border-border/70 bg-card shadow-[0_1px_2px_rgb(0_0_0/0.04)]", className)}>
      {children}
    </section>
  );
}

function CardHead({ badge, title, summary }: { badge: React.ReactNode; title: string; summary: string }) {
  return (
    <div className="flex items-center gap-3 px-[22px] pt-[18px]">
      {badge}
      <div className="min-w-0 flex-1">
        <div className="text-[15px] font-semibold">{title}</div>
        <div className="truncate text-[13px] text-muted-foreground">{summary}</div>
      </div>
    </div>
  );
}

function FieldLabel({ children }: { children: React.ReactNode }) {
  return <span className="whitespace-nowrap text-[13px] font-medium">{children}</span>;
}

function Chip({ selected, onClick, children, className }: { selected: boolean; onClick: () => void; children: React.ReactNode; className?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={selected}
      className={cn("rounded-lg border-[1.5px] transition-colors", selected ? SELECTED : UNSELECTED, className)}
    >
      {children}
    </button>
  );
}

function QuickChip({ onClick, children }: { onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="h-[26px] whitespace-nowrap rounded-full border border-border bg-card px-2.5 text-xs font-medium transition-colors hover:border-primary"
    >
      {children}
    </button>
  );
}

function SmallNumber({ value, onChange, min, className }: { value: number; onChange: (n: number) => void; min: number; className?: string }) {
  return (
    <input
      type="number"
      min={min}
      value={value || ""}
      onChange={(e) => onChange(Number(e.target.value) || 0)}
      className={cn(
        "rounded-md border border-border bg-card text-center text-[13px] font-semibold tabular-nums outline-none focus:border-brand focus:ring-2 focus:ring-brand/30 [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none",
        className
      )}
    />
  );
}

function UnitToggle({ value, onChange, size = "sm" }: { value: DriveSizeUnit; onChange: (u: DriveSizeUnit) => void; size?: "sm" | "field" }) {
  return (
    <div className={cn("flex gap-0.5", size === "sm" ? "rounded-lg bg-muted p-0.5" : "border-l border-border p-1")}>
      {UNITS.map((u) => (
        <button
          key={u}
          type="button"
          onClick={() => onChange(u)}
          aria-pressed={value === u}
          className={cn(
            "font-semibold transition-colors",
            size === "sm" ? "h-6 rounded-md px-[9px] text-xs" : "h-[34px] rounded-[7px] px-2 text-xs",
            value === u
              ? size === "sm"
                ? "bg-card text-foreground shadow-[0_1px_2px_rgb(0_0_0/0.08)]"
                : "bg-primary text-primary-foreground"
              : "text-muted-foreground hover:text-foreground"
          )}
        >
          {u}
        </button>
      ))}
    </div>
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

export function ExpansionForm({ initial }: { initial?: ExpansionPlan }) {
  const [plan, setPlan] = useState<ExpansionPlan>(initial ?? EMPTY_PLAN);
  const [displayUnit, setDisplayUnit] = useState<DriveSizeUnit>(plan.unit);
  const [loadOpen, setLoadOpen] = useState(false);
  const [code, setCode] = useState("");
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isLoading, startLoad] = useTransition();
  const [shared, setShared] = useState(false);

  const x = computeExpansion(plan);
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

  function loadSaved() {
    setLoadError(null);
    startLoad(async () => {
      const res = await loadConfigByCode(code.trim());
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
  const curIssue = currentClusterIssue(plan);
  const currentFixes = plan.cNodes > 0 && !x.currentSplitOk ? evenNodeOptions(plan.cNodes, plan.dc) : [];
  const addFixes = evenAddOptions(plan);
  const policyMeta = (p: PolicyType) => {
    const min = POLICY_MIN_NODES[p];
    if (plan.cNodes > 0 && plan.cNodes < min) return `needs ≥ ${min} nodes`;
    return isEcPolicy(p) ? "erasure coding" : "replication";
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
    ? curIssue ?? "Fill in the current cluster (hardware and the protection policy it runs) to get a baseline."
    : x.addOk && !x.totalSplitOk
      ? `Add nodes in multiples of ${plan.dc} so every data center keeps the same number of nodes.`
      : "Now add the nodes you plan to buy. The gain appears here as you type.";

  const curSummary = x.curOk
    ? `${plan.cNodes} nodes · ${plan.cDrives} × ${plan.cSize} ${plan.unit} · ${policyName(plan)}`
    : "What is running today";
  const addSummary = x.addOk
    ? `+${plan.aNodes} nodes · ${plan.aDrives} × ${plan.aSize} ${plan.unit}`
    : x.curOk
      ? "Hardware you plan to add"
      : "Describe the current cluster first";

  return (
    <div className="flex flex-col gap-6">
      {/* Load a saved sizing */}
      <div className="-mt-2 flex justify-end">
        {loadOpen ? (
          <form
            className="flex flex-col items-end gap-1"
            onSubmit={(e) => {
              e.preventDefault();
              loadSaved();
            }}
          >
            <div className="flex items-center gap-2">
              <input
                autoFocus
                inputMode="numeric"
                maxLength={6}
                placeholder="6-digit code"
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                aria-label="Share or edit code of a saved sizing"
                className="h-8 w-[130px] rounded-lg border border-border bg-card px-3 text-center font-mono text-[13px] tracking-[0.2em] outline-none focus:border-brand focus:ring-[3px] focus:ring-brand/30"
              />
              <button
                type="submit"
                disabled={code.length !== 6 || isLoading}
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
      </div>

      <div className="grid items-start gap-4 md:grid-cols-2">
        {/* A · Current cluster */}
        <Card>
          <CardHead
            badge={
              <span className="inline-flex size-7 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-bold text-primary-foreground">
                A
              </span>
            }
            title="Current cluster"
            summary={curSummary}
          />
          <div className="flex flex-col gap-[18px] px-[22px] pb-[22px] pt-[18px]">
            <div className="grid grid-cols-3 gap-2.5">
              <label className="flex flex-col gap-1.5">
                <FieldLabel>Nodes</FieldLabel>
                <NumberField min={1} placeholder="9" value={plan.cNodes} onChange={(n) => set({ cNodes: n })} />
              </label>
              <label className="flex flex-col gap-1.5">
                <FieldLabel>Drives / node</FieldLabel>
                <NumberField min={1} placeholder="12" value={plan.cDrives} onChange={(n) => set({ cDrives: n })} />
              </label>
              <div className="flex flex-col gap-1.5">
                <FieldLabel>Drive size</FieldLabel>
                <div className="flex h-11 overflow-hidden rounded-[10px] border border-border bg-card shadow-[0_1px_2px_rgb(0_0_0/0.04)] focus-within:border-brand focus-within:ring-[3px] focus-within:ring-brand/30">
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    placeholder="16"
                    aria-label="Current drive size"
                    value={plan.cSize || ""}
                    onChange={(e) => set({ cSize: Number(e.target.value) || 0 })}
                    className="min-w-0 flex-1 bg-transparent px-3 text-lg font-medium tabular-nums outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                  />
                  <UnitToggle value={plan.unit} onChange={setUnit} size="field" />
                </div>
              </div>
            </div>

            <div className="flex flex-col gap-2">
              <FieldLabel>Data centers</FieldLabel>
              <div className="flex gap-0.5 rounded-[10px] bg-muted p-[3px]">
                {DCS.map((v) => (
                  <button
                    key={v}
                    type="button"
                    onClick={() => selectDc(v)}
                    aria-pressed={plan.dc === v}
                    className={cn(
                      "h-[34px] flex-1 rounded-lg text-[13px] font-semibold transition-colors",
                      plan.dc === v ? "bg-card text-foreground shadow-[0_1px_2px_rgb(0_0_0/0.08)]" : "text-muted-foreground hover:text-foreground"
                    )}
                  >
                    {v === 1 ? "1 DC" : `${v} DCs`}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-col gap-2">
              <FieldLabel>Protection policy in use</FieldLabel>
              {currentFixes.length > 0 ? (
                <WarningBox>
                  <span className="flex flex-col gap-2">
                    <span>
                      <strong>
                        {plan.cNodes} nodes can&apos;t be split evenly across {plan.dc} data centers.
                      </strong>{" "}
                      Every DC needs the same number of nodes.
                    </span>
                    <FixButtons
                      options={currentFixes}
                      label={(n) => `Use ${n} nodes · ${n / plan.dc} per DC`}
                      onPick={(n) => set({ cNodes: n })}
                    />
                  </span>
                </WarningBox>
              ) : (
                plan.cNodes > 0 &&
                x.available.length === 0 && (
                  <div className="rounded-[10px] border border-destructive/30 bg-destructive/5 px-3 py-2.5 text-[13px] text-destructive">
                    {plan.dc === 1
                      ? "Erasure coding needs at least 5 nodes and replication at least 3."
                      : plan.dc === 2
                        ? "EC Replicated needs at least 10 nodes and replication at least 3."
                        : "EC Distributed needs at least 6 nodes."}
                  </div>
                )
              )}
              <div className="flex flex-col gap-1.5">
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
                        "flex items-center gap-3 rounded-[10px] border-[1.5px] px-3 py-2.5 text-left transition-colors",
                        sel ? SELECTED : UNSELECTED,
                        !enabled && "cursor-not-allowed opacity-50 hover:border-border"
                      )}
                    >
                      <span
                        className={cn(
                          "flex size-4 shrink-0 items-center justify-center rounded-full border-[1.5px]",
                          sel ? "border-primary" : "border-[oklch(0.8_0.01_255)]"
                        )}
                      >
                        {sel && <span className="size-[7px] rounded-full bg-primary" />}
                      </span>
                      <span className="min-w-0 flex-1 whitespace-nowrap font-semibold">{POLICY_LABELS_SHORT[p]}</span>
                      <span className="whitespace-nowrap text-xs text-muted-foreground">{policyMeta(p)}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {isEc && (
              <div className="flex flex-col gap-2">
                <FieldLabel>EC scheme in use</FieldLabel>
                <div className="flex flex-wrap gap-1.5">
                  {curSchemes.map((s) => (
                    <Chip
                      key={s.label}
                      selected={s.k === plan.ecK && s.m === plan.ecM}
                      onClick={() => set({ ecK: s.k, ecM: s.m, changeScheme: false, nEcK: null, nEcM: null })}
                      className="h-8 px-3 font-mono text-[13px] font-semibold"
                    >
                      {s.label}
                    </Chip>
                  ))}
                  <div className="flex h-8 items-center gap-1.5 rounded-lg border-[1.5px] border-dashed border-[oklch(0.8_0.01_255)] pl-2.5 pr-1.5">
                    <span className="text-xs text-muted-foreground">other</span>
                    <SmallNumber min={3} value={plan.ecK} onChange={(n) => set({ ecK: n })} className="h-6 w-[34px]" />
                    <span className="text-muted-foreground">+</span>
                    <SmallNumber min={2} value={plan.ecM} onChange={(n) => set({ ecM: n })} className="h-6 w-[34px]" />
                  </div>
                </div>
              </div>
            )}
            {plan.policy === "RF_1DC" && (
              <label className="flex items-center gap-3">
                <FieldLabel>Replica count</FieldLabel>
                <SmallNumber min={3} value={plan.rfCopies} onChange={(n) => set({ rfCopies: n })} className="h-9 w-20 text-[15px]" />
              </label>
            )}
            {plan.policy === "RF_2DC" && (
              <div className="flex flex-wrap items-center gap-4">
                <label className="flex items-center gap-2.5">
                  <FieldLabel>Copies DC1</FieldLabel>
                  <SmallNumber min={1} value={plan.rfDc1} onChange={(n) => set({ rfDc1: n })} className="h-9 w-[70px] text-[15px]" />
                </label>
                <label className="flex items-center gap-2.5">
                  <FieldLabel>Copies DC2</FieldLabel>
                  <SmallNumber min={1} value={plan.rfDc2} onChange={(n) => set({ rfDc2: n })} className="h-9 w-[70px] text-[15px]" />
                </label>
              </div>
            )}

            <div className="flex items-baseline justify-between gap-2 border-t border-border pt-3.5 text-[13px] text-muted-foreground">
              <span className="whitespace-nowrap">Net usable today</span>
              <span className="text-lg font-semibold text-foreground tabular-nums">{before ? fmt(before.netUsableBytes) : "—"}</span>
            </div>
          </div>
        </Card>

        {/* + · Nodes to add */}
        <Card
          className={cn(
            "transition-opacity duration-200",
            x.addOk ? "border-brand/60" : "",
            !x.curOk && "pointer-events-none opacity-55"
          )}
        >
          <div inert={!x.curOk} className="contents">
            <CardHead
              badge={
                <span className="inline-flex size-7 shrink-0 items-center justify-center rounded-full bg-brand text-sm font-bold text-foreground">
                  +
                </span>
              }
              title="Nodes to add"
              summary={addSummary}
            />
            <div className="flex flex-col gap-[18px] px-[22px] pb-[22px] pt-[18px]">
              <div className="grid grid-cols-3 gap-2.5">
                <label className="flex flex-col gap-1.5">
                  <FieldLabel>New nodes</FieldLabel>
                  <NumberField min={1} placeholder={String(plan.dc === 1 ? 3 : plan.dc)} value={plan.aNodes} onChange={(n) => set({ aNodes: n })} />
                </label>
                <label className="flex flex-col gap-1.5">
                  <FieldLabel>Drives / node</FieldLabel>
                  <NumberField min={1} placeholder={String(plan.cDrives || 12)} value={plan.aDrives} onChange={(n) => set({ aDrives: n })} />
                </label>
                <label className="flex flex-col gap-1.5">
                  <FieldLabel>Drive size ({plan.unit})</FieldLabel>
                  <NumberField min={0} step="0.01" placeholder={String(plan.cSize || 16)} value={plan.aSize} onChange={(n) => set({ aSize: n })} />
                </label>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                <span className="whitespace-nowrap">Quick fill:</span>
                <QuickChip onClick={() => set({ aDrives: plan.cDrives, aSize: plan.cSize })}>Same as current nodes</QuickChip>
                {ADD_PRESETS.map((p) => (
                  <QuickChip key={p.label} onClick={() => set({ aDrives: p.drives, aSize: p.size })}>
                    {p.label}
                  </QuickChip>
                ))}
              </div>

              {addFixes.length > 0 && (
                <WarningBox>
                  <span className="flex flex-col gap-2">
                    <span>
                      <strong>
                        {x.totalNodes} nodes in total can&apos;t be split evenly across {plan.dc} data centers.
                      </strong>{" "}
                      Add the same number of nodes to every DC.
                    </span>
                    <FixButtons
                      options={addFixes}
                      label={(n) => `Add ${n} nodes · ${n / plan.dc} per DC`}
                      onPick={(n) => set({ aNodes: n })}
                    />
                  </span>
                </WarningBox>
              )}

              {isEc && x.curOk && (
                <div className="flex flex-col gap-2.5 rounded-xl bg-muted/60 p-3.5">
                  <div className="flex items-center justify-between gap-2.5">
                    <div>
                      <div className="text-[13px] font-semibold">Change the EC scheme after expanding?</div>
                      <div className="text-xs text-muted-foreground">
                        {x.addOk ? `${x.totalNodes} nodes after expansion allow wider schemes` : "Wider schemes become possible with more nodes"}
                      </div>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={plan.changeScheme}
                      aria-label="Change the EC scheme after expanding"
                      onClick={toggleSchemeChange}
                      className={cn(
                        "relative h-6 w-10 shrink-0 rounded-full transition-colors",
                        plan.changeScheme ? "bg-primary" : "bg-[oklch(0.85_0.01_255)]"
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
                            <Chip
                              key={s.label}
                              selected={plan.nEcK === s.k && plan.nEcM === s.m}
                              onClick={() => set({ nEcK: s.k, nEcM: s.m })}
                              className="flex flex-col items-start gap-0.5 px-2.5 py-1.5 text-left"
                            >
                              <span className="flex items-center gap-[5px] font-mono text-[13px] font-semibold">
                                {current ? `${s.label} (current)` : s.label}
                                {x.suggested?.label === s.label && <span className="size-1.5 rounded-full bg-brand" />}
                              </span>
                              <span className="text-[11px] text-muted-foreground">{Math.round((s.k / (s.k + s.m)) * 100)}% usable</span>
                            </Chip>
                          );
                        })}
                      </div>
                      <p className="text-xs leading-4 text-muted-foreground">
                        Existing data stays on the old scheme until re-protected; new buckets or a storage-policy migration use the
                        new one. Capacity below assumes the whole cluster on the new scheme.
                      </p>
                    </div>
                  )}
                </div>
              )}

              <div className="flex items-baseline justify-between gap-2 border-t border-border pt-3.5 text-[13px] text-muted-foreground">
                <span className="whitespace-nowrap">Raw capacity added</span>
                <span className="text-lg font-semibold text-foreground tabular-nums">
                  {x.addOk ? formatBytes(x.rawAdd, plan.unit) : "—"}
                </span>
              </div>
            </div>
          </div>
        </Card>
      </div>

      {/* Result */}
      <section
        className={cn(
          "overflow-hidden rounded-2xl border bg-card shadow-[0_1px_2px_rgb(0_0_0/0.04)]",
          after ? "border-brand/60" : "border-border/70"
        )}
      >
        <div className="flex items-center justify-between gap-3 border-b border-border px-[22px] py-[18px]">
          <div className="flex items-center gap-2 font-semibold">
            <GaugeIcon className="size-4 text-muted-foreground" />
            <span className="whitespace-nowrap">After expansion</span>
          </div>
          <UnitToggle value={displayUnit} onChange={setDisplayUnit} />
        </div>

        {!after || !before ? (
          <div className="flex flex-col items-center gap-2 px-[22px] py-9 text-center">
            <div className="text-[40px] font-semibold leading-[44px] tracking-[-0.03em] text-border">+ — {displayUnit}</div>
            <p className="max-w-[420px] text-[13px] text-muted-foreground">{emptyHint}</p>
          </div>
        ) : (
          <div className="grid gap-7 p-[22px] lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] animate-in fade-in duration-200">
            <div className="flex flex-col gap-5">
              <div className="grid gap-3 sm:grid-cols-3">
                <div className="rounded-xl bg-muted/60 px-4 py-3.5">
                  <div className="whitespace-nowrap text-xs text-muted-foreground">Net usable today</div>
                  <div className="mt-0.5 whitespace-nowrap text-[22px] font-semibold tracking-[-0.02em] tabular-nums">{fmt(before.netUsableBytes)}</div>
                  <div className="text-xs text-muted-foreground">
                    {plan.cNodes} nodes · {policyName(plan)}
                  </div>
                </div>
                <div className="rounded-xl border border-brand/50 bg-brand/[0.18] px-4 py-3.5">
                  <div className="text-xs font-semibold text-[oklch(0.38_0.1_124)]">Gain</div>
                  <div className="mt-0.5 whitespace-nowrap text-[22px] font-bold tracking-[-0.02em] tabular-nums">+{fmt(x.gain)}</div>
                  <div className="whitespace-nowrap text-xs text-[oklch(0.38_0.1_124)]">
                    {before.netUsableBytes > 0 ? `${Math.round((x.gain / before.netUsableBytes) * 100)}%` : ""} more writable
                  </div>
                </div>
                <div className="rounded-xl bg-primary px-4 py-3.5 text-primary-foreground">
                  <div className="whitespace-nowrap text-xs text-white/70">Net usable after</div>
                  <div className="mt-0.5 whitespace-nowrap text-[22px] font-semibold tracking-[-0.02em] tabular-nums">{fmt(after.net)}</div>
                  <div className="text-xs text-white/70">
                    {x.totalNodes} nodes · {policyName(plan, x.nK, x.nM)}
                  </div>
                </div>
              </div>

              <div>
                <div className="mb-2.5 flex items-center justify-between">
                  <span className="text-xs font-semibold text-muted-foreground">Before vs after</span>
                  <span className="flex gap-3 text-[11px] text-muted-foreground">
                    <span className="flex items-center gap-[5px]">
                      <span className="size-2 rounded-[2px] bg-[#cfd3db]" />
                      Today
                    </span>
                    <span className="flex items-center gap-[5px]">
                      <span className="size-2 rounded-[2px] bg-[#bfe13a]" />
                      Added
                    </span>
                  </span>
                </div>
                <ExpansionCompareChart
                  formatValue={fmt}
                  data={[
                    { label: "Raw", Today: before.rawBytes, Added: after.raw - before.rawBytes },
                    { label: "After RF/EC", Today: before.policyUsableBytes, Added: Math.max(0, after.policy - before.policyUsableBytes) },
                    { label: "Net usable", Today: before.netUsableBytes, Added: Math.max(0, after.net - before.netUsableBytes) },
                  ]}
                />
              </div>
            </div>

            <div className="flex flex-col gap-[18px]">
              <div>
                <div className="mb-2.5 text-xs font-semibold text-muted-foreground">Where the writable capacity comes from</div>
                <ExpansionSourceDonut
                  formatValue={fmt}
                  style={{ "--gr-donut": "112px" } as React.CSSProperties}
                  data={[
                    { name: "Existing nodes", capacity: x.existingNet },
                    { name: "New nodes", capacity: x.addedNet },
                    ...(x.schemeGain > 1 ? [{ name: schemeChangeLabel, capacity: x.schemeGain }] : []),
                  ]}
                />
              </div>

              <div className="grid grid-cols-2 gap-2 rounded-xl bg-muted/60 px-3.5 py-3 text-xs text-muted-foreground">
                <div>
                  <div>Cluster</div>
                  <div className="mt-0.5 text-[13px] font-semibold text-foreground">
                    {x.totalNodes} nodes · {plan.dc} DC{plan.dc > 1 ? `s · ${x.totalNodes / plan.dc}/DC` : ""}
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

              {notes.length > 0 && (
                <div className="flex flex-col gap-2">
                  {notes.map((n) => (
                    <div
                      key={n.text}
                      className={cn(
                        "flex gap-2.5 rounded-[10px] border px-3 py-2.5 text-[13px] leading-[18px] text-[oklch(0.35_0.03_255)]",
                        n.tone === "warn" ? "border-amber-500/40 bg-amber-500/[0.08]" : "border-brand/50 bg-brand/[0.08]"
                      )}
                    >
                      {n.tone === "warn" ? (
                        <TriangleAlertIcon className="mt-0.5 size-3.5 shrink-0 text-amber-600" />
                      ) : (
                        <InfoIcon className="mt-0.5 size-3.5 shrink-0 text-[oklch(0.45_0.12_124)]" />
                      )}
                      <span>{n.text}</span>
                    </div>
                  ))}
                </div>
              )}

              <div className="flex flex-col gap-1.5">
                <button
                  type="button"
                  onClick={sharePlan}
                  className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-[10px] bg-primary text-[15px] font-semibold text-primary-foreground transition-colors hover:bg-primary/85"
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
            </div>
          </div>
        )}
      </section>
    </div>
  );
}

"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  ServerIcon,
  ShieldCheckIcon,
  SlidersHorizontalIcon,
  NotebookPenIcon,
  Link2Icon,
  CheckCircle2Icon,
  CalculatorIcon,
} from "lucide-react";

import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectItemRich,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogBody,
  DialogFooter,
} from "@/components/ui/dialog";
import { ResultsPanel } from "@/components/results-panel";
import { CopyableField } from "@/components/copyable-field";
import { saveConfig, updateConfig } from "@/app/actions";
import {
  calculate,
  formatBytes,
  EC_PRESETS,
  availableEcSchemes,
  POLICY_LABELS_SHORT,
  DC_POLICIES,
  availablePolicies,
  type CalculationResult,
  type CalculatorInput,
  type DriveSizeUnit,
  type PolicyType,
} from "@/lib/calculator";

// Sensible structural defaults — only the numeric hardware fields start empty.
const STRUCT_DEFAULTS: Omit<CalculatorInput, "nodes" | "drivesPerNode" | "driveSize"> = {
  driveSizeUnit: "TB",
  policyType: "EC_1DC",
  rfCopies: 3,
  rfCopiesDc1: 2,
  rfCopiesDc2: 1,
  ecK: 4,
  ecM: 2,
};

const CUSTOM_EC = "custom";

const DC_OPTIONS: { value: 1 | 2 | 3; label: string; sublabel: string }[] = [
  { value: 1, label: "1", sublabel: "data center" },
  { value: 2, label: "2", sublabel: "data centers" },
  { value: 3, label: "3", sublabel: "data centers" },
];

const POLICY_DESCRIPTIONS: Record<PolicyType, string> = {
  RF_1DC: "Full copies within a single data center",
  RF_2DC: "Full copies split across two data centers",
  EC_1DC: "Data + parity fragments within a single data center",
  EC_REPLICATED_2DC: "Full EC stripe duplicated in each of two data centers",
  EC_DISTRIBUTED_3DC: "EC fragments spread across three data centers — tolerates a full DC loss",
};

const BYTES_PER_TB = 1_000_000_000_000;
const BYTES_PER_TIB = 1024 ** 4;

function dcCountFromPolicy(policy: PolicyType): 1 | 2 | 3 {
  if (policy === "RF_1DC" || policy === "EC_1DC") return 1;
  if (policy === "RF_2DC" || policy === "EC_REPLICATED_2DC") return 2;
  return 3;
}

function ecPresetKey(k?: number, m?: number) {
  const preset = EC_PRESETS.find((p) => p.k === k && p.m === m);
  return preset ? preset.label : CUSTOM_EC;
}

type EditContext = { token: string; editCode: string };

interface StepLabelProps {
  number: number;
  title: string;
  icon: React.ComponentType<{ className?: string }>;
  description?: string;
}

function StepLabel({ number, title, icon: Icon, description }: StepLabelProps) {
  return (
    <div className="flex items-start gap-3">
      <div className="flex size-6 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-bold text-primary-foreground">
        {number}
      </div>
      <div>
        <div className="flex items-center gap-1.5 font-medium">
          <Icon className="size-4 text-muted-foreground" />
          {title}
        </div>
        {description && <p className="mt-0.5 text-xs text-muted-foreground">{description}</p>}
      </div>
    </div>
  );
}

export function CalculatorForm({
  initial,
  initialNotes,
  editContext,
}: {
  initial?: CalculatorInput;
  initialNotes?: string;
  editContext?: EditContext;
}) {
  const router = useRouter();

  // Numeric hardware fields start empty (0) unless pre-filled from a saved config.
  const [input, setInput] = useState<CalculatorInput>(
    initial ?? { ...STRUCT_DEFAULTS, nodes: 0, drivesPerNode: 0, driveSize: 0 }
  );
  const [dcCount, setDcCount] = useState<1 | 2 | 3>(
    dcCountFromPolicy(initial?.policyType ?? STRUCT_DEFAULTS.policyType)
  );
  const [notes, setNotes] = useState(initialNotes ?? "");
  const [isPending, startTransition] = useTransition();
  const [savedInfo, setSavedInfo] = useState<{
    token: string;
    shareCode: string;
    editCode: string;
  } | null>(null);

  // Result is null until the user clicks Calculate.
  // In edit mode (initial provided), pre-calculate so results show immediately.
  const [result, setResult] = useState<CalculationResult | null>(
    initial ? calculate(initial) : null
  );

  const [ecCustom, setEcCustom] = useState(() => {
    const src = initial ?? { ...STRUCT_DEFAULTS, nodes: 0, drivesPerNode: 0, driveSize: 0 };
    const isEcType = src.policyType !== "RF_1DC" && src.policyType !== "RF_2DC";
    return isEcType && !EC_PRESETS.find((p) => p.k === src.ecK && p.m === src.ecM);
  });

  const isEc = input.policyType !== "RF_1DC" && input.policyType !== "RF_2DC";
  const selectedPreset = isEc
    ? ecCustom
      ? CUSTOM_EC
      : ecPresetKey(input.ecK, input.ecM)
    : CUSTOM_EC;

  const available = useMemo(
    () => availablePolicies(dcCount, input.nodes),
    [dcCount, input.nodes]
  );

  const availableSchemes = useMemo(
    () => availableEcSchemes(input.policyType, input.nodes),
    [input.policyType, input.nodes]
  );

  // Raw bytes preview for the hardware hint — computed directly, not via calculate().
  const rawBytesPreview =
    input.nodes > 0 && input.drivesPerNode > 0 && input.driveSize > 0
      ? input.nodes *
        input.drivesPerNode *
        input.driveSize *
        (input.driveSizeUnit === "TB" ? BYTES_PER_TB : BYTES_PER_TIB)
      : 0;

  const canCalculate =
    input.nodes > 0 &&
    input.drivesPerNode > 0 &&
    input.driveSize > 0 &&
    available.length > 0;

  // Any input change invalidates the current result.
  function update<K extends keyof CalculatorInput>(key: K, value: CalculatorInput[K]) {
    setResult(null);
    setInput((prev) => ({ ...prev, [key]: value }));
  }

  function handleNodesChange(nodes: number) {
    setResult(null);
    const newAvailable = availablePolicies(dcCount, nodes);
    const newSchemes = availableEcSchemes(input.policyType, nodes);
    setInput((prev) => {
      const policyType = newAvailable.includes(prev.policyType)
        ? prev.policyType
        : (newAvailable[0] ?? DC_POLICIES[dcCount][0] ?? prev.policyType);
      const schemeStillValid = newSchemes.some((s) => s.k === prev.ecK && s.m === prev.ecM);
      const firstScheme = newSchemes[0];
      return {
        ...prev,
        nodes,
        policyType,
        ecK: schemeStillValid ? prev.ecK : (firstScheme?.k ?? prev.ecK),
        ecM: schemeStillValid ? prev.ecM : (firstScheme?.m ?? prev.ecM),
      };
    });
    if (!newSchemes.some((s) => s.k === input.ecK && s.m === input.ecM)) {
      setEcCustom(false);
    }
  }

  function handleDcChange(newDc: 1 | 2 | 3) {
    if (newDc === dcCount) return;
    setResult(null);
    setDcCount(newDc);
    const newAvailable = availablePolicies(newDc, input.nodes);
    const newPolicy = newAvailable[0] ?? DC_POLICIES[newDc][0];
    if (newPolicy) {
      const newSchemes = availableEcSchemes(newPolicy, input.nodes);
      const firstScheme = newSchemes[0];
      setInput((prev) => ({
        ...prev,
        policyType: newPolicy,
        ecK: firstScheme?.k ?? prev.ecK,
        ecM: firstScheme?.m ?? prev.ecM,
      }));
      setEcCustom(false);
    }
  }

  function handlePolicyChange(policy: PolicyType) {
    setResult(null);
    setEcCustom(false);
    const newSchemes = availableEcSchemes(policy, input.nodes);
    const firstScheme = newSchemes[0];
    const defaults: Partial<CalculatorInput> = {};
    if (firstScheme) {
      defaults.ecK = firstScheme.k;
      defaults.ecM = firstScheme.m;
    } else if (policy === "EC_DISTRIBUTED_3DC") {
      defaults.ecK = 5;
      defaults.ecM = 4;
    }
    setInput((prev) => ({ ...prev, policyType: policy, ...defaults }));
  }

  function handleCalculate() {
    if (!canCalculate) return;
    setResult(calculate(input));
  }

  function handleSave() {
    startTransition(async () => {
      try {
        if (editContext) {
          const res = await updateConfig(editContext.token, editContext.editCode, {
            ...input,
            notes,
          });
          if (!res.ok) {
            toast.error("Could not save changes", { description: res.error });
            return;
          }
          toast.success("Changes saved");
        } else {
          const res = await saveConfig({ ...input, notes });
          setSavedInfo(res);
        }
      } catch (err) {
        toast.error("Could not save config", {
          description: err instanceof Error ? err.message : "Unknown error",
        });
      }
    });
  }

  return (
    <div className="flex flex-col gap-6 lg:grid lg:grid-cols-[1fr_420px]">

      {/* Results panel — first on mobile so users see the result immediately after calculating */}
      <div className="order-1 lg:order-2 lg:sticky lg:top-20 lg:self-start">
        <ResultsPanel result={result} defaultUnit={input.driveSizeUnit} />
      </div>

      {/* Form column */}
      <div className="order-2 lg:order-1 space-y-4">

        {/* Step 1 — Hardware */}
        <Card>
          <CardHeader className="pb-4">
            <StepLabel
              number={1}
              title="Hardware"
              icon={ServerIcon}
              description="Specify total nodes and drive configuration across your cluster"
            />
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div className="space-y-1.5">
                <Label htmlFor="nodes">Total nodes</Label>
                <Input
                  id="nodes"
                  type="number"
                  min={1}
                  placeholder="e.g. 9"
                  value={input.nodes === 0 ? "" : input.nodes}
                  onChange={(e) => handleNodesChange(Number(e.target.value) || 0)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="drivesPerNode">Drives / node</Label>
                <Input
                  id="drivesPerNode"
                  type="number"
                  min={1}
                  placeholder="e.g. 12"
                  value={input.drivesPerNode === 0 ? "" : input.drivesPerNode}
                  onChange={(e) => update("drivesPerNode", Number(e.target.value) || 0)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="driveSize">Drive size</Label>
                <div className="flex gap-1.5">
                  <Input
                    id="driveSize"
                    type="number"
                    min={0}
                    step="0.01"
                    placeholder="e.g. 16"
                    value={input.driveSize === 0 ? "" : input.driveSize}
                    onChange={(e) => update("driveSize", Number(e.target.value) || 0)}
                  />
                  <Select
                    value={input.driveSizeUnit}
                    onValueChange={(v) => update("driveSizeUnit", v as DriveSizeUnit)}
                  >
                    <SelectTrigger className="w-[84px]">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="TB">TB</SelectItem>
                      <SelectItem value="TiB">TiB</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
            </div>
            {rawBytesPreview > 0 && (
              <p className="text-xs text-muted-foreground">
                Total raw:{" "}
                <span className="font-medium text-foreground">
                  {formatBytes(rawBytesPreview, input.driveSizeUnit)}
                </span>{" "}
                across {input.nodes} node{input.nodes !== 1 ? "s" : ""}
              </p>
            )}
          </CardContent>
        </Card>

        {/* Step 2 — Data Protection (DC + Policy merged) */}
        <Card>
          <CardHeader className="pb-4">
            <StepLabel
              number={2}
              title="Data Protection"
              icon={ShieldCheckIcon}
              description="Select your site topology and protection scheme"
            />
          </CardHeader>
          <CardContent className="space-y-5">
            {/* DC count — segmented button group */}
            <div className="space-y-2">
              <Label>Data centers</Label>
              <div className="grid grid-cols-3 gap-2">
                {DC_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => handleDcChange(opt.value)}
                    className={cn(
                      "flex flex-col items-center rounded-lg border px-3 py-3 text-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      dcCount === opt.value
                        ? "border-primary bg-primary/10 text-primary"
                        : "border-border bg-card text-foreground hover:bg-muted/50"
                    )}
                  >
                    <span className="text-2xl font-bold leading-none">{opt.label}</span>
                    <span className="mt-1 text-xs text-muted-foreground leading-tight">
                      {opt.sublabel}
                    </span>
                  </button>
                ))}
              </div>
            </div>

            {/* Protection policy */}
            <div className="space-y-2">
              <Label>Protection policy</Label>
              {available.length === 0 ? (
                <div className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">
                  {dcCount === 1
                    ? "Erasure Coding requires at least 5 nodes; Replication (RF3) requires at least 3."
                    : dcCount === 2
                      ? "EC Replicated requires at least 10 nodes; Replication (RF3) requires at least 3."
                      : "EC Distributed requires at least 6 nodes."}
                </div>
              ) : (
                <Select
                  value={input.policyType}
                  onValueChange={(v) => handlePolicyChange(v as PolicyType)}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue>{POLICY_LABELS_SHORT[input.policyType]}</SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {DC_POLICIES[dcCount].map((policy) =>
                      available.includes(policy) ? (
                        <SelectItemRich
                          key={policy}
                          value={policy}
                          label={POLICY_LABELS_SHORT[policy]}
                          description={POLICY_DESCRIPTIONS[policy]}
                        />
                      ) : null
                    )}
                  </SelectContent>
                </Select>
              )}
            </div>
          </CardContent>
        </Card>

        {/* Step 3 — Policy Configuration */}
        {available.includes(input.policyType) && (
          <Card>
            <CardHeader className="pb-4">
              <StepLabel
                number={3}
                title="Policy Configuration"
                icon={SlidersHorizontalIcon}
                description={
                  isEc
                    ? "Choose the erasure coding scheme for this policy"
                    : "Set the replication factor for this policy"
                }
              />
            </CardHeader>
            <CardContent className="space-y-4">
              {input.policyType === "RF_1DC" && (
                <div className="space-y-1.5">
                  <Label htmlFor="rfCopies">Replica count</Label>
                  <Input
                    id="rfCopies"
                    type="number"
                    min={3}
                    className="w-36"
                    value={input.rfCopies ?? 3}
                    onChange={(e) => update("rfCopies", Number(e.target.value))}
                  />
                  <p className="text-xs text-muted-foreground">
                    Number of full copies stored across {input.nodes} nodes. Minimum 3 (RF3).
                  </p>
                </div>
              )}

              {input.policyType === "RF_2DC" && (
                <div className="space-y-3">
                  <div className="flex flex-wrap gap-4">
                    <div className="space-y-1.5">
                      <Label htmlFor="rfCopiesDc1">Copies in DC1</Label>
                      <Input
                        id="rfCopiesDc1"
                        type="number"
                        min={1}
                        className="w-36"
                        value={input.rfCopiesDc1 ?? 2}
                        onChange={(e) => update("rfCopiesDc1", Number(e.target.value))}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="rfCopiesDc2">Copies in DC2</Label>
                      <Input
                        id="rfCopiesDc2"
                        type="number"
                        min={1}
                        className="w-36"
                        value={input.rfCopiesDc2 ?? 1}
                        onChange={(e) => update("rfCopiesDc2", Number(e.target.value))}
                      />
                    </div>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Total copies: {(input.rfCopiesDc1 ?? 2) + (input.rfCopiesDc2 ?? 1)} — split
                    across 2 data centers.
                  </p>
                </div>
              )}

              {isEc && (
                <div className="space-y-4">
                  <div className="space-y-1.5">
                    <Label>EC scheme (k+m)</Label>
                    {availableSchemes.length === 0 && !ecCustom ? (
                      <div className="rounded-lg border border-border bg-muted/40 px-3 py-2.5 text-sm text-muted-foreground">
                        No preset schemes fit {input.nodes} nodes —{" "}
                        <button
                          type="button"
                          className="font-medium text-foreground underline-offset-2 hover:underline"
                          onClick={() => setEcCustom(true)}
                        >
                          enter custom values
                        </button>
                      </div>
                    ) : (
                      <Select
                        value={selectedPreset}
                        onValueChange={(v) => {
                          if (v === CUSTOM_EC) {
                            setEcCustom(true);
                            return;
                          }
                          setEcCustom(false);
                          setResult(null);
                          const preset =
                            availableSchemes.find((p) => p.label === v) ??
                            EC_PRESETS.find((p) => p.label === v);
                          if (preset) {
                            setInput((prev) => ({ ...prev, ecK: preset.k, ecM: preset.m }));
                          }
                        }}
                      >
                        <SelectTrigger className="w-52">
                          <SelectValue>
                            {ecCustom
                              ? "Custom k+m…"
                              : (availableSchemes.find(
                                  (s) => s.k === input.ecK && s.m === input.ecM
                                )?.label ??
                                availableSchemes[0]?.label ??
                                "Select scheme")}
                          </SelectValue>
                        </SelectTrigger>
                        <SelectContent>
                          {availableSchemes.map((p) => (
                            <SelectItem key={p.label} value={p.label}>
                              <span className="font-mono font-medium">{p.label}</span>
                              <span className="ml-2 text-xs text-muted-foreground">
                                {Math.round((p.k / (p.k + p.m)) * 100)}% efficient
                              </span>
                            </SelectItem>
                          ))}
                          <SelectSeparator />
                          <SelectItem value={CUSTOM_EC}>Custom k+m…</SelectItem>
                        </SelectContent>
                      </Select>
                    )}
                  </div>

                  {selectedPreset === CUSTOM_EC && (
                    <div className="flex flex-wrap gap-4">
                      <div className="space-y-1.5">
                        <Label htmlFor="ecK">k — data fragments (min 3)</Label>
                        <Input
                          id="ecK"
                          type="number"
                          min={3}
                          className="w-40"
                          value={input.ecK ?? 4}
                          onChange={(e) => update("ecK", Number(e.target.value))}
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label htmlFor="ecM">m — parity fragments (min 2)</Label>
                        <Input
                          id="ecM"
                          type="number"
                          min={2}
                          className="w-40"
                          value={input.ecM ?? 2}
                          onChange={(e) => update("ecM", Number(e.target.value))}
                        />
                      </div>
                    </div>
                  )}

                  {isEc && input.ecK && input.ecM && (
                    <div className="flex flex-wrap gap-2">
                      <Badge variant="secondary">
                        k+m = {input.ecK}+{input.ecM} = {input.ecK + input.ecM} fragments
                      </Badge>
                      <Badge variant="secondary">
                        {Math.round((input.ecK / (input.ecK + input.ecM)) * 100)}% efficiency
                      </Badge>
                    </div>
                  )}
                </div>
              )}
            </CardContent>
          </Card>
        )}

        {/* Step 4 — Notes (optional) */}
        <Card>
          <CardHeader className="pb-4">
            <StepLabel
              number={4}
              title="Notes"
              icon={NotebookPenIcon}
              description="Optional context about this configuration"
            />
          </CardHeader>
          <CardContent>
            <Textarea
              placeholder="e.g. Sizing for Production S3 cluster — includes metadata overhead. Planned expansion Q3 2025."
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              rows={3}
            />
          </CardContent>
        </Card>

        {/* Actions */}
        <div className="space-y-3">
          <Button
            onClick={handleCalculate}
            disabled={!canCalculate}
            size="lg"
            className="w-full"
          >
            <CalculatorIcon />
            Calculate
          </Button>

          {result && (
            <Button
              variant="outline"
              onClick={handleSave}
              disabled={isPending}
              size="lg"
              className="w-full"
            >
              {!isPending && <Link2Icon />}
              {isPending
                ? "Saving…"
                : editContext
                  ? "Save Changes"
                  : "Save & Get Shareable Link"}
            </Button>
          )}
        </div>
      </div>

      {/* Save-success dialog */}
      <Dialog open={!!savedInfo} onOpenChange={(open) => !open && setSavedInfo(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <div className="mb-1 flex items-center gap-2">
              <CheckCircle2Icon className="size-5 text-emerald-600" />
              <DialogTitle>Configuration Saved</DialogTitle>
            </div>
            <DialogDescription>
              Copy these codes now — they won&apos;t be shown again once you close this dialog.
            </DialogDescription>
          </DialogHeader>
          <DialogBody className="space-y-4">
            {savedInfo && (
              <>
                <CopyableField
                  label="Shareable link"
                  value={`${typeof window !== "undefined" ? window.location.origin : ""}/c/${savedInfo.token}`}
                />
                <div className="grid grid-cols-2 gap-4">
                  <CopyableField
                    label="Share code"
                    value={savedInfo.shareCode}
                    hint="Required to view — share with recipients."
                  />
                  <CopyableField
                    label="Edit code"
                    value={savedInfo.editCode}
                    hint="Keep private — required to edit later."
                  />
                </div>
              </>
            )}
          </DialogBody>
          <DialogFooter>
            <Button variant="outline" onClick={() => setSavedInfo(null)}>
              Keep editing
            </Button>
            <Button
              onClick={() => {
                const token = savedInfo?.token;
                setSavedInfo(null);
                if (token) router.push(`/c/${token}`);
              }}
            >
              Go to saved config
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

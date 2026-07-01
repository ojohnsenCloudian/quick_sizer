"use client";

import { useState, useTransition, useEffect, useRef } from "react";
import { useSearchParams } from "next/navigation";
import { LockIcon, ServerIcon, ShieldCheckIcon, NotebookPenIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { CalculatorForm } from "@/components/calculator-form";
import { ResultsPanel } from "@/components/results-panel";
import { ShareButton } from "@/components/share-button";
import { unlockConfig } from "@/app/actions";
import { calculate, POLICY_LABELS, type CalculatorInput } from "@/lib/calculator";

type Unlocked = {
  mode: "view" | "edit";
  code: string;
  notes?: string;
  calculatorInput: CalculatorInput;
};

export function ConfigGate({ token }: { token: string }) {
  const searchParams = useSearchParams();
  const codeFromUrl = (searchParams?.get("code") ?? "").replace(/\D/g, "").slice(0, 6);

  const [code, setCode] = useState(codeFromUrl);
  const [error, setError] = useState<string | null>(null);
  const [unlocked, setUnlocked] = useState<Unlocked | null>(null);
  const [isPending, startTransition] = useTransition();
  const autoUnlocked = useRef(false);

  function doUnlock(unlockCode: string) {
    setError(null);
    startTransition(async () => {
      const res = await unlockConfig(token, unlockCode);
      if (!res.ok) {
        setError(res.error);
        return;
      }
      setUnlocked({
        mode: res.mode,
        code: unlockCode,
        notes: res.notes,
        calculatorInput: res.calculatorInput,
      });
    });
  }

  useEffect(() => {
    if (!autoUnlocked.current && codeFromUrl.length === 6) {
      autoUnlocked.current = true;
      doUnlock(codeFromUrl);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function handleUnlock() {
    doUnlock(code);
  }

  if (!unlocked) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center">
        <Card className="w-full max-w-md">
          <CardHeader className="items-center text-center">
            <div className="mb-1 flex size-12 items-center justify-center rounded-full bg-brand/15">
              <LockIcon className="size-5.5 text-foreground" />
            </div>
            <CardTitle>Protected Configuration</CardTitle>
            <CardDescription>
              Enter the 6-digit share code to view this config, or the edit code
              to make changes.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="accessCode" className="sr-only">
                Access code
              </Label>
              <Input
                id="accessCode"
                inputMode="numeric"
                maxLength={6}
                placeholder="• • • • • •"
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                onKeyDown={(e) => e.key === "Enter" && handleUnlock()}
                className="h-12 text-center text-xl tracking-[0.5em]"
              />
            </div>
            {error && <p className="text-center text-sm text-destructive">{error}</p>}
            <Button
              onClick={handleUnlock}
              disabled={isPending || code.length !== 6}
              size="lg"
              className="w-full"
            >
              {isPending ? "Checking..." : "Unlock"}
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (unlocked.mode === "edit") {
    return (
      <div className="space-y-6">
        <p className="text-sm text-muted-foreground">
          Editing saved configuration — changes save in place to the same link.
        </p>
        <CalculatorForm
          initial={unlocked.calculatorInput}
          initialNotes={unlocked.notes}
          editContext={{ token, editCode: unlocked.code }}
        />
      </div>
    );
  }

  const result = calculate(unlocked.calculatorInput);
  const input = unlocked.calculatorInput;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold sm:text-2xl">Saved Configuration</h1>
          <p className="text-sm text-muted-foreground">Read-only view.</p>
        </div>
        <ShareButton />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <ServerIcon className="size-4.5 text-muted-foreground" />
                Hardware
              </CardTitle>
            </CardHeader>
            <CardContent className="grid grid-cols-1 gap-4 text-sm sm:grid-cols-3">
              <div>
                <div className="text-muted-foreground">Nodes</div>
                <div className="text-lg font-medium">{input.nodes}</div>
              </div>
              <div>
                <div className="text-muted-foreground">Drives / node</div>
                <div className="text-lg font-medium">{input.drivesPerNode}</div>
              </div>
              <div>
                <div className="text-muted-foreground">Drive size</div>
                <div className="text-lg font-medium">
                  {input.driveSize} {input.driveSizeUnit}
                </div>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <ShieldCheckIcon className="size-4.5 text-muted-foreground" />
                Data Protection Policy
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-sm">
              <div className="text-lg font-medium">{POLICY_LABELS[input.policyType]}</div>
              {input.policyType === "RF_1DC" && (
                <div className="text-muted-foreground">Replica count: {input.rfCopies}</div>
              )}
              {input.policyType === "RF_2DC" && (
                <div className="text-muted-foreground">
                  Copies: DC1={input.rfCopiesDc1}, DC2={input.rfCopiesDc2}
                </div>
              )}
              {(input.policyType === "EC_1DC" ||
                input.policyType === "EC_REPLICATED_2DC" ||
                input.policyType === "EC_DISTRIBUTED_3DC") && (
                <div className="text-muted-foreground">
                  Scheme: {input.ecK}+{input.ecM}
                </div>
              )}
            </CardContent>
          </Card>

          {unlocked.notes && (
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <NotebookPenIcon className="size-4.5 text-muted-foreground" />
                  Notes
                </CardTitle>
              </CardHeader>
              <CardContent>
                <p className="whitespace-pre-wrap text-sm">{unlocked.notes}</p>
              </CardContent>
            </Card>
          )}
        </div>

        <div>
          <ResultsPanel result={result} defaultUnit={input.driveSizeUnit} />
        </div>
      </div>
    </div>
  );
}

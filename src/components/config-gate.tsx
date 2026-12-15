"use client";

import { useState, useTransition, useEffect, useRef } from "react";
import { useSearchParams } from "next/navigation";
import { LockIcon } from "lucide-react";

import { CalculatorForm } from "@/components/calculator-form";
import { SharedSizingView } from "@/components/shared-sizing-view";
import { unlockConfig } from "@/app/actions";
import { cleanCode, codeKind, formatCode } from "@/lib/code-format";
import { takeHandedOffCode } from "@/lib/open-saved";
import type { CalculatorInput } from "@/lib/calculator";

type Unlocked = {
  mode: "view" | "edit";
  code: string;
  notes?: string;
  createdAt?: string;
  updatedAt?: string;
  calculatorInput: CalculatorInput;
};

export function ConfigGate({ token }: { token: string }) {
  const searchParams = useSearchParams();
  // Older "Open saved" links put the code in the address (?code=…); still honoured, then removed from it.
  const legacyCode = cleanCode(searchParams?.get("code") ?? "");

  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [unlocked, setUnlocked] = useState<Unlocked | null>(null);
  const [isPending, startTransition] = useTransition();
  const autoUnlocked = useRef(false);

  function doUnlock(unlockCode: string) {
    startTransition(async () => {
      setError(null);
      const res = await unlockConfig(token, unlockCode);
      if (!res.ok) {
        setError(res.error);
        return;
      }
      setUnlocked({
        mode: res.mode,
        code: unlockCode,
        notes: res.notes,
        createdAt: res.createdAt,
        updatedAt: res.updatedAt,
        calculatorInput: res.calculatorInput,
      });
    });
  }

  useEffect(() => {
    if (autoUnlocked.current) return;
    autoUnlocked.current = true;
    if (legacyCode) window.history.replaceState(null, "", window.location.pathname);
    const handed = cleanCode(takeHandedOffCode(token)) || legacyCode;
    if (codeKind(handed)) doUnlock(handed);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const complete = codeKind(code) !== null;
  function handleUnlock() {
    if (complete) doUnlock(code);
  }

  if (!unlocked) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center">
        <div className="flex w-full max-w-[420px] flex-col items-center gap-5 rounded-2xl border border-border/70 bg-card px-6 py-8 text-center shadow-[0_1px_2px_rgb(0_0_0/0.04)] sm:px-8">
          <div className="flex size-12 items-center justify-center rounded-full bg-brand/20">
            <LockIcon className="size-5 text-brand-ink-strong" />
          </div>
          <div>
            <h1 className="text-[22px] font-semibold tracking-[-0.02em]">Shared sizing</h1>
            <p className="mt-1.5 text-pretty text-[13px] leading-[19px] text-muted-foreground">
              Enter the code you were given. The 6-digit share code opens it read-only; the edit code (like K7MQ-4QXZ) lets you
              change it.
            </p>
          </div>
          <div className="flex w-full flex-col gap-3">
            <label htmlFor="accessCode" className="sr-only">
              Access code
            </label>
            <input
              id="accessCode"
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              autoFocus
              maxLength={9}
              placeholder="••••••"
              value={formatCode(code)}
              onChange={(e) => {
                setCode(cleanCode(e.target.value));
                setError(null);
              }}
              onKeyDown={(e) => e.key === "Enter" && handleUnlock()}
              aria-invalid={!!error}
              className="h-14 w-full rounded-[12px] border border-border bg-card text-center font-mono text-2xl font-semibold tracking-[0.3em] tabular-nums outline-none transition-[border-color,box-shadow] placeholder:text-border focus:border-brand focus:ring-[3px] focus:ring-brand/30 aria-invalid:border-destructive"
            />
            {error && <p className="text-sm text-destructive">{error}</p>}
            <button
              type="button"
              onClick={handleUnlock}
              disabled={isPending || !complete}
              className="inline-flex h-11 w-full items-center justify-center rounded-[10px] bg-primary text-[15px] font-semibold text-primary-foreground transition-colors hover:bg-primary/85 disabled:pointer-events-none disabled:opacity-50"
            >
              {isPending ? "Checking…" : "Open sizing"}
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (unlocked.mode === "edit") {
    return (
      <CalculatorForm
        initial={unlocked.calculatorInput}
        initialNotes={unlocked.notes}
        editContext={{ token, editCode: unlocked.code }}
      />
    );
  }

  return (
    <SharedSizingView
      input={unlocked.calculatorInput}
      notes={unlocked.notes}
      createdAt={unlocked.createdAt}
      updatedAt={unlocked.updatedAt}
    />
  );
}

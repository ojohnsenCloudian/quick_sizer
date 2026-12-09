"use client";

import { useActionState } from "react";
import { LockIcon } from "lucide-react";
import { analyticsLogin } from "@/app/analytics/actions";

export function AnalyticsLogin() {
  const [state, formAction, pending] = useActionState(analyticsLogin, null);

  return (
    <div className="flex flex-1 items-center justify-center py-16">
      <form
        action={formAction}
        className="flex w-full max-w-sm flex-col gap-4 rounded-2xl border border-border/80 bg-card p-6 shadow-[0_1px_2px_rgb(0_0_0/0.04)]"
      >
        <div className="flex items-center gap-3">
          <span className="inline-flex size-10 items-center justify-center rounded-xl bg-primary text-primary-foreground">
            <LockIcon className="size-[18px]" />
          </span>
          <div>
            <h1 className="text-lg font-semibold tracking-[-0.01em]">Analytics</h1>
            <p className="text-[13px] text-muted-foreground">Enter the analytics password to continue.</p>
          </div>
        </div>
        <label className="flex flex-col gap-1.5">
          <span className="text-[13px] font-medium">Password</span>
          <input
            name="password"
            type="password"
            autoComplete="current-password"
            required
            autoFocus
            className="h-11 rounded-[10px] border border-border bg-card px-3.5 text-[15px] outline-none transition-[border-color,box-shadow] focus:border-brand focus:ring-[3px] focus:ring-brand/30"
          />
        </label>
        {state?.error && <p className="text-[13px] text-destructive">{state.error}</p>}
        <button
          type="submit"
          disabled={pending}
          className="inline-flex h-11 items-center justify-center rounded-[10px] bg-primary text-[15px] font-semibold text-primary-foreground transition-colors hover:bg-primary/85 disabled:opacity-50"
        >
          {pending ? "Checking…" : "Open analytics"}
        </button>
      </form>
    </div>
  );
}

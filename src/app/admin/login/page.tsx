"use client";

import { useActionState } from "react";
import { ShieldCheckIcon } from "lucide-react";
import { loginAction } from "@/app/admin/actions";

export default function AdminLoginPage() {
  const [state, formAction, pending] = useActionState(loginAction, null);

  return (
    <main className="mx-auto flex w-full max-w-[1180px] flex-1 items-center justify-center px-4 py-16 sm:px-6">
      <form
        action={formAction}
        className="flex w-full max-w-sm flex-col gap-4 rounded-2xl border border-border/80 bg-card p-6 shadow-[0_1px_2px_rgb(0_0_0/0.04)]"
      >
        <div className="flex items-center gap-3">
          <span className="inline-flex size-10 items-center justify-center rounded-xl bg-primary text-brand">
            <ShieldCheckIcon className="size-[18px]" />
          </span>
          <div>
            <h1 className="text-lg font-semibold tracking-[-0.01em]">Admin</h1>
            <p className="text-[13px] text-muted-foreground">Enter the admin password to continue.</p>
          </div>
        </div>
        <label className="flex flex-col gap-1.5">
          <span className="text-[13px] font-medium">Password</span>
          <input
            id="password"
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
          {pending ? "Signing in…" : "Open admin"}
        </button>
      </form>
    </main>
  );
}

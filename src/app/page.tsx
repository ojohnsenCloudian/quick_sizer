"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CalculatorIcon, FolderOpenIcon, ArrowRightIcon, ServerIcon } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { findConfigByCode } from "@/app/actions";

export default function LandingPage() {
  const router = useRouter();
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function handleOpen() {
    if (code.length !== 6) return;
    setError(null);
    startTransition(async () => {
      const res = await findConfigByCode(code);
      if (!res.ok) {
        setError(res.error);
        return;
      }
      router.push(`/c/${res.token}?code=${code}`);
    });
  }

  return (
    <main className="relative mx-auto flex w-full max-w-3xl flex-1 flex-col items-center justify-center overflow-hidden px-4 py-16 sm:px-6 sm:py-24">
      {/* background glow */}
      <div className="pointer-events-none absolute left-1/2 top-1/3 h-[500px] w-[700px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-brand/8 blur-3xl" />

      {/* hero */}
      <div className="relative mb-12 text-center">
        <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-brand/30 bg-brand/10 px-3.5 py-1 text-xs font-medium text-brand">
          <ServerIcon className="size-3.5" />
          Cloudian HyperStore
        </div>
        <h1 className="text-4xl font-bold tracking-tight sm:text-5xl">
          Storage Sizer
        </h1>
        <p className="mt-3 text-base text-muted-foreground">
          Calculate net usable capacity for your cluster
        </p>
      </div>

      {/* cards */}
      <div className="relative grid w-full gap-4 sm:grid-cols-2">
        {/* primary */}
        <Card className="flex flex-col border-brand/40 bg-brand/5 shadow-md shadow-brand/10">
          <CardHeader className="pb-3">
            <div className="mb-3 flex size-12 items-center justify-center rounded-xl bg-brand/20">
              <CalculatorIcon className="size-6 text-brand" />
            </div>
            <CardTitle className="text-xl">New Sizing</CardTitle>
            <CardDescription>
              Start fresh and calculate storage capacity for a new cluster configuration.
            </CardDescription>
          </CardHeader>
          <CardContent className="mt-auto pt-2">
            <Link href="/new" className={buttonVariants({ size: "lg", className: "w-full" })}>
              Start New Sizing
              <ArrowRightIcon />
            </Link>
          </CardContent>
        </Card>

        {/* secondary */}
        <Card className="flex flex-col">
          <CardHeader className="pb-3">
            <div className="mb-3 flex size-12 items-center justify-center rounded-xl bg-muted">
              <FolderOpenIcon className="size-6 text-muted-foreground" />
            </div>
            <CardTitle className="text-xl">Open Saved Sizing</CardTitle>
            <CardDescription>
              Enter your 6-digit share or edit code to reopen a saved configuration.
            </CardDescription>
          </CardHeader>
          <CardContent className="mt-auto space-y-3 pt-2">
            <Input
              inputMode="numeric"
              maxLength={6}
              placeholder="• • • • • •"
              value={code}
              onChange={(e) => {
                setCode(e.target.value.replace(/\D/g, "").slice(0, 6));
                setError(null);
              }}
              onKeyDown={(e) => e.key === "Enter" && handleOpen()}
              className="h-12 text-center text-xl tracking-[0.5em]"
            />
            {error && <p className="text-center text-sm text-destructive">{error}</p>}
            <Button
              onClick={handleOpen}
              disabled={isPending || code.length !== 6}
              variant="outline"
              size="lg"
              className="w-full"
            >
              {isPending ? "Looking up…" : "Open Configuration"}
            </Button>
          </CardContent>
        </Card>
      </div>
    </main>
  );
}

"use client";

import { useState } from "react";
import { GaugeIcon, HardDriveIcon, FolderTreeIcon, ShieldHalfIcon, DropletsIcon } from "lucide-react";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import {
  formatBytes,
  FILESYSTEM_OVERHEAD_PCT,
  STOPWRITE_THRESHOLD_PCT,
  POLICY_LABELS,
  type CalculationResult,
  type DriveSizeUnit,
} from "@/lib/calculator";

export function ResultsPanel({
  result,
  defaultUnit,
}: {
  result: CalculationResult | null;
  defaultUnit?: DriveSizeUnit;
}) {
  const [displayUnit, setDisplayUnit] = useState<DriveSizeUnit>(defaultUnit ?? "TB");

  if (!result) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <GaugeIcon className="size-4.5 text-muted-foreground" />
            Net Available Storage
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="flex flex-col items-center justify-center py-12 text-center">
            <div className="mb-4 flex size-16 items-center justify-center rounded-full bg-muted/50">
              <GaugeIcon className="size-7 text-muted-foreground/40" />
            </div>
            <p className="text-sm font-medium text-muted-foreground">No results yet</p>
            <p className="mt-1 text-xs text-muted-foreground/70">
              Fill in your configuration and click <span className="font-medium text-foreground">Calculate</span> to see results.
            </p>
          </div>
        </CardContent>
      </Card>
    );
  }

  const efficiencyPct = (result.efficiency * 100).toFixed(1);

  return (
    <Card>
      <CardHeader>
        <div className="flex items-start justify-between gap-2">
          <div>
            <CardTitle className="flex items-center gap-2">
              <GaugeIcon className="size-4.5 text-muted-foreground" />
              Net Available Storage
            </CardTitle>
            <CardDescription className="mt-0.5">
              {result.dcCount} DC
              {result.dcCount > 1 ? "s" : ""} — ~
              {result.nodesPerDc % 1 === 0
                ? result.nodesPerDc
                : result.nodesPerDc.toFixed(1)}{" "}
              nodes/DC
            </CardDescription>
          </div>
          <Select value={displayUnit} onValueChange={(v) => setDisplayUnit(v as DriveSizeUnit)}>
            <SelectTrigger className="h-7 w-[78px] text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="TB">TB</SelectItem>
              <SelectItem value="TiB">TiB</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </CardHeader>
      <CardContent className="space-y-5">
        <div className="rounded-xl border border-brand/30 bg-brand/10 p-5">
          <div className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
            <DropletsIcon className="size-3.5" />
            Net usable (writable) capacity
          </div>
          <div className="mt-1 text-3xl font-bold tracking-tight sm:text-4xl">
            {formatBytes(result.netUsableBytes, displayUnit)}
          </div>
          <div className="mt-1 text-xs text-muted-foreground">
            at {(STOPWRITE_THRESHOLD_PCT * 100).toFixed(0)}% stop-write threshold
          </div>
        </div>

        <div className="grid grid-cols-2 gap-4">
          <div>
            <div className="text-xs text-muted-foreground">Raw capacity</div>
            <div className="text-xl font-semibold">
              {formatBytes(result.rawBytes, displayUnit)}
            </div>
          </div>
          <div>
            <div className="text-xs text-muted-foreground">RF/EC efficiency</div>
            <div className="text-xl font-semibold">{efficiencyPct}%</div>
          </div>
        </div>

        <div className="space-y-2.5 rounded-lg border border-border/70 bg-muted/30 p-3.5 text-sm">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-1.5 text-muted-foreground">
              <HardDriveIcon className="size-3.5" />
              Raw
            </span>
            <span className="font-medium">{formatBytes(result.rawBytes, displayUnit)}</span>
          </div>
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-1.5 text-muted-foreground">
              <FolderTreeIcon className="size-3.5" />
              After filesystem ({(FILESYSTEM_OVERHEAD_PCT * 100).toFixed(2)}% overhead)
            </span>
            <span className="font-medium">
              {formatBytes(result.fsAdjustedBytes, displayUnit)}
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-1.5 text-muted-foreground">
              <ShieldHalfIcon className="size-3.5" />
              After RF/EC
            </span>
            <span className="font-medium">
              {formatBytes(result.policyUsableBytes, displayUnit)}
            </span>
          </div>
          <div className="flex items-center justify-between border-t border-border/70 pt-2.5 font-semibold">
            <span className="flex items-center gap-1.5">
              <DropletsIcon className="size-3.5" />
              Net usable (writable)
            </span>
            <span>{formatBytes(result.netUsableBytes, displayUnit)}</span>
          </div>
        </div>

        {result.warnings.length > 0 && (
          <div className="space-y-2 rounded-lg border border-destructive/30 bg-destructive/5 p-3">
            {result.warnings.map((w, i) => (
              <div key={i} className="flex gap-2 text-sm text-destructive">
                <Badge variant="destructive" className="shrink-0">
                  Warning
                </Badge>
                <span>{w}</span>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

export function policyLabel(policy: keyof typeof POLICY_LABELS) {
  return POLICY_LABELS[policy];
}

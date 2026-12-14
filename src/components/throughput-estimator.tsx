"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowRightIcon, GaugeIcon } from "lucide-react";

import { cn } from "@/lib/utils";
import { usePerfMode } from "@/components/feature-flags";
import { NodeThroughputCurve } from "@/components/charts/NodeThroughputCurve";
import {
  BASIS_TONE_CLASS,
  estimatePerformance,
  FLASH_RDMA_REFERENCE,
  FLASH_REFERENCE,
  formatGBps,
  perfBasisLabel,
  perfBasisNote,
  PERF_REFERENCES,
  writeOverhead,
  type PerfMedia,
  type PerformanceEstimate,
  TRANSPORT_LABELS,
  RDMA_UPLIFT,
  fmtUplift,
} from "@/lib/performance";
import { PerfDisclaimer, Segmented } from "@/components/sizer-ui";
import type { CalculatorInput } from "@/lib/calculator";

const DRIVE_CHIPS: Record<PerfMedia, number[]> = { hdd: [12, 24, 30, 45, 60, 90], flash: [10, 22] };
const MEDIA_LABEL = { HDD: "hdd", Flash: "flash" } as const;
const MAX_DRIVES = 200;
const MAX_NODES = 500;

// Policies offered when writes are scaled by the protection policy (admin setting).
const POLICIES: { label: string; input: Pick<CalculatorInput, "policyType" | "rfCopies" | "ecK" | "ecM"> }[] = [
  { label: "RF2", input: { policyType: "RF_1DC", rfCopies: 2 } },
  { label: "RF3", input: { policyType: "RF_1DC", rfCopies: 3 } },
  { label: "EC 4+2", input: { policyType: "EC_1DC", ecK: 4, ecM: 2 } },
  { label: "EC 6+3", input: { policyType: "EC_1DC", ecK: 6, ecM: 3 } },
  { label: "EC 8+3", input: { policyType: "EC_1DC", ecK: 8, ecM: 3 } },
  { label: "EC 12+4", input: { policyType: "EC_1DC", ecK: 12, ecM: 4 } },
];

// The curve: every third drive count from 3 to 96, so the tested 12 and 45 are on it.
const CURVE = Array.from({ length: 32 }, (_, i) => (i + 1) * 3).map((d) => {
  const e = estimatePerformance(1, d, null, "as-is")!;
  return { drives: d, label: String(d), Read: e.readPerNode, Write: e.writePerNode, "RDMA read": e.alt!.readPerNode, "RDMA write": e.alt!.writePerNode };
});

const CURVE_ROWS = CURVE.map((p) => ({ label: p.label, Read: p.Read, Write: p.Write, "RDMA read": p["RDMA read"], "RDMA write": p["RDMA write"] }));

const nf = (v: number, d = 0) => v.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });

/** Whole number from a text field, clamped to [1, max]; null while the field is empty or invalid. */
function parseCount(text: string, max: number): number | null {
  const n = Math.floor(Number(text));
  return Number.isFinite(n) && n >= 1 ? Math.min(max, n) : null;
}

function Field({ label, value, onChange, hint, max }: { label: string; value: string; onChange: (v: string) => void; hint: string; max: number }) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="text-[13px] font-medium">{label}</span>
      <input
        type="number"
        inputMode="numeric"
        min={1}
        max={max}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="h-11 w-full rounded-[10px] border border-border bg-card px-3.5 text-lg font-semibold tabular-nums shadow-[0_1px_2px_rgb(0_0_0/0.04)] outline-none transition-[border-color,box-shadow] [appearance:textfield] focus:border-brand focus:ring-[3px] focus:ring-brand/30 [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
      />
      <span className="text-xs text-muted-foreground">{hint}</span>
    </label>
  );
}

export function Figure({ label, read, write, sub }: { label: string; read: string; write: string; sub?: string }) {
  return (
    <div className="flex min-w-0 flex-col gap-1 rounded-xl bg-muted/60 px-3.5 py-3">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 tabular-nums">
        <span className="text-[19px] font-semibold tracking-[-0.02em]">
          <span className="text-xs font-medium text-muted-foreground">R </span>
          {read}
        </span>
        <span className="text-[19px] font-semibold tracking-[-0.02em]">
          <span className="text-xs font-medium text-muted-foreground">W </span>
          {write}
        </span>
      </div>
      {sub && <div className="text-xs text-muted-foreground">{sub}</div>}
    </div>
  );
}

/** Cluster, per-node and per-drive throughput over S3 over TCP and S3 over RDMA, side by side. */
export function ProtocolTable({ estimate, nodes }: { estimate: PerformanceEstimate; nodes: number }) {
  const rows = [estimate, estimate.alt]
    .filter((e): e is PerformanceEstimate => !!e)
    .sort((a, b) => (a.transport === "tcp" ? -1 : b.transport === "tcp" ? 1 : 0));
  const pair = (r: string, w: string) => (
    <span className="whitespace-nowrap tabular-nums">
      <span className="text-xs text-muted-foreground">R </span>
      <span className="font-semibold">{r}</span>
      <span className="text-muted-foreground/60"> · </span>
      <span className="text-xs text-muted-foreground">W </span>
      <span className="font-semibold">{w}</span>
    </span>
  );
  return (
    <div className="overflow-x-auto rounded-xl bg-muted/60">
      <div className="grid min-w-[560px] grid-cols-[118px_repeat(3,minmax(0,1fr))] gap-x-4 px-3.5 py-3 text-[13px]">
        <span className="pb-1.5 text-[11px] font-semibold uppercase tracking-[0.05em] text-muted-foreground">Estimates</span>
        <span className="pb-1.5 text-xs text-muted-foreground">Cluster, {nodes.toLocaleString("en-US")} node{nodes === 1 ? "" : "s"}</span>
        <span className="pb-1.5 text-xs text-muted-foreground">Per node</span>
        <span className="pb-1.5 text-xs text-muted-foreground">Per drive, before policy</span>
        {rows.map((e) => (
          <div key={e.transport} className="contents" title={perfBasisNote(e)}>
            <span className="flex flex-col border-t border-border/70 py-2">
              <span className="font-semibold">{TRANSPORT_LABELS[e.transport]}</span>
              <span className="text-[11px] text-muted-foreground">{e.derived ? "derived from flash" : e.basis === "measured" ? "tested" : "estimated"}</span>
            </span>
            <span className="border-t border-border/70 py-2">{pair(formatGBps(e.read), formatGBps(e.write))}</span>
            <span className="border-t border-border/70 py-2">{pair(formatGBps(e.readPerNode), formatGBps(e.writePerNode / e.writeOverhead))}</span>
            <span className="border-t border-border/70 py-2">{pair(`${nf(e.readPerDrive, 0)} MB/s`, `${nf(e.writePerDrive, 0)} MB/s`)}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

/**
 * Throughput for any number of HDDs per node, not just the orderable layouts. Same model as every
 * other calculator (src/lib/performance.ts), scaled the way /admin says.
 */
export function ThroughputEstimator() {
  const perfMode = usePerfMode();
  const [drivesText, setDrivesText] = useState("36");
  const [nodesText, setNodesText] = useState("6");
  const [policyIdx, setPolicyIdx] = useState(2);
  const [media, setMedia] = useState<PerfMedia>("hdd");

  const drives = parseCount(drivesText, MAX_DRIVES);
  const nodes = parseCount(nodesText, MAX_NODES);
  const policy = POLICIES[policyIdx].input;
  const e = drives && nodes ? estimatePerformance(nodes, drives, policy, perfMode, media) : null;
  const R = FLASH_RDMA_REFERENCE;
  const F = FLASH_REFERENCE;
  const marker = drives ? CURVE.reduce((best, p, i) => (Math.abs(p.drives - drives) < Math.abs(CURVE[best].drives - drives) ? i : best), 0) : undefined;

  const basisLabel = e ? perfBasisLabel(e) : null;

  return (
    <section className="flex flex-col gap-5 rounded-2xl border border-border/70 bg-card px-[22px] py-5 shadow-[0_1px_2px_rgb(0_0_0/0.04)]">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h2 className="flex items-center gap-2 text-[17px] font-semibold tracking-[-0.01em]">
            <GaugeIcon className="size-4 text-[oklch(0.45_0.12_124)]" />
            Throughput for any drive count
          </h2>
          <p className="max-w-[640px] text-[13px] leading-[18px] text-muted-foreground">
            Estimated S3 throughput, not guaranteed, for nodes with any number of drives, not only the orderable layouts. HDD is based on the tested 1U 12-drive
            and 4U 45-drive nodes, with a straight line between them; flash on tested all-flash nodes.
          </p>
        </div>
        <span className="rounded-full bg-muted px-2.5 py-1 text-xs font-medium text-muted-foreground">
          {perfMode === "policy" ? "Writes scaled by policy" : "Figures as measured"}
        </span>
      </div>

      <div className="grid gap-6 lg:grid-cols-[300px_minmax(0,1fr)]">
        {/* inputs */}
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <span className="text-[13px] font-medium">Drive media</span>
            <Segmented
              options={["HDD", "Flash"] as const}
              value={media === "flash" ? "Flash" : "HDD"}
              onChange={(v) => {
                const next = MEDIA_LABEL[v];
                setMedia(next);
                setDrivesText(String(next === "flash" ? 22 : 36));
              }}
            />
          </div>
          <Field label="Drives per node" value={drivesText} onChange={setDrivesText} max={MAX_DRIVES} hint={`Any number from 1 to ${MAX_DRIVES}.`} />
          <div className="-mt-2 flex flex-wrap gap-1.5" role="group" aria-label="Common drive counts">
            {DRIVE_CHIPS[media].map((d) => (
              <button
                key={d}
                type="button"
                aria-pressed={drives === d}
                onClick={() => setDrivesText(String(d))}
                className={cn(
                  "h-7 rounded-full border-[1.5px] px-2.5 text-xs font-semibold tabular-nums transition-colors",
                  drives === d ? "border-primary bg-primary/[0.06]" : "border-border hover:border-primary/40"
                )}
              >
                {d}
              </button>
            ))}
          </div>
          <Field label="Nodes" value={nodesText} onChange={setNodesText} max={MAX_NODES} hint="Total across all sites." />
          {perfMode === "policy" ? (
            <div className="flex flex-col gap-1.5">
              <span className="text-[13px] font-medium">Protection policy</span>
              <div className="flex flex-wrap gap-1.5">
                {POLICIES.map((p, i) => (
                  <button
                    key={p.label}
                    type="button"
                    aria-pressed={policyIdx === i}
                    onClick={() => setPolicyIdx(i)}
                    className={cn(
                      "h-8 rounded-full border-[1.5px] px-3 text-[12.5px] font-semibold transition-colors",
                      policyIdx === i ? "border-primary bg-primary/[0.06]" : "border-border hover:border-primary/40"
                    )}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
              <span className="text-xs text-muted-foreground">
                Writes are divided by ×{nf(writeOverhead(policy), 2).replace(/\.?0+$/, "")}, the data written to disk per client byte.
              </span>
            </div>
          ) : (
            <p className="text-xs leading-[17px] text-muted-foreground">The protection policy does not change this estimate (set in admin).</p>
          )}
        </div>

        {/* results */}
        <div className="flex min-w-0 flex-col gap-4">
          {e ? (
            <>
              <ProtocolTable estimate={e} nodes={nodes!} />
              <PerfDisclaimer />
              <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                {basisLabel && <span className={cn("rounded-full border px-2.5 py-0.5 font-semibold", BASIS_TONE_CLASS[basisLabel.tone])}>{basisLabel.text}</span>}
                <span>{perfBasisNote(e)}</span>
              </div>
              {e.alt && (
                <p className="-mt-2 text-xs leading-[17px] text-muted-foreground">
                  {e.alt.derived
                    ? `S3 over RDMA for HDD is derived, not tested: the TCP figures × ${fmtUplift(RDMA_UPLIFT.read)} read and × ${fmtUplift(RDMA_UPLIFT.write)} write, the uplift RDMA showed over TCP on flash (writes compared at the same protection overhead).`
                    : perfBasisNote(e.alt)}
                </p>
              )}
            </>
          ) : (
            <div className="rounded-xl bg-muted/60 px-4 py-6 text-center text-[13px] text-muted-foreground">Enter drives per node and nodes to see an estimate.</div>
          )}

          {media === "flash" ? (
            <div className="flex flex-col gap-2 rounded-xl border border-border/70 px-4 py-3.5 text-[13px] leading-[19px]">
              <span className="font-semibold">Where the flash figures come from</span>
              <p className="text-muted-foreground">
                <strong className="text-foreground">S3 over TCP:</strong> tested on {F.nodes} all-flash nodes with RF3 and 1 MiB objects at {F.readGBps}{" "}
                GB/s read and {F.writeGBps} GB/s write, about {F.readPerNode} and {F.writePerNode} GB/s per node. The network set the limit, not the NVMe
                drives, so throughput is rated per node and the drive count doesn&apos;t change it. That needs roughly 60 Gbit/s per node; on the
                base 2× 10 GbE a node would top out near 2.5 GB/s.
              </p>
              <p className="text-muted-foreground">
                <strong className="text-foreground">S3 over RDMA:</strong> a standalone S3 benchmark on {R.nodes} all-flash 1U nodes with {R.drives}{" "}
                drives each ({R.scheme}, 32 MiB objects) measured {R.readPerNode} GB/s read and {R.writePerNode} GB/s write per node, client-side.
                That needs RDMA networking of about 140 Gbit/s per node.
              </p>
            </div>
          ) : (
          <div className="flex flex-col gap-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[13px] font-semibold">Per node, by drives per node</span>
              <span className="flex gap-3 text-xs">
                <span className="inline-flex items-center gap-1.5">
                  <span className="size-2.5 rounded-[3px] bg-[#1e2a3b]" />
                  TCP read
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="size-2.5 rounded-[3px] bg-[#bfe13a]" />
                  TCP write
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="size-2.5 rounded-[3px] bg-[#8a93a6]" />
                  RDMA read*
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="size-2.5 rounded-[3px] bg-[#d9ec8f]" />
                  RDMA write*
                </span>
              </span>
            </div>
            <NodeThroughputCurve data={CURVE_ROWS} marker={marker} formatValue={(v) => nf(v, 2)} />
            <p className="text-xs leading-[17px] text-muted-foreground">
              Tested:{" "}
              {PERF_REFERENCES.map((r, i) => (
                <span key={r.drives}>
                  {i > 0 && " and "}
                  {r.label} ({formatGBps((r.readMBps * r.drives) / 1000)} read, {formatGBps((r.writeMBps * r.drives) / 1000)} write per node)
                </span>
              ))}
              , over S3 over TCP. Beyond 45 drives the 4U per-drive rate is used; treat those figures as indicative. *RDMA lines are
              derived from the uplift RDMA showed over TCP on flash.
            </p>
          </div>
          )}

          {drives && nodes && (
            <Link
              href={`/new?nodes=${nodes}&drives=${drives}`}
              className="inline-flex w-fit items-center gap-1.5 text-[13px] font-medium text-primary underline-offset-2 hover:underline"
            >
              Size the capacity of this layout
              <ArrowRightIcon className="size-3.5" />
            </Link>
          )}
        </div>
      </div>
    </section>
  );
}

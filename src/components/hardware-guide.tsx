"use client";

import { useState } from "react";
import Link from "next/link";
import {
  ArrowRightIcon,
  CpuIcon,
  HardDriveIcon,
  InfoIcon,
  MinusIcon,
  NetworkIcon,
  PlusIcon,
  ZapIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { WarningBox } from "@/components/sizer-ui";
import { ThroughputEstimator } from "@/components/throughput-estimator";
import { usePerfMode } from "@/components/feature-flags";
import { estimatePerformance, formatGBps, perfBasisNote, PERF_ESTIMATE_LABEL } from "@/lib/performance";
import { hardwareModel, type DriveMedia as DriveType, type FormFactor, type HardwareId } from "@/lib/hardware";
import { SPECS } from "@/lib/hardware-specs";

const DRIVE_TYPES: [DriveType, string][] = [
  ["hdd", "HDD"],
  ["flash", "Flash"],
];
const FORM_FACTORS: FormFactor[] = ["1u", "2u", "4u"];

function shortCpu(cpu: string) {
  return cpu.replace("1× ", "").replace("Intel Xeon Gold", "Xeon").replace("AMD EPYC", "EPYC");
}

function formatTb(tb: number) {
  return tb >= 1000 ? `${(tb / 1000).toFixed(2)} PB` : `${tb.toFixed(2)} TB`;
}

function NoteCard({ icon: Icon, title, children }: { icon: typeof CpuIcon; title: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-2 rounded-xl border border-border/70 bg-card p-4 text-[13px] leading-[18px] text-muted-foreground">
      <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
        <Icon className="size-4 text-brand-ink" />
        {title}
      </div>
      {children}
    </div>
  );
}

/** What the guide opens on, e.g. from a Smart Sizer link: /hardwarespec?hw=hdd-4u&size=20&drives=45&nodes=6 */
export interface HardwareGuideInitial {
  id?: HardwareId;
  size?: number;
  drives?: number;
  nodes?: number;
}

export function HardwareGuide({ initial }: { initial?: HardwareGuideInitial }) {
  const start = initial?.id ? hardwareModel(initial.id) : undefined;
  const [driveType, setDriveType] = useState<DriveType>(start?.media ?? "hdd");
  const [formFactor, setFormFactor] = useState<FormFactor>(start?.formFactor ?? "1u");
  const [sizeChoice, setSizeChoice] = useState(initial?.size ?? 16);
  const [drivesChoice, setDrivesChoice] = useState(initial?.drives ?? 0);
  const [nodes, setNodes] = useState(initial?.nodes ?? 6);

  const spec = SPECS[`${driveType}-${formFactor}`] ?? SPECS["hdd-1u"]!;
  const size = spec.sizeOptions.includes(sizeChoice) ? sizeChoice : spec.sizeOptions[0];
  // Default to the fullest layout (45 drives for 4U) unless the user picked another count.
  const drives = spec.driveCounts.includes(drivesChoice) ? drivesChoice : spec.driveCounts[spec.driveCounts.length - 1];
  const perChassis = spec.nodesPerChassis;
  const rawTb = nodes * drives * size;
  const perfMode = usePerfMode();
  // No protection policy is chosen here, so writes are shown before any policy overhead.
  const perf = estimatePerformance(nodes, drives, null, perfMode, driveType);
  const nodeHint =
    nodes % perChassis !== 0
      ? `A 4U chassis holds ${perChassis} nodes; use an even node count`
      : nodes < 3
      ? "Below the 3-node minimum for replication"
      : nodes < 5
        ? "Replication only; erasure coding needs 5+"
        : nodes < 6
          ? "Erasure coding possible (e.g. 3+2)"
          : "Erasure coding recommended at this size";
  const sizerHref = `/new?nodes=${nodes}&drives=${drives}&size=${size}`;

  const groups = [
    {
      title: "Compute",
      icon: CpuIcon,
      rows: [
        ["CPU", spec.cpu],
        ["Cores / Threads", spec.totalCores],
        ["Memory", spec.memory],
      ],
    },
    {
      title: "Storage",
      icon: HardDriveIcon,
      rows: [
        ["Data Drives", spec.dataDrives],
        ["Drive Size Options", spec.driveSizes],
        ["Metadata Drives", spec.metadataDrives],
        ["Boot Storage", spec.bootStorage],
      ],
    },
    {
      title: "Network & Power",
      icon: NetworkIcon,
      rows: [
        ["Base NIC", spec.baseNic],
        ["Max Bandwidth", spec.maxBandwidth],
        ["Power Supply", spec.powerSupply],
      ],
    },
  ];

  return (
    <main className="mx-auto flex w-full max-w-[1120px] flex-1 flex-col gap-7 px-4 pb-16 pt-6 text-sm sm:px-6">
      <div className="grid grid-cols-1 items-start gap-7 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="flex min-w-0 flex-col gap-5">
          {/* Node picker */}
          <div className="flex flex-col gap-2.5">
            <div className="flex items-baseline justify-between">
              <span className="font-semibold">1 · Choose a node</span>
              <span className="text-xs text-muted-foreground">Drive type × form factor</span>
            </div>
            <div className="grid grid-cols-[52px_repeat(3,minmax(0,1fr))] items-stretch gap-2 sm:grid-cols-[72px_repeat(3,minmax(0,1fr))]">
              <span />
              {FORM_FACTORS.map((f) => (
                <span key={f} className="text-center text-xs font-semibold uppercase tracking-[0.06em] text-muted-foreground">
                  {f}
                </span>
              ))}
              {DRIVE_TYPES.map(([t, label]) => (
                <div key={t} className="contents">
                  <span className="flex items-center text-[13px] font-semibold">{label}</span>
                  {FORM_FACTORS.map((f) => {
                    const sp = SPECS[`${t}-${f}`];
                    if (!sp) {
                      return (
                        <div
                          key={f}
                          className="flex items-center justify-center rounded-xl border-[1.5px] border-dashed border-border px-3.5 py-3 text-center text-xs text-muted-foreground"
                        >
                          Not offered for All-Flash
                        </div>
                      );
                    }
                    const sel = driveType === t && formFactor === f;
                    return (
                      <button
                        key={f}
                        type="button"
                        aria-pressed={sel}
                        onClick={() => {
                          setDriveType(t);
                          setFormFactor(f);
                          // Multi-node chassis ship whole: round up to a full chassis.
                          setNodes((n) => Math.ceil(n / sp.nodesPerChassis) * sp.nodesPerChassis);
                        }}
                        className={cn(
                          "flex min-w-0 flex-col gap-1 rounded-xl border-[1.5px] px-3.5 py-3 text-left transition-colors",
                          sel ? "border-primary bg-primary/[0.06]" : "border-border bg-card hover:border-primary/40"
                        )}
                      >
                        <span className="truncate font-semibold">{sp.dataDriveCount}</span>
                        <span className="text-xs leading-4 text-muted-foreground">
                          {sp.memory.split(" (")[0].replace(" per node", "")} · {shortCpu(sp.cpu)}
                        </span>
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>
          </div>

          {/* Spec detail */}
          <div className="overflow-hidden rounded-2xl border border-border/70 bg-card shadow-[0_1px_2px_rgb(0_0_0/0.04)]">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-[22px] py-[18px]">
              <div>
                <div className="text-xs font-semibold uppercase tracking-[0.06em] text-muted-foreground">
                  {driveType === "flash" ? "All-Flash" : "HDD / Hybrid"}
                </div>
                <div className="text-xl font-semibold tracking-[-0.01em]">{formFactor.toUpperCase()} node</div>
              </div>
              <div className="flex flex-wrap justify-end gap-2">
                <span className="inline-flex h-[26px] items-center whitespace-nowrap rounded-full bg-brand/20 px-2.5 text-xs font-semibold text-brand-ink-strong">
                  {spec.dataDriveCount}
                </span>
                <span className="inline-flex h-[26px] items-center whitespace-nowrap rounded-full bg-muted px-2.5 text-xs font-semibold">
                  {spec.memory.split(" (")[0]}
                </span>
                <span className="inline-flex h-[26px] items-center whitespace-nowrap rounded-full bg-muted px-2.5 text-xs font-semibold">
                  {spec.baseNic.replace(" on-board", "")}
                </span>
              </div>
            </div>
            {spec.perNodeNote && (
              <div className="mx-[22px] mt-4">
                <WarningBox>{spec.perNodeNote}</WarningBox>
              </div>
            )}
            <div className="grid py-1.5 sm:grid-cols-3">
              {groups.map((g, i) => (
                <div
                  key={g.title}
                  className={cn(
                    "flex flex-col gap-3 px-[22px] py-4",
                    i > 0 && "border-t border-border sm:border-l sm:border-t-0"
                  )}
                >
                  <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.06em] text-muted-foreground">
                    <g.icon className="size-3.5 text-brand-ink" />
                    {g.title}
                  </div>
                  {g.rows.map(([label, value]) => (
                    <div key={label}>
                      <div className="text-xs text-muted-foreground">{label}</div>
                      <div className="font-medium leading-[19px] text-pretty">{value}</div>
                    </div>
                  ))}
                </div>
              ))}
            </div>
          </div>

          {/* Notes */}
          <div className="flex flex-col gap-2.5">
            <span className="font-semibold">Hardware notes</span>
            <div className="flex gap-3 rounded-xl border border-brand/40 bg-brand/[0.08] px-4 py-3.5">
              <InfoIcon className="mt-0.5 size-4 shrink-0 text-brand-ink" />
              <div>
                <strong>Metadata always on NVMe.</strong> HyperStore stores object metadata and the Cassandra ring on
                dedicated NVMe drives — even in HDD configurations. Plan for at least 2 separate NVMe SSDs per node, in
                addition to data drives and boot drives.
              </div>
            </div>
            <div className="grid gap-3 md:grid-cols-3">
              <NoteCard icon={NetworkIcon} title="Network Sizing">
                <ul className="flex list-disc flex-col gap-1 pl-4">
                  <li>
                    <strong className="text-foreground">HDD nodes:</strong> 2× 10 GbE base. Add 25 GbE or 100 GbE NIC
                    cards for high-throughput workloads.
                  </li>
                  <li>
                    <strong className="text-foreground">Flash nodes:</strong> 2× 25 GbE minimum. Add 100 Gb or 400 Gb
                    QSFP NICs for cluster interconnect at scale.
                  </li>
                  <li>Use LACP bonding to double effective bandwidth on the same switch infrastructure.</li>
                </ul>
              </NoteCard>
              <NoteCard icon={HardDriveIcon} title="Drive Compatibility">
                <div>
                  HyperStore supports SAS and SATA HDDs, U.2 NVMe SSDs, and M.2 NVMe for boot. Use enterprise-grade
                  drives — consumer SSDs lack the write endurance (DWPD) required for metadata nodes under sustained
                  workloads. Verify HBA / controller compatibility with Cloudian before procurement.
                </div>
              </NoteCard>
              <NoteCard icon={ZapIcon} title="Power & Cooling">
                <div>
                  All configurations require <strong className="text-foreground">redundant Titanium-rated PSUs</strong>.
                  Dense 4U HDD configurations require front-to-back airflow racks. Flash nodes require higher PSU
                  capacity per rack unit due to NVMe power density.
                </div>
              </NoteCard>
            </div>
          </div>
        </div>

        {/* Size this node */}
        <aside className="flex flex-col gap-4 rounded-2xl border border-border/70 bg-card px-[22px] py-5 shadow-[0_1px_2px_rgb(0_0_0/0.04)] lg:sticky lg:top-[84px]">
          <div>
            <div className="font-semibold">2 · Size this node</div>
            <div className="text-[13px] text-muted-foreground">Pick a drive size and node count; we&apos;ll prefill the sizer.</div>
          </div>
          {spec.driveCounts.length > 1 && (
            <div className="flex flex-col gap-2">
              <span className="text-[13px] font-medium">Data drives per node</span>
              <div className="flex flex-wrap gap-1.5">
                {spec.driveCounts.map((v) => (
                  <button
                    key={v}
                    type="button"
                    aria-pressed={drives === v}
                    onClick={() => setDrivesChoice(v)}
                    className={cn(
                      "h-8 whitespace-nowrap rounded-full border-[1.5px] px-3 text-[13px] font-semibold tabular-nums transition-colors",
                      drives === v
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-border bg-card hover:border-primary/40"
                    )}
                  >
                    {v} drives{perChassis > 1 && <span className="font-normal opacity-75"> · {v * perChassis}/chassis</span>}
                  </button>
                ))}
              </div>
            </div>
          )}
          <div className="flex flex-col gap-2">
            <span className="text-[13px] font-medium">Data drive size</span>
            <div className="flex flex-wrap gap-1.5">
              {spec.sizeOptions.map((v) => (
                <button
                  key={v}
                  type="button"
                  aria-pressed={size === v}
                  onClick={() => setSizeChoice(v)}
                  className={cn(
                    "h-8 whitespace-nowrap rounded-full border-[1.5px] px-3 text-[13px] font-semibold tabular-nums transition-colors",
                    size === v
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-border bg-card hover:border-primary/40"
                  )}
                >
                  {v} TB
                </button>
              ))}
            </div>
          </div>
          <div className="flex flex-col gap-2">
            <label htmlFor="hw-nodes" className="text-[13px] font-medium">
              Nodes
            </label>
            <div className="flex items-center gap-2">
              <button
                type="button"
                aria-label="Fewer nodes"
                onClick={() => setNodes((n) => Math.max(perChassis, Math.ceil(n / perChassis) * perChassis - perChassis))}
                className="flex size-10 items-center justify-center rounded-[10px] border border-border bg-card hover:bg-muted"
              >
                <MinusIcon className="size-4" />
              </button>
              <input
                id="hw-nodes"
                type="number"
                min={1}
                value={nodes}
                onChange={(e) => setNodes(Math.max(1, Math.floor(Number(e.target.value) || 1)))}
                className="h-10 min-w-0 flex-1 rounded-[10px] border border-border bg-background text-center text-lg font-semibold tabular-nums outline-none [appearance:textfield] focus:border-brand focus:ring-[3px] focus:ring-brand/30 [&::-webkit-inner-spin-button]:appearance-none"
              />
              <button
                type="button"
                aria-label="More nodes"
                onClick={() => setNodes((n) => Math.floor(n / perChassis) * perChassis + perChassis)}
                className="flex size-10 items-center justify-center rounded-[10px] border border-border bg-card hover:bg-muted"
              >
                <PlusIcon className="size-4" />
              </button>
            </div>
            <span className="text-xs text-muted-foreground">{nodeHint}</span>
          </div>
          <div className="flex flex-col gap-1 rounded-xl bg-muted/60 px-3.5 py-3">
            <div className="text-xs text-muted-foreground">Raw capacity</div>
            <div className="text-2xl font-semibold tracking-[-0.02em] tabular-nums">{formatTb(rawTb)}</div>
            <div className="text-xs text-muted-foreground">
              {nodes} nodes × {drives} drives × {size} TB
              {perChassis > 1 && nodes % perChassis === 0 && ` · ${nodes / perChassis} chassis`}
            </div>
          </div>
          <div title={perf ? perfBasisNote(perf) : undefined} className="flex flex-col gap-1 rounded-xl bg-muted/60 px-3.5 py-3">
            <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
              <span>Est. throughput</span>
              <span className="text-[10.5px] font-medium italic">{PERF_ESTIMATE_LABEL}</span>
            </div>
            {perf ? (
              <>
                <div className="flex items-baseline gap-3 tabular-nums">
                  <span className="text-[19px] font-semibold tracking-[-0.02em]">
                    <span className="text-xs font-medium text-muted-foreground">Read </span>
                    {formatGBps(perf.read)}
                  </span>
                  <span className="text-[19px] font-semibold tracking-[-0.02em]">
                    <span className="text-xs font-medium text-muted-foreground">Write </span>
                    {formatGBps(perf.write)}
                  </span>
                </div>
                <div className="text-xs text-muted-foreground">
                  {formatGBps(perf.readPerNode)} read, {formatGBps(perf.writePerNode)} write per node
                  {perf.media === "flash" ? " · S3 over TCP, tested" : perf.basis === "measured" ? " · S3 over TCP, tested" : " · S3 over TCP, estimated"}
                  {perfMode === "policy" && ". Writes drop once a protection policy is applied."}
                  {perf.alt && (
                    <span className="mt-1 block">
                      S3 over RDMA: <span className="font-semibold text-foreground">{formatGBps(perf.alt.read)}</span> read,{" "}
                      <span className="font-semibold text-foreground">{formatGBps(perf.alt.write)}</span> write
                      {perf.alt.derived ? " · derived from the flash RDMA uplift" : " · tested"}
                    </span>
                  )}
                </div>
              </>
            ) : null}
          </div>
          <Link
            href={sizerHref}
            className="inline-flex h-11 items-center justify-center gap-2 rounded-[10px] bg-primary text-[15px] font-semibold text-primary-foreground transition-colors hover:bg-primary/85"
          >
            Open in sizer
            <ArrowRightIcon className="size-4" />
          </Link>
          <p className="text-center text-xs leading-4 text-muted-foreground">
            Hardware step prefilled · you&apos;ll choose protection next
          </p>
        </aside>
      </div>

      <ThroughputEstimator />
    </main>
  );
}

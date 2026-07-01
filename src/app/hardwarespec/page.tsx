"use client";

import { useState } from "react";
import Link from "next/link";
import {
  ArrowLeftIcon,
  CpuIcon,
  HardDriveIcon,
  NetworkIcon,
  InfoIcon,
  TriangleAlertIcon,
  ServerIcon,
  CircuitBoardIcon,
  ZapIcon,
  DatabaseIcon,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

type DriveType = "flash" | "hdd";
type FormFactor = "1u" | "2u" | "4u";

interface SpecConfig {
  cpu: string;
  totalCores: string;
  memory: string;
  dataDrives: string;
  dataDriveCount: string;
  driveSizes: string;
  metadataDrives: string;
  bootStorage: string;
  baseNic: string;
  maxBandwidth: string;
  powerSupply: string;
  perNodeNote?: string;
}

const SPECS: Record<string, SpecConfig> = {
  "flash-1u": {
    cpu: "1× AMD EPYC 9555P",
    totalCores: "64 cores / 128 threads @ 3.2 GHz — 256 MB L3 cache",
    memory: "256 GB",
    dataDriveCount: "10× NVMe SSD",
    dataDrives: "10× 2.5\" U.2 NVMe SSD",
    driveSizes: "7.86 TB / 15.36 TB / 30.72 TB",
    metadataDrives: "2× 2.5\" NVMe SSD — 3.84 TB to 15.36 TB",
    bootStorage: "2× 480 GB M.2 NVMe (mirrored)",
    baseNic: "2× 25 GbE on-board",
    maxBandwidth: "Up to 400 Gb (800 Gb with LACP)",
    powerSupply: "2× redundant — Titanium rated",
  },
  "flash-2u": {
    cpu: "1× AMD EPYC 9554P",
    totalCores: "64 cores / 128 threads @ 3.1 GHz — 256 MB L3 cache",
    memory: "384 GB",
    dataDriveCount: "22× NVMe SSD",
    dataDrives: "22× U.2 15mm NVMe SSD",
    driveSizes: "7.68 TB / 15.36 TB / 30.72 TB",
    metadataDrives: "2× U.2 15mm NVMe SSD — 3.84 TB to 15.36 TB",
    bootStorage: "2× 480 GB M.2 PCIe 4.0 (mirrored)",
    baseNic: "2× 10 GbE on-board",
    maxBandwidth: "Up to 200 Gb (400 Gb with LACP)",
    powerSupply: "2× redundant — Titanium rated",
  },
  "hdd-1u": {
    cpu: "2× Intel Xeon Gold 5318Y",
    totalCores: "2 sockets × 24C / 48T @ 2.1 GHz — 36 MB L3 cache each",
    memory: "256 GB",
    dataDriveCount: "12× SAS HDD",
    dataDrives: "12× 3.5\" SAS HDD",
    driveSizes: "16 TB / 18 TB / 20 TB / 22 TB / 24 TB",
    metadataDrives: "2× U.2 NVMe SSD — 1.92 TB to 15.36 TB",
    bootStorage: "2× 480 GB M.2 PCIe 4.0 (mirrored)",
    baseNic: "2× 10 GbE on-board",
    maxBandwidth: "Up to 200 Gb (400 Gb with LACP)",
    powerSupply: "2× redundant — Titanium rated",
  },
  "hdd-2u": {
    cpu: "1× Intel Xeon Gold 6430",
    totalCores: "32 cores / 64 threads @ 2.1 GHz — 60 MB L3 cache",
    memory: "384 GB",
    dataDriveCount: "24× SAS HDD",
    dataDrives: "24× 3.5\" SAS HDD",
    driveSizes: "16 TB / 18 TB / 20 TB / 22 TB / 24 TB",
    metadataDrives: "2× U.2 15mm NVMe SSD — 3.84 TB to 15.36 TB",
    bootStorage: "2× 480 GB M.2 PCIe 4.0 (mirrored)",
    baseNic: "2× 10 GbE on-board",
    maxBandwidth: "Up to 200 Gb (400 Gb with LACP)",
    powerSupply: "2× redundant — Titanium rated",
  },
  "hdd-4u": {
    cpu: "2× Intel Xeon Gold 5318Y",
    totalCores: "2 sockets × 24C / 48T @ 2.1 GHz — 36 MB L3 cache each",
    memory: "512 GB per node (1,024 GB total per chassis)",
    dataDriveCount: "30–45× SAS HDD",
    dataDrives: "30–45× 3.5\" SAS HDD per node",
    driveSizes: "16 TB / 18 TB / 20 TB / 22 TB / 24 TB",
    metadataDrives: "2× U.2 7mm NVMe SSD — 1.92 TB to 15.36 TB (per node)",
    bootStorage: "2× 480 GB M.2 PCIe 4.0 (mirrored)",
    baseNic: "2× 10 GbE on-board",
    maxBandwidth: "Up to 200 Gb (400 Gb with LACP)",
    powerSupply: "2× redundant — Titanium rated (shared across both nodes)",
    perNodeNote: "4U chassis contains 2 independent nodes. All specs shown per node unless noted.",
  },
};

const specRows: { key: keyof SpecConfig; label: string; icon: React.ReactNode }[] = [
  { key: "cpu", label: "CPU", icon: <CpuIcon className="size-3.5" /> },
  { key: "totalCores", label: "Cores / Threads", icon: <CpuIcon className="size-3.5" /> },
  { key: "memory", label: "Memory", icon: <CircuitBoardIcon className="size-3.5" /> },
  { key: "dataDrives", label: "Data Drives", icon: <HardDriveIcon className="size-3.5" /> },
  { key: "driveSizes", label: "Drive Size Options", icon: <HardDriveIcon className="size-3.5" /> },
  { key: "metadataDrives", label: "Metadata Drives", icon: <DatabaseIcon className="size-3.5" /> },
  { key: "bootStorage", label: "Boot Storage", icon: <ServerIcon className="size-3.5" /> },
  { key: "baseNic", label: "Base NIC", icon: <NetworkIcon className="size-3.5" /> },
  { key: "maxBandwidth", label: "Max Bandwidth", icon: <NetworkIcon className="size-3.5" /> },
  { key: "powerSupply", label: "Power Supply", icon: <ZapIcon className="size-3.5" /> },
];

function InfoBox({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex gap-3 rounded-lg border border-brand/30 bg-brand/8 p-4 text-sm">
      <InfoIcon className="mt-0.5 size-4 shrink-0 text-brand" />
      <div className="text-foreground/80">{children}</div>
    </div>
  );
}

function WarnBox({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex gap-3 rounded-lg border border-amber-500/40 bg-amber-500/8 p-4 text-sm">
      <TriangleAlertIcon className="mt-0.5 size-4 shrink-0 text-amber-600 dark:text-amber-400" />
      <div className="text-foreground/80">{children}</div>
    </div>
  );
}

function SegmentButton({
  active,
  disabled,
  onClick,
  children,
}: {
  active: boolean;
  disabled?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className={cn(
        "flex-1 rounded-lg px-4 py-2 text-sm font-medium transition-all",
        active
          ? "bg-primary text-primary-foreground shadow-sm"
          : "text-muted-foreground hover:text-foreground",
        disabled && "cursor-not-allowed opacity-30"
      )}
    >
      {children}
    </button>
  );
}

export default function HardwareSpecPage() {
  const [driveType, setDriveType] = useState<DriveType>("hdd");
  const [formFactor, setFormFactor] = useState<FormFactor>("1u");

  function handleDriveType(t: DriveType) {
    setDriveType(t);
    if (t === "flash" && formFactor === "4u") setFormFactor("2u");
  }

  const key = `${driveType}-${formFactor}`;
  const spec = SPECS[key];

  return (
    <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-6 sm:px-6 sm:py-10">
      {/* Header */}
      <div className="mb-8 flex flex-wrap items-center justify-between gap-4">
        <div>
          <Link
            href="/"
            className="mb-3 flex items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground"
          >
            <ArrowLeftIcon className="size-3.5" />
            Back
          </Link>
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
            Hardware Specifications
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Reference specs for building your own Cloudian HyperStore nodes.
          </p>
        </div>
        <Link href="/new" className={buttonVariants()}>Open Sizer</Link>
      </div>

      {/* Selectors */}
      <div className="mb-6 space-y-3">
        {/* Drive type */}
        <div>
          <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Drive Type
          </p>
          <div className="flex gap-1 rounded-xl border border-border bg-muted/30 p-1">
            <SegmentButton active={driveType === "hdd"} onClick={() => handleDriveType("hdd")}>
              HDD / Hybrid
            </SegmentButton>
            <SegmentButton active={driveType === "flash"} onClick={() => handleDriveType("flash")}>
              All-Flash
            </SegmentButton>
          </div>
        </div>

        {/* Form factor */}
        <div>
          <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Form Factor
          </p>
          <div className="flex gap-1 rounded-xl border border-border bg-muted/30 p-1">
            <SegmentButton active={formFactor === "1u"} onClick={() => setFormFactor("1u")}>
              1U
            </SegmentButton>
            <SegmentButton active={formFactor === "2u"} onClick={() => setFormFactor("2u")}>
              2U
            </SegmentButton>
            <SegmentButton
              active={formFactor === "4u"}
              disabled={driveType === "flash"}
              onClick={() => setFormFactor("4u")}
            >
              4U
            </SegmentButton>
          </div>
          {driveType === "flash" && (
            <p className="mt-1.5 text-xs text-muted-foreground">
              4U is not available for All-Flash configurations.
            </p>
          )}
        </div>
      </div>

      {/* Hero stat strip */}
      {spec && (
        <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className={cn(
            "rounded-xl border p-4",
            driveType === "flash" ? "border-brand/30 bg-brand/8" : "border-border bg-card"
          )}>
            <p className="text-xs text-muted-foreground">Data Drives</p>
            <p className="mt-1 text-lg font-bold">{spec.dataDriveCount}</p>
          </div>
          <div className="rounded-xl border border-border bg-card p-4">
            <p className="text-xs text-muted-foreground">Memory</p>
            <p className="mt-1 text-lg font-bold">{spec.memory.split(" (")[0]}</p>
          </div>
          <div className="rounded-xl border border-border bg-card p-4">
            <p className="text-xs text-muted-foreground">CPU</p>
            <p className="mt-1 text-lg font-bold">{spec.cpu.split(" — ")[0]}</p>
          </div>
          <div className="rounded-xl border border-border bg-card p-4">
            <p className="text-xs text-muted-foreground">Base NIC</p>
            <p className="mt-1 text-lg font-bold">{spec.baseNic.replace(" on-board", "")}</p>
          </div>
        </div>
      )}

      {/* Per-node note for 4U */}
      {spec?.perNodeNote && (
        <div className="mb-4">
          <WarnBox>{spec.perNodeNote}</WarnBox>
        </div>
      )}

      {/* Spec table */}
      {spec && (
        <div className="mb-10 overflow-hidden rounded-xl border">
          <table className="w-full text-sm">
            <tbody className="divide-y">
              {specRows.map((row) => (
                <tr key={row.key} className="hover:bg-muted/20">
                  <td className="w-40 px-4 py-3 sm:w-48">
                    <span className="flex items-center gap-1.5 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                      {row.icon}
                      {row.label}
                    </span>
                  </td>
                  <td className="px-4 py-3 font-medium">
                    {spec[row.key] as string}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Hardware Notes */}
      <h2 className="mb-4 text-xl font-bold tracking-tight">Hardware Notes</h2>
      <div className="space-y-4">
        <InfoBox>
          <strong>Metadata always on NVMe.</strong> HyperStore stores object metadata and
          the Cassandra ring on dedicated NVMe drives — even in HDD configurations. Plan for
          at least 2 separate NVMe SSDs per node, in addition to data drives and boot drives.
        </InfoBox>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-base">
              <NetworkIcon className="size-4 text-brand" />
              Network Sizing
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-sm text-muted-foreground">
            <ul className="ml-4 list-disc space-y-1">
              <li>
                <strong className="text-foreground">HDD nodes:</strong> 2× 10 GbE base.
                Add 25 GbE or 100 GbE NIC cards for high-throughput workloads.
              </li>
              <li>
                <strong className="text-foreground">Flash nodes:</strong> 2× 25 GbE minimum.
                Add 100 Gb or 400 Gb QSFP NICs for cluster interconnect at scale.
              </li>
              <li>
                Use LACP bonding to double effective bandwidth on the same switch infrastructure.
              </li>
            </ul>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-base">
              <HardDriveIcon className="size-4 text-brand" />
              Drive Compatibility
            </CardTitle>
          </CardHeader>
          <CardContent className="text-sm text-muted-foreground">
            HyperStore supports SAS and SATA HDDs, U.2 NVMe SSDs, and M.2 NVMe for boot.
            Use enterprise-grade drives — consumer SSDs lack the write endurance (DWPD)
            required for metadata nodes under sustained workloads. Verify HBA / controller
            compatibility with Cloudian before procurement.
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-base">
              <ZapIcon className="size-4 text-brand" />
              Power &amp; Cooling
            </CardTitle>
          </CardHeader>
          <CardContent className="text-sm text-muted-foreground">
            All configurations require <strong className="text-foreground">redundant Titanium-rated PSUs</strong>.
            Dense 4U HDD configurations require front-to-back airflow racks.
            Flash nodes require higher PSU capacity per rack unit due to NVMe power density.
          </CardContent>
        </Card>
      </div>

      <div className="mt-10 flex justify-center">
        <Link href="/new" className={buttonVariants({ size: "lg" })}>
          Open Sizer
        </Link>
      </div>
    </main>
  );
}

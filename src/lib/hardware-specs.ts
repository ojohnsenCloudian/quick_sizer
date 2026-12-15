// Reference node specs for the Hardware guide and the Smart Sizer. Client-safe.
import { hardwareModel, type DriveMedia as DriveType, type FormFactor, type HardwareId } from "@/lib/hardware";

export interface SpecConfig {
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
  // Orderable data-drive counts per node and drive sizes (TB), used to prefill the sizer.
  driveCounts: number[];
  nodesPerChassis: number;
  sizeOptions: number[];
}

// Drive counts and sizes come from the shared catalog the capacity planner also uses.
const layout = (id: HardwareId) => {
  const m = hardwareModel(id)!;
  return { driveCounts: m.driveCounts, sizeOptions: m.sizeOptions, nodesPerChassis: m.nodesPerChassis };
};

export const SPECS: Partial<Record<`${DriveType}-${FormFactor}`, SpecConfig>> = {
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
    ...layout("flash-1u"),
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
    ...layout("flash-2u"),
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
    ...layout("hdd-1u"),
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
    ...layout("hdd-2u"),
  },
  "hdd-4u": {
    cpu: "2× Intel Xeon Gold 5318Y",
    totalCores: "2 sockets × 24C / 48T @ 2.1 GHz — 36 MB L3 cache each",
    memory: "512 GB per node (1,024 GB total per chassis)",
    dataDriveCount: "30 or 45× SAS HDD",
    dataDrives: "30 or 45× 3.5\" SAS HDD per node (60 or 90 per chassis)",
    driveSizes: "16 TB / 18 TB / 20 TB / 22 TB / 24 TB",
    metadataDrives: "2× U.2 7mm NVMe SSD — 1.92 TB to 15.36 TB (per node)",
    bootStorage: "2× 480 GB M.2 PCIe 4.0 (mirrored)",
    baseNic: "2× 10 GbE on-board",
    maxBandwidth: "Up to 200 Gb (400 Gb with LACP)",
    powerSupply: "2× redundant — Titanium rated (shared across both nodes)",
    perNodeNote: "4U chassis contains 2 independent nodes with 30 or 45 data drives each (60 or 90 per chassis). All specs shown per node unless noted.",
    ...layout("hdd-4u"),
  },
};

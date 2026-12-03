// Orderable HyperStore appliance layouts: data drives per node and drive sizes (TB).
// Shared by the Hardware Guide and the capacity planner.

export type DriveMedia = "hdd" | "flash";
export type FormFactor = "1u" | "2u" | "4u";
export type HardwareId = `${DriveMedia}-${FormFactor}`;

export interface HardwareModel {
  id: HardwareId;
  media: DriveMedia;
  formFactor: FormFactor;
  label: string;
  /** Orderable data-drive counts per node, smallest first (4U: 30 or 45). */
  driveCounts: number[];
  sizeOptions: number[];
  /** Nodes per chassis; node counts must be a multiple of this. */
  nodesPerChassis: number;
}

export const HDD_SIZES = [16, 18, 20, 22, 24];

export const HARDWARE_MODELS: HardwareModel[] = [
  { id: "hdd-1u", media: "hdd", formFactor: "1u", label: "HDD 1U", driveCounts: [12], sizeOptions: HDD_SIZES, nodesPerChassis: 1 },
  { id: "hdd-2u", media: "hdd", formFactor: "2u", label: "HDD 2U", driveCounts: [24], sizeOptions: HDD_SIZES, nodesPerChassis: 1 },
  { id: "hdd-4u", media: "hdd", formFactor: "4u", label: "HDD 4U", driveCounts: [30, 45], sizeOptions: HDD_SIZES, nodesPerChassis: 2 },
  { id: "flash-1u", media: "flash", formFactor: "1u", label: "Flash 1U", driveCounts: [10], sizeOptions: [7.86, 15.36, 30.72], nodesPerChassis: 1 },
  { id: "flash-2u", media: "flash", formFactor: "2u", label: "Flash 2U", driveCounts: [22], sizeOptions: [7.68, 15.36, 30.72], nodesPerChassis: 1 },
];

export function hardwareModel(id: HardwareId): HardwareModel | undefined {
  return HARDWARE_MODELS.find((m) => m.id === id);
}

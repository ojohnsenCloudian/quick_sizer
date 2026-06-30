import type { Config } from "@/generated/prisma/client";
import type { CalculatorInput, DriveSizeUnit, PolicyType } from "./calculator";

export function configToCalculatorInput(config: Config): CalculatorInput {
  const policyType = config.policyType as PolicyType;
  return {
    nodes: config.nodes,
    drivesPerNode: config.drivesPerNode,
    driveSize: config.driveSize,
    driveSizeUnit: config.driveSizeUnit as DriveSizeUnit,
    policyType,
    rfCopies: policyType === "RF_1DC" ? config.rfCopiesDc1 ?? undefined : undefined,
    rfCopiesDc1: policyType === "RF_2DC" ? config.rfCopiesDc1 ?? undefined : undefined,
    rfCopiesDc2: policyType === "RF_2DC" ? config.rfCopiesDc2 ?? undefined : undefined,
    ecK: config.ecK ?? undefined,
    ecM: config.ecM ?? undefined,
  };
}

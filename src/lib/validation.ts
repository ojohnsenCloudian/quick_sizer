import { z } from "zod";
import { cleanCode, codeKind } from "@/lib/code-format";

export const policyTypeSchema = z.enum([
  "RF_1DC",
  "RF_2DC",
  "EC_1DC",
  "EC_REPLICATED_2DC",
  "EC_DISTRIBUTED_3DC",
  "EC_DISTRIBUTED_4DC",
]);

export const driveSizeUnitSchema = z.enum(["TB", "TiB"]);

export const configInputSchema = z.object({
  nodes: z.coerce.number().int().min(1).max(5000),
  drivesPerNode: z.coerce.number().int().min(1).max(200),
  driveSize: z.coerce.number().positive().max(1000),
  driveSizeUnit: driveSizeUnitSchema,
  policyType: policyTypeSchema,
  rfCopies: z.coerce.number().int().min(1).max(10).optional(),
  rfCopiesDc1: z.coerce.number().int().min(1).max(10).optional(),
  rfCopiesDc2: z.coerce.number().int().min(1).max(10).optional(),
  ecK: z.coerce.number().int().min(3).max(30).optional(),
  ecM: z.coerce.number().int().min(2).max(20).optional(),
  notes: z.string().max(2000).optional(),
});

export type ConfigInput = z.infer<typeof configInputSchema>;

/** A 6-digit share code (or an older 6-digit edit code), or an edit code like "K7MQ-4QXZ"; comes out cleaned. */
export const accessCodeSchema = z
  .string()
  .transform(cleanCode)
  .refine((c) => codeKind(c) !== null, "Enter the 6-digit share code, or the edit code (like K7MQ-4QXZ).");

"use server";

import { nanoid } from "nanoid";
import { prisma } from "@/lib/db";
import { generateCode } from "@/lib/codes";
import { recordServerEvent } from "@/lib/analytics";
import { configToCalculatorInput } from "@/lib/config-mapping";
import {
  accessCodeSchema,
  configInputSchema,
  type ConfigInput,
} from "@/lib/validation";

function toConfigData(parsed: ConfigInput) {
  const rfCopiesDc1 =
    parsed.policyType === "RF_1DC"
      ? parsed.rfCopies ?? null
      : parsed.policyType === "RF_2DC"
        ? parsed.rfCopiesDc1 ?? null
        : null;
  const rfCopiesDc2 = parsed.policyType === "RF_2DC" ? parsed.rfCopiesDc2 ?? null : null;
  const isEc = parsed.policyType !== "RF_1DC" && parsed.policyType !== "RF_2DC";

  return {
    notes: parsed.notes || null,
    nodes: parsed.nodes,
    drivesPerNode: parsed.drivesPerNode,
    driveSize: parsed.driveSize,
    driveSizeUnit: parsed.driveSizeUnit,
    policyType: parsed.policyType,
    rfCopiesDc1,
    rfCopiesDc2,
    ecK: isEc ? parsed.ecK ?? null : null,
    ecM: isEc ? parsed.ecM ?? null : null,
  };
}

export async function saveConfig(input: ConfigInput) {
  const parsed = configInputSchema.parse(input);

  const config = await prisma.config.create({
    data: {
      token: nanoid(10),
      shareCode: generateCode(),
      editCode: generateCode(),
      ...toConfigData(parsed),
    },
  });

  await recordServerEvent("save", config.token, { policy: config.policyType, nodes: config.nodes });

  return { token: config.token, shareCode: config.shareCode, editCode: config.editCode };
}

export async function unlockConfig(token: string, code: string) {
  const parsedCode = accessCodeSchema.safeParse(code);
  if (!parsedCode.success) {
    return { ok: false as const, error: "Code must be 6 digits" };
  }

  const config = await prisma.config.findUnique({ where: { token } });
  if (!config) {
    return { ok: false as const, error: "Config not found" };
  }

  let mode: "view" | "edit";
  if (parsedCode.data === config.editCode) {
    mode = "edit";
  } else if (parsedCode.data === config.shareCode) {
    mode = "view";
  } else {
    return { ok: false as const, error: "Incorrect code" };
  }

  return {
    ok: true as const,
    mode,
    token: config.token,
    notes: config.notes ?? undefined,
    createdAt: config.createdAt.toISOString(),
    updatedAt: config.updatedAt.toISOString(),
    calculatorInput: configToCalculatorInput(config),
  };
}

export async function findConfigByCode(code: string) {
  const parsedCode = accessCodeSchema.safeParse(code);
  if (!parsedCode.success) {
    return { ok: false as const, error: "Code must be 6 digits" };
  }

  const config = await prisma.config.findFirst({
    where: {
      OR: [{ shareCode: parsedCode.data }, { editCode: parsedCode.data }],
    },
    select: { token: true },
    orderBy: { createdAt: "desc" },
  });

  if (!config) {
    return { ok: false as const, error: "No configuration found with that code." };
  }

  return { ok: true as const, token: config.token };
}

// Read-only lookup used by the expansion calculator to start from a saved sizing.
// Either the share code or the edit code works; only the hardware and policy are returned.
export async function loadConfigByCode(code: string) {
  const parsedCode = accessCodeSchema.safeParse(code);
  if (!parsedCode.success) {
    return { ok: false as const, error: "Code must be 6 digits" };
  }

  const config = await prisma.config.findFirst({
    where: {
      OR: [{ shareCode: parsedCode.data }, { editCode: parsedCode.data }],
    },
    orderBy: { createdAt: "desc" },
  });

  if (!config) {
    return { ok: false as const, error: "No configuration found with that code." };
  }

  return { ok: true as const, input: configToCalculatorInput(config) };
}

export async function updateConfig(token: string, editCode: string, input: ConfigInput) {
  const parsedCode = accessCodeSchema.safeParse(editCode);
  if (!parsedCode.success) {
    return { ok: false as const, error: "Code must be 6 digits" };
  }

  const existing = await prisma.config.findUnique({ where: { token } });
  if (!existing) {
    return { ok: false as const, error: "Config not found" };
  }
  if (parsedCode.data !== existing.editCode) {
    return { ok: false as const, error: "Incorrect edit code" };
  }

  const parsed = configInputSchema.parse(input);
  await prisma.config.update({
    where: { token },
    data: toConfigData(parsed),
  });

  return { ok: true as const };
}

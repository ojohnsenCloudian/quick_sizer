"use server";

import { nanoid } from "nanoid";
import { prisma } from "@/lib/db";
import { accessFor, findByCode, uniqueCodes } from "@/lib/codes";
import { cleanCode, codeKind } from "@/lib/code-format";
import { clientKey, codeByClient, codeBySizing, codeLookupSiteWide, failDelay, minutes } from "@/lib/attempt-limit";
import { recordServerEvent } from "@/lib/analytics";
import { configToCalculatorInput } from "@/lib/config-mapping";
import { configInputSchema, type ConfigInput } from "@/lib/validation";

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
  const { shareCode, editCode } = await uniqueCodes();

  const config = await prisma.config.create({
    data: {
      token: nanoid(10),
      shareCode,
      editCode,
      ...toConfigData(parsed),
    },
  });

  await recordServerEvent("save", config.token, { policy: config.policyType, nodes: config.nodes });

  return { token: config.token, shareCode: config.shareCode, editCode: config.editCode };
}

const CODE_HELP = "Enter the 6-digit share code, or the edit code (like K7MQ-4QXZ).";
const tooMany = (ms: number) => `Too many wrong codes. Try again in ${minutes(ms)} minute${minutes(ms) === 1 ? "" : "s"}.`;

/** A wrong code against one sizing's link: counts for the visitor and for that sizing. */
async function guardSizing(token: string) {
  const client = await clientKey();
  const wait = Math.max(codeByClient.blockedFor(client), codeBySizing.blockedFor(token));
  return {
    wait,
    async fail() {
      codeByClient.fail(client);
      codeBySizing.fail(token);
      await failDelay();
    },
  };
}

/** A wrong code in a lookup by code alone: counts for the visitor and site-wide. */
async function guardLookup() {
  const client = await clientKey();
  const wait = Math.max(codeByClient.blockedFor(client), codeLookupSiteWide.blockedFor("all"));
  return {
    wait,
    async fail() {
      codeByClient.fail(client);
      codeLookupSiteWide.fail("all");
      await failDelay();
    },
  };
}

export async function unlockConfig(token: string, code: string) {
  if (!codeKind(cleanCode(code))) return { ok: false as const, error: CODE_HELP };
  const guard = await guardSizing(token);
  if (guard.wait) return { ok: false as const, error: tooMany(guard.wait) };

  const config = await prisma.config.findUnique({ where: { token } });
  if (!config) {
    return { ok: false as const, error: "Config not found" };
  }

  const mode = accessFor(config, code);
  if (!mode) {
    await guard.fail();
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

/** Runs a lookup by code alone (home page, "Open saved", expansion), with the attempt limits. */
async function lookup(code: string) {
  if (!codeKind(cleanCode(code))) return { ok: false as const, error: CODE_HELP };
  const guard = await guardLookup();
  if (guard.wait) return { ok: false as const, error: `${tooMany(guard.wait)} You can still open a sizing from its link.` };
  const found = await findByCode(code);
  if (found.ok) return found;
  if (found.reason === "ambiguous")
    return { ok: false as const, error: "That code belongs to more than one older sizing. Open it from its link instead." };
  await guard.fail();
  return { ok: false as const, error: "No configuration found with that code." };
}

export async function findConfigByCode(code: string) {
  const found = await lookup(code);
  if (!found.ok) return found;
  return { ok: true as const, token: found.config.token };
}

// Read-only lookup used by the expansion calculator to start from a saved sizing.
// Either the share code or the edit code works; only the hardware and policy are returned.
export async function loadConfigByCode(code: string) {
  const found = await lookup(code);
  if (!found.ok) return found;
  return { ok: true as const, input: configToCalculatorInput(found.config) };
}

export async function updateConfig(token: string, editCode: string, input: ConfigInput) {
  if (!codeKind(cleanCode(editCode))) return { ok: false as const, error: CODE_HELP };
  const guard = await guardSizing(token);
  if (guard.wait) return { ok: false as const, error: tooMany(guard.wait) };

  const existing = await prisma.config.findUnique({ where: { token } });
  if (!existing) {
    return { ok: false as const, error: "Config not found" };
  }
  if (accessFor(existing, editCode) !== "edit") {
    await guard.fail();
    return { ok: false as const, error: "Incorrect edit code" };
  }

  const parsed = configInputSchema.parse(input);
  await prisma.config.update({
    where: { token },
    data: toConfigData(parsed),
  });

  return { ok: true as const };
}

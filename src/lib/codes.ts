import { randomInt } from "crypto";
import { prisma } from "@/lib/db";
import { EDIT_ALPHABET, EDIT_CODE_LENGTH, EDIT_LETTERS, codeKind, cleanCode } from "@/lib/code-format";
import type { Config } from "@/generated/prisma/client";

// 6-digit numeric code, zero-padded (e.g. "004821").
export function generateCode(): string {
  return randomInt(0, 1_000_000).toString().padStart(6, "0");
}

/** "K7MQ4QXZ": a letter, then seven letters or digits (stored without the dash). */
export function generateEditCode(): string {
  let s = EDIT_LETTERS[randomInt(0, EDIT_LETTERS.length)];
  while (s.length < EDIT_CODE_LENGTH) s += EDIT_ALPHABET[randomInt(0, EDIT_ALPHABET.length)];
  return s;
}

const inUse = async (code: string) => (await prisma.config.count({ where: { OR: [{ shareCode: code }, { editCode: code }] } })) > 0;

/** A share code and an edit code that no other saved sizing uses, as either kind of code. */
export async function uniqueCodes(): Promise<{ shareCode: string; editCode: string }> {
  for (let i = 0; i < 50; i++) {
    const shareCode = generateCode();
    if (await inUse(shareCode)) continue;
    let editCode = generateEditCode();
    while (await inUse(editCode)) editCode = generateEditCode();
    return { shareCode, editCode };
  }
  throw new Error("Couldn't find a free share code. Try again.");
}

export type CodeMatch =
  | { ok: true; config: Config; mode: "view" | "edit" }
  | { ok: false; reason: "invalid" | "none" | "ambiguous" };

/**
 * The saved sizing a code opens. Codes are unique for sizings saved from now on; an older pair of sizings
 * that happen to share a 6-digit code is refused rather than guessed between.
 */
export async function findByCode(raw: string): Promise<CodeMatch> {
  const code = cleanCode(raw);
  const kind = codeKind(code);
  if (!kind) return { ok: false, reason: "invalid" };
  const matches = await prisma.config.findMany({
    where: kind === "edit" ? { editCode: code } : { OR: [{ shareCode: code }, { editCode: code }] },
    take: 2,
  });
  if (!matches.length) return { ok: false, reason: "none" };
  if (matches.length > 1) return { ok: false, reason: "ambiguous" };
  const config = matches[0];
  return { ok: true, config, mode: config.editCode === code ? "edit" : "view" };
}

/** Which access, if any, a code gives to one known sizing. */
export function accessFor(config: Pick<Config, "shareCode" | "editCode">, raw: string): "view" | "edit" | null {
  const code = cleanCode(raw);
  if (!codeKind(code)) return null;
  if (code === config.editCode) return "edit";
  if (code === config.shareCode) return "view";
  return null;
}

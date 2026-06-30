import { randomInt } from "crypto";

// 6-digit numeric code, zero-padded (e.g. "004821").
export function generateCode(): string {
  return randomInt(0, 1_000_000).toString().padStart(6, "0");
}

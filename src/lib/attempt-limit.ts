// Limits wrong guesses at sizing codes and passwords. In memory: one server process, and a restart
// clearing the counters is acceptable.

import { headers } from "next/headers";
import { Limiter } from "@/lib/limiter";

const MIN = 60_000;
/** Wrong codes from one visitor. */
export const codeByClient = new Limiter(10, 10 * MIN);
/** Wrong codes against one saved sizing's link, whoever sends them. */
export const codeBySizing = new Limiter(10, 15 * MIN);
/** Wrong codes in the "open a saved sizing" lookups across the whole site: the backstop when many addresses are used. */
export const codeLookupSiteWide = new Limiter(60, 10 * MIN);
/** Wrong admin or analytics passwords from one visitor. */
export const passwordByClient = new Limiter(8, 15 * MIN);

/**
 * Who is asking. The last X-Forwarded-For entry is the address the nearest proxy saw (or the socket address
 * Next.js fills in), so a client can't pick its own key by sending the header itself through a proxy.
 */
export async function clientKey(): Promise<string> {
  const h = await headers();
  const hops = (h.get("x-forwarded-for") ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  return hops.at(-1) || h.get("x-real-ip") || "local";
}

export const minutes = (ms: number) => Math.max(1, Math.ceil(ms / MIN));

/** A short pause after a wrong code, so scripted guessing gets nowhere fast. */
export const failDelay = () => new Promise((r) => setTimeout(r, 350));

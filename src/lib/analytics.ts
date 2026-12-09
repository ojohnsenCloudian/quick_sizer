import { createHash, randomUUID } from "crypto";
import { cookies, headers } from "next/headers";
import { prisma } from "@/lib/db";

// First-party, anonymous usage tracking. A random visitor id (no IP, no fingerprint) makes
// unique-visitor counts exact per browser; a visit id that expires after 30 idle minutes
// makes sessions countable. Both are httpOnly cookies set only by our own server.

const VISITOR_COOKIE = "qs_vid";
const SESSION_COOKIE = "qs_sid";
const VISITOR_MAX_AGE = 60 * 60 * 24 * 400; // browsers cap cookies at 400 days
const SESSION_MAX_AGE = 60 * 30;

export const EVENT_NAMES = ["sizing", "expansion", "plan", "save", "share", "mcp"] as const;
export type EventName = (typeof EVENT_NAMES)[number];
/** Events a browser may send; save and mcp are recorded on the server only. */
export const CLIENT_EVENTS = ["sizing", "expansion", "plan", "share"] as const satisfies readonly EventName[];

const BOT_RE =
  /bot|crawl|spider|slurp|bingpreview|facebookexternalhit|embedly|quora|pinterest|vkshare|whatsapp|telegram|slack|discord|headless|lighthouse|pagespeed|gtmetrix|pingdom|uptime|monitor|curl|wget|python|httpx|go-http|java\/|okhttp|node-fetch|axios|postman|insomnia|preview/i;

export function isBot(ua: string | null): boolean {
  return !ua || BOT_RE.test(ua);
}

export function deviceOf(ua: string): "desktop" | "mobile" | "tablet" {
  if (/ipad|tablet|kindle|silk|playbook|(android(?!.*mobile))/i.test(ua)) return "tablet";
  if (/mobi|iphone|ipod|android|blackberry|opera mini|iemobile/i.test(ua)) return "mobile";
  return "desktop";
}

const ID_RE = /^[a-z0-9-]{16,64}$/i;

export interface Identity {
  visitorId: string;
  sessionId: string;
  /** True when this request started a new visit. */
  newSession: boolean;
}

/**
 * Reads (or issues) the visitor and visit cookies and slides the visit expiry forward.
 * Only call from a Route Handler or Server Action: those are allowed to set cookies.
 */
export async function identify(): Promise<Identity> {
  const store = await cookies();
  const secure = process.env.NODE_ENV === "production";
  const base = { httpOnly: true, secure, sameSite: "lax" as const, path: "/" };

  let visitorId = store.get(VISITOR_COOKIE)?.value ?? "";
  if (!ID_RE.test(visitorId)) visitorId = randomUUID();
  store.set(VISITOR_COOKIE, visitorId, { ...base, maxAge: VISITOR_MAX_AGE });

  let sessionId = store.get(SESSION_COOKIE)?.value ?? "";
  const newSession = !ID_RE.test(sessionId);
  if (newSession) sessionId = randomUUID();
  store.set(SESSION_COOKIE, sessionId, { ...base, maxAge: SESSION_MAX_AGE });

  return { visitorId, sessionId, newSession };
}

/** Pages that are never counted: private areas and API calls. */
export function isTrackedPath(path: string): boolean {
  return path.startsWith("/") && !/^\/(admin|analytics|api)(\/|$)/.test(path);
}

/** Store an event once per visit and input fingerprint; repeats in the same visit are ignored. */
export async function storeEvent(
  name: EventName,
  who: { visitorId: string | null; sessionId: string | null },
  key: string | null,
  meta?: Record<string, string | number | boolean | null | undefined>
): Promise<void> {
  const fingerprint = key ? createHash("sha256").update(key).digest("hex").slice(0, 24) : null;
  try {
    await prisma.event.create({
      data: {
        name,
        visitorId: who.visitorId,
        sessionId: who.sessionId,
        key: fingerprint,
        meta: meta ? JSON.stringify(meta).slice(0, 500) : null,
      },
    });
  } catch (e) {
    // P2002: already recorded in this visit; that's the dedupe working.
    if (!(e && typeof e === "object" && "code" in e && e.code === "P2002")) throw e;
  }
}

/**
 * Record an event from a Server Action (e.g. saving a sizing). Never throws: analytics must not
 * break the action it rides on.
 */
export async function recordServerEvent(
  name: EventName,
  key: string | null,
  meta?: Record<string, string | number | boolean | null | undefined>
): Promise<void> {
  try {
    const ua = (await headers()).get("user-agent");
    if (isBot(ua)) return;
    const who = await identify();
    await storeEvent(name, who, key, meta);
  } catch {
    // ignore
  }
}

/** Record an MCP tool call. Clients are told apart by a one-way hash of their bearer token. */
export async function recordMcpCall(authorization: string, tool: string): Promise<void> {
  try {
    const token = authorization.replace(/^bearer\s+/i, "");
    const client = "mcp:" + createHash("sha256").update(token).digest("hex").slice(0, 16);
    await storeEvent("mcp", { visitorId: client, sessionId: null }, null, { tool });
  } catch {
    // ignore
  }
}

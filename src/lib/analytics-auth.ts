import { createHash, createHmac, timingSafeEqual } from "crypto";
import { cookies } from "next/headers";

// Password gate for /analytics, using the same ADMIN_PASSWORD (.env) as /admin. The cookie holds
// an HMAC keyed by that password, so changing the password signs everyone out.

const COOKIE = "qs_analytics";
const MAX_AGE = 60 * 60 * 24 * 7;

export function analyticsPasswordSet(): boolean {
  return (process.env.ADMIN_PASSWORD ?? "").length > 0;
}

function sessionToken(): string {
  return createHmac("sha256", process.env.ADMIN_PASSWORD ?? "").update("qs-analytics-v1").digest("hex");
}

function sameSecret(a: string, b: string): boolean {
  const ha = createHash("sha256").update(a).digest();
  const hb = createHash("sha256").update(b).digest();
  return timingSafeEqual(ha, hb);
}

export function passwordMatches(input: string): boolean {
  return analyticsPasswordSet() && sameSecret(input, process.env.ADMIN_PASSWORD ?? "");
}

export async function isAnalyticsAuthed(): Promise<boolean> {
  if (!analyticsPasswordSet()) return false;
  const value = (await cookies()).get(COOKIE)?.value ?? "";
  return value.length > 0 && sameSecret(value, sessionToken());
}

export async function setAnalyticsCookie() {
  (await cookies()).set(COOKIE, sessionToken(), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
    maxAge: MAX_AGE,
    path: "/",
  });
}

export async function clearAnalyticsCookie() {
  (await cookies()).delete(COOKIE);
}

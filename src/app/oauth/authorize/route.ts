// OAuth 2.0 Authorization Endpoint
// Auto-approves and redirects back immediately — no login required for this internal tool.

import { type NextRequest } from "next/server";

export async function GET(request: NextRequest) {
  const p = request.nextUrl.searchParams;
  const redirectUri = p.get("redirect_uri");
  const state = p.get("state");

  if (!redirectUri) {
    return new Response("Missing redirect_uri", { status: 400 });
  }

  // Validate that redirect_uri is a proper URL before redirecting.
  let target: URL;
  try {
    target = new URL(redirectUri);
  } catch {
    return new Response("Invalid redirect_uri", { status: 400 });
  }

  // Issue a one-time code (not stored — the token endpoint accepts any code).
  const code = crypto.randomUUID().replace(/-/g, "");
  target.searchParams.set("code", code);
  if (state) target.searchParams.set("state", state);

  return Response.redirect(target.toString(), 302);
}
